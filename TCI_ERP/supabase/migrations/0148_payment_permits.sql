-- 0148_payment_permits.sql
--
-- What: money no longer goes out on the account of a policyholder under
--       sanctions — neither a claim payment nor a premium refund — unless the
--       general director AND the finance director have both allowed that one
--       payment (tci.payment_permits, tci.payment_permit_answers).
-- Why:  0138 refused a sanctioned bank or broker, but the policyholder itself
--       could still be paid. Owner, 2026-12-29: refuse it, and let the two
--       directors together make the exception.
--
-- Rules:
--   * it is the POLICYHOLDER's flag that matters, whoever receives the money:
--     paying its bank pays its debt. A sanctioned bank stays refused (0138);
--     no permit lifts that.
--   * a possible match nobody has reviewed also stops the payment, and only
--     its review clears it — a permit is for what is known, not for a doubt.
--   * a permit is for one payment of one exact amount, and is used up by it.
--   * two different people, each acting in their own role and with a reason;
--     whoever asked never answers. One refusal ends it.
--   * the check sits in triggers on the two payment tables, so it holds for
--     every path that writes them.
--   * a permit is a decision of the company. It is not a licence of the state:
--     the screens say so.
--
-- Agenda:
--   payment_permit_general   general_director   urgent  AUTO when they answered or it ended
--   payment_permit_finance   finance_director   urgent  AUTO, the same
--   payment_permit_answered  whoever asked      high    MANUAL (read the outcome)

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table tci.payment_permits (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('claim', 'premium_refund')),
  claim_id      uuid references tci.claims (id),
  policy_id     uuid not null references tci.policies (id),
  entity_id     uuid not null references tci.legal_entities (id),
  block         text not null check (block in ('company', 'country')),
  amount        numeric(18,2) not null check (amount > 0),
  currency_code char(3) not null references tci.currencies (code),
  reason        text not null check (length(btrim(reason)) between 1 and 2000),
  requested_by  uuid not null,
  requested_at  timestamptz not null default clock_timestamp(),
  status        text not null default 'requested' check (status in ('requested', 'approved', 'refused', 'cancelled', 'used')),
  closed_at     timestamptz,
  is_demo       boolean not null default tci.demo_mode(),
  check ((kind = 'claim') = (claim_id is not null)),
  check ((status in ('requested', 'approved')) = (closed_at is null))
);
comment on table tci.payment_permits is
  'Leave to make ONE payment on the account of a policyholder under sanctions (0148). Written only by the permit functions; used up by the payment.';
create unique index payment_permits_open_uq on tci.payment_permits (policy_id, coalesce(claim_id, policy_id)) where closed_at is null;
create index payment_permits_claim_ix on tci.payment_permits (claim_id);

create table tci.payment_permit_answers (
  permit_id   uuid not null references tci.payment_permits (id),
  role        tci.user_role not null check (role in ('general_director', 'finance_director')),
  user_id     uuid not null,
  allowed     boolean not null,
  reason      text not null check (length(btrim(reason)) between 1 and 2000),
  answered_at timestamptz not null default clock_timestamp(),
  is_demo     boolean not null default tci.demo_mode(),
  primary key (permit_id, role),
  unique (permit_id, user_id)
);
comment on table tci.payment_permit_answers is
  'What each director answered (0148). One person cannot answer for both roles. Never changed.';

create function tci.guard_payment_permits()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'payment_permits' and old.closed_at is null
     and (to_jsonb(new) - array['status', 'closed_at']) = (to_jsonb(old) - array['status', 'closed_at']) then
    return new;
  end if;
  raise exception 'permit_final: a permit and its answers are never edited' using errcode = '42501';
end $$;
create trigger rows_final before update on tci.payment_permits for each row execute function tci.guard_payment_permits();
create trigger rows_final before update on tci.payment_permit_answers for each row execute function tci.guard_payment_permits();

-- ---------------------------------------------------------------------------
-- 2. No payment without leave
-- ---------------------------------------------------------------------------

-- Internal: refuses, or takes the permit that allows exactly this payment.
create function tci.clear_payment(p_policy uuid, p_claim uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_holder uuid; v_permit uuid;
begin
  select p.entity_id into v_holder from tci.policies p where p.id = p_policy;
  if exists (select 1 from tci.sanctions_matches m where m.entity_id = v_holder and m.status = 'pending') then
    raise exception 'holder_screening_pending: a possible sanctions match on the policyholder is not reviewed yet' using errcode = 'P0001';
  end if;
  if tci.cover_block_internal(v_holder) is null then
    return;
  end if;
  select t.id into v_permit from tci.payment_permits t
   where t.policy_id = p_policy and t.claim_id is not distinct from p_claim and t.status = 'approved' and t.amount = round(p_amount, 2)
     for update;
  if v_permit is null then
    raise exception 'payment_permit_required: the policyholder is under sanctions; both directors must allow this very amount' using errcode = 'P0001';
  end if;
  update tci.payment_permits set status = 'used', closed_at = clock_timestamp() where id = v_permit;
end $$;

create function tci.claim_payment_clearance()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tci.clear_payment((select c.policy_id from tci.claims c where c.id = new.claim_id), new.claim_id, new.amount);
  return new;
end $$;
create trigger claim_payments_sanctions before insert on tci.claim_payments
  for each row execute function tci.claim_payment_clearance();

create function tci.premium_refund_clearance()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tci.clear_payment(new.policy_id, null, new.amount);
  return new;
end $$;
create trigger premium_refunds_sanctions before insert on tci.premium_payments
  for each row when (new.kind = 'refund') execute function tci.premium_refund_clearance();

-- ---------------------------------------------------------------------------
-- 3. Asking, answering, taking back
-- ---------------------------------------------------------------------------

create function tci.request_payment_permit(p_claim_id uuid, p_policy_id uuid, p_amount numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_claim  tci.claims%rowtype;
  v_policy tci.policies%rowtype;
  v_most   numeric;
  v_block  text;
  v_id     uuid;
  v_params jsonb;
begin
  if num_nonnulls(p_claim_id, p_policy_id) <> 1 then
    raise exception 'permit_target: a permit is for a claim or for a premium refund' using errcode = 'P0001';
  end if;
  if p_claim_id is not null then
    perform tci.require_role('claims');
    select * into v_claim from tci.claims c where c.id = p_claim_id and c.is_demo = tci.demo_mode() for update;
    if not found then raise exception 'claim not found' using errcode = 'P0002'; end if;
    if v_claim.status not in ('approved', 'partially_approved', 'paid') then
      raise exception 'nothing has been approved on this claim yet' using errcode = 'P0001';
    end if;
    v_most := v_claim.approved_indemnity - coalesce((select sum(y.amount) from tci.claim_payments y where y.claim_id = p_claim_id), 0);
  else
    perform tci.require_role('commercial_underwriter');
    select r.credit into v_most from tci.v_premium_to_return r where r.policy_id = p_policy_id;
  end if;
  select * into v_policy from tci.policies p where p.id = coalesce(v_claim.policy_id, p_policy_id) and p.is_demo = tci.demo_mode();
  if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
  v_block := tci.cover_block_internal(v_policy.entity_id);
  if v_block is null then
    raise exception 'permit_not_needed: the policyholder is not under sanctions' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'permit_reason: say why this payment should be made' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) > coalesce(v_most, 0) then
    raise exception 'permit_amount: at most % is still to be paid', coalesce(v_most, 0) using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.payment_permits t where t.policy_id = v_policy.id and t.claim_id is not distinct from p_claim_id and t.closed_at is null) then
    raise exception 'permit_open: a permit for this payment is already open' using errcode = 'P0001';
  end if;

  perform tci.begin_trusted_call();
  insert into tci.payment_permits (kind, claim_id, policy_id, entity_id, block, amount, currency_code, reason, requested_by, is_demo)
  values (case when p_claim_id is null then 'premium_refund' else 'claim' end, p_claim_id, v_policy.id, v_policy.entity_id, v_block,
          round(p_amount, 2), coalesce(v_claim.currency_code, v_policy.currency_code), btrim(p_reason), (select auth.uid()), v_policy.is_demo)
  returning id into v_id;
  v_params := jsonb_build_object('entity_id', v_policy.entity_id, 'claim_id', p_claim_id, 'policy_id', v_policy.id,
    'entity_name', (select e.name from tci.legal_entities e where e.id = v_policy.entity_id),
    'kind', case when p_claim_id is null then 'premium_refund' else 'claim' end,
    'number', coalesce(v_claim.claim_number, v_policy.policy_number), 'amount', round(p_amount, 2),
    'currency', coalesce(v_claim.currency_code, v_policy.currency_code), 'note', btrim(p_reason));
  perform tci.open_task('payment_permit_general', 'payment_permit', v_id, 'agenda.tasks.payment_permit_general', v_params,
                        'general_director'::tci.user_role, null, null, 'urgent', null);
  perform tci.open_task('payment_permit_finance', 'payment_permit', v_id, 'agenda.tasks.payment_permit_finance', v_params,
                        'finance_director'::tci.user_role, null, null, 'urgent', null);
  perform tci.emit_workflow_event('payment.permit_requested', 'payment_permit', v_id, v_params);
  return v_id;
end $$;
comment on function tci.request_payment_permit(uuid, uuid, numeric, text) is
  'Claims (a claim payment) or commercial underwriting (a premium refund) asks both directors to allow one payment on the account of a policyholder under sanctions (0148).';

create function tci.answer_payment_permit(p_permit_id uuid, p_allow boolean, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_row    tci.payment_permits%rowtype;
  v_role   tci.user_role;
  v_status text;
  v_params jsonb;
begin
  perform tci.require_role('general_director', 'finance_director');
  v_role := tci.acting_role();
  select * into v_row from tci.payment_permits t where t.id = p_permit_id and t.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'permit not found' using errcode = 'P0002'; end if;
  if v_row.status <> 'requested' then
    raise exception 'permit_closed: this permit is already decided' using errcode = 'P0001';
  end if;
  if v_row.requested_by = (select auth.uid()) then
    raise exception 'permit_four_eyes: whoever asked for the payment does not allow it' using errcode = '42501';
  end if;
  if exists (select 1 from tci.payment_permit_answers a where a.permit_id = p_permit_id and a.role = v_role) then
    raise exception 'permit_answered: this role has already answered' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.payment_permit_answers a where a.permit_id = p_permit_id and a.user_id = (select auth.uid())) then
    raise exception 'permit_two_people: the two answers come from two people' using errcode = '42501';
  end if;
  if p_allow is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'permit_reason: say why' using errcode = 'P0001';
  end if;

  perform tci.begin_trusted_call();
  insert into tci.payment_permit_answers (permit_id, role, user_id, allowed, reason, is_demo)
  values (p_permit_id, v_role, (select auth.uid()), p_allow, btrim(p_reason), v_row.is_demo);
  perform tci.close_tasks(array[case v_role when 'general_director' then 'payment_permit_general' else 'payment_permit_finance' end]::tci.task_type[], p_permit_id);
  v_status := case when not p_allow then 'refused'
                   when (select count(*) from tci.payment_permit_answers a where a.permit_id = p_permit_id) = 2 then 'approved'
                   else 'requested' end;
  if v_status <> 'requested' then
    update tci.payment_permits set status = v_status, closed_at = case v_status when 'refused' then clock_timestamp() end where id = p_permit_id;
    perform tci.close_tasks(array['payment_permit_general', 'payment_permit_finance']::tci.task_type[], p_permit_id, 'cancelled');
    v_params := jsonb_build_object('entity_id', v_row.entity_id, 'claim_id', v_row.claim_id, 'policy_id', v_row.policy_id,
      'entity_name', (select e.name from tci.legal_entities e where e.id = v_row.entity_id), 'kind', v_row.kind,
      'number', coalesce((select c.claim_number from tci.claims c where c.id = v_row.claim_id), (select p.policy_number from tci.policies p where p.id = v_row.policy_id)),
      'amount', v_row.amount, 'currency', v_row.currency_code, 'outcome', v_status, 'note', btrim(p_reason));
    perform tci.open_task('payment_permit_answered', 'payment_permit', p_permit_id, 'agenda.tasks.payment_permit_answered_' || v_status, v_params,
      case v_row.kind when 'claim' then 'claims' else 'commercial_underwriter' end::tci.user_role, v_row.requested_by, null, 'high', null);
    perform tci.emit_workflow_event('payment.permit_' || v_status, 'payment_permit', p_permit_id, v_params);
  end if;
  return v_status;
end $$;
comment on function tci.answer_payment_permit(uuid, boolean, text) is
  'The general director and the finance director, each once and never the same person, allow or refuse one payment (0148).';

create function tci.cancel_payment_permit(p_permit_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.payment_permits%rowtype;
begin
  perform tci.require_role('claims', 'commercial_underwriter');
  select * into v_row from tci.payment_permits t where t.id = p_permit_id and t.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'permit not found' using errcode = 'P0002'; end if;
  perform tci.require_role(case v_row.kind when 'claim' then 'claims' else 'commercial_underwriter' end::tci.user_role);
  if v_row.closed_at is not null then
    raise exception 'permit_closed: this permit is already decided' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.payment_permits set status = 'cancelled', closed_at = clock_timestamp() where id = p_permit_id;
  perform tci.close_tasks(array['payment_permit_general', 'payment_permit_finance']::tci.task_type[], p_permit_id, 'cancelled');
  perform tci.emit_workflow_event('payment.permit_cancelled', 'payment_permit', p_permit_id, jsonb_build_object('entity_id', v_row.entity_id));
end $$;
comment on function tci.cancel_payment_permit(uuid) is 'The desk that asked takes an unused permit back (0148).';

-- ---------------------------------------------------------------------------
-- 4. Reading
-- ---------------------------------------------------------------------------

create function tci.payment_permit_list(p_claim_id uuid default null, p_policy_id uuid default null)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_staff();
  return query
    select jsonb_build_object('id', t.id, 'kind', t.kind, 'claim_id', t.claim_id, 'claim_number', c.claim_number, 'policy_id', t.policy_id,
             'policy_number', p.policy_number, 'entity_id', t.entity_id, 'entity_name', e.name, 'block', t.block, 'amount', t.amount,
             'currency_code', t.currency_code, 'reason', t.reason, 'requested_by', t.requested_by, 'requester', f.full_name,
             'requested_at', t.requested_at, 'status', t.status, 'closed_at', t.closed_at,
             'flags', coalesce((select jsonb_agg(jsonb_build_object('regime', s.regime, 'source', s.source, 'reference', s.reference,
                                  'effective_from', s.effective_from, 'scope', s.scope) order by s.effective_from desc)
                                  from tci.sanction_flags s
                                 where s.lifted_at is null and s.is_demo = t.is_demo
                                   and (s.entity_id = t.entity_id or (s.scope = 'country' and s.country_code = e.country_code))), '[]'::jsonb),
             'answers', coalesce((select jsonb_agg(jsonb_build_object('role', a.role, 'user_id', a.user_id, 'person', g.full_name,
                                    'allowed', a.allowed, 'reason', a.reason, 'answered_at', a.answered_at) order by a.answered_at)
                                    from tci.payment_permit_answers a left join tci.user_profiles g on g.user_id = a.user_id
                                   where a.permit_id = t.id), '[]'::jsonb))
      from tci.payment_permits t
      join tci.policies p on p.id = t.policy_id join tci.legal_entities e on e.id = t.entity_id
      left join tci.claims c on c.id = t.claim_id left join tci.user_profiles f on f.user_id = t.requested_by
     where t.is_demo = tci.demo_mode()
       and (p_claim_id is null or t.claim_id = p_claim_id)
       and (p_policy_id is null or (t.policy_id = p_policy_id and t.claim_id is null))
     order by t.closed_at nulls first, t.requested_at desc;
end $$;
comment on function tci.payment_permit_list(uuid, uuid) is 'Staff: the permits — all, of one claim, or of one policy''s refunds (0148).';

create function tci.payment_clearance(p_claim_id uuid, p_policy_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_holder uuid;
begin
  perform tci.require_staff();
  select p.entity_id into v_holder from tci.policies p
   where p.id = coalesce((select c.policy_id from tci.claims c where c.id = p_claim_id), p_policy_id) and p.is_demo = tci.demo_mode();
  if v_holder is null then raise exception 'policy not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('block', tci.cover_block_internal(v_holder),
    'pending', exists (select 1 from tci.sanctions_matches m where m.entity_id = v_holder and m.status = 'pending'),
    'entity_id', v_holder,
    'open', (select x from tci.payment_permit_list(p_claim_id, case when p_claim_id is null then p_policy_id end) x where x ->> 'closed_at' is null limit 1));
end $$;
comment on function tci.payment_clearance(uuid, uuid) is 'Staff: may money go out on this policyholder''s account, and the open permit if any (0148).';

-- ---------------------------------------------------------------------------
-- 5. The Agenda, the demo world, access
-- ---------------------------------------------------------------------------

do $$
declare
  v_def text; t text; f regprocedure;
  v_people constant text := '(''claims'',           ''Sardor Rakhimov'',    ''claims''),';
begin
  -- complete_task: payment_permit_answered is the twelfth manual type.
  v_def := replace(pg_get_functiondef('tci.complete_task(uuid)'::regprocedure), chr(13), '');
  if position('''endorsement_answered'',' in v_def) = 0 then raise exception '0148: complete_task has another text'; end if;
  execute replace(v_def, '''endorsement_answered'',', '''endorsement_answered'', ''payment_permit_answered'',');

  v_def := replace(pg_get_functiondef('tci.demo_object_table(text)'::regprocedure), chr(13), '');
  if position('when ''claim'' then ''claims''' in v_def) = 0 then raise exception '0148: demo_object_table has another text'; end if;
  execute replace(v_def, 'when ''claim'' then ''claims''', 'when ''claim'' then ''claims'' when ''payment_permit'' then ''payment_permits''');

  -- the two directors among the demo people
  v_def := replace(pg_get_functiondef('tci.demo_people()'::regprocedure), chr(13), '');
  if position(v_people in v_def) = 0 then raise exception '0148: demo_people has another text'; end if;
  execute replace(v_def, v_people, v_people || '
    (''director'',         ''Otabek Yuldashev'',   ''general_director''),
    (''finance'',          ''Zarina Abdullaeva'',  ''finance_director''),');

  foreach t in array array['payment_permits', 'payment_permit_answers'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format('create policy "%s: staff read" on tci.%I for select to authenticated using (tci.is_staff())', t, t);
    execute format('create policy "%s: demo world" on tci.%I as restrictive for all to authenticated
                    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))', t, t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I for each row execute function tci.demo_guard()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if position('''collection_cases'',' in v_def) = 0 then raise exception '0148: demo_world_tables has another text'; end if;
  execute replace(v_def, '''collection_cases'',', '''payment_permits'', ''payment_permit_answers'', ''collection_cases'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(distinct tbl) from tci.demo_links where tbl in ('payment_permits', 'payment_permit_answers')) <> 2 then
    raise exception '0148: the demo guard does not know the new tables';
  end if;

  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'tci'::regnamespace
            and p.proname in ('guard_payment_permits', 'clear_payment', 'claim_payment_clearance', 'premium_refund_clearance',
              'request_payment_permit', 'answer_payment_permit', 'cancel_payment_permit', 'payment_permit_list', 'payment_clearance') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
    if f::text ~ '_payment_permit|payment_permit_list|payment_clearance\(uuid' and f::text !~ 'guard_' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
  if has_function_privilege('authenticated', 'tci.clear_payment(uuid, uuid, numeric)', 'execute')
     or has_function_privilege('anon', 'tci.answer_payment_permit(uuid, boolean, text)', 'execute')
     or has_table_privilege('authenticated', 'tci.payment_permits', 'insert, update')
     or not has_function_privilege('authenticated', 'tci.payment_clearance(uuid, uuid)', 'execute') then
    raise exception '0148: the grants are not what they must be';
  end if;
end $$;
