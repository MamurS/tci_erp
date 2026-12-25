-- 0117_reserves.sql
--
-- What: insurance reserves. For any day: the unearned premium, the reported
--       and unsettled claims, the overdue accounts notified but not yet
--       claimed, the losses incurred and not reported, the cost of handling,
--       the reinsurers' part of each; the claims desk's own estimate per
--       claim; and the calculation fixed for a reporting day.
-- Why:  the book knew what it had paid and what it owed on approved claims,
--       and nothing about what it is still going to pay.
--
-- Two bases, side by side, line by line:
--   statutory  the Regulation on insurers' reserves of Uzbekistan (No. 1882 of
--              15.12.2008, as amended to 19.03.2026). Credit insurance is class
--              14, the SECOND accounting group:
--                unearned premium  the whole base premium until the policy has
--                                  expired (15); base premium = premium written
--                                  less acquisition commission and the transfer
--                                  to the reserve of preventive measures (7)
--                reported claims   per unsettled claim; while the amount is not
--                                  established, the largest it can be (22);
--                                  plus up to 3 % for handling
--                not reported      at least 10 % of the base premium written in
--                                  the twelve months before the day (23)
--   estimate   what we expect to pay, as credit insurers count it: premium
--              earned over time or by the turnover declared, whichever is
--              more; a claim at the handler's estimate, else at the calculated
--              indemnity; an overdue account at a probability that grows with
--              its age; the unreported part as the expected loss ratio on the
--              premium earned over the usual delay in reporting.
--
-- Rules:
--   * a calculation for a past day uses what is known NOW about events up to
--     that day: a payment made later is still owed on that day, a loss that
--     fell due later does not belong to it, a claim filed later was unreported.
--   * expected recoveries are shown apart and never reduce a reserve.
--   * an estimate is a row that is replaced, never edited; a fixed calculation
--     never changes, and the latest may be cancelled with a reason.
--   * nothing is refused or approved by a reserve.

-- ---------------------------------------------------------------------------
-- The assumptions: one record, set by admin, frozen with every calculation
-- ---------------------------------------------------------------------------

create function tci.reserve_assumptions_valid(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    (select bool_and(jsonb_typeof(p -> k) = 'number')
       from unnest(array['acquisition_pct', 'prevention_pct', 'handling_pct', 'ibnr_min_pct', 'loss_ratio_pct', 'reporting_lag_months']) k)
    and jsonb_typeof(p -> 'overdue_pct') = 'array' and jsonb_array_length(p -> 'overdue_pct') = 4
    and (p ->> 'acquisition_pct')::numeric >= 0 and (p ->> 'prevention_pct')::numeric >= 0
    and (p ->> 'acquisition_pct')::numeric + (p ->> 'prevention_pct')::numeric < 100
    and (p ->> 'handling_pct')::numeric between 0 and 3
    and (p ->> 'ibnr_min_pct')::numeric between 10 and 100
    and (p ->> 'loss_ratio_pct')::numeric between 0 and 300
    and (p ->> 'reporting_lag_months')::numeric in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)
    and (select bool_and(jsonb_typeof(x.v) = 'number' and (x.v #>> '{}')::numeric between 0 and 100)
           from jsonb_array_elements(p -> 'overdue_pct') x(v))
    and (p -> 'overdue_pct' ->> 0)::numeric <= (p -> 'overdue_pct' ->> 1)::numeric
    and (p -> 'overdue_pct' ->> 1)::numeric <= (p -> 'overdue_pct' ->> 2)::numeric
    and (p -> 'overdue_pct' ->> 2)::numeric <= (p -> 'overdue_pct' ->> 3)::numeric, false)
$$;

-- overdue_pct: how likely an overdue account becomes a claim we pay, by the
-- days since the first unpaid due date: to 30, to 90, to 180, longer.
alter table tci.workflow_settings add column reserve_assumptions jsonb not null default
  '{"acquisition_pct": 0, "prevention_pct": 0, "handling_pct": 3, "ibnr_min_pct": 10,
    "loss_ratio_pct": 50, "reporting_lag_months": 6, "overdue_pct": [10, 25, 50, 75]}'::jsonb
  constraint workflow_settings_reserve_assumptions check (tci.reserve_assumptions_valid(reserve_assumptions));

create function tci.set_reserve_assumptions(p_assumptions jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if not tci.reserve_assumptions_valid(p_assumptions) then
    raise exception 'reserve_assumptions_invalid: handling at most 3 %%, unreported at least 10 %%, the overdue steps never falling'
      using errcode = 'P0001';
  end if;
  update tci.workflow_settings
     set reserve_assumptions = (select jsonb_object_agg(e.key, e.value) from jsonb_each(p_assumptions) e
                                 where e.key in ('acquisition_pct', 'prevention_pct', 'handling_pct', 'ibnr_min_pct',
                                                 'loss_ratio_pct', 'reporting_lag_months', 'overdue_pct')),
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  return (select reserve_assumptions from tci.workflow_settings where id);
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table tci.claim_estimates (
  id                uuid primary key default gen_random_uuid(),
  claim_id          uuid not null references tci.claims(id),
  -- both empty: back to the calculated figure
  loss_amount       numeric(18,2) check (loss_amount >= 0),
  recovery_amount   numeric(18,2) check (recovery_amount >= 0),
  currency_code     char(3) not null references tci.currencies(code),
  reason            text not null check (btrim(reason) <> '' and length(reason) <= 1000),
  created_by        uuid default auth.uid() references auth.users(id),
  created_at        timestamptz not null default clock_timestamp(),
  is_demo           boolean not null default tci.demo_mode()
);
create index claim_estimates_claim_idx on tci.claim_estimates (claim_id, created_at desc);

create sequence tci.reserve_valuation_seq;

create table tci.reserve_valuations (
  id                uuid primary key default gen_random_uuid(),
  valuation_number  text not null unique
                      default ('RV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('tci.reserve_valuation_seq')::text, 4, '0')),
  as_of             date not null,
  assumptions       jsonb not null,
  note              text check (length(note) <= 1000),
  created_by        uuid default auth.uid() references auth.users(id),
  created_at        timestamptz not null default now(),
  cancelled_by      uuid references auth.users(id),
  cancelled_at      timestamptz,
  cancel_reason     text,
  is_demo           boolean not null default tci.demo_mode(),
  constraint reserve_valuations_cancelled check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index reserve_valuations_day_uq on tci.reserve_valuations (as_of, is_demo) where cancelled_at is null;

create table tci.reserve_valuation_lines (
  id                uuid primary key default gen_random_uuid(),
  valuation_id      uuid not null references tci.reserve_valuations(id),
  component         text not null check (component in ('unearned', 'reported', 'notified', 'ibnr', 'handling', 'recovery')),
  policy_id         uuid not null references tci.policies(id),
  claim_id          uuid references tci.claims(id),
  notification_id   uuid references tci.overdue_notifications(id),
  entity_id         uuid references tci.legal_entities(id),
  currency_code     char(3) not null references tci.currencies(code),
  statutory         numeric(18,2) not null,
  estimate          numeric(18,2) not null,
  ceded_statutory   numeric(18,2) not null default 0,
  ceded_estimate    numeric(18,2) not null default 0,
  rate_uzs          numeric(20,10) not null check (rate_uzs > 0),
  loss_date         date,
  basis             text not null,
  detail            jsonb not null default '{}'::jsonb,
  is_demo           boolean not null default tci.demo_mode()
);
create index reserve_valuation_lines_valuation_idx on tci.reserve_valuation_lines (valuation_id);

create function tci.reserve_rows_final() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'reserve_valuations'
     and to_jsonb(new) - array['cancelled_by', 'cancelled_at', 'cancel_reason']
       = to_jsonb(old) - array['cancelled_by', 'cancelled_at', 'cancel_reason']
     and to_jsonb(old) ->> 'cancelled_at' is null then
    return new;
  end if;
  raise exception 'reserve_rows_final: an estimate and a fixed calculation never change' using errcode = '42501';
end $$;

do $$
declare t text; v_def text;
begin
  foreach t in array array['claim_estimates', 'reserve_valuations', 'reserve_valuation_lines'] loop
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
      for each row execute function tci.reserve_rows_final()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''reinsurance_payments'',%' then
    raise exception '0117: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''reinsurance_payments'',',
    '''reinsurance_payments'', ''claim_estimates'', ''reserve_valuations'', ''reserve_valuation_lines'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
end $$;
revoke all on sequence tci.reserve_valuation_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The arithmetic: SECURITY INVOKER, the caller's policies decide
-- ---------------------------------------------------------------------------

create function tci.uzs_rate_on(p_ccy char(3), p_on date)
returns numeric language sql stable set search_path = '' as $$
  select case when p_ccy = 'UZS' then 1::numeric else (
    select r.rate_to_uzs from tci.fx_rates r
     where r.currency_code = p_ccy and r.rate_date <= p_on
     order by r.rate_date desc, (r.source = 'cbu') desc limit 1) end
$$;

-- Premium written on a policy up to a day: the minimum from the first day of
-- cover, or what the declared turnover has earned where that is more.
create function tci.policy_premium_written(p_policy_id uuid, p_on date)
returns numeric language sql stable set search_path = '' as $$
  select case when p.status in ('draft', 'annulled') or p.inception_date > p_on then 0
              else greatest(d.declared, case when p.premium_basis = 'as_declared' then 0 else coalesce(p.minimum_premium, 0) end) end
    from tci.policies p
    cross join lateral (select coalesce(sum(e.amount), 0) as declared from tci.premium_entries e
                         where e.policy_id = p.id and (e.computed_at at time zone 'Asia/Tashkent')::date <= p_on) d
   where p.id = p_policy_id
$$;

-- Earned of it: by the turnover declared, or by the time gone, the larger.
create function tci.policy_premium_earned(p_policy_id uuid, p_on date)
returns numeric language sql stable set search_path = '' as $$
  select case when p.status in ('draft', 'annulled') or p.inception_date > p_on then 0
              else greatest(d.declared, case when p.premium_basis = 'as_declared' then 0
                     else round(coalesce(p.minimum_premium, 0) * least(1, (p_on - p.inception_date + 1)::numeric
                                                                          / (p.expiry_date - p.inception_date + 1)), 2) end) end
    from tci.policies p
    cross join lateral (select coalesce(sum(e.amount), 0) as declared from tci.premium_entries e
                         where e.policy_id = p.id and (e.computed_at at time zone 'Asia/Tashkent')::date <= p_on) d
   where p.id = p_policy_id
$$;

-- (jit = off: as in 0113.)
create function tci.reserve_items(p_as_of date)
returns table (component text, policy_id uuid, claim_id uuid, notification_id uuid, entity_id uuid, currency_code char(3),
               statutory numeric, estimate numeric, ceded_statutory numeric, ceded_estimate numeric,
               rate_uzs numeric, loss_date date, basis text, detail jsonb)
language sql stable set search_path = '' set jit = off as $$
  with a as materialized (
    select (s.r ->> 'acquisition_pct')::numeric + (s.r ->> 'prevention_pct')::numeric as deducted,
           (s.r ->> 'handling_pct')::numeric as handling, (s.r ->> 'ibnr_min_pct')::numeric as ibnr_min,
           (s.r ->> 'loss_ratio_pct')::numeric as loss_ratio, (s.r ->> 'reporting_lag_months')::int as lag,
           s.r -> 'overdue_pct' as overdue
      from (select w.reserve_assumptions as r from tci.workflow_settings w
             where w.id and tci.has_role('commercial_underwriter', 'credit_underwriter', 'claims', 'admin')) s
  ), pol as materialized (
    select p.id, p.currency_code, p.status, p.expiry_date, w.written, w.year_before, w.earned, w.earned_before,
           round(w.written * (1 - a.deducted / 100), 2) as base,
           round(greatest(w.written - w.year_before, 0) * (1 - a.deducted / 100), 2) as base_year,
           coalesce(t.cession_pct, 0) / 100 as cession, coalesce(t.commission_pct, 0) / 100 as commission,
           tci.uzs_rate_on(p.currency_code, p_as_of) as rate
      from tci.policies p cross join a
      cross join lateral (select tci.policy_premium_written(p.id, p_as_of) as written,
                                 tci.policy_premium_written(p.id, (p_as_of - interval '12 months')::date) as year_before,
                                 tci.policy_premium_earned(p.id, p_as_of) as earned,
                                 tci.policy_premium_earned(p.id, (p_as_of - make_interval(months => a.lag))::date) as earned_before) w
      left join tci.reinsurance_treaties t
        on t.id = tci.reinsurance_treaty_for('quota_share', p.inception_date, p.inception_date, p.is_demo)
     where p.is_demo = tci.demo_mode() and p.status not in ('draft', 'annulled') and p.inception_date <= p_as_of
  ), premium as (
    select 'unearned'::text as component, pol.*,
           case when pol.expiry_date > p_as_of and pol.status <> 'cancelled' then pol.base else 0 end as statutory,
           case when pol.expiry_date > p_as_of and pol.status <> 'cancelled' then greatest(pol.written - pol.earned, 0) else 0 end as estimate,
           'premium'::text as basis,
           jsonb_build_object('written', pol.written, 'earned', pol.earned, 'base', pol.base, 'expiry_date', pol.expiry_date) as detail
      from pol
    union all
    select 'ibnr', pol.*, round(pol.base_year * a.ibnr_min / 100, 2),
           round(greatest(pol.earned - pol.earned_before, 0) * a.loss_ratio / 100, 2), 'premium',
           jsonb_build_object('base_year', pol.base_year, 'earned_recent', greatest(pol.earned - pol.earned_before, 0))
      from pol cross join a
  ), cl as materialized (  -- every claim filed by the day on a loss that had happened by then
    select c.id as claim_id, c.policy_id, c.entity_id, c.currency_code, c.status, c.approved_indemnity, d.loss_date, p.is_demo, p.inception_date,
           e.loss_amount, e.recovery_amount, coalesce(pay.to_day, 0) as paid, coalesce(pay.total, 0) as paid_total,
           coalesce(rec.to_day, 0) as recovered, inv.terms, inv.n, inv.judged,
           case when c.approved_indemnity is null and c.status in ('submitted', 'under_assessment', 'info_requested') then
             least(round(coalesce(c.claimed_amount, inv.owed, 0) * tp.insured_percentage / 100, 2),
                   greatest(tci.max_liability_of(tp.max_liability_amount, tp.max_liability_premium_multiple, tp.minimum_premium)
                            - tci.policy_liability_consumed(c.policy_id, c.id), 0)) end as largest
      from tci.claims c
      join tci.policies p on p.id = c.policy_id
      left join tci.overdue_notifications o on o.id = c.overdue_notification_id
      cross join lateral (select coalesce(o.first_due_date, (c.filed_at at time zone 'Asia/Tashkent')::date) as loss_date) d
      cross join lateral tci.policy_terms_at(c.policy_id, tci.claim_terms_date(c.id)) tp
      cross join lateral (select max(i.payment_terms_days) as terms, count(*) as n, count(v.claim_invoice_id) as judged, sum(i.outstanding_amount) as owed
                            from tci.claim_invoices i left join tci.claim_invoice_verdicts v on v.claim_invoice_id = i.id where i.claim_id = c.id) inv
      left join lateral (select x.loss_amount, x.recovery_amount from tci.claim_estimates x where x.claim_id = c.id
                          order by x.created_at desc limit 1) e on true
      left join lateral (select sum(x.amount) as total, sum(x.amount) filter (where x.paid_at <= p_as_of) as to_day
                           from tci.claim_payments x where x.claim_id = c.id) pay on true
      left join lateral (select sum(x.insurer_share) filter (where x.received_at <= p_as_of) as to_day
                           from tci.recoveries x where x.claim_id = c.id) rec on true
     where c.is_demo = tci.demo_mode() and c.status not in ('draft', 'withdrawn')
       and (c.filed_at at time zone 'Asia/Tashkent')::date <= p_as_of and d.loss_date <= p_as_of
  ), loss as materialized (
    select 'reported'::text as component, cl.policy_id, cl.claim_id, null::uuid as notification_id, cl.entity_id, cl.currency_code, cl.loss_date,
           cl.is_demo, cl.inception_date, cl.terms, cl.paid - cl.recovered as prior, coalesce(cl.recovery_amount, 0) as recovery, x.*,
           jsonb_build_object('paid', cl.paid, 'approved', cl.approved_indemnity, 'status', cl.status) as detail
      from cl cross join lateral (
        select case when cl.status = 'declined' then 0
                    when cl.approved_indemnity is not null
                      then greatest(case when cl.status = 'closed' then cl.paid_total else cl.approved_indemnity end - cl.paid, 0)
                    else coalesce(cl.largest, 0) end as statutory,
               case when cl.status = 'declined' then coalesce(cl.loss_amount, 0)
                    when cl.approved_indemnity is not null
                      then greatest(case when cl.status = 'closed' then cl.paid_total else cl.approved_indemnity end - cl.paid, 0)
                    when cl.largest is null then 0
                    when cl.loss_amount is not null then cl.loss_amount
                    when cl.n > 0 and cl.judged = cl.n then (tci.calculate_indemnity(cl.claim_id) ->> 'payable')::numeric
                    else cl.largest end as estimate,
               case when cl.status = 'declined' then 'dispute'
                    when cl.approved_indemnity is not null then 'approved'
                    when cl.loss_amount is not null then 'handler'
                    when cl.n > 0 and cl.judged = cl.n then 'calculated'
                    else 'claimed' end as basis) x
    union all  -- an overdue account reported to us, no claim yet
    select 'notified', o.policy_id, null, o.id, o.entity_id, o.currency_code, o.first_due_date, o.is_demo, p.inception_date, null, 0, 0,
           0, round(case when y.covered < coalesce(tp.nql_amount, 0) then 0 else y.covered end * tp.insured_percentage / 100 * y.pct / 100, 2), 'overdue',
           jsonb_build_object('overdue', o.overdue_amount, 'covered', y.covered, 'days', p_as_of - o.first_due_date, 'pct', y.pct)
      from tci.overdue_notifications o
      join tci.policies p on p.id = o.policy_id
      cross join a
      cross join lateral tci.policy_terms_at(o.policy_id, o.first_due_date) tp
      left join lateral tci.limit_in_force_at(o.policy_id, o.entity_id, o.first_due_date) l on true
      cross join lateral (
        select least(o.overdue_amount, case
                 when l.decision_id is null then coalesce(tp.discretionary_limit, 0) * tci.uzs_rate_on(p.currency_code, p_as_of)
                 when l.outcome in ('approved', 'partial') and l.within_validity then l.approved_amount * tci.uzs_rate_on(l.currency_code, p_as_of)
                 else 0 end / nullif(tci.uzs_rate_on(o.currency_code, p_as_of), 0)) as covered,
               (a.overdue ->> case when p_as_of - o.first_due_date <= 30 then 0 when p_as_of - o.first_due_date <= 90 then 1
                                   when p_as_of - o.first_due_date <= 180 then 2 else 3 end)::numeric as pct) y
     where o.is_demo = tci.demo_mode() and o.status in ('open', 'escalated_to_claim')
       and (o.reported_at at time zone 'Asia/Tashkent')::date <= p_as_of and o.first_due_date <= p_as_of
       and not exists (select 1 from tci.claims c where c.overdue_notification_id = o.id and c.status not in ('draft', 'withdrawn')
                                                    and (c.filed_at at time zone 'Asia/Tashkent')::date <= p_as_of)
  ), rl as (  -- the treaties a loss falls to, and the two bases as rows
    select l.*, b.kind, case b.kind when 'statutory' then l.statutory else l.estimate end as reserve, r.rate,
           q.id as qs_id, xl.id as xl_id
      from loss l
      cross join (values ('statutory'), ('estimate')) b(kind)
      cross join lateral (select tci.uzs_rate_on(l.currency_code, p_as_of) as rate) r
      cross join lateral (select tci.reinsurance_treaty_for('quota_share', l.inception_date, l.loss_date, l.is_demo) as id) q0
      cross join lateral (select case when tci.reinsurance_exclusion(q0.id, l.entity_id, l.terms, l.loss_date) is null then q0.id end as id) q
      cross join lateral (select tci.reinsurance_treaty_for('excess_of_loss', l.inception_date, l.loss_date, l.is_demo) as id) x0
      cross join lateral (select case when tci.reinsurance_exclusion(x0.id, l.entity_id, l.terms, l.loss_date) is null then x0.id end as id) xl
  ), rq as (  -- the quota share takes its part up to the capacity for the buyer
    select rl.*, coalesce(t.cession_pct / 100 * case
             when sum((rl.prior + rl.reserve) * rl.rate) over w > 0
               then least(1, coalesce(tci.reinsurance_buyer_cap_uzs(rl.qs_id, rl.entity_id, rl.loss_date), 0)
                             / (sum((rl.prior + rl.reserve) * rl.rate) over w)) else 1 end, 0) as qs_share
      from rl left join tci.reinsurance_treaties t on t.id = rl.qs_id
    window w as (partition by rl.kind, rl.entity_id, rl.qs_id)
  ), xb as (  -- the excess of loss pays on the buyer's net loss, above what it has already paid
    select rq.kind, rq.entity_id, rq.xl_id, sum(rq.reserve * (1 - rq.qs_share) * rq.rate) as net,
           tci.reinsurance_layers_pay_uzs(rq.xl_id, greatest(sum(rq.prior * (1 - rq.qs_share) * rq.rate), 0)) as before_,
           tci.reinsurance_layers_pay_uzs(rq.xl_id, greatest(sum((rq.prior + rq.reserve) * (1 - rq.qs_share) * rq.rate), 0)) as after_
      from rq where rq.xl_id is not null group by rq.kind, rq.entity_id, rq.xl_id
  ), xs as (  -- and over all buyers no more than its limits with their reinstatements
    select xb.kind, xb.entity_id, xb.xl_id, xb.net,
           greatest(xb.after_ - xb.before_, 0) * case
             when g.aggregate is null or sum(greatest(xb.after_ - xb.before_, 0)) over w <= greatest(g.aggregate - sum(xb.before_) over w, 0) then 1
             else greatest(g.aggregate - sum(xb.before_) over w, 0) / nullif(sum(greatest(xb.after_ - xb.before_, 0)) over w, 0) end as pays
      from xb
      cross join lateral (select case when bool_or(y.reinstatements is null) then null
                                      else sum(y.layer_limit * (1 + y.reinstatements)) * tci.latest_uzs_rate(t.currency_code) end as aggregate
                            from tci.reinsurance_treaties t join tci.reinsurance_treaty_layers y on y.treaty_id = t.id and y.active
                           where t.id = xb.xl_id group by t.currency_code) g
    window w as (partition by xb.kind, xb.xl_id)
  ), ceded as (
    select rq.component, rq.claim_id, rq.notification_id, rq.kind, rq.qs_share,
           round(rq.reserve * rq.qs_share + case when xs.net > 0
             then xs.pays * rq.reserve * (1 - rq.qs_share) / xs.net else 0 end, 2) as part
      from rq left join xs on xs.kind = rq.kind and xs.entity_id = rq.entity_id and xs.xl_id = rq.xl_id
  ), full_loss as (
    select l.*, tci.uzs_rate_on(l.currency_code, p_as_of) as rate, s.part as ceded_s, e.part as ceded_e, e.qs_share
      from loss l
      join ceded s on s.kind = 'statutory' and s.component = l.component and coalesce(s.claim_id, s.notification_id) = coalesce(l.claim_id, l.notification_id)
      join ceded e on e.kind = 'estimate' and e.component = l.component and coalesce(e.claim_id, e.notification_id) = coalesce(l.claim_id, l.notification_id)
  ), all_ as (
    select x.component, x.id as policy_id, null::uuid as claim_id, null::uuid as notification_id, null::uuid as entity_id, x.currency_code, x.statutory, x.estimate,
           round(x.statutory * x.cession * (1 - x.commission), 2) as ceded_statutory,
           round(x.estimate * x.cession * case when x.component = 'unearned' then 1 - x.commission else 1 end, 2) as ceded_estimate,
           x.rate as rate_uzs, null::date as loss_date, x.basis, x.detail
      from premium x
    union all
    select f.component, f.policy_id, f.claim_id, f.notification_id, f.entity_id, f.currency_code, f.statutory, f.estimate, f.ceded_s, f.ceded_e,
           f.rate, f.loss_date, f.basis, f.detail
      from full_loss f
    union all
    select 'handling', f.policy_id, f.claim_id, f.notification_id, f.entity_id, f.currency_code,
           round(f.statutory * a.handling / 100, 2), round(f.estimate * a.handling / 100, 2), 0, 0, f.rate, f.loss_date, f.component, '{}'::jsonb
      from full_loss f cross join a
    union all  -- shown apart: money we expect back, never a reserve
    select 'recovery', f.policy_id, f.claim_id, null, f.entity_id, f.currency_code, 0, f.recovery, 0, round(f.recovery * f.qs_share, 2),
           f.rate, f.loss_date, 'handler', '{}'::jsonb
      from full_loss f where f.recovery > 0 and f.detail ->> 'status' <> 'closed'
  )
  select all_.* from all_ cross join a where all_.statutory <> 0 or all_.estimate <> 0
$$;

-- The same with the names a person reads.
create function tci.reserve_position(p_as_of date)
returns table (component text, policy_id uuid, claim_id uuid, notification_id uuid, entity_id uuid, currency_code char(3),
               statutory numeric, estimate numeric, ceded_statutory numeric, ceded_estimate numeric,
               rate_uzs numeric, loss_date date, basis text, detail jsonb,
               policy_number text, policyholder text, claim_number text, buyer text)
language sql stable set search_path = '' set jit = off as $$
  select i.*, p.policy_number, h.name, c.claim_number, b.name
    from tci.reserve_items(p_as_of) i
    join tci.policies p on p.id = i.policy_id
    join tci.legal_entities h on h.id = p.entity_id
    left join tci.claims c on c.id = i.claim_id
    left join tci.legal_entities b on b.id = i.entity_id
$$;

create view tci.v_reserve_valuation_lines with (security_invoker = true) as
  select l.*, p.policy_number, h.name as policyholder, c.claim_number, b.name as buyer
    from tci.reserve_valuation_lines l
    join tci.policies p on p.id = l.policy_id
    join tci.legal_entities h on h.id = p.entity_id
    left join tci.claims c on c.id = l.claim_id
    left join tci.legal_entities b on b.id = l.entity_id;

create view tci.v_reserve_valuations with (security_invoker = true) as
  select v.id, v.valuation_number, v.as_of, v.assumptions, v.note, v.created_at, v.cancelled_at, v.cancel_reason, u.full_name as created_by_name,
         coalesce(t.components, '[]'::jsonb) as components,
         v.cancelled_at is null and not exists (select 1 from tci.reserve_valuations n
                                                 where n.cancelled_at is null and n.is_demo = v.is_demo and n.as_of > v.as_of) as may_cancel
    from tci.reserve_valuations v
    left join tci.user_profiles u on u.user_id = v.created_by
    left join lateral (
      select jsonb_agg(to_jsonb(x)) as components from (
        select l.component, round(sum(l.statutory * l.rate_uzs), 2) as statutory, round(sum(l.estimate * l.rate_uzs), 2) as estimate,
               round(sum(l.ceded_statutory * l.rate_uzs), 2) as ceded_statutory, round(sum(l.ceded_estimate * l.rate_uzs), 2) as ceded_estimate
          from tci.reserve_valuation_lines l where l.valuation_id = v.id group by l.component) x) t on true;

-- How the losses reserved on a day turned out: what was paid on them since and
-- what is still expected today, at that day's rates, against what was put by.
create function tci.reserve_runoff()
returns table (valuation_id uuid, as_of date, reserved numeric, paid_since numeric, remaining numeric, result numeric)
language sql stable set search_path = '' set jit = off as $$
  with today_ as materialized (
    select i.currency_code, i.loss_date, i.estimate from tci.reserve_items(tci.offer_today()) i where i.component in ('reported', 'notified')
  ), v as (
    select x.id, x.as_of,
           (select coalesce(sum(l.estimate * l.rate_uzs), 0) from tci.reserve_valuation_lines l
             where l.valuation_id = x.id and l.component in ('reported', 'notified', 'ibnr')) as reserved,
           (select coalesce(sum(y.amount * tci.uzs_rate_on(y.currency_code, x.as_of)), 0)
              from tci.claim_payments y join tci.claims c on c.id = y.claim_id
              left join tci.overdue_notifications o on o.id = c.overdue_notification_id
             where y.paid_at > x.as_of and c.is_demo = x.is_demo
               and coalesce(o.first_due_date, (c.filed_at at time zone 'Asia/Tashkent')::date) <= x.as_of) as paid_since,
           (select coalesce(sum(t.estimate * tci.uzs_rate_on(t.currency_code, x.as_of)), 0) from today_ t where t.loss_date <= x.as_of) as remaining
      from tci.reserve_valuations x where x.cancelled_at is null and x.is_demo = tci.demo_mode()
  )
  select v.id, v.as_of, round(v.reserved, 2), round(v.paid_since, 2), round(v.remaining, 2), round(v.reserved - v.paid_since - v.remaining, 2) from v
$$;

-- ---------------------------------------------------------------------------
-- Writing: SECURITY DEFINER, no API role writes these tables
-- ---------------------------------------------------------------------------

create function tci.set_claim_estimate(p_claim_id uuid, p_loss numeric, p_recovery numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_c  tci.claims%rowtype;
  v_id uuid;
begin
  perform tci.require_role('claims');
  select * into v_c from tci.claims where id = p_claim_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'claim not found' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'estimate_reason_required: say what the estimate rests on' using errcode = 'P0001';
  end if;
  if p_loss is not null and v_c.status not in ('submitted', 'under_assessment', 'info_requested', 'declined') then
    raise exception 'estimate_loss_status: an approved claim is reserved at what is still unpaid' using errcode = 'P0001';
  end if;
  if p_recovery is not null and not exists (select 1 from tci.claim_payments x where x.claim_id = p_claim_id) then
    raise exception 'estimate_recovery_unpaid: nothing was paid on this claim yet' using errcode = 'P0001';
  end if;
  if p_loss < 0 or p_recovery < 0 or p_loss > coalesce(v_c.claimed_amount, p_loss) then
    raise exception 'estimate_amount: between zero and the amount claimed' using errcode = 'P0001';
  end if;
  insert into tci.claim_estimates (claim_id, loss_amount, recovery_amount, currency_code, reason)
  values (p_claim_id, p_loss, p_recovery, v_c.currency_code, btrim(p_reason)) returning id into v_id;
  return v_id;
end $$;

create function tci.fix_reserve_valuation(p_as_of date, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid;
  v_ccy text;
begin
  perform tci.require_role('commercial_underwriter');
  if p_as_of is null or p_as_of > tci.offer_today() or p_as_of < tci.offer_today() - 200 then
    raise exception 'valuation_day: a day within the last two hundred' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.reserve_valuations v where v.cancelled_at is null and v.is_demo = tci.demo_mode() and v.as_of >= p_as_of) then
    raise exception 'valuation_exists: this day, or a later one, is already calculated' using errcode = 'P0001';
  end if;
  insert into tci.reserve_valuations (as_of, assumptions, note)
  select p_as_of, w.reserve_assumptions, nullif(btrim(coalesce(p_note, '')), '') from tci.workflow_settings w where w.id
  returning id into v_id;
  select min(i.currency_code) into v_ccy from tci.reserve_items(p_as_of) i where i.rate_uzs is null;
  if v_ccy is not null then
    raise exception 'valuation_rate_missing: no exchange rate for % on that day', v_ccy using errcode = 'P0001';
  end if;
  insert into tci.reserve_valuation_lines
    (valuation_id, component, policy_id, claim_id, notification_id, entity_id, currency_code,
     statutory, estimate, ceded_statutory, ceded_estimate, rate_uzs, loss_date, basis, detail)
  select v_id, i.component, i.policy_id, i.claim_id, i.notification_id, i.entity_id, i.currency_code,
         i.statutory, i.estimate, i.ceded_statutory, i.ceded_estimate, i.rate_uzs, i.loss_date, i.basis, i.detail
    from tci.reserve_items(p_as_of) i;
  perform tci.begin_trusted_call();
  perform tci.close_tasks(array['reserve_valuation_due']::tci.task_type[], tci.reserve_task_object(p_as_of, tci.demo_mode()));
  return v_id;
end $$;

create function tci.cancel_reserve_valuation(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter');
  perform 1 from tci.reserve_valuations v where v.id = p_id and v.is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'calculation not found' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'valuation_reason_required: say why' using errcode = 'P0001';
  end if;
  if not (select v.may_cancel from tci.v_reserve_valuations v where v.id = p_id) then
    raise exception 'valuation_not_cancellable: only the latest calculation is cancelled' using errcode = 'P0001';
  end if;
  update tci.reserve_valuations set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = btrim(p_reason) where id = p_id;
end $$;

-- ---------------------------------------------------------------------------
-- The Agenda: a quarter is over and its reserves are not calculated. Opened
-- and closed when it is read, no cron.
--   reserve_valuation_due  commercial_underwriter  normal, late: high  AUTO
-- ---------------------------------------------------------------------------

-- A reporting day has no row of its own until it is calculated.
create function tci.reserve_task_object(p_as_of date, p_demo boolean)
returns uuid language sql immutable set search_path = '' as $$
  select md5('reserve/' || extract(epoch from p_as_of)::bigint || '/' || p_demo)::uuid
$$;

create function tci.refresh_reserve_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_day  constant date := (date_trunc('quarter', tci.offer_today()::timestamp) - interval '1 day')::date;
  v_demo constant boolean := tci.demo_mode();
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.status = 'open' and t.task_type = 'reserve_valuation_due' and t.is_demo = v_demo
     and (t.object_id <> tci.reserve_task_object(v_day, v_demo)
          or exists (select 1 from tci.reserve_valuations v where v.cancelled_at is null and v.is_demo = v_demo and v.as_of >= v_day));
  if exists (select 1 from tci.reserve_valuations v where v.cancelled_at is null and v.is_demo = v_demo and v.as_of >= v_day)
     or not exists (select 1 from tci.policies p where p.is_demo = v_demo and p.status not in ('draft', 'annulled') and p.inception_date <= v_day) then
    return 0;
  end if;
  perform tci.open_task('reserve_valuation_due', 'reserve_valuation', tci.reserve_task_object(v_day, v_demo), 'agenda.tasks.reserve_valuation_due',
    jsonb_build_object('as_of', v_day), 'commercial_underwriter'::tci.user_role, null,
    (v_day + 20 + time '23:59') at time zone 'Asia/Tashkent',
    case when v_day + 20 < tci.offer_today() then 'high' else 'normal' end::tci.task_priority, null);
  return 1;
end $$;

do $$
declare
  v_def text;
  v_a   constant text := 'v_opened := v_opened + tci.refresh_reinsurance_tasks();';
begin
  v_def := replace(pg_get_functiondef('tci.refresh_agenda()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0117: refresh_agenda has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  v_opened := v_opened + tci.refresh_reserve_tasks();');
end $$;

do $$
declare f regprocedure; v text;
begin
  foreach f in array array[
    'tci.reserve_assumptions_valid(jsonb)', 'tci.set_reserve_assumptions(jsonb)', 'tci.uzs_rate_on(char, date)',
    'tci.policy_premium_written(uuid, date)', 'tci.policy_premium_earned(uuid, date)', 'tci.reserve_items(date)', 'tci.reserve_position(date)',
    'tci.reserve_runoff()', 'tci.set_claim_estimate(uuid, numeric, numeric, text)', 'tci.fix_reserve_valuation(date, text)',
    'tci.cancel_reserve_valuation(uuid, text)', 'tci.reserve_task_object(date, boolean)', 'tci.refresh_reserve_tasks()',
    'tci.reserve_rows_final()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach v in array array['v_reserve_valuations', 'v_reserve_valuation_lines'] loop
    execute format('revoke all on tci.%I from public, anon, authenticated', v);
    execute format('grant select on tci.%I to authenticated, service_role', v);
  end loop;
  if not exists (select 1 from tci.demo_links where tbl = 'reserve_valuation_lines' and parent = 'reserve_valuations') then
    raise exception '0117: the demo guard does not know the reserve tables';
  end if;
end $$;
