-- 0135_buyer_debt.sql
--
-- What: what the buyers owe the policyholders today. The policyholder reports
--       it in the portal (or staff enter the list it sent): per policy and day,
--       one line a buyer — owed, and how much of it is past due. Beside the
--       limit it shows how far the limit is used, where the debt is above it,
--       and which limits nobody uses.
-- Why:  a limit caps the DEBT, and the system knew only limits and turnover:
--       an underwriter raised or cut a limit without knowing whether it was
--       used at all.
--
-- Rules:
--   * it informs, it never refuses: no limit, decision, premium or claim reads
--     a reported debt. Only the early signals (0132) do.
--   * a report is the whole list on its day and never changes; the latest day
--     counts, and on one day the later report. A buyer it leaves out is «not
--     reported», never zero.
--   * a renewed policy starts from the last report of the policy it renews.
--   * debt above the limit is counted against a limit in force, or against the
--     discretionary limit where there is no decision. After a refusal or a
--     revocation there is nothing to compare with: what was shipped before
--     keeps its cover.
--   * the policyholder is shown released limits only (0025).

-- ---------------------------------------------------------------------------
-- 1. The reports
-- ---------------------------------------------------------------------------

create table tci.debt_reports (
  id            uuid primary key default gen_random_uuid(),
  policy_id     uuid not null references tci.policies (id),
  as_of         date not null,
  currency_code char(3) not null references tci.currencies (code),
  note          text check (length(note) <= 500),
  reported_via  text not null check (reported_via in ('portal', 'staff')),
  reported_by   uuid,
  reported_at   timestamptz not null default clock_timestamp(),
  is_demo       boolean not null default tci.demo_mode()
);
comment on table tci.debt_reports is
  'What the buyers of a policy owe the policyholder on a day, as reported (0135). Never changed: a correction is a later report.';
create index debt_reports_policy_ix on tci.debt_reports (policy_id, as_of desc, reported_at desc);

create table tci.debt_report_lines (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references tci.debt_reports (id),
  entity_id   uuid not null references tci.legal_entities (id),
  outstanding numeric(18,2) not null check (outstanding >= 0),
  overdue     numeric(18,2) not null default 0 check (overdue >= 0 and overdue <= outstanding),
  is_demo     boolean not null default tci.demo_mode(),
  unique (report_id, entity_id)
);
comment on column tci.debt_report_lines.outstanding is 'Owed in all, past due included, in the report''s currency.';
create index debt_report_lines_entity_ix on tci.debt_report_lines (entity_id);

create function tci.debt_rows_final()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'debt_rows_final: a report never changes, send a new one' using errcode = '42501';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Reporting
-- ---------------------------------------------------------------------------

-- Closed to every API role: its two callers check who may report on what.
create function tci.write_debt_report(p_policy tci.policies, p_as_of date, p_rows jsonb, p_note text, p_via text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_n  integer;
begin
  perform tci.require_internal_call();
  if p_policy.status not in ('active', 'suspended') then
    raise exception 'debt_policy: debts are reported under a policy in force (this one is %)', p_policy.status using errcode = 'P0001';
  end if;
  if p_as_of is null or p_as_of > tci.offer_today() or p_as_of < tci.offer_today() - 366 then
    raise exception 'debt_day: the day is today or within the last year' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'debt_empty: the list is empty' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'list_too_long: at most 1000 rows' using errcode = 'P0001';
  end if;
  if (select count(*) <> count(distinct r ->> 'entity_id') from jsonb_array_elements(p_rows) r) then
    raise exception 'buyer_twice: a buyer stands in the list twice' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r
              where coalesce((r ->> 'outstanding')::numeric, -1) < 0
                 or coalesce((r ->> 'overdue')::numeric, 0) < 0
                 or coalesce((r ->> 'overdue')::numeric, 0) > (r ->> 'outstanding')::numeric) then
    raise exception 'debt_amounts: a debt is zero or more, and what is past due is a part of it' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r
              where not exists (select 1 from tci.legal_entities e
                                 where e.id = (r ->> 'entity_id')::uuid and e.is_demo = p_policy.is_demo
                                   and e.id <> p_policy.entity_id)) then
    raise exception 'buyer not found' using errcode = 'P0002';
  end if;

  insert into tci.debt_reports (policy_id, as_of, currency_code, note, reported_via, reported_by, is_demo)
  values (p_policy.id, p_as_of, p_policy.currency_code, nullif(btrim(coalesce(p_note, '')), ''), p_via, (select auth.uid()), p_policy.is_demo)
  returning id into v_id;
  insert into tci.debt_report_lines (report_id, entity_id, outstanding, overdue, is_demo)
  select v_id, (r ->> 'entity_id')::uuid, (r ->> 'outstanding')::numeric, coalesce((r ->> 'overdue')::numeric, 0), p_policy.is_demo
    from jsonb_array_elements(p_rows) r;
  get diagnostics v_n = row_count;
  return jsonb_build_object('result', 'saved', 'report_id', v_id, 'lines', v_n);
end $$;

create function tci.client_report_debt(p_policy_id uuid, p_as_of date, p_rows jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_policy tci.policies%rowtype;
begin
  v_policy := tci.client_policy_guard(p_policy_id);
  perform tci.begin_trusted_call();
  return tci.write_debt_report(v_policy, p_as_of, p_rows, p_note, 'portal');
end $$;
comment on function tci.client_report_debt(uuid, date, jsonb, text) is
  'Portal: the debts of the policyholder''s buyers on a day, [{entity_id, outstanding, overdue}] in the policy''s currency (0135).';

create function tci.record_debt_report(p_policy_id uuid, p_as_of date, p_rows jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_policy tci.policies%rowtype;
begin
  perform tci.require_role('sales', 'commercial_underwriter', 'credit_underwriter');
  select * into v_policy from tci.policies p where p.id = p_policy_id and p.is_demo = tci.demo_mode();
  if not found then
    raise exception 'policy not found' using errcode = 'P0002';
  end if;
  perform tci.begin_trusted_call();
  return tci.write_debt_report(v_policy, p_as_of, p_rows, p_note, 'staff');
end $$;
comment on function tci.record_debt_report(uuid, date, jsonb, text) is
  'Staff: the list of debts a policyholder sent by e-mail or on paper (0135).';

-- ---------------------------------------------------------------------------
-- 3. Debt beside the limit
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER and closed to every API role: the staff and the portal
-- read it through their own gated functions.
create function tci.buyer_debt_of(p_demo boolean, p_released boolean, p_policies uuid[] default null, p_entity uuid default null)
returns table (
  policy_id uuid, policy_number text, policyholder_id uuid, policyholder_name text,
  buyer_id uuid, buyer_name text, buyer_country char(2), currency_code char(3),
  request_id uuid, decision_id uuid, outcome text, limit_amount numeric, cover numeric,
  line_id uuid, outstanding numeric, overdue numeric, as_of date, reported_at timestamptz, reported_via text,
  before_amount numeric, before_on date, over_limit numeric, rate_uzs numeric)
language sql stable security definer set search_path = '' as $$
  with pol as materialized (
    select p.id, p.policy_number, p.entity_id, p.renewed_from_id, p.currency_code, p.discretionary_limit
      from tci.policies p
     where p.is_demo = p_demo and p.status in ('active', 'suspended') and tci.limit_counts_once(p.id)
       and (p_policies is null or p.id = any (p_policies))
  ), latest as (
    select distinct on (p.id) p.id as pid, r.id, r.as_of, r.reported_at, r.reported_via, r.currency_code
      from pol p join tci.debt_reports r on r.policy_id in (p.id, p.renewed_from_id)
     order by p.id, r.as_of desc, r.reported_at desc, r.id
  ), earlier as (
    select distinct on (l.pid) l.pid, r.id, r.as_of
      from latest l join pol p on p.id = l.pid
      join tci.debt_reports r on r.policy_id in (p.id, p.renewed_from_id) and r.as_of < l.as_of and r.currency_code = l.currency_code
     order by l.pid, r.as_of desc, r.reported_at desc, r.id
  ), owed as (
    select l.pid, x.entity_id, x.id, x.outstanding, x.overdue
      from latest l join tci.debt_report_lines x on x.report_id = l.id
  ), lim as (
    select v.policy_id as pid, v.entity_id, v.request_id, v.decision_id, v.outcome::text as outcome, v.approved_amount, v.currency_code
      from tci.v_effective_limits v join pol p on p.id = v.policy_id
     where not p_released or v.client_visible
  ), pairs as (
    select o.pid, o.entity_id from owed o
    union
    select m.pid, m.entity_id from lim m where m.outcome in ('approved', 'partial')
  ), counted as (
    select p.id as pid, x.entity_id, m.request_id, m.decision_id, m.outcome,
           case when m.outcome in ('approved', 'partial') then
             case when m.currency_code = p.currency_code then m.approved_amount
                  else round(m.approved_amount * tci.latest_uzs_rate(m.currency_code) / tci.latest_uzs_rate(p.currency_code), 2) end
           end as limit_amount
      from pairs x join pol p on p.id = x.pid
      left join lim m on m.pid = x.pid and m.entity_id = x.entity_id
  )
  select p.id, p.policy_number, p.entity_id, h.name, c.entity_id, b.name, b.country_code, p.currency_code,
         c.request_id, c.decision_id, c.outcome, c.limit_amount, k.cover,
         o.id, o.outstanding, o.overdue, l.as_of, l.reported_at, l.reported_via,
         w.outstanding, case when w.id is not null then e.as_of end,
         case when o.outstanding - k.cover is not null then greatest(o.outstanding - k.cover, 0) end, tci.latest_uzs_rate(p.currency_code)
    from counted c
    join pol p on p.id = c.pid
    join tci.legal_entities h on h.id = p.entity_id
    join tci.legal_entities b on b.id = c.entity_id
    -- NULL after a refusal or a revocation: nothing to compare with
    cross join lateral (select case when c.outcome is null then coalesce(p.discretionary_limit, 0) else c.limit_amount end as cover) k
    left join latest l on l.pid = c.pid
    left join owed o on o.pid = c.pid and o.entity_id = c.entity_id
    left join earlier e on e.pid = c.pid
    left join tci.debt_report_lines w on w.report_id = e.id and w.entity_id = c.entity_id
   where p_entity is null or c.entity_id = p_entity
$$;
comment on function tci.buyer_debt_of(boolean, boolean, uuid[], uuid) is
  'Per policy in force and buyer: the limit, the last reported debt, the one before, and what is above the limit (0135). Internal.';

create function tci.buyer_debts(p_entity uuid default null)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_staff();
  return query select to_jsonb(d) from tci.buyer_debt_of(tci.demo_mode(), false, null, p_entity) d
                order by d.over_limit * d.rate_uzs desc nulls last, d.outstanding * d.rate_uzs desc nulls last, d.buyer_name, d.policy_number;
end $$;
comment on function tci.buyer_debts(uuid) is 'Staff: reported debts beside the limits, of one buyer or of all (0135).';

create function tci.client_buyer_debts()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not tci.has_role('client') then
    raise exception 'this entry point is for portal users' using errcode = '42501';
  end if;
  return query
    select to_jsonb(d) - array['request_id', 'decision_id', 'line_id', 'policyholder_id', 'policyholder_name', 'rate_uzs']
      from tci.buyer_debt_of(tci.demo_mode(), true,
             array(select p.id from tci.policies p where p.entity_id in (select tci.my_client_entities()))) d
     order by d.buyer_name, d.policy_number;
end $$;
comment on function tci.client_buyer_debts() is
  'Portal: the policyholder''s own reported debts beside its released limits (0135).';

-- ---------------------------------------------------------------------------
-- 4. Early signals read it
-- ---------------------------------------------------------------------------

do $$
declare
  v_def text := replace(pg_get_functiondef('tci.buyer_signals_of(boolean, uuid)'::regprocedure), chr(13), '');
  p     record;
begin
  for p in
    select * from (values
      ('  found as (
',
       '  -- what the buyers owe, as last reported (0135)
  debts as materialized (
    select * from tci.buyer_debt_of(p_demo, false, null, p_entity) b where b.as_of >= c_today - 180
  ),
  found as (
'),
      -- the newer of the two sources speaks for a policy
      ('select x.entity_id, ''overdue_declared'', 2, min(d.at), array_agg(''line:'' || x.id order by x.id),
           jsonb_build_object(''count'', count(*), ''amount_uzs'', round(sum(tci.to_uzs(x.overdue_amount, d.currency_code))))
      from declared d join tci.declaration_lines x on x.declaration_id = d.id
     where x.overdue_amount > 0 and d.period_end >= c_today - 180
     group by x.entity_id',
       'select x.entity_id, ''overdue_declared'', 2, min(x.at), array_agg(''line:'' || x.id order by x.id),
           jsonb_build_object(''count'', count(*), ''amount_uzs'', round(sum(x.overdue_amount * tci.latest_uzs_rate(x.currency_code))))
      from (select y.id, y.entity_id, y.overdue_amount, d.at, d.currency_code
              from declared d join tci.declaration_lines y on y.declaration_id = d.id
             where y.overdue_amount > 0 and d.period_end >= c_today - 180
               and not exists (select 1 from debts b where b.policy_id = d.policy_id and b.buyer_id = y.entity_id
                                                       and b.outstanding is not null and b.as_of >= d.period_end)
            union all
            select b.line_id, b.buyer_id, b.overdue, b.reported_at, b.currency_code from debts b where b.overdue > 0) x
     group by x.entity_id
    union all
    select b.buyer_id, ''debt_over_limit'', 2, min(b.reported_at),
           array_agg(''over:'' || b.policy_id || '':'' || coalesce(b.decision_id::text, ''dl'') order by b.policy_id),
           jsonb_build_object(''count'', count(*), ''amount_uzs'', round(sum(b.over_limit * b.rate_uzs)))
      from debts b where b.over_limit > 0 group by b.buyer_id')
    ) x(was, now)
  loop
    if (length(v_def) - length(replace(v_def, p.was, ''))) <> length(p.was) then
      raise exception '0135: buyer_signals_of has another text';
    end if;
    v_def := replace(v_def, p.was, p.now);
  end loop;
  execute v_def;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Access, the demo world, grants
-- ---------------------------------------------------------------------------

do $$
declare t text; f regprocedure; v_def text;
begin
  foreach t in array array['debt_reports', 'debt_report_lines'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format('create policy "%s: staff read" on tci.%I for select to authenticated using (tci.is_staff())', t, t);
    execute format('create policy "%s: demo world" on tci.%I as restrictive for all to authenticated
                    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))', t, t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I for each row execute function tci.demo_guard()', t);
    execute format('create trigger rows_final before update on tci.%I for each row execute function tci.debt_rows_final()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''premium_statements'',%' then
    raise exception '0135: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''premium_statements'',', '''premium_statements'', ''debt_reports'', ''debt_report_lines'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(*) from tci.demo_links where tbl in ('debt_reports', 'debt_report_lines')) <> 3 then
    raise exception '0135: the demo guard does not know the new tables';
  end if;

  foreach f in array array[
    'tci.debt_rows_final()', 'tci.write_debt_report(tci.policies, date, jsonb, text, text)', 'tci.client_report_debt(uuid, date, jsonb, text)',
    'tci.record_debt_report(uuid, date, jsonb, text)', 'tci.buyer_debt_of(boolean, boolean, uuid[], uuid)', 'tci.buyer_debts(uuid)',
    'tci.client_buyer_debts()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  grant execute on function tci.client_report_debt(uuid, date, jsonb, text), tci.record_debt_report(uuid, date, jsonb, text),
    tci.buyer_debts(uuid), tci.client_buyer_debts() to authenticated;

  if has_table_privilege('authenticated', 'tci.debt_reports', 'insert, update, delete')
     or has_table_privilege('authenticated', 'tci.debt_report_lines', 'insert, update, delete')
     or has_function_privilege('authenticated', 'tci.buyer_debt_of(boolean, boolean, uuid[], uuid)', 'execute')
     or has_function_privilege('anon', 'tci.client_buyer_debts()', 'execute') then
    raise exception '0135: something is open that must not be';
  end if;
end $$;
