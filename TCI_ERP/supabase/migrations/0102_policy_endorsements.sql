-- 0102_policy_endorsements.sql
--
-- What: policy endorsements (аддендумы). The terms of a policy that is no
--       longer a draft change only through a numbered endorsement: commercial
--       underwriting proposes it, the policyholder agrees (in the portal, or on
--       paper as recorded by a SECOND person), and it holds from a date. The
--       terms on any date are answered by tci.policy_terms_at, and the money
--       and cover rules now ask it instead of reading today's row.
-- Why:  until now one underwriter could overwrite the terms of an active
--       policy with an ordinary save, unrecorded, and that changed the
--       indemnity of goods shipped months earlier.
--
-- How a term is dated:
--   declarations (rate, discretionary limit)  the first day of the period
--   overdue notification (deadlines)          the first due date
--   claim invoice (terms, DL, period, %)      the shipment date
--   claim (NQL, deductible, AFL, maximum
--          liability, waiting period)         the latest claimed shipment
--
-- Agenda (the enum value is 0101's):
--   endorsement_answered  its author (a person)  normal  MANUAL close

-- ---------------------------------------------------------------------------
-- 1. The register
-- ---------------------------------------------------------------------------

create type tci.endorsement_status as enum ('proposed', 'agreed', 'declined', 'withdrawn');

create table tci.policy_endorsements (
  id                 uuid primary key default gen_random_uuid(),
  policy_id          uuid not null references tci.policies (id),
  endorsement_number integer not null check (endorsement_number >= 1),
  status             tci.endorsement_status not null default 'proposed',
  -- {"term": {"from": …, "to": …}}; the keys are tci.endorsable_terms().
  changes            jsonb not null check (jsonb_typeof(changes) = 'object' and changes <> '{}'::jsonb),
  reason             text not null check (btrim(reason) <> ''),
  effective_date     date not null,
  proposed_by        uuid default auth.uid(),
  proposed_at        timestamptz not null default now(),
  -- The answer: who said so, through what, and when it holds from.
  answered_at        timestamptz,
  answered_by        uuid,
  answered_via       text check (answered_via in ('portal', 'staff')),
  answer_note        text,
  consent_date       date,
  in_force_from      date,
  applied_at         timestamptz,
  is_demo            boolean not null default tci.demo_mode(),
  constraint policy_endorsements_number_uq unique (policy_id, endorsement_number),
  constraint policy_endorsements_answered check ((status = 'proposed') = (answered_at is null)),
  constraint policy_endorsements_in_force check ((status = 'agreed') = (in_force_from is not null)),
  constraint policy_endorsements_applied check (applied_at is null or status = 'agreed')
);
comment on table tci.policy_endorsements is
  'Policy endorsements (0102): proposed by commercial underwriting, agreed by the policyholder, in force from a date. Written only by the endorsement functions; a decided one never changes.';

create unique index policy_endorsements_one_open_uq on tci.policy_endorsements (policy_id) where status = 'proposed';
create index policy_endorsements_agreed_idx on tci.policy_endorsements (policy_id, in_force_from) where status = 'agreed';

alter table tci.policy_endorsements enable row level security;
create policy "policy_endorsements: staff read" on tci.policy_endorsements
  for select to authenticated using (tci.is_staff());
create policy "policy_endorsements: demo world" on tci.policy_endorsements as restrictive
  for all to authenticated
  using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()));
revoke all on tci.policy_endorsements from public, anon, authenticated;
grant select on tci.policy_endorsements to authenticated;
grant select, insert, update on tci.policy_endorsements to service_role;

-- What was proposed never changes; an answer is given once; the only later
-- stamp is the moment the terms were written onto the policy.
create function tci.guard_policy_endorsement()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['status', 'changes', 'answered_at', 'answered_by', 'answered_via', 'answer_note',
                            'consent_date', 'in_force_from', 'applied_at'])
     is distinct from
     (to_jsonb(old) - array['status', 'changes', 'answered_at', 'answered_by', 'answered_via', 'answer_note',
                            'consent_date', 'in_force_from', 'applied_at'])
     or (old.status <> 'proposed' and (to_jsonb(new) - 'applied_at') is distinct from (to_jsonb(old) - 'applied_at'))
     or (old.applied_at is not null and new.applied_at is distinct from old.applied_at) then
    raise exception 'endorsement_immutable: an endorsement is never changed; make another one' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function tci.guard_policy_endorsement() from public, anon;
create trigger policy_endorsements_immutable before update on tci.policy_endorsements
  for each row execute function tci.guard_policy_endorsement();

-- The demo world (0096): the table joins the 66.
do $$
declare v_def text;
begin
  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''policies'', ''policy_status_history''%' then
    raise exception '0102: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''policies'', ''policy_status_history''', '''policies'', ''policy_endorsements'', ''policy_status_history''');
  v_def := replace(pg_get_functiondef('tci.demo_object_table(text)'::regprocedure), chr(13), '');
  if v_def not like '%when ''policy'' then ''policies''%' then
    raise exception '0102: demo_object_table has another text';
  end if;
  execute replace(v_def, 'when ''policy'' then ''policies''',
                  'when ''policy'' then ''policies'' when ''policy_endorsement'' then ''policy_endorsements''');
end $$;
create trigger zz_demo_guard before insert or update on tci.policy_endorsements
  for each row execute function tci.demo_guard();
do $$
begin
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  if not exists (select 1 from tci.demo_links where tbl = 'policy_endorsements' and parent = 'policies') then
    raise exception '0102: the endorsement is not linked to the world of its policy';
  end if;
  perform set_config('tci.internal_call', '', true);
end $$;

-- ---------------------------------------------------------------------------
-- 2. The terms on a date
-- ---------------------------------------------------------------------------

-- Not endorsable: the policyholder, the number, the currency, the inception,
-- the structure and the declaration frequency — each of them is a new policy.
create function tci.endorsable_terms()
returns text[] language sql immutable parallel safe set search_path = '' as $$
  select array['insured_percentage', 'max_liability_amount', 'max_liability_premium_multiple', 'nql_amount',
    'deductible_each_loss', 'aggregate_first_loss', 'premium_rate_pct', 'minimum_premium',
    'estimated_annual_turnover', 'discretionary_limit', 'waiting_period_days', 'max_extension_period_days',
    'max_payment_terms_days', 'noa_window_days', 'expiry_date']
$$;
revoke all on function tci.endorsable_terms() from public, anon;
grant execute on function tci.endorsable_terms() to authenticated, service_role;

-- The policy as it stood on a date: rewind every agreed endorsement, then
-- replay those already in force. Endorsements are agreed one at a time and
-- never before the previous one's date, so their numbers ARE the order.
-- Nothing (all NULL) for whoever may not see the policy, as RLS would.
create function tci.policy_terms_at(p_policy_id uuid, p_on date)
returns tci.policies
language plpgsql stable security definer set search_path = '' as $$
declare
  v_policy tci.policies%rowtype;
  v_terms  jsonb;
  v_none   tci.policies%rowtype;
  v_row    record;
begin
  select * into v_policy from tci.policies where id = p_policy_id;
  if not found then return v_none; end if;
  if not tci.internal_call_ok()
     and not (tci.is_staff() and v_policy.is_demo = tci.demo_mode())
     and v_policy.entity_id not in (select tci.my_client_entities()) then
    return v_none;
  end if;
  if not exists (select 1 from tci.policy_endorsements e where e.policy_id = p_policy_id and e.status = 'agreed') then
    return v_policy;
  end if;
  v_terms := to_jsonb(v_policy);
  for v_row in
    select c.key, c.value from tci.policy_endorsements e cross join lateral jsonb_each(e.changes) c
     where e.policy_id = p_policy_id and e.status = 'agreed'
     order by e.endorsement_number desc
  loop
    v_terms := jsonb_set(v_terms, array[v_row.key], v_row.value -> 'from');
  end loop;
  for v_row in
    select c.key, c.value from tci.policy_endorsements e cross join lateral jsonb_each(e.changes) c
     where e.policy_id = p_policy_id and e.status = 'agreed' and e.in_force_from <= p_on
     order by e.endorsement_number
  loop
    v_terms := jsonb_set(v_terms, array[v_row.key], v_row.value -> 'to');
  end loop;
  return jsonb_populate_record(v_policy, v_terms);
end $$;
revoke all on function tci.policy_terms_at(uuid, date) from public, anon;
grant execute on function tci.policy_terms_at(uuid, date) to authenticated, service_role;
comment on function tci.policy_terms_at(uuid, date) is
  'The policy with the terms in force on a date (0102). Staff in the policy''s world, its own policyholder, or trusted code; anyone else gets nothing.';

-- ---------------------------------------------------------------------------
-- 3. Terms change only through an endorsement
-- ---------------------------------------------------------------------------

create function tci.guard_policy_terms()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and old.status <> 'draft'
     and (to_jsonb(new) - array['status', 'notes', 'updated_at'])
         is distinct from (to_jsonb(old) - array['status', 'notes', 'updated_at']) then
    raise exception 'policy_terms_need_endorsement: the terms of a policy that is no longer a draft change by an endorsement'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function tci.guard_policy_terms() from public, anon;
create trigger policies_terms_guard before update on tci.policies
  for each row execute function tci.guard_policy_terms();

-- ---------------------------------------------------------------------------
-- 4. The schedule follows a changed minimum premium
-- ---------------------------------------------------------------------------

-- What a lower minimum premium can still take off the schedule: money that is
-- neither invoiced nor paid.
create function tci.policy_unbilled_premium(p_policy_id uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(vi.outstanding) filter (where vi.status = 'pending'), 0)
    from tci.v_premium_instalments vi where vi.policy_id = p_policy_id
$$;
revoke all on function tci.policy_unbilled_premium(uuid) from public, anon, authenticated;

-- More: one further instalment, due in 30 days (never past expiry). Less: the
-- last unbilled instalments shrink. A billed or paid one is never touched.
create function tci.adjust_premium_schedule(p_policy_id uuid, p_difference numeric, p_from date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_left  numeric := -p_difference;
  v_row   record;
  v_cut   numeric;
  v_last  integer;
  v_until date;
begin
  perform tci.require_internal_call();
  select coalesce(max(sequence), 0) into v_last from tci.premium_instalments where policy_id = p_policy_id;
  if v_last = 0 or p_difference = 0 then return; end if;
  if p_difference > 0 then
    select expiry_date into v_until from tci.policies where id = p_policy_id;
    insert into tci.premium_instalments (policy_id, sequence, due_date, amount)
    values (p_policy_id, v_last + 1, greatest(least(p_from + 30, v_until), p_from), p_difference);
    return;
  end if;
  for v_row in
    select vi.id, vi.amount, vi.outstanding from tci.v_premium_instalments vi
     where vi.policy_id = p_policy_id and vi.status = 'pending' and vi.outstanding > 0
     order by vi.due_date desc, vi.sequence desc
  loop
    exit when v_left <= 0;
    v_cut := least(v_left, v_row.outstanding);
    update tci.premium_instalments
       set amount = v_row.amount - v_cut,
           status = case when v_cut = v_row.amount then 'cancelled' else status end
     where id = v_row.id;
    v_left := v_left - v_cut;
  end loop;
end $$;
revoke all on function tci.adjust_premium_schedule(uuid, numeric, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Propose → answer → in force
-- ---------------------------------------------------------------------------

-- The wanted values against the terms on the date: {"term": {"from","to"}},
-- only the terms that really change, each checked as the policy itself is.
create function tci.endorsement_changes(p_policy_id uuid, p_on date, p_wanted jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_old  tci.policies%rowtype;
  v_new  tci.policies%rowtype;
  v_bad  text;
  v_out  jsonb;
begin
  perform tci.require_internal_call();
  select string_agg(k, ', ') into v_bad from jsonb_object_keys(p_wanted) k where k <> all (tci.endorsable_terms());
  if v_bad is not null then
    raise exception 'endorsement_term_not_endorsable: %', v_bad using errcode = 'P0001';
  end if;
  v_old := tci.policy_terms_at(p_policy_id, p_on);
  begin
    v_new := jsonb_populate_record(v_old, p_wanted);
  exception when data_exception then
    raise exception 'endorsement_term_invalid: a value is not a number or a date' using errcode = 'P0001';
  end;
  if v_new.insured_percentage is null or v_new.nql_amount is null or v_new.premium_rate_pct is null
     or v_new.minimum_premium is null or v_new.discretionary_limit is null or v_new.waiting_period_days is null
     or v_new.max_extension_period_days is null or v_new.max_payment_terms_days is null
     or v_new.noa_window_days is null or v_new.expiry_date is null
     or (v_new.max_liability_amount is null and v_new.max_liability_premium_multiple is null)
     or v_new.insured_percentage not between 50 and 100
     or least(v_new.nql_amount, v_new.premium_rate_pct, v_new.minimum_premium, v_new.discretionary_limit,
              v_new.waiting_period_days, v_new.max_extension_period_days, v_new.max_payment_terms_days,
              v_new.noa_window_days, coalesce(v_new.deductible_each_loss, 0), coalesce(v_new.aggregate_first_loss, 0),
              coalesce(v_new.max_liability_amount, 0), coalesce(v_new.max_liability_premium_multiple, 0),
              coalesce(v_new.estimated_annual_turnover, 0)) < 0 then
    raise exception 'endorsement_term_invalid: a term is missing or out of its range' using errcode = 'P0001';
  end if;
  if v_new.expiry_date < p_on then
    raise exception 'endorsement_expiry_before_effect: the new end of the policy is before the change itself' using errcode = 'P0001';
  end if;
  if v_new.minimum_premium < v_old.minimum_premium
     and v_old.minimum_premium - v_new.minimum_premium > tci.policy_unbilled_premium(p_policy_id)
     and exists (select 1 from tci.premium_instalments i where i.policy_id = p_policy_id) then
    raise exception 'endorsement_premium_billed: that much of the minimum premium is already invoiced or paid' using errcode = 'P0001';
  end if;
  select jsonb_object_agg(k, jsonb_build_object('from', to_jsonb(v_old) -> k, 'to', to_jsonb(v_new) -> k))
    into v_out
    from unnest(tci.endorsable_terms()) k
   where to_jsonb(v_old) -> k is distinct from to_jsonb(v_new) -> k;
  if v_out is null then
    raise exception 'endorsement_unchanged: no term changes' using errcode = 'P0001';
  end if;
  return v_out;
end $$;
revoke all on function tci.endorsement_changes(uuid, date, jsonb) from public, anon, authenticated;

create function tci.propose_policy_endorsement(p_policy_id uuid, p_effective_date date, p_changes jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_policy  tci.policies%rowtype;
  v_changes jsonb;
  v_id      uuid;
  v_number  integer;
begin
  perform tci.require_role('commercial_underwriter');
  perform tci.begin_trusted_call();
  select * into v_policy from tci.policies where id = p_policy_id and is_demo = tci.demo_mode() for update;
  if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
  if v_policy.status not in ('active', 'suspended') then
    raise exception 'endorsement_policy_not_active: only a policy in force is endorsed' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'endorsement_reason_required: say why the terms change' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.policy_endorsements e where e.policy_id = p_policy_id and e.status = 'proposed') then
    raise exception 'endorsement_open: another endorsement of this policy waits for an answer' using errcode = 'P0001';
  end if;
  -- Never backwards: shipments and declarations already made keep the terms
  -- they were made under.
  if p_effective_date is null or p_effective_date < tci.offer_today() then
    raise exception 'endorsement_in_the_past: an endorsement holds from today or later' using errcode = 'P0001';
  end if;
  if p_effective_date < (select max(e.in_force_from) from tci.policy_endorsements e
                          where e.policy_id = p_policy_id and e.status = 'agreed') then
    raise exception 'endorsement_before_previous: it cannot hold from before the previous endorsement' using errcode = 'P0001';
  end if;
  if p_effective_date > (tci.policy_terms_at(p_policy_id, p_effective_date)).expiry_date then
    raise exception 'endorsement_after_expiry: the policy has ended by then' using errcode = 'P0001';
  end if;
  v_changes := tci.endorsement_changes(p_policy_id, p_effective_date, coalesce(p_changes, '{}'::jsonb));
  select coalesce(max(e.endorsement_number), 0) + 1 into v_number
    from tci.policy_endorsements e where e.policy_id = p_policy_id;
  insert into tci.policy_endorsements (policy_id, endorsement_number, changes, reason, effective_date, proposed_by, is_demo)
  values (p_policy_id, v_number, v_changes, btrim(p_reason), p_effective_date, (select auth.uid()), v_policy.is_demo)
  returning id into v_id;
  perform tci.emit_workflow_event('endorsement.proposed', 'policy_endorsement', v_id,
    jsonb_build_object('policy_id', p_policy_id, 'policy_number', v_policy.policy_number, 'number', v_number),
    'client'::tci.user_role);
  return v_id;
end $$;
revoke all on function tci.propose_policy_endorsement(uuid, date, jsonb, text) from public, anon;
grant execute on function tci.propose_policy_endorsement(uuid, date, jsonb, text) to authenticated, service_role;

-- Writes the terms of every agreed endorsement whose day has come onto the
-- policy, so the screens that read the row show them. No cron: the Agenda's
-- lazy refresh and the agreement itself call it; money and cover never wait
-- for it, they ask policy_terms_at.
create function tci.apply_due_endorsements(p_policy_id uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_row   record;
  v_terms tci.policies%rowtype;
  v_count integer := 0;
begin
  perform tci.require_internal_call();
  for v_row in
    select e.id, e.policy_id, e.endorsement_number, e.in_force_from, e.changes, e.proposed_by
      from tci.policy_endorsements e
     where e.status = 'agreed' and e.applied_at is null and e.in_force_from <= tci.offer_today()
       and (p_policy_id is null or e.policy_id = p_policy_id)
     order by e.policy_id, e.endorsement_number
     for update skip locked
  loop
    v_terms := tci.policy_terms_at(v_row.policy_id, v_row.in_force_from);
    update tci.policies p
       set insured_percentage = v_terms.insured_percentage,
           max_liability_amount = v_terms.max_liability_amount,
           max_liability_premium_multiple = v_terms.max_liability_premium_multiple,
           nql_amount = v_terms.nql_amount,
           deductible_each_loss = v_terms.deductible_each_loss,
           aggregate_first_loss = v_terms.aggregate_first_loss,
           premium_rate_pct = v_terms.premium_rate_pct,
           minimum_premium = v_terms.minimum_premium,
           estimated_annual_turnover = v_terms.estimated_annual_turnover,
           discretionary_limit = v_terms.discretionary_limit,
           waiting_period_days = v_terms.waiting_period_days,
           max_extension_period_days = v_terms.max_extension_period_days,
           max_payment_terms_days = v_terms.max_payment_terms_days,
           noa_window_days = v_terms.noa_window_days,
           expiry_date = v_terms.expiry_date
     where p.id = v_row.policy_id;
    update tci.policy_endorsements set applied_at = now() where id = v_row.id;
    if v_row.changes ? 'minimum_premium' then
      perform tci.adjust_premium_schedule(v_row.policy_id,
        (v_row.changes #>> '{minimum_premium,to}')::numeric - (v_row.changes #>> '{minimum_premium,from}')::numeric,
        v_row.in_force_from);
    end if;
    perform tci.emit_workflow_event('endorsement.in_force', 'policy_endorsement', v_row.id,
      jsonb_build_object('policy_id', v_row.policy_id, 'number', v_row.endorsement_number), 'sales'::tci.user_role);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function tci.apply_due_endorsements(uuid) from public, anon, authenticated;

-- One answer, whoever brings it. It holds from the later of the proposed day
-- and the day of consent; the values are read again at that day.
create function tci.answer_endorsement_internal(
  p_id uuid, p_accept boolean, p_consent_date date, p_via text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_e       tci.policy_endorsements%rowtype;
  v_policy  tci.policies%rowtype;
  v_from    date;
  v_changes jsonb;
begin
  perform tci.require_internal_call();
  select * into v_e from tci.policy_endorsements where id = p_id for update;
  if v_e.status <> 'proposed' then
    raise exception 'endorsement_answered: this endorsement is already %', v_e.status using errcode = 'P0001';
  end if;
  select * into v_policy from tci.policies where id = v_e.policy_id for update;
  if p_accept then
    if v_policy.status not in ('active', 'suspended') then
      raise exception 'endorsement_policy_not_active: only a policy in force is endorsed' using errcode = 'P0001';
    end if;
    v_from := greatest(v_e.effective_date, p_consent_date);
    if v_from > (tci.policy_terms_at(v_e.policy_id, v_from)).expiry_date then
      raise exception 'endorsement_after_expiry: the policy has ended by then' using errcode = 'P0001';
    end if;
    select jsonb_object_agg(c.key, c.value -> 'to') into v_changes from jsonb_each(v_e.changes) c;
    v_changes := tci.endorsement_changes(v_e.policy_id, v_from, v_changes);
  end if;
  update tci.policy_endorsements
     set status = case when p_accept then 'agreed' else 'declined' end::tci.endorsement_status,
         changes = coalesce(v_changes, changes),
         answered_at = now(), answered_by = (select auth.uid()), answered_via = p_via,
         answer_note = nullif(btrim(coalesce(p_note, '')), ''),
         consent_date = case when p_accept then p_consent_date end,
         in_force_from = v_from
   where id = p_id;
  perform tci.emit_workflow_event(
    case when p_accept then 'endorsement.agreed' else 'endorsement.declined' end,
    'policy_endorsement', p_id,
    jsonb_build_object('policy_id', v_e.policy_id, 'number', v_e.endorsement_number, 'via', p_via),
    'commercial_underwriter'::tci.user_role, v_e.proposed_by);
  -- The proposer learns the policyholder's answer, unless they are gone.
  perform tci.open_task('endorsement_answered', 'policy_endorsement', p_id,
    case when p_accept then 'agenda.tasks.endorsement_answered_agreed' else 'agenda.tasks.endorsement_answered_declined' end,
    jsonb_build_object('policy_id', v_e.policy_id, 'policy_number', v_policy.policy_number,
      'number', v_e.endorsement_number, 'outcome', case when p_accept then 'agreed' else 'declined' end,
      'in_force_from', v_from, 'note', nullif(btrim(coalesce(p_note, '')), '')),
    'commercial_underwriter'::tci.user_role, v_e.proposed_by, null, 'normal', null);
  if p_accept then
    perform tci.apply_due_endorsements(v_e.policy_id);
  end if;
end $$;
revoke all on function tci.answer_endorsement_internal(uuid, boolean, date, text, text) from public, anon, authenticated;

create function tci.client_answer_endorsement(p_id uuid, p_accept boolean, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('client');
  if not exists (select 1 from tci.policy_endorsements e join tci.policies p on p.id = e.policy_id
                  where e.id = p_id and p.entity_id in (select tci.my_client_entities())) then
    raise exception 'endorsement not found' using errcode = 'P0002';
  end if;
  if not p_accept and coalesce(btrim(p_comment), '') = '' then
    raise exception 'endorsement_comment_required: say why the change is declined' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  perform tci.answer_endorsement_internal(p_id, p_accept, tci.offer_today(), 'portal', p_comment);
end $$;
revoke all on function tci.client_answer_endorsement(uuid, boolean, text) from public, anon;
grant execute on function tci.client_answer_endorsement(uuid, boolean, text) to authenticated, service_role;

-- Signed on paper, or answered by letter. Never by whoever proposed the
-- change: otherwise one person could change a policy alone.
create function tci.record_endorsement_answer(p_id uuid, p_accept boolean, p_consent_date date, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_e tci.policy_endorsements%rowtype;
begin
  perform tci.require_role('sales', 'commercial_underwriter');
  select * into v_e from tci.policy_endorsements where id = p_id and is_demo = tci.demo_mode();
  if not found then raise exception 'endorsement not found' using errcode = 'P0002'; end if;
  if v_e.proposed_by = (select auth.uid()) then
    raise exception 'endorsement_four_eyes: the policyholder''s answer is recorded by somebody else than the author' using errcode = '42501';
  end if;
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'endorsement_comment_required: name the document the answer came in' using errcode = 'P0001';
  end if;
  if p_accept and (p_consent_date is null or p_consent_date > tci.offer_today()
                   or p_consent_date < (v_e.proposed_at at time zone 'Asia/Tashkent')::date) then
    raise exception 'endorsement_consent_date: the consent is dated between the proposal and today' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  perform tci.answer_endorsement_internal(p_id, p_accept, p_consent_date, 'staff', p_note);
end $$;
revoke all on function tci.record_endorsement_answer(uuid, boolean, date, text) from public, anon;
grant execute on function tci.record_endorsement_answer(uuid, boolean, date, text) to authenticated, service_role;

create function tci.withdraw_policy_endorsement(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_e tci.policy_endorsements%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_e from tci.policy_endorsements where id = p_id and is_demo = tci.demo_mode() for update;
  if not found then raise exception 'endorsement not found' using errcode = 'P0002'; end if;
  if v_e.status <> 'proposed' then
    raise exception 'endorsement_answered: this endorsement is already %', v_e.status using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'endorsement_reason_required: say why it is withdrawn' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.policy_endorsements
     set status = 'withdrawn', answered_at = now(), answered_by = (select auth.uid()),
         answered_via = 'staff', answer_note = btrim(p_reason)
   where id = p_id;
  perform tci.emit_workflow_event('endorsement.withdrawn', 'policy_endorsement', p_id,
    jsonb_build_object('policy_id', v_e.policy_id, 'number', v_e.endorsement_number), 'client'::tci.user_role);
end $$;
revoke all on function tci.withdraw_policy_endorsement(uuid, text) from public, anon;
grant execute on function tci.withdraw_policy_endorsement(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. What the policyholder sees
-- ---------------------------------------------------------------------------

create view tci.v_client_endorsements as
  select e.id, e.policy_id, p.policy_number, e.endorsement_number, e.status, e.changes, e.reason,
         p.currency_code, e.effective_date, e.in_force_from, e.proposed_at, e.answered_at, e.answered_via,
         case when e.status = 'declined' and e.answered_via = 'portal' then e.answer_note end as answer_note
    from tci.policy_endorsements e
    join tci.policies p on p.id = e.policy_id
   where tci.has_role('client') and p.entity_id in (select tci.my_client_entities());
revoke all on tci.v_client_endorsements from public, anon;
grant select on tci.v_client_endorsements to authenticated;
comment on view tci.v_client_endorsements is
  'The policyholder''s own endorsements (0102). No staff name; a staff note never reaches it.';

-- ---------------------------------------------------------------------------
-- 7. The readers ask for the terms on their date
-- ---------------------------------------------------------------------------

do $$
declare
  v_patch record;
  v_def   text;
begin
  for v_patch in
    select * from (values
      ('tci.accept_declaration(uuid)',
       'select * into v_policy from tci.policies where id = v_dec.policy_id;',
       'v_policy := tci.policy_terms_at(v_dec.policy_id, v_dec.period_start);'),
      ('tci.verify_claim_coverage(uuid)',
       'v_reasons := ''{}'';',
       'v_reasons := ''{}''; v_policy := tci.policy_terms_at(v_claim.policy_id, v_inv.shipment_date);'),
      ('tci.calculate_indemnity(uuid)',
       'select * into v_policy from tci.policies where id = v_claim.policy_id;',
       'v_policy := tci.policy_terms_at(v_claim.policy_id, tci.claim_terms_date(p_claim_id));'),
      ('tci.calculate_indemnity(uuid)',
       'v_running := round(v_running * v_policy.insured_percentage / 100.0, 2);',
       'v_running := case when v_running > 0 then tci.claim_insured_share(p_claim_id, v_running) else 0 end;'),
      ('tci.calculate_indemnity(uuid)',
       '''detail'', jsonb_build_object(''insured_percentage'', v_policy.insured_percentage)',
       '''detail'', jsonb_build_object(''insured_percentage'', v_policy.insured_percentage, ''insured_percentages'', tci.claim_insured_percentages(p_claim_id))'),
      ('tci.claim_eligible_from(uuid)',
       ') + p.waiting_period_days',
       ') + (tci.policy_terms_at(p.id, tci.claim_terms_date(c.id))).waiting_period_days'),
      -- complete_task: endorsement_answered is the eleventh manual type.
      ('tci.complete_task(uuid)',
       '''rating_proposal_result'',',
       '''rating_proposal_result'', ''endorsement_answered'','),
      ('tci.refresh_agenda()',
       'perform tci.retire_sanction_tasks();',
       'perform tci.retire_sanction_tasks(); perform tci.apply_due_endorsements();')
    ) as t (fn, was, now)
  loop
    v_def := replace(pg_get_functiondef(v_patch.fn::regprocedure), chr(13), '');
    if (length(v_def) - length(replace(v_def, v_patch.was, ''))) <> length(v_patch.was) then
      raise exception '0102: % does not hold the expected text exactly once: %', v_patch.fn, v_patch.was;
    end if;
    execute replace(v_def, v_patch.was, v_patch.now);
  end loop;
end $$;

-- The contract a claim is settled under: the terms at its latest shipment.
create function tci.claim_terms_date(p_claim_id uuid)
returns date language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_claim_access(p_claim_id);
  return coalesce((select max(i.shipment_date) from tci.claim_invoices i where i.claim_id = p_claim_id), tci.offer_today());
end $$;
revoke all on function tci.claim_terms_date(uuid) from public, anon;
grant execute on function tci.claim_terms_date(uuid) to authenticated, service_role;

-- The insured percentage is the shipment's: a claim over a change of it adds
-- up line by line; with one percentage it is the plain product, as before.
create function tci.claim_insured_percentages(p_claim_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_claim_access(p_claim_id);
  return (select coalesce(jsonb_agg(distinct (tci.policy_terms_at(c.policy_id, i.shipment_date)).insured_percentage), '[]'::jsonb)
            from tci.claim_invoices i join tci.claims c on c.id = i.claim_id where i.claim_id = p_claim_id);
end $$;
revoke all on function tci.claim_insured_percentages(uuid) from public, anon;
grant execute on function tci.claim_insured_percentages(uuid) to authenticated, service_role;

create function tci.claim_insured_share(p_claim_id uuid, p_covered numeric)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare v_all jsonb;
begin
  perform tci.require_claim_access(p_claim_id);
  v_all := tci.claim_insured_percentages(p_claim_id);
  if jsonb_array_length(v_all) = 1 then
    return round(p_covered * (v_all ->> 0)::numeric / 100.0, 2);
  end if;
  return (select round(coalesce(sum(v.effective_covered_amount
                   * (tci.policy_terms_at(c.policy_id, i.shipment_date)).insured_percentage / 100.0), 0), 2)
            from tci.claim_invoices i
            join tci.claims c on c.id = i.claim_id
            join tci.claim_invoice_verdicts v on v.claim_invoice_id = i.id
           where i.claim_id = p_claim_id);
end $$;
revoke all on function tci.claim_insured_share(uuid, numeric) from public, anon;
grant execute on function tci.claim_insured_share(uuid, numeric) to authenticated, service_role;

create or replace view tci.v_declaration_lines with (security_invoker = true) as
  select l.id, l.declaration_id, d.policy_id, l.entity_id, e.name as entity_name,
         d.status as declaration_status, d.currency_code, l.insurable_turnover, l.overdue_amount, l.line_note,
         (l.coverage_basis is not null) as is_frozen,
         coalesce(l.coverage_basis, c.coverage_basis) as coverage_basis,
         coalesce(l.covered_amount, c.covered_amount) as covered_amount,
         coalesce(l.uncovered_excess, c.uncovered_excess) as uncovered_excess,
         l.created_at, l.updated_at
    from tci.declaration_lines l
    join tci.declarations d on d.id = l.declaration_id
    join tci.legal_entities e on e.id = l.entity_id
    join tci.policies p on p.id = d.policy_id
   cross join lateral tci.classify_declaration_line(
           tci.buyer_has_effective_limit(d.policy_id, l.entity_id), l.insurable_turnover,
           -- an open declaration: the discretionary limit of ITS period (0102)
           case when l.coverage_basis is null
                then (tci.policy_terms_at(d.policy_id, d.period_start)).discretionary_limit
                else p.discretionary_limit end) c;

create or replace view tci.v_overdue_notifications with (security_invoker = true) as
  select n.id, n.policy_id, p.policy_number, p.entity_id as policyholder_entity_id, ph.name as policyholder_name,
         n.entity_id as buyer_entity_id, b.name as buyer_name, n.first_due_date, n.overdue_amount, n.currency_code,
         n.reported_at, n.reported_by, n.status, n.resolution_note, n.resolved_at, n.suspension_decision_id,
         (n.suspension_decision_id is not null) as limit_suspended,
         w.max_extension_period_days, w.noa_window_days,
         tci.noa_deadline(n.first_due_date, w.max_extension_period_days, w.noa_window_days) as notify_by_date,
         (current_date - n.first_due_date) as days_past_due,
         (n.reported_at::date > tci.noa_deadline(n.first_due_date, w.max_extension_period_days, w.noa_window_days)) as reported_late,
         (n.reported_at::date - tci.noa_deadline(n.first_due_date, w.max_extension_period_days, w.noa_window_days)) as days_late,
         n.created_at, n.updated_at
    from tci.overdue_notifications n
    join tci.policies p on p.id = n.policy_id
    join tci.legal_entities ph on ph.id = p.entity_id
    join tci.legal_entities b on b.id = n.entity_id
   cross join lateral tci.policy_terms_at(n.policy_id, n.first_due_date) w;

-- The portal shows the terms of today even before a member of staff opened
-- the Agenda; a draft is not yet anybody's policy.
create or replace view tci.v_client_policies as
  select p.id, p.entity_id, e.name as entity_name, p.policy_number, p.status, p.product_structure,
         p.inception_date, t.expiry_date, p.currency_code, t.insured_percentage, t.max_liability_amount,
         t.max_liability_premium_multiple, t.nql_amount, t.deductible_each_loss, t.aggregate_first_loss,
         t.premium_rate_pct, t.minimum_premium, t.estimated_annual_turnover, t.discretionary_limit,
         t.waiting_period_days, t.max_extension_period_days, t.max_payment_terms_days,
         p.declaration_frequency, t.noa_window_days
    from tci.policies p
    join tci.legal_entities e on e.id = p.entity_id
   cross join lateral tci.policy_terms_at(p.id, tci.offer_today()) t
   where p.entity_id in (select tci.my_client_entities()) and p.status <> 'draft';

do $$
begin
  if has_function_privilege('authenticated', 'tci.answer_endorsement_internal(uuid, boolean, date, text, text)', 'execute')
     or has_function_privilege('authenticated', 'tci.apply_due_endorsements(uuid)', 'execute')
     or has_function_privilege('anon', 'tci.policy_terms_at(uuid, date)', 'execute')
     or has_table_privilege('authenticated', 'tci.policy_endorsements', 'insert')
     or has_table_privilege('authenticated', 'tci.policy_endorsements', 'update') then
    raise exception '0102: an endorsement function or table is open to an API role it should not be';
  end if;
  -- No policy has an endorsement yet, so the terms of any date are its row.
  perform tci.begin_trusted_call();
  if exists (select 1 from tci.policies p
              where to_jsonb(p) is distinct from to_jsonb(tci.policy_terms_at(p.id, p.inception_date))) then
    raise exception '0102: a policy without an endorsement reads differently by date';
  end if;
  perform set_config('tci.internal_call', '', true);
end $$;
