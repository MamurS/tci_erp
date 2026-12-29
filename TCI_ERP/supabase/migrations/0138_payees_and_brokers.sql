-- 0138_payees_and_brokers.sql
--
-- What: two outside parties of a policy. The BENEFICIARY — the bank that
--       finances the policyholder and is to receive claim payments, for the
--       whole policy or for named buyers. The BROKER — who brought the
--       business, and the commission earned on the premium actually received.
-- Why:  banks lend against insured receivables only when the money of a claim
--       comes to them, and a payment to the wrong party is paid twice. The
--       system knew only the policyholder. A broker's commission was counted
--       outside it.
--
-- Rules:
--   * a claim payment goes to the beneficiary of its buyer on the day it is
--     paid: named for that buyer first, else for the whole policy, else the
--     policyholder. Paying the policyholder past a beneficiary needs a reason;
--     nobody else can be paid.
--   * a beneficiary is ended with a reason (the bank's release), never edited,
--     and stays through the run-off of a policy that has ended.
--   * commission = the premium received (less what was returned) × the
--     broker's percentage on the day of the payment. A returned premium takes
--     its commission back. A broker is never paid more than the balance.
--   * both go on to a renewal; a submission's broker goes on to its policy.
--   * a bank or a broker under sanctions, or with a match nobody has reviewed,
--     is not named and not paid.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table tci.policy_payees (
  id           uuid primary key default gen_random_uuid(),
  policy_id    uuid not null references tci.policies (id),
  entity_id    uuid not null references tci.legal_entities (id),
  all_buyers   boolean not null,
  reference    text not null check (length(btrim(reference)) between 1 and 200),
  signed_on    date,
  valid_from   date not null,
  note         text check (length(note) <= 500),
  carried_from uuid references tci.policy_payees (id),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  ended_on     date,
  end_reason   text check (length(end_reason) <= 500),
  ended_by     uuid,
  ended_at     timestamptz,
  is_demo      boolean not null default tci.demo_mode(),
  check ((ended_on is null) = (ended_at is null)),
  check (ended_on is null or ended_on >= valid_from - 1)
);
comment on table tci.policy_payees is
  'Who receives claim payments instead of the policyholder, usually its bank (0138). ended_on is the last day it holds.';
create index policy_payees_policy_ix on tci.policy_payees (policy_id);
create index policy_payees_entity_ix on tci.policy_payees (entity_id);

create table tci.policy_payee_buyers (
  payee_id  uuid not null references tci.policy_payees (id),
  entity_id uuid not null references tci.legal_entities (id),
  is_demo   boolean not null default tci.demo_mode(),
  primary key (payee_id, entity_id)
);
create index policy_payee_buyers_entity_ix on tci.policy_payee_buyers (entity_id);

create table tci.policy_brokers (
  id                   uuid primary key default gen_random_uuid(),
  policy_id            uuid references tci.policies (id),
  insurance_request_id uuid references tci.insurance_requests (id),
  entity_id            uuid not null references tci.legal_entities (id),
  commission_pct       numeric(6,3) not null check (commission_pct between 0 and 50),
  agreement            text check (length(agreement) <= 200),
  valid_from           date,
  ended_on             date,
  replaced_at          timestamptz,
  end_reason           text check (length(end_reason) <= 500),
  ended_by             uuid,
  carried_from         uuid references tci.policy_brokers (id),
  created_by           uuid,
  created_at           timestamptz not null default now(),
  is_demo              boolean not null default tci.demo_mode(),
  check (policy_id is not null or insurance_request_id is not null),
  check (ended_on is null or valid_from is null or ended_on >= valid_from)
);
comment on table tci.policy_brokers is
  'The broker of a submission or a policy and its commission (0138). valid_from null = from the start; replaced_at = put right before any premium came, never earned.';
create unique index policy_brokers_live_policy_uq on tci.policy_brokers (policy_id)
  where policy_id is not null and ended_on is null and replaced_at is null;
create unique index policy_brokers_live_request_uq on tci.policy_brokers (insurance_request_id)
  where policy_id is null and ended_on is null and replaced_at is null;
create index policy_brokers_entity_ix on tci.policy_brokers (entity_id);

create table tci.broker_payments (
  id            uuid primary key default gen_random_uuid(),
  entity_id     uuid not null references tci.legal_entities (id),
  currency_code char(3) not null references tci.currencies (code),
  amount        numeric(18,2) not null check (amount > 0),
  paid_on       date not null,
  reference     text not null check (length(btrim(reference)) between 1 and 200),
  note          text check (length(note) <= 500),
  reverses_id   uuid unique references tci.broker_payments (id),
  recorded_by   uuid,
  recorded_at   timestamptz not null default clock_timestamp(),
  is_demo       boolean not null default tci.demo_mode()
);
comment on table tci.broker_payments is 'Commission paid to brokers (0138). Never changed: a mistake is reversed.';
create index broker_payments_entity_ix on tci.broker_payments (entity_id, currency_code);

-- NULL = the policyholder, as every payment before 0138.
alter table tci.claim_payments
  add column payee_entity_id uuid references tci.legal_entities (id),
  add column payee_reason text check (length(payee_reason) <= 500);
comment on column tci.claim_payments.payee_entity_id is 'Who the money went to; NULL = the policyholder (0138).';
comment on column tci.claim_payments.payee_reason is 'Why the policyholder was paid although a beneficiary is named (0138).';

-- ---------------------------------------------------------------------------
-- 2. What never changes
-- ---------------------------------------------------------------------------

create function tci.guard_party_rows()
returns trigger language plpgsql set search_path = '' as $$
declare v_free text[];
begin
  v_free := case tg_table_name
    when 'policy_payees'  then array['ended_on', 'end_reason', 'ended_by', 'ended_at']
    when 'policy_brokers' then array['ended_on', 'replaced_at', 'end_reason', 'ended_by', 'policy_id']
    else array[]::text[] end;
  if (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free) or cardinality(v_free) = 0 then
    raise exception 'party_rows_final: this record is ended or reversed, never edited' using errcode = '42501';
  end if;
  if (to_jsonb(old) ->> 'ended_on') is not null or (to_jsonb(old) ->> 'replaced_at') is not null then
    raise exception 'party_rows_final: this record has already ended' using errcode = '42501';
  end if;
  return new;
end $$;

-- Internal: a bank or broker we may deal with at all.
create function tci.require_party(p_entity uuid, p_demo boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from tci.legal_entities e where e.id = p_entity and e.is_demo = p_demo) then
    raise exception 'party_not_found: choose a company of the registry' using errcode = 'P0002';
  end if;
  if tci.cover_block_internal(p_entity) is not null then
    raise exception 'party_sanctioned: this company is under sanctions' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.sanctions_matches m where m.entity_id = p_entity and m.status = 'pending') then
    raise exception 'party_screening_pending: a possible sanctions match on this company is not reviewed yet' using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Beneficiaries
-- ---------------------------------------------------------------------------

-- Internal: who is to be paid for a buyer on a day; no row = the policyholder.
create function tci.policy_payee_on(p_policy uuid, p_buyer uuid, p_day date)
returns setof tci.policy_payees language sql stable security definer set search_path = '' as $$
  select y.* from tci.policy_payees y
   where y.policy_id = p_policy and y.valid_from <= p_day and (y.ended_on is null or y.ended_on >= p_day)
     and (y.all_buyers or exists (select 1 from tci.policy_payee_buyers b where b.payee_id = y.id and b.entity_id = p_buyer))
   order by y.all_buyers, y.valid_from desc, y.created_at desc
   limit 1
$$;

create function tci.add_policy_payee(p_policy_id uuid, p_entity_id uuid, p_buyers uuid[], p_reference text,
                                     p_valid_from date, p_signed_on date default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_policy tci.policies%rowtype;
  v_all    constant boolean := coalesce(cardinality(p_buyers), 0) = 0;
  v_id     uuid;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_policy from tci.policies p where p.id = p_policy_id and p.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
  if v_policy.status = 'annulled' then
    raise exception 'payee_policy: an annulled policy pays no claims' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reference), '') = '' or p_valid_from is null then
    raise exception 'payee_reference: name the agreement and the day it holds from' using errcode = 'P0001';
  end if;
  if p_entity_id = v_policy.entity_id or p_entity_id = any (coalesce(p_buyers, '{}')) then
    raise exception 'payee_self: the beneficiary is a third party, not the policyholder or the buyer' using errcode = 'P0001';
  end if;
  perform tci.require_party(p_entity_id, v_policy.is_demo);
  if exists (select 1 from unnest(p_buyers) b(id)
              where not exists (select 1 from tci.legal_entities e
                                 where e.id = b.id and e.is_demo = v_policy.is_demo and e.id <> v_policy.entity_id)) then
    raise exception 'party_not_found: choose a company of the registry' using errcode = 'P0002';
  end if;
  if exists (select 1 from tci.policy_payees y
              where y.policy_id = p_policy_id and y.all_buyers = v_all and (y.ended_on is null or y.ended_on >= p_valid_from)
                and (v_all or exists (select 1 from tci.policy_payee_buyers b where b.payee_id = y.id and b.entity_id = any (p_buyers)))) then
    raise exception 'payee_overlap: another beneficiary already holds for these buyers on that day' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  insert into tci.policy_payees (policy_id, entity_id, all_buyers, reference, signed_on, valid_from, note, created_by, is_demo)
  values (p_policy_id, p_entity_id, v_all, btrim(p_reference), p_signed_on, p_valid_from,
          nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()), v_policy.is_demo)
  returning id into v_id;
  insert into tci.policy_payee_buyers (payee_id, entity_id, is_demo)
  select distinct v_id, b.id, v_policy.is_demo from unnest(p_buyers) b(id);
  perform tci.emit_workflow_event('policy.payee_added', 'policy', p_policy_id,
    jsonb_build_object('payee_id', v_id, 'entity_id', p_entity_id), 'claims'::tci.user_role);
  return v_id;
end $$;
comment on function tci.add_policy_payee(uuid, uuid, uuid[], text, date, date, text) is
  'Commercial underwriting names the beneficiary of claim payments; no buyers = the whole policy (0138).';

create function tci.end_policy_payee(p_payee_id uuid, p_ended_on date, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row tci.policy_payees%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_row from tci.policy_payees y where y.id = p_payee_id and y.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'beneficiary not found' using errcode = 'P0002'; end if;
  if v_row.ended_on is not null then
    raise exception 'payee_ended: this beneficiary has already ended' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'payee_end_reason: say on what ground the bank releases its right' using errcode = 'P0001';
  end if;
  if p_ended_on is null or p_ended_on < v_row.valid_from - 1 then
    raise exception 'payee_end_day: the last day is not before it began' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.policy_payees
     set ended_on = p_ended_on, end_reason = btrim(p_reason), ended_by = (select auth.uid()), ended_at = now()
   where id = p_payee_id;
  perform tci.emit_workflow_event('policy.payee_ended', 'policy', v_row.policy_id,
    jsonb_build_object('payee_id', p_payee_id, 'entity_id', v_row.entity_id, 'ended_on', p_ended_on), 'claims'::tci.user_role);
end $$;
comment on function tci.end_policy_payee(uuid, date, text) is
  'Commercial underwriting ends a beneficiary; p_ended_on is the last day it holds (0138).';

-- ---------------------------------------------------------------------------
-- 4. The claim payment names who received it
-- ---------------------------------------------------------------------------

create function tci.set_claim_payee()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_claim  tci.claims%rowtype;
  v_holder uuid;
  v_due    uuid;
  v_want   jsonb := nullif(current_setting('tci.claim_payee', true), '')::jsonb;
begin
  select * into v_claim from tci.claims where id = new.claim_id;
  select p.entity_id into v_holder from tci.policies p where p.id = v_claim.policy_id;
  select y.entity_id into v_due from tci.policy_payee_on(v_claim.policy_id, v_claim.entity_id, new.paid_at) y;
  new.payee_entity_id := coalesce((v_want ->> 'entity')::uuid, v_due, v_holder);
  new.payee_reason := null;
  if new.payee_entity_id <> v_holder and new.payee_entity_id is distinct from v_due then
    raise exception 'claim_payee_unknown: only the policyholder or its beneficiary can be paid' using errcode = 'P0001';
  end if;
  if v_due is not null and new.payee_entity_id <> v_due then
    new.payee_reason := nullif(btrim(coalesce(v_want ->> 'reason', '')), '');
    if new.payee_reason is null then
      raise exception 'claim_payee_reason: a beneficiary is named; say why the policyholder is paid' using errcode = 'P0001';
    end if;
  end if;
  if new.payee_entity_id <> v_holder then
    perform tci.require_party(new.payee_entity_id, new.is_demo);
  end if;
  return new;
end $$;
create trigger claim_payments_payee before insert on tci.claim_payments
  for each row execute function tci.set_claim_payee();

create function tci.pay_claim(p_claim_id uuid, p_amount numeric, p_paid_at date, p_reference text,
                              p_payee_id uuid default null, p_payee_reason text default null)
returns tci.claim_payments language plpgsql security definer set search_path = '' as $$
declare v_row tci.claim_payments;
begin
  perform tci.require_role('claims');
  perform set_config('tci.claim_payee', jsonb_build_object('entity', p_payee_id, 'reason', p_payee_reason)::text, true);
  v_row := tci.record_claim_payment(p_claim_id, p_amount, p_paid_at, p_reference);
  perform set_config('tci.claim_payee', '', true);
  return v_row;
end $$;
comment on function tci.pay_claim(uuid, numeric, date, text, uuid, text) is
  'Claims: a payment and who received it; no payee = whoever is due it on that day (0138).';

create function tci.claim_payee(p_claim_id uuid, p_day date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform tci.require_staff();
  select jsonb_build_object('holder_id', h.id, 'holder_name', h.name, 'payee_id', b.id, 'payee_name', b.name,
                            'reference', y.reference, 'all_buyers', y.all_buyers,
                            'blocked', b.id is not null and (tci.cover_block_internal(b.id) is not null
                               or exists (select 1 from tci.sanctions_matches m where m.entity_id = b.id and m.status = 'pending')))
    into v
    from tci.claims c join tci.policies p on p.id = c.policy_id join tci.legal_entities h on h.id = p.entity_id
    left join lateral tci.policy_payee_on(c.policy_id, c.entity_id, coalesce(p_day, current_date)) y on true
    left join tci.legal_entities b on b.id = y.entity_id
   where c.id = p_claim_id and c.is_demo = tci.demo_mode();
  if v is null then raise exception 'claim not found' using errcode = 'P0002'; end if;
  return v;
end $$;
comment on function tci.claim_payee(uuid, date) is 'Staff: who a claim payment is due to on a day (0138).';

-- ---------------------------------------------------------------------------
-- 5. Brokers
-- ---------------------------------------------------------------------------

create function tci.set_broker(p_policy_id uuid, p_request_id uuid, p_entity_id uuid, p_commission_pct numeric,
                               p_agreement text default null, p_from date default null, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_holder uuid;
  v_status text;
  v_demo   boolean;
  v_old    tci.policy_brokers%rowtype;
  v_id     uuid;
begin
  if num_nonnulls(p_policy_id, p_request_id) <> 1 then
    raise exception 'broker_target: a broker is named on a submission or on a policy' using errcode = 'P0001';
  end if;
  if p_policy_id is not null then
    perform tci.require_role('commercial_underwriter');
    select p.entity_id, p.status::text, p.is_demo into v_holder, v_status, v_demo
      from tci.policies p where p.id = p_policy_id and p.is_demo = tci.demo_mode() for update;
    if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
    if v_status = 'annulled' then
      raise exception 'broker_closed: this file is closed' using errcode = 'P0001';
    end if;
    select * into v_old from tci.policy_brokers b
     where b.policy_id = p_policy_id and b.ended_on is null and b.replaced_at is null;
  else
    perform tci.require_role('sales', 'commercial_underwriter');
    select r.entity_id, r.status::text, r.is_demo into v_holder, v_status, v_demo
      from tci.insurance_requests r where r.id = p_request_id and r.is_demo = tci.demo_mode() for update;
    if not found then raise exception 'submission not found' using errcode = 'P0002'; end if;
    if v_status in ('declined', 'withdrawn', 'bound') then
      raise exception 'broker_closed: this file is closed' using errcode = 'P0001';
    end if;
    select * into v_old from tci.policy_brokers b
     where b.insurance_request_id = p_request_id and b.policy_id is null and b.ended_on is null and b.replaced_at is null;
  end if;
  if p_entity_id is null and v_old.id is null then
    raise exception 'broker_none: there is no broker to remove' using errcode = 'P0001';
  end if;
  if p_entity_id is not null then
    if p_entity_id = v_holder then
      raise exception 'broker_self: the policyholder cannot be its own broker' using errcode = 'P0001';
    end if;
    if p_commission_pct is null or p_commission_pct not between 0 and 50 then
      raise exception 'broker_commission: a commission is between 0 and 50 per cent' using errcode = 'P0001';
    end if;
    perform tci.require_party(p_entity_id, v_demo);
  end if;
  perform tci.begin_trusted_call();
  if v_old.id is not null then
    if p_from is not null then
      if p_from <= coalesce(v_old.valid_from, '-infinity') then
        raise exception 'broker_from: the change starts after the previous broker began' using errcode = 'P0001';
      end if;
      update tci.policy_brokers
         set ended_on = p_from - 1, end_reason = nullif(btrim(coalesce(p_reason, '')), ''), ended_by = (select auth.uid())
       where id = v_old.id;
    elsif p_policy_id is not null and exists (select 1 from tci.premium_payments y where y.policy_id = p_policy_id) then
      -- premium has come in: commission was earned, so the change has a day
      raise exception 'broker_from_required: premium was already received; name the day the change starts' using errcode = 'P0001';
    else
      update tci.policy_brokers
         set replaced_at = now(), end_reason = nullif(btrim(coalesce(p_reason, '')), ''), ended_by = (select auth.uid())
       where id = v_old.id;
    end if;
  end if;
  if p_entity_id is not null then
    insert into tci.policy_brokers (policy_id, insurance_request_id, entity_id, commission_pct, agreement, valid_from, created_by, is_demo)
    values (p_policy_id, p_request_id, p_entity_id, p_commission_pct, nullif(btrim(coalesce(p_agreement, '')), ''),
            p_from, (select auth.uid()), v_demo)
    returning id into v_id;
  end if;
  perform tci.emit_workflow_event('broker.changed', case when p_policy_id is not null then 'policy' else 'insurance_request' end,
    coalesce(p_policy_id, p_request_id),
    jsonb_build_object('entity_id', p_entity_id, 'commission_pct', p_commission_pct, 'from', p_from, 'previous', v_old.entity_id), null);
  return v_id;
end $$;
comment on function tci.set_broker(uuid, uuid, uuid, numeric, text, date, text) is
  'Name, change (another company or percentage) or remove (no company) the broker of a policy or a submission (0138).';

-- Premium received, signed, with the broker of that day. A reversal answers
-- for the payment it undoes, so it takes back exactly that commission.
create view tci.v_broker_commissions with (security_invoker = true) as
  select y.id as payment_id, b.id as appointment_id, b.entity_id as broker_id, p.id as policy_id, p.policy_number,
         p.entity_id as policyholder_id, y.payment_date, y.currency_code, s.premium, b.commission_pct,
         round(s.premium * b.commission_pct / 100, 2) as commission, y.is_demo
    from tci.premium_payments y
    join tci.policies p on p.id = y.policy_id
    left join tci.premium_payments o on o.id = y.reverses_id
    cross join lateral (select case
             when y.kind = 'payment' then y.amount
             when y.kind = 'refund' then -y.amount
             when o.kind = 'refund' then y.amount
             else -y.amount end as premium) s
    join tci.policy_brokers b on b.policy_id = y.policy_id and b.replaced_at is null
     and (b.valid_from is null or b.valid_from <= coalesce(o.payment_date, y.payment_date))
     and (b.ended_on is null or b.ended_on >= coalesce(o.payment_date, y.payment_date));
comment on view tci.v_broker_commissions is 'Commission per premium payment, a returned premium negative (0138).';

create view tci.v_broker_accounts with (security_invoker = true) as
  with moves as (
    select c.broker_id, c.currency_code, c.premium, c.commission, 0::numeric as paid from tci.v_broker_commissions c
    union all
    select y.entity_id, y.currency_code, 0, 0, case when y.reverses_id is null then y.amount else -y.amount end from tci.broker_payments y
    union all
    select b.entity_id, p.currency_code, 0, 0, 0
      from tci.policy_brokers b join tci.policies p on p.id = b.policy_id where b.replaced_at is null
  )
  select m.broker_id, e.name as broker_name, e.registration_number, m.currency_code, sum(m.premium) as premium,
         sum(m.commission) as commission, sum(m.paid) as paid, sum(m.commission) - sum(m.paid) as balance,
         (select count(distinct b.policy_id) from tci.policy_brokers b join tci.policies p on p.id = b.policy_id
           where b.entity_id = m.broker_id and p.currency_code = m.currency_code and b.replaced_at is null) as policies,
         tci.latest_uzs_rate(m.currency_code) as rate_uzs
    from moves m join tci.legal_entities e on e.id = m.broker_id
   group by m.broker_id, e.name, e.registration_number, m.currency_code;
comment on view tci.v_broker_accounts is 'Per broker and currency: commission earned, paid and what is open; below zero the broker owes us (0138).';

create function tci.record_broker_payment(p_broker_id uuid, p_currency text, p_amount numeric, p_paid_on date,
                                          p_reference text, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_open numeric; v_id uuid;
begin
  perform tci.require_role('commercial_underwriter');
  perform pg_advisory_xact_lock(hashtextextended('tci.broker:' || p_broker_id::text, 0));
  select a.balance into v_open from tci.v_broker_accounts a
   where a.broker_id = p_broker_id and a.currency_code = p_currency
     and exists (select 1 from tci.legal_entities e where e.id = p_broker_id and e.is_demo = tci.demo_mode());
  if not found then raise exception 'broker not found' using errcode = 'P0002'; end if;
  perform tci.require_party(p_broker_id, tci.demo_mode());
  if coalesce(p_amount, 0) <= 0 or p_paid_on is null or p_paid_on > tci.offer_today() or coalesce(btrim(p_reference), '') = '' then
    raise exception 'broker_payment: an amount, a day not in the future and the payment document are needed' using errcode = 'P0001';
  end if;
  if p_amount > v_open then
    raise exception 'broker_over_balance: % % is open', greatest(v_open, 0), p_currency using errcode = 'P0001';
  end if;
  insert into tci.broker_payments (entity_id, currency_code, amount, paid_on, reference, note, recorded_by, is_demo)
  values (p_broker_id, p_currency, p_amount, p_paid_on, btrim(p_reference), nullif(btrim(coalesce(p_note, '')), ''),
          (select auth.uid()), tci.demo_mode())
  returning id into v_id;
  return v_id;
end $$;
comment on function tci.record_broker_payment(uuid, text, numeric, date, text, text) is
  'Commercial underwriting: commission paid, never above the balance (0138).';

create function tci.reverse_broker_payment(p_payment_id uuid, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_row tci.broker_payments%rowtype; v_id uuid;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_row from tci.broker_payments y where y.id = p_payment_id and y.is_demo = tci.demo_mode() for update;
  if not found then raise exception 'payment not found' using errcode = 'P0002'; end if;
  if v_row.reverses_id is not null or exists (select 1 from tci.broker_payments y where y.reverses_id = p_payment_id) then
    raise exception 'broker_reversed: this payment was already reversed' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'broker_reverse_reason: say why the payment is reversed' using errcode = 'P0001';
  end if;
  insert into tci.broker_payments (entity_id, currency_code, amount, paid_on, reference, note, reverses_id, recorded_by, is_demo)
  values (v_row.entity_id, v_row.currency_code, v_row.amount, tci.offer_today(), v_row.reference, btrim(p_note),
          v_row.id, (select auth.uid()), v_row.is_demo)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 6. On to the policy, on to the renewal
-- ---------------------------------------------------------------------------

create function tci.carry_broker_on_bind()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tci.begin_trusted_call();
  update tci.policy_brokers b set policy_id = new.bound_policy_id
   where b.insurance_request_id = new.id and b.policy_id is null and b.ended_on is null and b.replaced_at is null;
  return new;
end $$;
create trigger insurance_requests_carry_broker after update of bound_policy_id on tci.insurance_requests
  for each row when (old.bound_policy_id is null and new.bound_policy_id is not null)
  execute function tci.carry_broker_on_bind();

create function tci.carry_parties_to_renewal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_y tci.policy_payees%rowtype; v_id uuid;
begin
  perform tci.begin_trusted_call();
  insert into tci.policy_brokers (policy_id, entity_id, commission_pct, agreement, carried_from, created_by, is_demo)
  select new.id, b.entity_id, b.commission_pct, b.agreement, b.id, (select auth.uid()), new.is_demo
    from tci.policy_brokers b
   where b.policy_id = new.renewed_from_id and b.ended_on is null and b.replaced_at is null;
  for v_y in select * from tci.policy_payees y where y.policy_id = new.renewed_from_id and y.ended_on is null loop
    insert into tci.policy_payees (policy_id, entity_id, all_buyers, reference, signed_on, valid_from, note, carried_from, created_by, is_demo)
    values (new.id, v_y.entity_id, v_y.all_buyers, v_y.reference, v_y.signed_on, new.inception_date, v_y.note, v_y.id, (select auth.uid()), new.is_demo)
    returning id into v_id;
    insert into tci.policy_payee_buyers (payee_id, entity_id, is_demo)
    select v_id, b.entity_id, new.is_demo from tci.policy_payee_buyers b where b.payee_id = v_y.id;
  end loop;
  return new;
end $$;
create trigger policies_carry_parties after insert on tci.policies
  for each row when (new.renewed_from_id is not null) execute function tci.carry_parties_to_renewal();

-- ---------------------------------------------------------------------------
-- 7. Who reads it: the registry, the portal, accounting
-- ---------------------------------------------------------------------------

do $$
declare v_def text := pg_get_viewdef('tci.v_entity_roles'::regclass, true);
begin
  if v_def !~ 'false AS is_prospect\s+FROM tci\.legal_entities e;\s*$' then
    raise exception '0138: v_entity_roles has another text';
  end if;
  execute 'create or replace view tci.v_entity_roles with (security_invoker = true) as ' || regexp_replace(v_def,
    'false AS is_prospect\s+FROM tci\.legal_entities e;\s*$',
    'false AS is_prospect,
     exists (select 1 from tci.policy_brokers b where b.entity_id = e.id and b.replaced_at is null) as is_broker,
     exists (select 1 from tci.policy_payees y where y.entity_id = e.id) as is_beneficiary
     from tci.legal_entities e');

  v_def := pg_get_viewdef('tci.v_client_claim_payments'::regclass, true);
  if v_def !~ 'pay\.reference\s+FROM tci\.claim_payments pay' then
    raise exception '0138: v_client_claim_payments has another text';
  end if;
  execute 'create or replace view tci.v_client_claim_payments as ' || regexp_replace(v_def,
    'pay\.reference\s+FROM tci\.claim_payments pay',
    'pay.reference,
     (select x.name from tci.legal_entities x where x.id = pay.payee_entity_id and x.id <> p.entity_id) as payee_name
     from tci.claim_payments pay');

  v_def := replace(pg_get_functiondef('tci.accounting_movements(date, date)'::regprocedure), chr(13), '');
  if position('select ''claim:'' || y.id, ''claim_payment'', ''paid'', y.paid_at, y.reference, p.entity_id,' in v_def) = 0
     or position('    union all
    select ''reinsurance:'' || y.id' in v_def) = 0 then
    raise exception '0138: accounting_movements has another text';
  end if;
  v_def := replace(v_def, 'select ''claim:'' || y.id, ''claim_payment'', ''paid'', y.paid_at, y.reference, p.entity_id,',
                          'select ''claim:'' || y.id, ''claim_payment'', ''paid'', y.paid_at, y.reference, coalesce(y.payee_entity_id, p.entity_id),');
  execute replace(v_def, '    union all
    select ''reinsurance:'' || y.id', '    union all
    select ''commission:'' || y.payment_id, ''broker_commission'', ''accrued'', y.payment_date, null, y.broker_id,
           y.policy_number, null, y.currency_code, y.commission, null
      from tci.v_broker_commissions y
     where y.is_demo = tci.demo_mode() and y.commission <> 0
    union all
    select ''broker:'' || y.id, ''broker_payment'', ''paid'', y.paid_on, y.reference, y.entity_id, null, null,
           y.currency_code, case when y.reverses_id is null then y.amount else -y.amount end, y.note
      from tci.broker_payments y where y.is_demo = tci.demo_mode()
    union all
    select ''reinsurance:'' || y.id');
end $$;

create function tci.client_policy_parties()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not tci.has_role('client') then
    raise exception 'this entry point is for portal users' using errcode = '42501';
  end if;
  return query
    select jsonb_build_object('policy_id', p.id, 'kind', 'payee', 'name', e.name, 'all_buyers', y.all_buyers,
             'buyers', coalesce((select jsonb_agg(x.name order by x.name) from tci.policy_payee_buyers b
                                   join tci.legal_entities x on x.id = b.entity_id where b.payee_id = y.id), '[]'::jsonb),
             'reference', y.reference, 'valid_from', y.valid_from)
      from tci.policy_payees y join tci.policies p on p.id = y.policy_id join tci.legal_entities e on e.id = y.entity_id
     where p.entity_id in (select tci.my_client_entities()) and p.status <> 'draft'
       and (y.ended_on is null or y.ended_on >= tci.offer_today())
    union all
    select jsonb_build_object('policy_id', p.id, 'kind', 'broker', 'name', e.name, 'all_buyers', true, 'buyers', '[]'::jsonb)
      from tci.policy_brokers b join tci.policies p on p.id = b.policy_id join tci.legal_entities e on e.id = b.entity_id
     where p.entity_id in (select tci.my_client_entities()) and p.status <> 'draft'
       and b.replaced_at is null and coalesce(b.valid_from, '-infinity') <= tci.offer_today()
       and (b.ended_on is null or b.ended_on >= tci.offer_today());
end $$;
comment on function tci.client_policy_parties() is
  'Portal: the beneficiaries and the broker of the policyholder''s own policies, never the commission (0138).';

-- ---------------------------------------------------------------------------
-- 8. Access, the demo world, grants
-- ---------------------------------------------------------------------------

do $$
declare t text; f regprocedure; v_def text;
begin
  foreach t in array array['policy_payees', 'policy_payee_buyers', 'policy_brokers', 'broker_payments'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format('create policy "%s: staff read" on tci.%I for select to authenticated using (tci.is_staff())', t, t);
    execute format('create policy "%s: demo world" on tci.%I as restrictive for all to authenticated
                    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))', t, t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I for each row execute function tci.demo_guard()', t);
    execute format('create trigger rows_final before update on tci.%I for each row execute function tci.guard_party_rows()', t);
  end loop;
  foreach t in array array['v_broker_commissions', 'v_broker_accounts'] loop
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''debt_report_lines'',%' then
    raise exception '0138: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''debt_report_lines'',',
    '''debt_report_lines'', ''policy_payees'', ''policy_payee_buyers'', ''policy_brokers'', ''broker_payments'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(distinct tbl) from tci.demo_links
       where tbl in ('policy_payees', 'policy_payee_buyers', 'policy_brokers', 'broker_payments')) <> 4 then
    raise exception '0138: the demo guard does not know the new tables';
  end if;

  foreach f in array array[
    'tci.guard_party_rows()', 'tci.require_party(uuid, boolean)', 'tci.policy_payee_on(uuid, uuid, date)',
    'tci.add_policy_payee(uuid, uuid, uuid[], text, date, date, text)', 'tci.end_policy_payee(uuid, date, text)',
    'tci.set_claim_payee()', 'tci.pay_claim(uuid, numeric, date, text, uuid, text)', 'tci.claim_payee(uuid, date)',
    'tci.set_broker(uuid, uuid, uuid, numeric, text, date, text)', 'tci.record_broker_payment(uuid, text, numeric, date, text, text)',
    'tci.reverse_broker_payment(uuid, text)', 'tci.carry_broker_on_bind()', 'tci.carry_parties_to_renewal()',
    'tci.client_policy_parties()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  grant execute on function tci.add_policy_payee(uuid, uuid, uuid[], text, date, date, text), tci.end_policy_payee(uuid, date, text),
    tci.pay_claim(uuid, numeric, date, text, uuid, text), tci.claim_payee(uuid, date),
    tci.set_broker(uuid, uuid, uuid, numeric, text, date, text), tci.record_broker_payment(uuid, text, numeric, date, text, text),
    tci.reverse_broker_payment(uuid, text), tci.client_policy_parties() to authenticated;

  if has_function_privilege('authenticated', 'tci.policy_payee_on(uuid, uuid, date)', 'execute')
     or has_function_privilege('anon', 'tci.pay_claim(uuid, numeric, date, text, uuid, text)', 'execute')
     or has_table_privilege('authenticated', 'tci.policy_payees', 'insert')
     or has_table_privilege('authenticated', 'tci.broker_payments', 'insert') then
    raise exception '0138: something is open that must not be';
  end if;
end $$;
