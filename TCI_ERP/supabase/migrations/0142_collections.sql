-- 0142_collections.sql
--
-- What: collecting a debt as a process. A case per claim — or per overdue
--       notification, before there is a claim — with its stage, who conducts
--       it, a journal of steps, the next step and its day, the limitation
--       date, a repayment plan and the costs.
-- Why:  the system knew only money that had already come back
--       (tci.recoveries). What was done to get it, what comes next and when
--       the right to sue is lost lived in people's heads; a missed limitation
--       date loses the whole debt.
--
-- Rules:
--   * the claims desk conducts the case; the whole staff reads it; the
--     policyholder sees its stage, the plan and only the steps marked for it.
--   * money: with a claim, what was collected is tci.recoveries, as before;
--     before a claim the debtor pays the policyholder, a step `debtor_paid`.
--   * a case opened on a notification goes on to the claim filed from it.
--   * the limitation date starts at three years from the oldest unpaid due
--     date (the general period in Uzbekistan). Another law gives another
--     date: a person sets it, with a reason.
--   * the plan is paid oldest first by what came in since it was agreed;
--     nothing about it is stored as paid.
--   * a cost is booked when it is paid. A recovery that deducts costs first
--     covers the booked ones (costs_recorded), so accounting counts each once.
--   * journal, costs and plans are never edited: reversed, ended, replaced.
--   * it informs: no limit, claim or payment is refused because of a case.
--
-- Agenda (lazy, refresh_collection_tasks):
--   collection_to_open          claims                   AUTO with the case, or once
--                               nothing is owed
--   collection_step_due         claims                   AUTO with the next step or
--                               the plan's payment
--   collection_limitation       claims                   AUTO once the suit is filed,
--                               the date moves or the debt is paid

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create sequence tci.collection_case_seq;

create table tci.collection_cases (
  id                      uuid primary key default gen_random_uuid(),
  case_number             text not null unique,
  policy_id               uuid not null references tci.policies (id),
  entity_id               uuid not null references tci.legal_entities (id),
  overdue_notification_id uuid references tci.overdue_notifications (id),
  claim_id                uuid references tci.claims (id),
  currency_code           char(3) not null references tci.currencies (code),
  stage                   text not null default 'amicable'
                          check (stage in ('amicable', 'legal', 'enforcement', 'insolvency')),
  conducted_by            text not null check (conducted_by in ('insurer', 'agent', 'policyholder')),
  agent_entity_id         uuid references tci.legal_entities (id),
  agent_terms             text check (length(agent_terms) <= 500),
  first_due_on            date not null,
  limitation_on           date not null,
  next_action             text check (length(next_action) <= 300),
  next_on                 date,
  court_reference         text check (length(court_reference) <= 200),
  opened_by               uuid,
  opened_at               timestamptz not null default now(),
  outcome                 text check (outcome in ('paid', 'settled', 'uncollectable', 'stopped')),
  close_note              text check (length(close_note) <= 1000),
  closed_by               uuid,
  closed_at               timestamptz,
  is_demo                 boolean not null default tci.demo_mode(),
  check (overdue_notification_id is not null or claim_id is not null),
  check ((conducted_by = 'agent') = (agent_entity_id is not null)),
  check ((closed_at is null) = (outcome is null))
);
comment on table tci.collection_cases is
  'Collecting one debt (0142). The row is what holds today; what happened is tci.collection_steps.';
create unique index collection_cases_open_claim_uq on tci.collection_cases (claim_id) where claim_id is not null and closed_at is null;
create unique index collection_cases_open_noa_uq on tci.collection_cases (overdue_notification_id)
  where overdue_notification_id is not null and closed_at is null;
create index collection_cases_policy_ix on tci.collection_cases (policy_id);
create index collection_cases_entity_ix on tci.collection_cases (entity_id);

create table tci.collection_steps (
  id          uuid primary key default gen_random_uuid(),
  case_id     uuid not null references tci.collection_cases (id),
  kind        text not null check (kind in ('letter', 'call', 'meeting', 'promise', 'demand', 'lawsuit', 'hearing', 'judgment',
                'enforcement', 'insolvency', 'debtor_paid', 'note',
                'opened', 'stage', 'conduct', 'limitation', 'claim', 'plan', 'plan_ended', 'closed', 'reopened')),
  happened_on date not null,
  note        text check (length(note) <= 2000),
  amount      numeric(18,2) check (amount > 0),
  shared      boolean not null default false,
  detail      jsonb not null default '{}',
  created_by  uuid,
  created_at  timestamptz not null default clock_timestamp(),
  is_demo     boolean not null default tci.demo_mode(),
  check ((kind = 'debtor_paid') = (amount is not null) or kind = 'promise')
);
comment on table tci.collection_steps is 'The journal of a collection case (0142). Never edited. shared = the policyholder reads it.';
create index collection_steps_case_ix on tci.collection_steps (case_id, happened_on);

create table tci.collection_costs (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references tci.collection_cases (id),
  kind          text not null check (kind in ('court_fee', 'lawyer', 'agent', 'enforcement', 'other')),
  amount        numeric(18,2) not null check (amount > 0),
  currency_code char(3) not null references tci.currencies (code),
  case_amount   numeric(18,2) not null check (case_amount >= 0),
  paid_on       date not null,
  reference     text not null check (length(btrim(reference)) between 1 and 200),
  note          text check (length(note) <= 500),
  reverses_id   uuid unique references tci.collection_costs (id),
  recorded_by   uuid,
  recorded_at   timestamptz not null default clock_timestamp(),
  is_demo       boolean not null default tci.demo_mode()
);
comment on table tci.collection_costs is 'What collecting cost us (0142). case_amount = in the case currency at the rate of the day. A mistake is reversed.';
create index collection_costs_case_ix on tci.collection_costs (case_id);

create table tci.collection_plans (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid not null references tci.collection_cases (id),
  agreed_on  date not null,
  note       text check (length(note) <= 1000),
  created_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  ended_at   timestamptz,
  ended_by   uuid,
  end_reason text check (length(end_reason) <= 1000),
  is_demo    boolean not null default tci.demo_mode()
);
comment on table tci.collection_plans is 'A repayment plan agreed with the debtor (0142); a new one ends the old.';
create unique index collection_plans_live_uq on tci.collection_plans (case_id) where ended_at is null;

create table tci.collection_plan_payments (
  plan_id  uuid not null references tci.collection_plans (id),
  sequence integer not null,
  due_on   date not null,
  amount   numeric(18,2) not null check (amount > 0),
  is_demo  boolean not null default tci.demo_mode(),
  primary key (plan_id, sequence)
);

alter table tci.recoveries add column costs_recorded numeric(18,2) not null default 0;
comment on column tci.recoveries.costs_recorded is
  'Of recovery_costs, the part already booked in tci.collection_costs when it was paid (0142).';

-- ---------------------------------------------------------------------------
-- 2. What never changes
-- ---------------------------------------------------------------------------

create function tci.guard_collection_rows()
returns trigger language plpgsql set search_path = '' as $$
declare v_free constant text[] := case tg_table_name when 'collection_plans' then array['ended_at', 'ended_by', 'end_reason'] else array[]::text[] end;
begin
  if cardinality(v_free) = 0 or (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free)
     or (to_jsonb(old) ->> 'ended_at') is not null then
    raise exception 'collection_rows_final: this record is reversed or replaced, never edited' using errcode = '42501';
  end if;
  return new;
end $$;

create function tci.book_recovery_costs()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_open numeric;
begin
  select coalesce(sum(case when y.reverses_id is null then y.case_amount else -y.case_amount end), 0)
    into v_open from tci.collection_costs y join tci.collection_cases c on c.id = y.case_id where c.claim_id = new.claim_id;
  v_open := v_open - coalesce((select sum(r.costs_recorded) from tci.recoveries r where r.claim_id = new.claim_id), 0);
  new.costs_recorded := least(new.recovery_costs, greatest(v_open, 0));
  return new;
end $$;
create trigger recoveries_book_costs before insert on tci.recoveries
  for each row execute function tci.book_recovery_costs();

-- ---------------------------------------------------------------------------
-- 3. Where a case stands
-- ---------------------------------------------------------------------------

create view tci.v_collection_cases with (security_invoker = true) as
  select c.*, p.policy_number, p.entity_id as policyholder_id, h.name as policyholder_name, e.name as debtor_name,
         e.country_code as debtor_country, a.name as agent_name, k.claim_number, k.status::text as claim_status,
         d.debt, m.collected, greatest(d.debt - m.collected, 0) as remaining,
         x.costs, greatest(x.costs - m.costs_recorded, 0) as costs_open,
         s.last_step_on, l.id as plan_id, l.agreed_on as plan_agreed_on, q.plan_total, q.plan_paid, q.plan_missed,
         q.plan_next_on, q.plan_next_amount, tci.latest_uzs_rate(c.currency_code) as rate_uzs
    from tci.collection_cases c
    join tci.policies p on p.id = c.policy_id
    join tci.legal_entities h on h.id = p.entity_id
    join tci.legal_entities e on e.id = c.entity_id
    left join tci.legal_entities a on a.id = c.agent_entity_id
    left join tci.claims k on k.id = c.claim_id
    left join tci.overdue_notifications n on n.id = c.overdue_notification_id
    left join tci.collection_plans l on l.case_id = c.id and l.ended_at is null
    cross join lateral (select case when k.id is null then n.overdue_amount
        else coalesce(nullif((select sum(i.outstanding_amount) from tci.claim_invoices i where i.claim_id = k.id), 0), k.claimed_amount) end as debt) d
    cross join lateral (select
        case when k.id is null
             then coalesce((select sum(y.amount) from tci.collection_steps y where y.case_id = c.id and y.kind = 'debtor_paid'), 0)
             else coalesce((select sum(r.gross_amount) from tci.recoveries r where r.claim_id = k.id), 0) end as collected,
        case when k.id is null
             then coalesce((select sum(y.amount) from tci.collection_steps y where y.case_id = c.id and y.kind = 'debtor_paid' and y.happened_on >= l.agreed_on), 0)
             else coalesce((select sum(r.gross_amount) from tci.recoveries r where r.claim_id = k.id and r.received_at >= l.agreed_on), 0) end as since_plan,
        coalesce((select sum(r.costs_recorded) from tci.recoveries r where r.claim_id = k.id), 0) as costs_recorded) m
    cross join lateral (select coalesce(sum(case when y.reverses_id is null then y.case_amount else -y.case_amount end), 0) as costs
                          from tci.collection_costs y where y.case_id = c.id) x
    cross join lateral (select max(y.happened_on) as last_step_on from tci.collection_steps y where y.case_id = c.id) s
    cross join lateral (
      select sum(z.amount) as plan_total, least(m.since_plan, sum(z.amount)) as plan_paid,
             greatest(coalesce(sum(z.amount) filter (where z.due_on < tci.offer_today()), 0) - m.since_plan, 0) as plan_missed,
             min(z.due_on) filter (where z.running > m.since_plan) as plan_next_on,
             (array_agg(least(z.amount, z.running - m.since_plan) order by z.sequence) filter (where z.running > m.since_plan))[1] as plan_next_amount
        from (select y.*, sum(y.amount) over (order by y.sequence) as running
                from tci.collection_plan_payments y where y.plan_id = l.id) z) q;
comment on view tci.v_collection_cases is
  'A collection case with its debt, what came back, its costs and where the plan stands (0142). plan_* are null without a plan.';

-- ---------------------------------------------------------------------------
-- 4. Writing it: the claims desk
-- ---------------------------------------------------------------------------

-- Internal: the case the caller may work on, locked.
create function tci.collection_for_write(p_case uuid, p_open boolean default true)
returns tci.collection_cases language plpgsql security definer set search_path = '' as $$
declare v tci.collection_cases%rowtype;
begin
  perform tci.require_role('claims');
  select * into v from tci.collection_cases c where c.id = p_case and c.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'collection case not found' using errcode = 'P0002'; end if;
  if p_open and v.closed_at is not null then
    raise exception 'collection_closed: this case is closed; reopen it first' using errcode = 'P0001';
  end if;
  return v;
end $$;

-- Internal: a line of the journal.
create function tci.collection_log(p_case tci.collection_cases, p_kind text, p_on date, p_note text,
                                   p_detail jsonb default '{}', p_shared boolean default false, p_amount numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into tci.collection_steps (case_id, kind, happened_on, note, amount, shared, detail, created_by, is_demo)
  values (p_case.id, p_kind, p_on, nullif(btrim(coalesce(p_note, '')), ''), p_amount, p_shared, coalesce(p_detail, '{}'),
          (select auth.uid()), p_case.is_demo)
  returning id into v_id;
  return v_id;
end $$;

-- Internal: who conducts it, checked.
create function tci.collection_check_conduct(p_by text, p_agent uuid, p_debtor uuid, p_demo boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_by is null or p_by not in ('insurer', 'agent', 'policyholder') or (p_by = 'agent') <> (p_agent is not null) then
    raise exception 'collection_conduct: say who conducts the case, and which firm if it is an outside one' using errcode = 'P0001';
  end if;
  if p_agent is not null then
    if p_agent = p_debtor then
      raise exception 'collection_agent_self: the debtor cannot collect from itself' using errcode = 'P0001';
    end if;
    perform tci.require_party(p_agent, p_demo);
  end if;
end $$;

create function tci.open_collection(p_claim_id uuid, p_notification_id uuid, p_conducted_by text, p_agent_id uuid default null,
                                    p_agent_terms text default null, p_next_action text default null, p_next_on date default null,
                                    p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_claim tci.claims%rowtype;
  v_noa   tci.overdue_notifications%rowtype;
  v_row   tci.collection_cases%rowtype;
  v_due   date;
begin
  perform tci.require_role('claims');
  if num_nonnulls(p_claim_id, p_notification_id) <> 1 then
    raise exception 'collection_target: a case is opened on a claim or on an overdue notification' using errcode = 'P0001';
  end if;
  if p_notification_id is not null then
    select * into v_noa from tci.overdue_notifications n where n.id = p_notification_id and n.is_demo = tci.demo_mode() for update;
    if not found then raise exception 'overdue notification not found' using errcode = 'P0002'; end if;
    -- a claim already filed on it is the better object
    select * into v_claim from tci.claims c
     where c.overdue_notification_id = v_noa.id and c.status not in ('draft', 'withdrawn', 'declined') order by c.created_at desc limit 1;
    if v_claim.id is null and v_noa.status in ('resolved_paid', 'withdrawn') then
      raise exception 'collection_notification: this overdue account is settled' using errcode = 'P0001';
    end if;
  else
    select * into v_claim from tci.claims c where c.id = p_claim_id and c.is_demo = tci.demo_mode() for update;
    if not found then raise exception 'claim not found' using errcode = 'P0002'; end if;
    if v_claim.status in ('draft', 'withdrawn', 'declined') then
      raise exception 'collection_claim: this claim is not one we collect on' using errcode = 'P0001';
    end if;
    if v_claim.overdue_notification_id is not null then
      select * into v_noa from tci.overdue_notifications n where n.id = v_claim.overdue_notification_id;
    end if;
  end if;
  if exists (select 1 from tci.collection_cases c where c.closed_at is null
              and (c.claim_id = v_claim.id or c.overdue_notification_id = v_noa.id)) then
    raise exception 'collection_exists: this debt already has an open case' using errcode = 'P0001';
  end if;
  perform tci.collection_check_conduct(p_conducted_by, p_agent_id, coalesce(v_claim.entity_id, v_noa.entity_id),
                                       coalesce(v_claim.is_demo, v_noa.is_demo));
  v_due := coalesce((select min(i.due_date) from tci.claim_invoices i where i.claim_id = v_claim.id), v_noa.first_due_date,
                    v_claim.created_at::date);
  perform tci.begin_trusted_call();
  insert into tci.collection_cases (case_number, policy_id, entity_id, overdue_notification_id, claim_id, currency_code,
    conducted_by, agent_entity_id, agent_terms, first_due_on, limitation_on, next_action, next_on, opened_by, is_demo)
  values ('COL-' || to_char(tci.offer_today(), 'YYYY') || '-' || lpad(nextval('tci.collection_case_seq')::text, 4, '0'),
    coalesce(v_claim.policy_id, v_noa.policy_id), coalesce(v_claim.entity_id, v_noa.entity_id), v_noa.id, v_claim.id,
    coalesce(v_claim.currency_code, v_noa.currency_code), p_conducted_by, p_agent_id, nullif(btrim(coalesce(p_agent_terms, '')), ''),
    v_due, (v_due + interval '3 years')::date, nullif(btrim(coalesce(p_next_action, '')), ''), p_next_on, (select auth.uid()),
    coalesce(v_claim.is_demo, v_noa.is_demo))
  returning * into v_row;
  perform tci.collection_log(v_row, 'opened', tci.offer_today(), p_note, jsonb_build_object('conducted_by', p_conducted_by), true);
  perform tci.close_tasks(array['collection_to_open']::tci.task_type[], v_claim.id, 'done');
  perform tci.emit_workflow_event('collection.opened', 'collection_case', v_row.id,
    jsonb_build_object('case_number', v_row.case_number, 'claim_id', v_row.claim_id, 'entity_id', v_row.entity_id), null);
  return v_row.id;
end $$;
comment on function tci.open_collection(uuid, uuid, text, uuid, text, text, date, text) is
  'Claims opens a collection case on a claim or, before one, on an overdue notification (0142).';

create function tci.record_collection_step(p_case_id uuid, p_kind text, p_happened_on date, p_note text default null,
                                           p_amount numeric default null, p_shared boolean default false, p_stage text default null,
                                           p_reference text default null, p_next_action text default null, p_next_on date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype; v_id uuid; v_left numeric;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if p_kind is null or p_kind not in ('letter', 'call', 'meeting', 'promise', 'demand', 'lawsuit', 'hearing', 'judgment',
                                      'enforcement', 'insolvency', 'debtor_paid', 'note') then
    raise exception 'collection_step_kind: choose what was done' using errcode = 'P0001';
  end if;
  if p_happened_on is null or p_happened_on > tci.offer_today() then
    raise exception 'collection_step_day: a step has happened; what is planned is the next step' using errcode = 'P0001';
  end if;
  if p_kind = 'note' and coalesce(btrim(p_note), '') = '' then
    raise exception 'collection_step_note: write the note' using errcode = 'P0001';
  end if;
  if p_kind = 'debtor_paid' then
    if v_row.claim_id is not null then
      raise exception 'collection_use_recovery: with a claim, money that came back is recorded as a recovery on it' using errcode = 'P0001';
    end if;
    select v.remaining into v_left from tci.v_collection_cases v where v.id = p_case_id;
    if coalesce(p_amount, 0) <= 0 or p_amount > v_left then
      raise exception 'collection_paid_amount: an amount up to what is still owed' using errcode = 'P0001';
    end if;
  end if;
  if p_stage is not null and p_stage not in ('amicable', 'legal', 'enforcement', 'insolvency') then
    raise exception 'collection_stage: unknown stage' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  v_id := tci.collection_log(v_row, p_kind, p_happened_on, p_note,
    case when p_reference is null or btrim(p_reference) = '' then '{}'::jsonb else jsonb_build_object('reference', btrim(p_reference)) end,
    coalesce(p_shared, false), case when p_kind in ('debtor_paid', 'promise') then p_amount end);
  if p_stage is not null and p_stage <> v_row.stage then
    perform tci.collection_log(v_row, 'stage', p_happened_on, null, jsonb_build_object('from', v_row.stage, 'to', p_stage), true);
  end if;
  update tci.collection_cases
     set stage = coalesce(p_stage, stage),
         court_reference = coalesce(nullif(btrim(coalesce(p_reference, '')), ''), court_reference),
         next_action = nullif(btrim(coalesce(p_next_action, '')), ''), next_on = p_next_on
   where id = p_case_id;
  perform tci.refresh_collection_tasks();
  return v_id;
end $$;
comment on function tci.record_collection_step(uuid, text, date, text, numeric, boolean, text, text, text, date) is
  'Claims: what was done, the stage it leads to, and what comes next (0142). The next step is replaced by every call.';

create function tci.set_collection_conduct(p_case_id uuid, p_conducted_by text, p_agent_id uuid default null,
                                           p_agent_terms text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  perform tci.collection_check_conduct(p_conducted_by, p_agent_id, v_row.entity_id, v_row.is_demo);
  perform tci.begin_trusted_call();
  update tci.collection_cases
     set conducted_by = p_conducted_by, agent_entity_id = p_agent_id, agent_terms = nullif(btrim(coalesce(p_agent_terms, '')), '')
   where id = p_case_id;
  perform tci.collection_log(v_row, 'conduct', tci.offer_today(), p_note,
    jsonb_build_object('conducted_by', p_conducted_by, 'agent', (select e.name from tci.legal_entities e where e.id = p_agent_id)), true);
end $$;

create function tci.set_collection_limitation(p_case_id uuid, p_limitation_on date, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if p_limitation_on is null or p_limitation_on <= v_row.first_due_on or coalesce(btrim(p_reason), '') = '' then
    raise exception 'collection_limitation: a day after the debt fell due, and the ground for it' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.collection_cases set limitation_on = p_limitation_on where id = p_case_id;
  perform tci.collection_log(v_row, 'limitation', tci.offer_today(), p_reason,
    jsonb_build_object('from', v_row.limitation_on, 'to', p_limitation_on));
  perform tci.refresh_collection_tasks();
end $$;

create function tci.agree_collection_plan(p_case_id uuid, p_agreed_on date, p_payments jsonb, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype; v_id uuid; v_left numeric; v_n integer; v_sum numeric; v_bad boolean;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if p_agreed_on is null or p_agreed_on > tci.offer_today() then
    raise exception 'collection_plan_day: the day the plan was agreed is not in the future' using errcode = 'P0001';
  end if;
  select count(*), sum(x.amount), bool_or(x.due_on is null or coalesce(x.amount, 0) <= 0 or x.due_on < p_agreed_on)
    into v_n, v_sum, v_bad
    from jsonb_to_recordset(case when jsonb_typeof(p_payments) = 'array' then p_payments else '[]' end) x(due_on date, amount numeric);
  if v_n not between 1 and 120 or v_bad then
    raise exception 'collection_plan_rows: every payment has an amount and a day not before the plan' using errcode = 'P0001';
  end if;
  select v.remaining into v_left from tci.v_collection_cases v where v.id = p_case_id;
  if v_sum > v_left then
    raise exception 'collection_plan_amount: the plan is larger than what is still owed' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.collection_plans set ended_at = now(), ended_by = (select auth.uid()), end_reason = 'replaced'
   where case_id = p_case_id and ended_at is null;
  insert into tci.collection_plans (case_id, agreed_on, note, created_by, is_demo)
  values (p_case_id, p_agreed_on, nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()), v_row.is_demo) returning id into v_id;
  insert into tci.collection_plan_payments (plan_id, sequence, due_on, amount, is_demo)
  select v_id, row_number() over (order by x.due_on, x.amount), x.due_on, x.amount, v_row.is_demo
    from jsonb_to_recordset(p_payments) x(due_on date, amount numeric);
  perform tci.collection_log(v_row, 'plan', p_agreed_on, p_note, jsonb_build_object('payments', v_n, 'total', v_sum), true);
  perform tci.refresh_collection_tasks();
  return v_id;
end $$;

create function tci.end_collection_plan(p_case_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'collection_reason: say why' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.collection_plans set ended_at = now(), ended_by = (select auth.uid()), end_reason = btrim(p_reason)
   where case_id = p_case_id and ended_at is null;
  if not found then raise exception 'collection_no_plan: there is no plan to end' using errcode = 'P0001'; end if;
  perform tci.collection_log(v_row, 'plan_ended', tci.offer_today(), p_reason);
  perform tci.refresh_collection_tasks();
end $$;

create function tci.record_collection_cost(p_case_id uuid, p_kind text, p_amount numeric, p_currency text, p_paid_on date,
                                           p_reference text, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype; v_rate numeric; v_id uuid;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if coalesce(p_amount, 0) <= 0 or p_paid_on is null or p_paid_on > tci.offer_today() or coalesce(btrim(p_reference), '') = ''
     or p_kind is null or p_kind not in ('court_fee', 'lawyer', 'agent', 'enforcement', 'other')
     or not exists (select 1 from tci.currencies y where y.code = p_currency) then
    raise exception 'collection_cost: what for, an amount, a day not in the future and the payment document are needed' using errcode = 'P0001';
  end if;
  v_rate := case when p_currency = v_row.currency_code then 1
                 else tci.uzs_rate_on(p_currency, p_paid_on) / nullif(tci.uzs_rate_on(v_row.currency_code, p_paid_on), 0) end;
  if v_rate is null then
    raise exception 'collection_rate: there is no exchange rate for that day' using errcode = 'P0001';
  end if;
  insert into tci.collection_costs (case_id, kind, amount, currency_code, case_amount, paid_on, reference, note, recorded_by, is_demo)
  values (p_case_id, p_kind, p_amount, p_currency, round(p_amount * v_rate, 2), p_paid_on, btrim(p_reference),
          nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()), v_row.is_demo)
  returning id into v_id;
  return v_id;
end $$;

create function tci.reverse_collection_cost(p_cost_id uuid, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_costs%rowtype; v_id uuid;
begin
  perform tci.require_role('claims');
  select * into v_row from tci.collection_costs y where y.id = p_cost_id and y.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'collection cost not found' using errcode = 'P0002'; end if;
  if v_row.reverses_id is not null or exists (select 1 from tci.collection_costs y where y.reverses_id = p_cost_id) then
    raise exception 'collection_cost_reversed: this cost was already reversed' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'collection_reason: say why' using errcode = 'P0001'; end if;
  insert into tci.collection_costs (case_id, kind, amount, currency_code, case_amount, paid_on, reference, note, reverses_id, recorded_by, is_demo)
  values (v_row.case_id, v_row.kind, v_row.amount, v_row.currency_code, v_row.case_amount, tci.offer_today(), v_row.reference,
          btrim(p_note), v_row.id, (select auth.uid()), v_row.is_demo)
  returning id into v_id;
  return v_id;
end $$;

create function tci.close_collection(p_case_id uuid, p_outcome text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype; v_left numeric;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id);
  if p_outcome is null or p_outcome not in ('paid', 'settled', 'uncollectable', 'stopped') then
    raise exception 'collection_outcome: say how the case ended' using errcode = 'P0001';
  end if;
  select v.remaining into v_left from tci.v_collection_cases v where v.id = p_case_id;
  if p_outcome = 'paid' and v_left > 0 then
    raise exception 'collection_not_paid: a part of the debt is still open' using errcode = 'P0001';
  end if;
  if p_outcome <> 'paid' and coalesce(btrim(p_note), '') = '' then
    raise exception 'collection_reason: say why' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.collection_cases set outcome = p_outcome, close_note = nullif(btrim(coalesce(p_note, '')), ''),
         closed_by = (select auth.uid()), closed_at = now(), next_action = null, next_on = null
   where id = p_case_id;
  -- the ground is for staff; the policyholder sees the outcome
  perform tci.collection_log(v_row, 'closed', tci.offer_today(), p_note, jsonb_build_object('outcome', p_outcome));
  perform tci.close_tasks(array['collection_step_due', 'collection_limitation']::tci.task_type[], p_case_id, 'done');
  perform tci.emit_workflow_event('collection.closed', 'collection_case', p_case_id,
    jsonb_build_object('case_number', v_row.case_number, 'outcome', p_outcome, 'entity_id', v_row.entity_id), null);
end $$;

create function tci.reopen_collection(p_case_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype;
begin
  perform tci.require_role('claims');
  v_row := tci.collection_for_write(p_case_id, false);
  if v_row.closed_at is null then raise exception 'collection_open: this case is open' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'collection_reason: say why' using errcode = 'P0001'; end if;
  if exists (select 1 from tci.collection_cases c where c.closed_at is null and c.id <> v_row.id
              and (c.claim_id = v_row.claim_id or c.overdue_notification_id = v_row.overdue_notification_id)) then
    raise exception 'collection_exists: this debt already has an open case' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.collection_cases set outcome = null, close_note = null, closed_by = null, closed_at = null where id = p_case_id;
  perform tci.collection_log(v_row, 'reopened', tci.offer_today(), p_reason);
  perform tci.refresh_collection_tasks();
end $$;

-- ---------------------------------------------------------------------------
-- 5. It follows the claim and the notification
-- ---------------------------------------------------------------------------

create function tci.collection_follow_claim()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype;
begin
  if new.overdue_notification_id is null or new.status in ('draft', 'withdrawn', 'declined') then return new; end if;
  select * into v_row from tci.collection_cases c
   where c.overdue_notification_id = new.overdue_notification_id and c.claim_id is null and c.closed_at is null for update;
  if found then
    update tci.collection_cases set claim_id = new.id where id = v_row.id;
    perform tci.collection_log(v_row, 'claim', tci.offer_today(), null, jsonb_build_object('claim_number', new.claim_number), true);
  end if;
  return new;
end $$;
create trigger claims_carry_collection after insert or update of status, overdue_notification_id on tci.claims
  for each row execute function tci.collection_follow_claim();

-- Before a claim the debt is the notification's: paid or withdrawn there, the
-- case has nothing left to collect.
create function tci.collection_follow_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row tci.collection_cases%rowtype; v_left numeric; v_outcome constant text := case new.status::text when 'resolved_paid' then 'paid' else 'stopped' end;
begin
  select * into v_row from tci.collection_cases c
   where c.overdue_notification_id = new.id and c.claim_id is null and c.closed_at is null for update;
  if not found then return new; end if;
  if v_outcome = 'paid' then
    select v.remaining into v_left from tci.v_collection_cases v where v.id = v_row.id;
    if v_left > 0 then
      perform tci.collection_log(v_row, 'debtor_paid', tci.offer_today(), null, '{}', true, v_left);
    end if;
  end if;
  update tci.collection_cases set outcome = v_outcome, close_note = new.resolution_note, closed_by = (select auth.uid()),
         closed_at = now(), next_action = null, next_on = null where id = v_row.id;
  perform tci.collection_log(v_row, 'closed', tci.offer_today(), null, jsonb_build_object('outcome', v_outcome));
  update tci.tasks t set status = 'done', completed_at = now()
   where t.object_type = 'collection_case' and t.object_id = v_row.id and t.status = 'open';
  return new;
end $$;
create trigger overdue_close_collection after update of status on tci.overdue_notifications
  for each row when (new.status is distinct from old.status and new.status in ('resolved_paid', 'withdrawn'))
  execute function tci.collection_follow_notification();

-- ---------------------------------------------------------------------------
-- 6. The Agenda
-- ---------------------------------------------------------------------------

-- Lazy, like every reminder, all for the claims desk:
--   to open     a claim we paid on, still owed, that nobody collects;
--   step due    the planned day has come, the plan was missed, or nothing was
--               planned and nothing happened for thirty days;
--   limitation  the right to sue ends within ninety days and nobody has sued.
create function tci.refresh_collection_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_row  record;
  v_demo constant boolean := tci.demo_mode();
  v_day  constant date := tci.offer_today();
  v_live uuid[] := '{}';
  v_n    integer := 0;
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();

  for v_row in
    select k.id, k.claim_number, k.entity_id, k.currency_code, e.name, y.paid, y.last_on
      from tci.claims k join tci.legal_entities e on e.id = k.entity_id
      cross join lateral (select sum(z.amount) as paid, max(z.paid_at) as last_on from tci.claim_payments z where z.claim_id = k.id) y
     where k.is_demo = v_demo and k.status in ('approved', 'partially_approved', 'paid') and y.paid > 0
       and not exists (select 1 from tci.collection_cases c where c.claim_id = k.id)
       and k.claimed_amount > coalesce((select sum(r.gross_amount) from tci.recoveries r where r.claim_id = k.id), 0)
  loop
    v_live := v_live || v_row.id;
    perform tci.open_task('collection_to_open', 'claim', v_row.id, 'agenda.tasks.collection_to_open',
      jsonb_build_object('claim_number', v_row.claim_number, 'entity_id', v_row.entity_id, 'entity_name', v_row.name,
                         'amount', v_row.paid, 'currency', v_row.currency_code),
      'claims'::tci.user_role, null, (v_row.last_on + 7)::timestamptz, 'high', null);
    v_n := v_n + 1;
  end loop;
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.task_type = 'collection_to_open' and t.status = 'open' and t.is_demo = v_demo and t.object_id <> all (v_live);

  v_live := '{}';
  for v_row in
    select v.*, case when v.next_on <= v_day then 'next' when v.plan_missed > 0 then 'plan' else 'silent' end as why,
           case when v.next_on <= v_day then v.next_on when v.plan_missed > 0 then v.plan_next_on else v_day end as due_on
      from tci.v_collection_cases v
     where v.is_demo = v_demo and v.closed_at is null
       and (v.next_on <= v_day or v.plan_missed > 0 or (v.next_on is null and v.last_step_on < v_day - 30))
  loop
    v_live := v_live || v_row.id;
    perform tci.open_task('collection_step_due', 'collection_case', v_row.id, 'agenda.tasks.collection_step_due',
      jsonb_build_object('entity_id', v_row.entity_id), 'claims'::tci.user_role, null, v_row.due_on::timestamptz, 'high', null);
    update tci.tasks t
       set params = t.params || jsonb_build_object('case_number', v_row.case_number, 'entity_name', v_row.debtor_name, 'why', v_row.why,
                      'next_action', v_row.next_action, 'amount', case v_row.why when 'plan' then v_row.plan_missed else v_row.remaining end,
                      'currency', v_row.currency_code),
           due_at = v_row.due_on::timestamptz
     where t.task_type = 'collection_step_due' and t.object_id = v_row.id and t.status = 'open';
    v_n := v_n + 1;
  end loop;
  update tci.tasks t set status = 'done', completed_at = now()
   where t.task_type = 'collection_step_due' and t.status = 'open' and t.is_demo = v_demo and t.object_id <> all (v_live);

  v_live := '{}';
  for v_row in
    select v.id, v.case_number, v.entity_id, v.debtor_name, v.limitation_on, v.remaining, v.currency_code from tci.v_collection_cases v
     where v.is_demo = v_demo and v.closed_at is null and v.stage = 'amicable' and v.remaining > 0 and v.limitation_on <= v_day + 90
  loop
    v_live := v_live || v_row.id;
    perform tci.open_task('collection_limitation', 'collection_case', v_row.id, 'agenda.tasks.collection_limitation',
      jsonb_build_object('entity_id', v_row.entity_id), 'claims'::tci.user_role, null, v_row.limitation_on::timestamptz, 'high', null);
    update tci.tasks t
       set params = t.params || jsonb_build_object('case_number', v_row.case_number, 'entity_name', v_row.debtor_name,
                      'limitation_on', v_row.limitation_on, 'amount', v_row.remaining, 'currency', v_row.currency_code),
           due_at = v_row.limitation_on::timestamptz,
           priority = case when v_row.limitation_on <= v_day + 30 then 'urgent' else 'high' end::tci.task_priority
     where t.task_type = 'collection_limitation' and t.object_id = v_row.id and t.status = 'open';
    v_n := v_n + 1;
  end loop;
  update tci.tasks t set status = 'done', completed_at = now()
   where t.task_type = 'collection_limitation' and t.status = 'open' and t.is_demo = v_demo and t.object_id <> all (v_live);
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- 7. The portal
-- ---------------------------------------------------------------------------

create function tci.client_collections()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not tci.has_role('client') then
    raise exception 'this entry point is for portal users' using errcode = '42501';
  end if;
  return query
    select jsonb_build_object('id', v.id, 'case_number', v.case_number, 'policy_id', v.policy_id, 'claim_id', v.claim_id,
             'overdue_notification_id', v.overdue_notification_id, 'debtor_name', v.debtor_name, 'currency_code', v.currency_code,
             'stage', v.stage, 'conducted_by', v.conducted_by, 'agent_name', v.agent_name, 'opened_at', v.opened_at,
             'closed_at', v.closed_at, 'outcome', v.outcome, 'debt', v.debt, 'collected', v.collected, 'remaining', v.remaining,
             'plan', coalesce((select jsonb_agg(jsonb_build_object('due_on', y.due_on, 'amount', y.amount) order by y.sequence)
                                 from tci.collection_plan_payments y where y.plan_id = v.plan_id), '[]'::jsonb),
             'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'happened_on', s.happened_on, 'note',
                                  case when s.kind in ('opened', 'conduct', 'plan') then null else s.note end,
                                  'amount', s.amount, 'detail', s.detail) order by s.happened_on desc, s.created_at desc)
                                  from tci.collection_steps s where s.case_id = v.id and s.shared), '[]'::jsonb))
      from tci.v_collection_cases v
     where v.policyholder_id in (select tci.my_client_entities())
     order by v.closed_at nulls first, v.opened_at desc;
end $$;
comment on function tci.client_collections() is
  'Portal: collection on the policyholder''s own debts — stage, plan and the steps marked for it; never costs, the next step or staff notes (0142).';

-- ---------------------------------------------------------------------------
-- 8. Accounting, the Agenda hook, the demo world, access
-- ---------------------------------------------------------------------------

do $$
declare
  v_def text; t text; f regprocedure;
  v_a constant text := '(''recovery-costs'', ''recovery_costs'', ''paid'', null::uuid, y.recovery_costs)';
  v_b constant text := '    union all
    select ''commission:'' || y.payment_id';
  v_r constant text := 'v_opened := v_opened + tci.refresh_early_warning_tasks();';
  v_tables constant text[] := array['collection_cases', 'collection_steps', 'collection_costs', 'collection_plans', 'collection_plan_payments'];
begin
  v_def := replace(pg_get_functiondef('tci.accounting_movements(date, date)'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 or position(v_b in v_def) = 0 then raise exception '0142: accounting_movements has another text'; end if;
  v_def := replace(v_def, v_a, '(''recovery-costs'', ''recovery_costs'', ''paid'', null::uuid, y.recovery_costs - y.costs_recorded)');
  execute replace(v_def, v_b, '    union all
    select ''collection-cost:'' || y.id, ''recovery_costs'', ''paid'', y.paid_on, y.reference, null::uuid, p.policy_number,
           k.claim_number, y.currency_code, case when y.reverses_id is null then y.amount else -y.amount end, y.note
      from tci.collection_costs y join tci.collection_cases c on c.id = y.case_id join tci.policies p on p.id = c.policy_id
      left join tci.claims k on k.id = c.claim_id
     where y.is_demo = tci.demo_mode()
' || v_b);

  v_def := replace(pg_get_functiondef('tci.refresh_agenda()'::regprocedure), chr(13), '');
  if position(v_r in v_def) = 0 then raise exception '0142: refresh_agenda has another text'; end if;
  execute replace(v_def, v_r, v_r || chr(10) || '  v_opened := v_opened + tci.refresh_collection_tasks();');

  v_def := replace(pg_get_functiondef('tci.demo_object_table(text)'::regprocedure), chr(13), '');
  if position('when ''claim'' then ''claims''' in v_def) = 0 then raise exception '0142: demo_object_table has another text'; end if;
  execute replace(v_def, 'when ''claim'' then ''claims''', 'when ''claim'' then ''claims'' when ''collection_case'' then ''collection_cases''');

  foreach t in array v_tables loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format('create policy "%s: staff read" on tci.%I for select to authenticated using (tci.is_staff())', t, t);
    execute format('create policy "%s: demo world" on tci.%I as restrictive for all to authenticated
                    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))', t, t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I for each row execute function tci.demo_guard()', t);
    if t <> 'collection_cases' then
      execute format('create trigger rows_final before update on tci.%I for each row execute function tci.guard_collection_rows()', t);
    end if;
  end loop;
  revoke all on tci.v_collection_cases from public, anon, authenticated;
  grant select on tci.v_collection_cases to authenticated, service_role;
  revoke all on sequence tci.collection_case_seq from public, anon, authenticated;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''broker_payments'',%' then raise exception '0142: demo_world_tables has another text'; end if;
  execute replace(v_def, '''broker_payments'',', '''broker_payments'', ''collection_cases'', ''collection_steps'', ''collection_costs'', ''collection_plans'', ''collection_plan_payments'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(distinct tbl) from tci.demo_links where tbl = any (v_tables)) <> 5 then
    raise exception '0142: the demo guard does not know the new tables';
  end if;

  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'tci'::regnamespace
            and p.proname in ('guard_collection_rows', 'book_recovery_costs', 'collection_for_write', 'collection_log', 'collection_check_conduct',
              'open_collection', 'record_collection_step', 'set_collection_conduct', 'set_collection_limitation', 'agree_collection_plan',
              'end_collection_plan', 'record_collection_cost', 'reverse_collection_cost', 'close_collection', 'reopen_collection',
              'collection_follow_claim', 'collection_follow_notification', 'refresh_collection_tasks', 'client_collections') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
    if f::text ~ 'open_collection|record_collection|set_collection|agree_|end_collection|reverse_|close_collection|client_collections' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
  if has_function_privilege('authenticated', 'tci.refresh_collection_tasks()', 'execute')
     or has_function_privilege('anon', 'tci.client_collections()', 'execute')
     or has_table_privilege('authenticated', 'tci.collection_cases', 'insert, update')
     or not has_function_privilege('authenticated', 'tci.reopen_collection(uuid, text)', 'execute') then
    raise exception '0142: the grants are not what they must be';
  end if;
end $$;
