-- 0113_reinsurance_accounts.sql
--
-- What: settling with the reinsurers. A technical account per treaty and
--       period (premium, commission, claims paid, recoveries, other items, the
--       balance split between the reinsurers), the bordereaux frozen with it,
--       the payments made and received, and three reminders: an account to
--       prepare, a balance to settle, a treaty about to end.
-- Why:  0109 says what the reinsurers owe and earn, but nothing said when it
--       was reported to them and whether it was paid.
--
-- Rules:
--   * an account is CUMULATIVE: it takes the treaty's position on its last day
--     and subtracts what earlier accounts already reported, line by line in the
--     line's own currency. A correction of an old period therefore lands in the
--     next account by itself, and nothing is reported twice.
--   * only money that moved is accounted: premium written, claims PAID and
--     recoveries RECEIVED. An approved indemnity not yet paid is shown in the
--     loss bordereau and not in the balance.
--   * an issued account never changes. The latest one of a treaty may be
--     cancelled with a reason while nothing was paid on it.
--   * the balance is premium + recoveries + other items - commission - claims:
--     above zero we owe the reinsurers, below zero they owe us.
--   * payments are rows that are reversed, never edited; none exceeds what the
--     reinsurer's part of the account still leaves open.
--
-- Agenda (0112's types):
--   reinsurance_account_due    commercial_underwriter  normal, late: high  AUTO
--                              a quarter is over and not accounted for
--   reinsurance_payment_due    commercial_underwriter  normal, late: high  AUTO
--                              a balance falls due within 7 days, or is late
--   reinsurance_treaty_ending  commercial_underwriter  high <=30d, else normal  AUTO
--                              90 days before the end, no successor prepared

create sequence tci.reinsurance_account_seq;

create table tci.reinsurance_accounts (
  id             uuid primary key default gen_random_uuid(),
  account_number text not null unique
                   default ('RA-' || to_char(now(), 'YYYY') || '-' ||
                            lpad(nextval('tci.reinsurance_account_seq')::text, 4, '0')),
  treaty_id      uuid not null references tci.reinsurance_treaties(id),
  period_from    date not null,
  period_to      date not null,
  currency_code  char(3) not null references tci.currencies(code),
  due_on         date not null,
  note           text check (length(note) <= 1000),
  -- what was sent with it: the risks carried and the open claims on the day
  -- of issue: {"risks": [...], "losses": [...]}
  bordereaux     jsonb not null default '{}'::jsonb,
  issued_by      uuid default auth.uid() references auth.users(id),
  issued_at      timestamptz not null default now(),
  cancelled_by   uuid references auth.users(id),
  cancelled_at   timestamptz,
  cancel_reason  text,
  is_demo        boolean not null default tci.demo_mode(),
  constraint reinsurance_accounts_period check (period_to >= period_from),
  constraint reinsurance_accounts_cancelled check ((cancelled_at is null) = (cancel_reason is null))
);
create index reinsurance_accounts_treaty_idx on tci.reinsurance_accounts (treaty_id, period_to);
create unique index reinsurance_accounts_period_uq on tci.reinsurance_accounts (treaty_id, period_from)
  where cancelled_at is null;

create table tci.reinsurance_account_lines (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references tci.reinsurance_accounts(id),
  item            text not null check (item in ('premium', 'commission', 'claim_paid', 'recovery', 'other')),
  policy_id       uuid references tci.policies(id),
  claim_id        uuid references tci.claims(id),
  entity_id       uuid references tci.legal_entities(id),
  description     text check (length(description) <= 300),
  currency_code   char(3) not null references tci.currencies(code),
  to_date         numeric(18,2) not null,
  previous        numeric(18,2) not null default 0,
  amount          numeric(18,2) not null,
  -- into the treaty's currency, on the day of issue
  rate            numeric(20,10) not null check (rate > 0),
  amount_treaty   numeric(18,2) not null,
  is_demo         boolean not null default tci.demo_mode(),
  constraint reinsurance_account_lines_other check (item <> 'other' or btrim(coalesce(description, '')) <> '')
);
create index reinsurance_account_lines_account_idx on tci.reinsurance_account_lines (account_id);

create table tci.reinsurance_payments (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references tci.reinsurance_accounts(id),
  entity_id   uuid not null references tci.legal_entities(id),
  -- always above zero: the sign of the balance says who pays whom
  amount      numeric(18,2) not null check (amount > 0),
  paid_on     date not null,
  reference   text not null check (btrim(reference) <> '' and length(reference) <= 200),
  reverses_id uuid unique references tci.reinsurance_payments(id),
  created_by  uuid default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  is_demo     boolean not null default tci.demo_mode()
);
create index reinsurance_payments_account_idx on tci.reinsurance_payments (account_id, entity_id);
create index reinsurance_payments_entity_idx on tci.reinsurance_payments (entity_id);

create function tci.reinsurance_rows_final() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'reinsurance_accounts'
     and to_jsonb(new) - array['cancelled_by', 'cancelled_at', 'cancel_reason']
       = to_jsonb(old) - array['cancelled_by', 'cancelled_at', 'cancel_reason']
     and to_jsonb(old) ->> 'cancelled_at' is null then
    return new;
  end if;
  raise exception 'reinsurance_account_final: an issued account and its payments never change' using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['reinsurance_accounts', 'reinsurance_account_lines', 'reinsurance_payments'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format($p$create policy %I on tci.%I for select to authenticated
      using (tci.has_role('commercial_underwriter', 'credit_underwriter', 'claims', 'admin'))$p$, t || ': desk read', t);
    execute format($p$create policy %I on tci.%I as restrictive for all to authenticated
      using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))$p$, t || ': demo world', t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I
      for each row execute function tci.demo_guard()', t);
    execute format('create trigger rows_final before update on tci.%I
      for each row execute function tci.reinsurance_rows_final()', t);
  end loop;
end $$;
revoke all on sequence tci.reinsurance_account_seq from public, anon, authenticated;

do $$
declare v_def text;
begin
  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''reinsurance_acceptances'',%' then
    raise exception '0113: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''reinsurance_acceptances'',',
    '''reinsurance_acceptances'', ''reinsurance_accounts'', ''reinsurance_account_lines'', ''reinsurance_payments'',');
  v_def := replace(pg_get_functiondef('tci.demo_object_table(text)'::regprocedure), chr(13), '');
  if v_def not like '%when ''claim'' then ''claims''%' then
    raise exception '0113: demo_object_table has another text';
  end if;
  execute replace(v_def, 'when ''claim'' then ''claims''',
    'when ''claim'' then ''claims''' || chr(10) ||
    '    when ''reinsurance_treaty'' then ''reinsurance_treaties'' when ''reinsurance_account'' then ''reinsurance_accounts''');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
end $$;

-- ---------------------------------------------------------------------------
-- The arithmetic: SECURITY INVOKER, the caller's policies decide
-- ---------------------------------------------------------------------------

-- The last day a treaty takes anything new.
create function tci.reinsurance_treaty_end(p_treaty_id uuid)
returns date language sql stable set search_path = '' as $$
  select least(period_to, coalesce(terminated_on, period_to)) from tci.reinsurance_treaties where id = p_treaty_id
$$;

-- (jit = off here and below: a few rows through views over views look dear to
-- the planner, which then compiles for eleven seconds what runs in 0.04.)
-- What a treaty has earned and paid from its first day to the day named.
create function tci.reinsurance_position(p_treaty_id uuid, p_on date)
returns table (item text, policy_id uuid, claim_id uuid, entity_id uuid, currency_code char(3), to_date numeric)
language sql stable set search_path = '' set jit = off as $$
  with t as (
    select x.*, tci.latest_uzs_rate(x.currency_code) as rate, tci.reinsurance_treaty_end(x.id) as last_day
      from tci.reinsurance_treaties x where x.id = p_treaty_id and x.status in ('active', 'terminated')
  ), qp as (  -- the premium written on the policies of a quota share
    select p.id as policy_id, p.entity_id, p.currency_code, t.commission_pct,
           round(greatest(
             coalesce((select sum(e.amount) from tci.premium_entries e
                        where e.policy_id = p.id and (e.computed_at at time zone 'Asia/Tashkent')::date <= p_on), 0),
             case when p.premium_basis = 'as_declared' then 0 else coalesce(p.minimum_premium, 0) end)
             * t.cession_pct / 100, 2) as premium
      from t join tci.policies p on p.is_demo = t.is_demo
     where t.kind = 'quota_share' and p.status not in ('draft', 'annulled') and p.inception_date <= p_on
       and tci.reinsurance_treaty_for('quota_share', p.inception_date, p.inception_date, p.is_demo) = t.id
  ), c as (  -- the money that moved on each claim, and the quota share's part of it
    select v.claim_id, v.policy_id, v.entity_id, v.currency_code, v.rate_uzs, v.qs_id, v.qs_exclusion, v.xl_id, v.xl_exclusion,
           coalesce((v.qs_paid + v.qs_outstanding + v.qs_recovery)
                    / nullif(v.paid_total + v.outstanding_indemnity + v.recovery_insurer, 0), 0) as qs_share,
           coalesce((select sum(x.amount) from tci.claim_payments x where x.claim_id = v.claim_id and x.paid_at <= p_on), 0) as paid,
           coalesce((select sum(x.insurer_share) from tci.recoveries x where x.claim_id = v.claim_id and x.received_at <= p_on), 0) as recovered
      from tci.v_reinsurance_claims v
     where p_treaty_id in (v.qs_id, v.xl_id)
  ), xb as (  -- an excess of loss pays on the buyer's net PAID loss, layer by layer
    select c.entity_id, l.id as layer_id,
           least(l.layer_limit * t.rate,
                 greatest(sum((c.paid - c.recovered) * (1 - c.qs_share) * c.rate_uzs) - l.retention * t.rate, 0)) as pays,
           l.layer_limit * t.rate * (1 + l.reinstatements) as aggregate
      from t join c on c.xl_id = t.id and c.xl_exclusion is null
      join tci.reinsurance_treaty_layers l on l.treaty_id = t.id and l.active
     where t.kind = 'excess_of_loss'
     group by c.entity_id, l.id, l.layer_limit, l.retention, l.reinstatements, t.rate
  ), xf as (
    select xb.entity_id, xb.pays * case when xb.aggregate is null or sum(xb.pays) over w <= xb.aggregate then 1
                                        else xb.aggregate / sum(xb.pays) over w end as pays
      from xb window w as (partition by xb.layer_id)
  )
  select 'premium', qp.policy_id, null::uuid, qp.entity_id, qp.currency_code, qp.premium from qp where qp.premium <> 0
  union all
  select 'commission', qp.policy_id, null, qp.entity_id, qp.currency_code, round(qp.premium * qp.commission_pct / 100, 2)
    from qp where qp.premium <> 0 and qp.commission_pct > 0
  union all
  select 'claim_paid', c.policy_id, c.claim_id, c.entity_id, c.currency_code, round(c.paid * c.qs_share, 2)
    from c where c.qs_id = p_treaty_id and c.qs_exclusion is null and c.paid <> 0
  union all
  select 'recovery', c.policy_id, c.claim_id, c.entity_id, c.currency_code, round(c.recovered * c.qs_share, 2)
    from c where c.qs_id = p_treaty_id and c.qs_exclusion is null and c.recovered <> 0
  union all  -- the deposit from the first day, the price by the rate once the treaty is over
  select 'premium', null, null, null, t.currency_code,
         round((select sum(case when p_on >= t.last_day
                                then greatest(l.deposit_premium, l.rate_pct / 100 * coalesce(v.net_premium_uzs, 0) / t.rate)
                                else l.deposit_premium end)
                  from tci.reinsurance_treaty_layers l where l.treaty_id = t.id and l.active), 2)
    from t join tci.v_reinsurance_treaties v on v.id = t.id
   where t.kind = 'excess_of_loss' and p_on >= t.period_from
  union all
  select 'claim_paid', null, null, xf.entity_id, t.currency_code, round(sum(xf.pays) / t.rate, 2)
    from xf cross join t group by xf.entity_id, t.currency_code, t.rate having round(sum(xf.pays) / t.rate, 2) <> 0
  union all  -- a stop loss is settled on the whole year
  select 'claim_paid', null, null, null, t.currency_code, round(v.ceded_losses_uzs / t.rate, 2)
    from t join tci.v_reinsurance_treaties v on v.id = t.id
   where t.kind = 'stop_loss' and p_on >= t.last_day and v.ceded_losses_uzs <> 0
$$;

-- The lines of the next account: the position less what was reported before.
create function tci.reinsurance_account_items(p_treaty_id uuid, p_to date)
returns table (item text, policy_id uuid, claim_id uuid, entity_id uuid, currency_code char(3),
               to_date numeric, previous numeric, amount numeric, rate numeric, amount_treaty numeric,
               policy_number text, claim_number text, entity_name text)
language sql stable set search_path = '' set jit = off as $$
  with now_ as (
    select x.*, concat_ws('/', x.item, x.policy_id, x.claim_id, x.entity_id, x.currency_code) as k
      from tci.reinsurance_position(p_treaty_id, p_to) x
  ), before_ as (
    select l.item, l.policy_id, l.claim_id, l.entity_id, l.currency_code, sum(l.amount) as amount,
           concat_ws('/', l.item, l.policy_id, l.claim_id, l.entity_id, l.currency_code) as k
      from tci.reinsurance_account_lines l
      join tci.reinsurance_accounts a on a.id = l.account_id
     where a.treaty_id = p_treaty_id and a.cancelled_at is null and l.item <> 'other'
     group by l.item, l.policy_id, l.claim_id, l.entity_id, l.currency_code
  ), d as (
    select coalesce(n.item, b.item) as item, coalesce(n.policy_id, b.policy_id) as policy_id,
           coalesce(n.claim_id, b.claim_id) as claim_id, coalesce(n.entity_id, b.entity_id) as entity_id,
           coalesce(n.currency_code, b.currency_code) as currency_code,
           coalesce(n.to_date, 0) as to_date, coalesce(b.amount, 0) as previous
      from now_ n full join before_ b on b.k = n.k
  )
  select d.item, d.policy_id, d.claim_id, d.entity_id, d.currency_code, d.to_date, d.previous, d.to_date - d.previous,
         r.rate, round((d.to_date - d.previous) * r.rate, 2), p.policy_number, cl.claim_number, e.name
    from d
    join tci.reinsurance_treaties t on t.id = p_treaty_id
    cross join lateral (select case when d.currency_code = t.currency_code then 1
      else round(tci.latest_uzs_rate(d.currency_code) / tci.latest_uzs_rate(t.currency_code), 10) end as rate) r
    left join tci.policies p on p.id = d.policy_id
    left join tci.claims cl on cl.id = d.claim_id
    left join tci.legal_entities e on e.id = d.entity_id
   where d.to_date <> d.previous
   order by array_position(array['premium', 'commission', 'claim_paid', 'recovery'], d.item), p.policy_number, e.name
$$;

-- The next period to account for: from the day after the last account to the
-- end of that calendar quarter.
create function tci.reinsurance_next_period(p_treaty_id uuid)
returns table (period_from date, period_to date)
language sql stable set search_path = '' as $$
  select f.d, (date_trunc('quarter', f.d::timestamp) + interval '3 months' - interval '1 day')::date
    from tci.reinsurance_treaties t
    cross join lateral (select coalesce((select max(a.period_to) + 1 from tci.reinsurance_accounts a
                                          where a.treaty_id = t.id and a.cancelled_at is null), t.period_from) as d) f
   where t.id = p_treaty_id and t.status in ('active', 'terminated')
$$;

-- What goes with the account: the limits a treaty carries today, and every
-- claim on it with the reinsurers' part, the unpaid indemnity included.
create function tci.reinsurance_bordereaux(p_treaty_id uuid)
returns jsonb language sql stable set search_path = '' set jit = off as $$
  with l as (
    select x.*, t.kind, t.cession_pct,
           tci.reinsurance_buyer_cap_uzs(t.id, x.entity_id, current_date) as cap,
           sum(x.liability_uzs) over (partition by x.entity_id) as eligible
      from tci.reinsurance_lines() x
      join tci.reinsurance_treaties t on t.id = p_treaty_id
     where (t.kind = 'quota_share' and x.qs_id = t.id and x.qs_exclusion is null)
        or (t.kind = 'excess_of_loss' and x.xl_id = t.id and x.xl_exclusion is null)
  )
  select jsonb_build_object(
    'risks', coalesce((select jsonb_agg(jsonb_build_object(
        'policy_number', l.policy_number, 'policyholder', h.name, 'buyer', e.name, 'country_code', l.country_code,
        'limit', l.limit_amount, 'currency_code', l.currency_code, 'insured_percentage', l.insured_percentage,
        'payment_terms_days', l.payment_terms_days,
        'liability', round(l.limit_amount * l.insured_percentage / 100, 2),
        'ceded', case when l.kind = 'quota_share' and l.eligible > 0
                      then round(l.limit_amount * l.insured_percentage / 100 * least(1, l.cap / l.eligible) * l.cession_pct / 100, 2) end)
        order by e.name, l.policy_number)
      from l join tci.legal_entities e on e.id = l.entity_id
      left join tci.legal_entities h on h.id = l.policyholder_id), '[]'::jsonb),
    'losses', coalesce((select jsonb_agg(jsonb_build_object(
        'claim_number', c.claim_number, 'policy_number', c.policy_number, 'buyer', c.entity_name, 'loss_date', c.loss_date,
        'status', c.status, 'currency_code', c.currency_code, 'incurred', c.incurred,
        'paid', c.paid_total, 'outstanding', c.outstanding_indemnity, 'recovered', c.recovery_insurer,
        'share', case when c.qs_id = p_treaty_id then c.qs_incurred else c.xl_incurred end)
        order by c.loss_date, c.claim_number)
      from tci.v_reinsurance_claims c
     where (c.qs_id = p_treaty_id and c.qs_exclusion is null) or (c.xl_id = p_treaty_id and c.xl_exclusion is null)), '[]'::jsonb))
$$;

-- One reinsurer's part of a balance; the leader takes the rounding.
create view tci.v_reinsurance_account_shares with (security_invoker = true) as
  with b as (
    select a.id as account_id, a.treaty_id, a.due_on, a.cancelled_at,
           coalesce(sum(case when l.item in ('commission', 'claim_paid') then -l.amount_treaty else l.amount_treaty end), 0) as balance
      from tci.reinsurance_accounts a
      left join tci.reinsurance_account_lines l on l.account_id = a.id
     group by a.id
  ), s as (
    select b.*, x.entity_id, x.share_pct, x.is_lead, round(b.balance * x.share_pct / 100, 2) as part
      from b join tci.reinsurance_treaty_participants x on x.treaty_id = b.treaty_id and x.active
  ), r as (
    select s.*, case when s.is_lead then s.balance - sum(s.part) over w + s.part else s.part end as due
      from s window w as (partition by s.account_id)
  )
  select r.account_id, r.entity_id, e.name, e.country_code, r.share_pct, r.is_lead, r.due as balance,
         p.paid * sign(r.due) as paid, r.due - p.paid * sign(r.due) as outstanding
    from r
    join tci.legal_entities e on e.id = r.entity_id
    cross join lateral (select coalesce(sum(case when y.reverses_id is null then y.amount else -y.amount end), 0) as paid
                          from tci.reinsurance_payments y where y.account_id = r.account_id and y.entity_id = r.entity_id) p;

create view tci.v_reinsurance_accounts with (security_invoker = true) as
  select a.id, a.account_number, a.treaty_id, t.treaty_number, t.name as treaty_name, t.kind, t.reference as treaty_reference,
         a.period_from, a.period_to, a.currency_code, a.due_on, a.note, a.bordereaux, a.issued_at, a.cancelled_at, a.cancel_reason,
         l.premium, l.commission, l.claims_paid, l.recoveries, l.other,
         l.premium - l.commission - l.claims_paid + l.recoveries + l.other as balance,
         s.paid, s.outstanding, s.shares,
         case when a.cancelled_at is not null then 'cancelled'
              when s.open_parts = 0 then 'settled'
              when a.due_on < tci.offer_today() then 'overdue'
              when s.paid <> 0 then 'part_paid'
              else 'open' end as state,
         a.cancelled_at is null and s.paid = 0 and s.any_paid = 0
           and not exists (select 1 from tci.reinsurance_accounts n
                            where n.treaty_id = a.treaty_id and n.cancelled_at is null and n.period_from > a.period_from) as may_cancel
    from tci.reinsurance_accounts a
    join tci.reinsurance_treaties t on t.id = a.treaty_id
    cross join lateral (
      select coalesce(sum(x.amount_treaty) filter (where x.item = 'premium'), 0) as premium,
             coalesce(sum(x.amount_treaty) filter (where x.item = 'commission'), 0) as commission,
             coalesce(sum(x.amount_treaty) filter (where x.item = 'claim_paid'), 0) as claims_paid,
             coalesce(sum(x.amount_treaty) filter (where x.item = 'recovery'), 0) as recoveries,
             coalesce(sum(x.amount_treaty) filter (where x.item = 'other'), 0) as other
        from tci.reinsurance_account_lines x where x.account_id = a.id) l
    cross join lateral (
      select coalesce(sum(x.paid), 0) as paid, coalesce(sum(x.outstanding), 0) as outstanding,
             count(*) filter (where x.outstanding <> 0) as open_parts, coalesce(sum(abs(x.paid)), 0) as any_paid,
             coalesce(jsonb_agg(to_jsonb(x) - 'account_id' order by x.is_lead desc, x.share_pct desc, x.name), '[]'::jsonb) as shares
        from tci.v_reinsurance_account_shares x where x.account_id = a.id) s;

create view tci.v_reinsurance_account_lines with (security_invoker = true) as
  select l.*, p.policy_number, c.claim_number, e.name as entity_name
    from tci.reinsurance_account_lines l
    left join tci.policies p on p.id = l.policy_id
    left join tci.claims c on c.id = l.claim_id
    left join tci.legal_entities e on e.id = l.entity_id;

create view tci.v_reinsurance_payments with (security_invoker = true) as
  select y.*, e.name as entity_name, exists (select 1 from tci.reinsurance_payments r where r.reverses_id = y.id) as reversed
    from tci.reinsurance_payments y join tci.legal_entities e on e.id = y.entity_id;

-- Which treaties have a finished quarter nobody accounted for. After the last
-- day of a treaty only a quarter in which something moved.
create view tci.v_reinsurance_accounts_due with (security_invoker = true) as
  select t.id as treaty_id, t.treaty_number, t.name as treaty_name, t.kind, t.currency_code, n.period_from, n.period_to,
         n.period_to + 30 as send_by, t.is_demo
    from tci.reinsurance_treaties t
    cross join lateral tci.reinsurance_next_period(t.id) n
   where t.status in ('active', 'terminated') and n.period_to < tci.offer_today()
     and case when n.period_from <= tci.reinsurance_treaty_end(t.id) then true
              else exists (select 1 from tci.reinsurance_account_items(t.id, n.period_to)) end;

-- ---------------------------------------------------------------------------
-- Writing: SECURITY DEFINER, no API role writes these tables
-- ---------------------------------------------------------------------------

create function tci.issue_reinsurance_account(
  p_treaty_id uuid, p_to date, p_due_on date, p_other jsonb default '[]'::jsonb, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_t    tci.reinsurance_treaties%rowtype;
  v_from date;
  v_id   uuid;
  v_ccy  text;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_t from tci.reinsurance_treaties where id = p_treaty_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'treaty not found' using errcode = 'P0002';
  end if;
  if v_t.status not in ('active', 'terminated') then
    raise exception 'account_treaty: only a treaty that was activated is accounted for' using errcode = 'P0001';
  end if;
  select n.period_from into v_from from tci.reinsurance_next_period(p_treaty_id) n;
  if p_to is null or p_to < v_from or p_to >= tci.offer_today() then
    raise exception 'account_period: the period starts on % and ends before today', v_from using errcode = 'P0001';
  end if;
  if p_due_on is null or p_due_on < tci.offer_today() then
    raise exception 'account_due: the day to settle by is today or later' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_other, '[]'::jsonb)) <> 'array'
     or exists (select 1 from jsonb_array_elements(coalesce(p_other, '[]'::jsonb)) x
                 where btrim(coalesce(x ->> 'description', '')) = '' or coalesce(nullif(x ->> 'amount', '')::numeric, 0) = 0) then
    raise exception 'account_other: every other item needs a description and an amount' using errcode = 'P0001';
  end if;
  select min(i.currency_code) into v_ccy from tci.reinsurance_account_items(p_treaty_id, p_to) i where i.rate is null;
  if v_ccy is not null then
    raise exception 'account_rate_missing: no exchange rate for %', v_ccy using errcode = 'P0001';
  end if;

  insert into tci.reinsurance_accounts (treaty_id, period_from, period_to, currency_code, due_on, note, bordereaux)
  values (p_treaty_id, v_from, p_to, v_t.currency_code, p_due_on, nullif(btrim(coalesce(p_note, '')), ''),
          tci.reinsurance_bordereaux(p_treaty_id))
  returning id into v_id;
  insert into tci.reinsurance_account_lines
    (account_id, item, policy_id, claim_id, entity_id, description, currency_code, to_date, previous, amount, rate, amount_treaty)
  select v_id, i.item, i.policy_id, i.claim_id, i.entity_id, null, i.currency_code, i.to_date, i.previous, i.amount, i.rate, i.amount_treaty
    from tci.reinsurance_account_items(p_treaty_id, p_to) i
  union all
  select v_id, 'other', null, null, null, btrim(x ->> 'description'), v_t.currency_code,
         (x ->> 'amount')::numeric, 0, (x ->> 'amount')::numeric, 1, (x ->> 'amount')::numeric
    from jsonb_array_elements(coalesce(p_other, '[]'::jsonb)) x;

  perform tci.begin_trusted_call();
  perform tci.close_tasks(array['reinsurance_account_due']::tci.task_type[], p_treaty_id);
  return v_id;
end $$;

create function tci.cancel_reinsurance_account(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_treaty uuid;
begin
  perform tci.require_role('commercial_underwriter');
  select a.treaty_id into v_treaty from tci.reinsurance_accounts a where a.id = p_id and a.is_demo = tci.demo_mode();
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  perform 1 from tci.reinsurance_treaties t where t.id = v_treaty for update;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'account_reason_required: say why' using errcode = 'P0001';
  end if;
  if not (select v.may_cancel from tci.v_reinsurance_accounts v where v.id = p_id) then
    raise exception 'account_not_cancellable: only the latest account of a treaty, with nothing paid on it, is cancelled' using errcode = 'P0001';
  end if;
  update tci.reinsurance_accounts
     set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = btrim(p_reason)
   where id = p_id;
  perform tci.begin_trusted_call();
  perform tci.close_tasks(array['reinsurance_payment_due']::tci.task_type[], p_id, 'cancelled');
end $$;

create function tci.record_reinsurance_payment(
  p_account_id uuid, p_entity_id uuid, p_amount numeric, p_paid_on date, p_reference text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_open numeric;
  v_id   uuid;
begin
  perform tci.require_role('commercial_underwriter');
  perform 1 from tci.reinsurance_accounts a
   where a.id = p_account_id and a.is_demo = tci.demo_mode() and a.cancelled_at is null for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  select abs(s.outstanding) into v_open from tci.v_reinsurance_account_shares s
   where s.account_id = p_account_id and s.entity_id = p_entity_id;
  if v_open is null then
    raise exception 'reinsurer not found on this account' using errcode = 'P0002';
  end if;
  if coalesce(p_amount, 0) <= 0 or p_paid_on is null or p_paid_on > tci.offer_today() or coalesce(btrim(p_reference), '') = '' then
    raise exception 'reinsurance_payment_terms: a payment needs an amount, a day that has come and a reference' using errcode = 'P0001';
  end if;
  if p_amount > v_open then
    raise exception 'reinsurance_payment_exceeds: only % is left to settle', v_open using errcode = 'P0001';
  end if;
  insert into tci.reinsurance_payments (account_id, entity_id, amount, paid_on, reference)
  values (p_account_id, p_entity_id, p_amount, p_paid_on, btrim(p_reference)) returning id into v_id;
  if not exists (select 1 from tci.v_reinsurance_account_shares s where s.account_id = p_account_id and s.outstanding <> 0) then
    perform tci.begin_trusted_call();
    perform tci.close_tasks(array['reinsurance_payment_due']::tci.task_type[], p_account_id);
  end if;
  return v_id;
end $$;

create function tci.reverse_reinsurance_payment(p_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_row tci.reinsurance_payments%rowtype;
  v_id  uuid;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_row from tci.reinsurance_payments where id = p_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'payment not found' using errcode = 'P0002';
  end if;
  if v_row.reverses_id is not null or exists (select 1 from tci.reinsurance_payments r where r.reverses_id = p_id) then
    raise exception 'reinsurance_payment_reversed: this payment is already reversed' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'account_reason_required: say why' using errcode = 'P0001';
  end if;
  insert into tci.reinsurance_payments (account_id, entity_id, amount, paid_on, reference, reverses_id)
  values (v_row.account_id, v_row.entity_id, v_row.amount, tci.offer_today(), left(btrim(p_reason), 200), p_id) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- The Agenda: opened and closed when it is read, no cron
-- ---------------------------------------------------------------------------

create function tci.refresh_reinsurance_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_row   record;
  v_count integer := 0;
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();

  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.status = 'open' and t.task_type = 'reinsurance_account_due'
     and not exists (select 1 from tci.v_reinsurance_accounts_due d
                      where d.treaty_id = t.object_id and d.period_to = (t.params ->> 'period_to')::date);
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.status = 'open' and t.task_type = 'reinsurance_payment_due'
     and not exists (select 1 from tci.v_reinsurance_accounts a
                      where a.id = t.object_id and a.state in ('open', 'part_paid', 'overdue'));
  update tci.tasks t set status = 'done', completed_at = now()
   where t.status = 'open' and t.task_type = 'reinsurance_treaty_ending'
     and not exists (select 1 from tci.reinsurance_treaties x
                      where x.id = t.object_id and x.status = 'active' and x.period_to >= tci.offer_today()
                        and not exists (select 1 from tci.reinsurance_treaties n
                                         where n.kind = x.kind and n.is_demo = x.is_demo and n.status in ('draft', 'active')
                                           and n.period_from > x.period_from and n.period_to > x.period_to));

  for v_row in select * from tci.v_reinsurance_accounts_due loop
    perform tci.open_task('reinsurance_account_due', 'reinsurance_treaty', v_row.treaty_id, 'agenda.tasks.reinsurance_account_due',
      jsonb_build_object('treaty_id', v_row.treaty_id, 'treaty', v_row.treaty_name,
                         'period_from', v_row.period_from, 'period_to', v_row.period_to),
      'commercial_underwriter'::tci.user_role, null, (v_row.send_by + time '23:59') at time zone 'Asia/Tashkent',
      case when v_row.send_by < tci.offer_today() then 'high' else 'normal' end::tci.task_priority, null);
    v_count := v_count + 1;
  end loop;
  for v_row in
    select a.* from tci.v_reinsurance_accounts a
     where a.state in ('open', 'part_paid', 'overdue') and a.due_on <= tci.offer_today() + 7
  loop
    perform tci.open_task('reinsurance_payment_due', 'reinsurance_account', v_row.id, 'agenda.tasks.reinsurance_payment_due',
      jsonb_build_object('account_id', v_row.id, 'account_number', v_row.account_number, 'treaty', v_row.treaty_name,
                         'amount', abs(v_row.outstanding), 'currency', v_row.currency_code,
                         'we_pay', v_row.balance > 0, 'due_date', v_row.due_on),
      'commercial_underwriter'::tci.user_role, null, (v_row.due_on + time '23:59') at time zone 'Asia/Tashkent',
      case when v_row.due_on < tci.offer_today() then 'high' else 'normal' end::tci.task_priority, null);
    v_count := v_count + 1;
  end loop;
  for v_row in
    select x.* from tci.reinsurance_treaties x
     where x.status = 'active' and x.period_to between tci.offer_today() and tci.offer_today() + 90
       and not exists (select 1 from tci.reinsurance_treaties n
                        where n.kind = x.kind and n.is_demo = x.is_demo and n.status in ('draft', 'active')
                          and n.period_from > x.period_from and n.period_to > x.period_to)
  loop
    perform tci.open_task('reinsurance_treaty_ending', 'reinsurance_treaty', v_row.id, 'agenda.tasks.reinsurance_treaty_ending',
      jsonb_build_object('treaty_id', v_row.id, 'treaty', v_row.name, 'expiry_date', v_row.period_to),
      'commercial_underwriter'::tci.user_role, null, (v_row.period_to + time '23:59') at time zone 'Asia/Tashkent',
      case when v_row.period_to <= tci.offer_today() + 30 then 'high' else 'normal' end::tci.task_priority, null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

do $$
declare
  v_def text;
  v_a   constant text := 'v_opened := v_opened + tci.refresh_policy_renewal_tasks();';
begin
  v_def := replace(pg_get_functiondef('tci.refresh_agenda()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0113: refresh_agenda has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  v_opened := v_opened + tci.refresh_reinsurance_tasks();');
end $$;

do $$
declare f regprocedure; v text;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'tci'::regnamespace
              and (p.proname like 'reinsurance\_%' or p.proname like '%\_reinsurance\_%') and p.proname not like '\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach v in array array['v_reinsurance_account_shares', 'v_reinsurance_accounts', 'v_reinsurance_account_lines',
                           'v_reinsurance_payments', 'v_reinsurance_accounts_due'] loop
    execute format('revoke all on tci.%I from public, anon, authenticated', v);
    execute format('grant select on tci.%I to authenticated, service_role', v);
  end loop;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'tci' and table_name like 'reinsurance%' and grantee in ('anon', 'authenticated')
                and privilege_type <> 'SELECT') then
    raise exception '0113: an API role may write a reinsurance table';
  end if;
  if not exists (select 1 from tci.demo_links where tbl = 'reinsurance_payments' and parent = 'reinsurance_accounts') then
    raise exception '0113: the demo guard does not know the account tables';
  end if;
end $$;
