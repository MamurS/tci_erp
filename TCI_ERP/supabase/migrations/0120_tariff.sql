-- 0120_tariff.sql
--
-- What: the technical premium rate of a submission or a policy: what the
--       cover is expected to cost, step by step, and how the offered rate
--       compares with it; the assumptions (admin); and the calculation kept
--       when commercial underwriting finishes its review or a policy starts.
-- Why:  the rate was typed. Nothing said whether it pays for the risk.
--
-- The calculation, as credit insurers price a book (the rate is a per cent of
-- the insured turnover):
--   debt at risk     each buyer's limit × how much of it is used when a buyer
--                    fails; together never more than what the turnover leaves
--                    outstanding (turnover × payment terms / 365). What the
--                    named limits do not explain is owed by small buyers,
--                    covered under the discretionary limit only
--   expected claims  probability of default of the grade in force, raised by
--                    the sector and country loadings of 0085 × what the terms
--                    pay on that debt (NQL threshold, insured percentage,
--                    each-loss deductible: the order of tci.calculate_indemnity)
--   the year         what the aggregate first loss keeps with the policyholder
--                    and what the maximum liability cuts off, with the year's
--                    claims taken as exponentially distributed; less recoveries
--   own experience   the policyholder's incurred losses on covered turnover in
--                    the last years, weighed y / (y + k); y is the years insured,
--                    or fewer when they covered less than y times the turnover
--                    now priced: a small volume proves little
--   technical rate   (loss rate + safety) / (1 − expenses − commission −
--                    reinsurance − profit), never below the least rate
--   break-even rate  the same without safety and profit
--
-- Rules:
--   * it informs, it never refuses: no rate, submission or policy is stopped.
--   * one implementation: the screen asks this function with the terms being
--     typed, nothing is restated in the browser.
--   * a missing exchange rate or term is named, never read as zero.
--   * a kept calculation never changes. Clients never see any of it.

-- ---------------------------------------------------------------------------
-- The assumptions
-- ---------------------------------------------------------------------------

create function tci.tariff_assumptions_valid(p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  k      text;
  v      numeric;
  v_last numeric := 0;
begin
  foreach k in array tci.rating_scale_codes() loop
    v := (p -> 'default_pct' ->> k)::numeric;
    if v is null or v < v_last or v > 100 then return false; end if;
    v_last := v;
  end loop;
  foreach k in array array['unrated', 'small'] loop
    v := (p -> 'default_pct' ->> k)::numeric;
    if v is null or v < 0 or v > 100 then return false; end if;
  end loop;
  foreach k in array array['usage_pct', 'recovery_pct', 'safety_pct', 'expense_pct', 'acquisition_pct',
                           'reinsurance_pct', 'profit_pct', 'minimum_rate_pct', 'minimum_share_pct'] loop
    v := (p ->> k)::numeric;
    if v is null or v < 0 or v > 100 then return false; end if;
  end loop;
  return coalesce((p ->> 'usage_pct')::numeric > 0
     and (p ->> 'minimum_rate_pct')::numeric <= 10
     and (p ->> 'expense_pct')::numeric + (p ->> 'acquisition_pct')::numeric
         + (p ->> 'reinsurance_pct')::numeric + (p ->> 'profit_pct')::numeric <= 80
     and (p ->> 'experience_years')::numeric between 1 and 10
     and (p ->> 'credibility_years')::numeric between 1 and 50, false);
exception when invalid_text_representation or numeric_value_out_of_range then
  return false;
end $$;

-- Starting values: without the company's own statistics behind them.
alter table tci.workflow_settings add column tariff_assumptions jsonb not null default
  '{"default_pct": {"A1": 0.05, "A2": 0.15, "B1": 0.4, "B2": 0.9, "C1": 2, "C2": 5, "D": 12, "unrated": 1.5, "small": 0.5},
    "usage_pct": 60, "recovery_pct": 20, "experience_years": 5, "credibility_years": 5,
    "safety_pct": 10, "expense_pct": 15, "acquisition_pct": 10, "reinsurance_pct": 5, "profit_pct": 10,
    "minimum_rate_pct": 0.05, "minimum_share_pct": 80}'::jsonb,
  add constraint workflow_settings_tariff_assumptions check (tci.tariff_assumptions_valid(tariff_assumptions));

create function tci.set_tariff_assumptions(p_assumptions jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if not tci.tariff_assumptions_valid(p_assumptions) then
    raise exception 'tariff_assumptions_invalid: a worse grade never defaults less, the loadings together at most 80 %%'
      using errcode = 'P0001';
  end if;
  update tci.workflow_settings
     set tariff_assumptions = (select jsonb_object_agg(e.key, e.value) from jsonb_each(p_assumptions) e
                                where e.key in ('default_pct', 'usage_pct', 'recovery_pct', 'experience_years', 'credibility_years',
                                                'safety_pct', 'expense_pct', 'acquisition_pct', 'reinsurance_pct', 'profit_pct',
                                                'minimum_rate_pct', 'minimum_share_pct')),
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  return (select tariff_assumptions from tci.workflow_settings where id);
end $$;

-- ---------------------------------------------------------------------------
-- The calculation. SECURITY DEFINER: the country category and the sector
-- grade are closed to the API roles; the callers below hold the gates and
-- the check of the demo world.
-- ---------------------------------------------------------------------------

create function tci.tariff_calculate(p_submission uuid, p_policy uuid, p_terms jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a          jsonb;
  t          jsonb;
  v_holder   uuid;
  v_source   uuid := p_policy;
  v_ccy      char(3);
  v_fx       numeric;
  v_ins      numeric;
  v_nql      numeric;
  v_ded      numeric;
  v_afl      numeric;
  v_cap      numeric;
  v_dl       numeric;
  v_turnover numeric;
  v_rate     numeric;
  v_max_days numeric;
  v_days     numeric;
  v_usage    numeric;
  v_keep     numeric;          -- what is left after recoveries
  v_buyers   jsonb;
  v_named    numeric;          -- debt behind the named limits
  v_open     numeric;          -- debt the turnover leaves outstanding
  v_factor   numeric := 1;
  v_small    numeric := 0;
  v_size     numeric;
  v_count    numeric;
  v_paid     numeric;          -- what the terms pay on one small debt
  v_small_pd numeric;
  v_claims   numeric;          -- expected number of claims in the year
  v_gross    numeric;          -- expected claims before the aggregates
  v_mean     numeric;
  v_net      numeric;
  v_model    numeric;
  v_exp      jsonb;
  v_covered  numeric;
  v_incurred numeric;
  v_years    numeric;
  v_exp_fx   integer;
  v_seen     numeric;          -- years of experience, by time and by volume
  v_burn     numeric;
  v_z        numeric := 0;
  v_loss     numeric;
  v_costs    numeric;
  v_load     numeric;
  v_raw      numeric;
  v_tech     numeric;
  v_even     numeric;
  v_missing  text[];
begin
  select w.tariff_assumptions into a from tci.workflow_settings w where w.id;
  if p_submission is not null then
    select r.entity_id, to_jsonb(r) into v_holder, t from tci.insurance_requests r where r.id = p_submission;
  else
    select p.entity_id, to_jsonb(p) into v_holder, t from tci.policies p where p.id = p_policy;
    -- a renewal still in draft carries no limits of its own yet
    if not exists (select 1 from tci.v_effective_limits v where v.policy_id = p_policy) and t ->> 'renewed_from_id' is not null then
      v_source := (t ->> 'renewed_from_id')::uuid;
    end if;
  end if;
  if v_holder is null then
    raise exception 'nothing to price: not found' using errcode = 'P0002';
  end if;
  t := t || coalesce(p_terms, '{}'::jsonb);

  v_ccy      := nullif(t ->> 'currency_code', '');
  v_fx       := tci.latest_uzs_rate(v_ccy);
  v_ins      := (t ->> 'insured_percentage')::numeric / 100;
  v_nql      := coalesce((t ->> 'nql_amount')::numeric, 0);
  v_ded      := coalesce((t ->> 'deductible_each_loss')::numeric, 0);
  v_afl      := coalesce((t ->> 'aggregate_first_loss')::numeric, 0);
  v_cap      := tci.max_liability_of((t ->> 'max_liability_amount')::numeric, (t ->> 'max_liability_premium_multiple')::numeric,
                                     (t ->> 'minimum_premium')::numeric);
  v_dl       := (t ->> 'discretionary_limit')::numeric;
  v_turnover := nullif((t ->> 'estimated_annual_turnover')::numeric, 0);
  v_rate     := (t ->> 'premium_rate_pct')::numeric;
  v_max_days := (t ->> 'max_payment_terms_days')::numeric;
  v_usage    := (a ->> 'usage_pct')::numeric / 100;
  v_keep     := 1 - (a ->> 'recovery_pct')::numeric / 100;

  -- ------------------------------------------------ the buyers and their debt
  with src as (
    select b.entity_id, coalesce(e.name, b.proposed_name) as name, e.country_code,
           case when d.outcome in ('approved', 'partial') then d.approved_amount else b.requested_amount end as amount,
           case when d.outcome in ('approved', 'partial') then d.currency_code::text else t ->> 'currency_code' end as ccy,
           coalesce(d.payment_terms_days, b.requested_payment_terms_days)::numeric as days,
           case when d.outcome in ('approved', 'partial') then 'approved'
                when d.outcome is not null then 'declined' else 'requested' end as state
      from tci.insurance_request_buyers b
      left join tci.legal_entities e on e.id = b.entity_id
      left join tci.v_effective_limits d on d.insurance_request_id = p_submission and d.entity_id = b.entity_id
     where p_submission is not null and b.request_id = p_submission
    union all
    select d.entity_id, e.name, e.country_code, d.approved_amount, d.currency_code::text, d.payment_terms_days::numeric, 'approved'
      from tci.v_effective_limits d join tci.legal_entities e on e.id = d.entity_id
     where p_policy is not null and d.policy_id = v_source and d.outcome in ('approved', 'partial')
  ), facts as (
    select s.*,
           case when s.state = 'declined' then 'declined'
                when tci.cover_block_internal(s.entity_id) is not null then 'blocked'
                when s.amount * tci.latest_uzs_rate(s.ccy::char(3)) / nullif(v_fx, 0) is null and s.ccy is distinct from v_ccy::text then 'no_rate'
                else s.state end as status,
           coalesce((select c.rating_grade from tci.credit_assessments c where c.entity_id = s.entity_id
                      order by c.created_at desc limit 1), 'unrated') as grade,
           coalesce((select x.premium_loading_pct from tci.risk_adjustment_settings x
                      where x.dimension = 'sector' and x.key = tci.entity_sector_grade(s.entity_id)), 0) as sector_pct,
           -- the country part is silent until an OECD list or an internal category exists, as in the cover matrix
           case when s.country_code is null or ((tci.oecd_latest_import()).id is null
                      and not exists (select 1 from tci.country_risk_overrides o where o.country_code = s.country_code
                                         and o.status = 'approved' and o.is_demo = tci.demo_mode())) then 0
                else coalesce((select x.premium_loading_pct from tci.risk_adjustment_settings x where x.dimension = 'country'
                                  and x.key = coalesce((select r.category::text from tci.country_risk(s.country_code) r), 'unclassified')), 0)
           end as country_pct
      from src s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'entity_id', f.entity_id, 'name', f.name, 'grade', f.grade, 'status', f.status, 'days', f.days,
           'loading_pct', f.sector_pct + f.country_pct,
           'default_pct', round(least(100, coalesce((a -> 'default_pct' ->> f.grade)::numeric, (a -> 'default_pct' ->> 'unrated')::numeric)
                                      * (1 + (f.sector_pct + f.country_pct) / 100)), 4),
           'limit', case when f.status in ('approved', 'requested')
                         then round(case when f.ccy = v_ccy::text then f.amount
                                         else f.amount * tci.latest_uzs_rate(f.ccy::char(3)) / v_fx end, 2) end)), '[]'::jsonb)
    into v_buyers from facts f;

  select coalesce(sum((b ->> 'limit')::numeric), 0) * v_usage,
         sum((b ->> 'limit')::numeric * least(coalesce((b ->> 'days')::numeric, v_max_days), coalesce(v_max_days, (b ->> 'days')::numeric)))
           / nullif(sum((b ->> 'limit')::numeric), 0)
    into v_named, v_days
    from jsonb_array_elements(v_buyers) b where b ->> 'limit' is not null;
  v_days := coalesce(v_days, v_max_days);
  v_open := v_turnover * v_days / 365;
  if v_open is not null and v_named > v_open then
    v_factor := v_open / v_named;
  end if;

  -- ------------------------------------------------ what the terms pay
  select coalesce(jsonb_agg(x.line || jsonb_build_object('debt', round(x.debt, 2), 'claim', round(x.claim, 2),
             'expected', round(x.claim * (x.line ->> 'default_pct')::numeric / 100, 2))
           order by x.claim * (x.line ->> 'default_pct')::numeric desc nulls last, x.line ->> 'name'), '[]'::jsonb),
         coalesce(sum((x.line ->> 'default_pct')::numeric / 100) filter (where x.claim > 0), 0),
         coalesce(sum(x.claim * (x.line ->> 'default_pct')::numeric / 100), 0)
    into v_buyers, v_claims, v_gross
    from (select y.line, y.debt,
                 case when y.debt is null then null when y.debt < v_nql then 0 else greatest(y.debt * v_ins - v_ded, 0) end as claim
            from (select b as line, (b ->> 'limit')::numeric * v_usage * v_factor as debt from jsonb_array_elements(v_buyers) b) y) x;

  v_small_pd := (a -> 'default_pct' ->> 'small')::numeric;
  if v_dl > 0 and v_open > v_named then
    v_small  := v_open - v_named;
    v_size   := least(v_dl * v_usage, v_small);
    v_count  := v_small / v_size;
    v_paid   := case when v_size < v_nql then 0 else greatest(v_size * v_ins - v_ded, 0) end;
    v_gross  := v_gross + coalesce(v_count * v_paid * v_small_pd / 100, 0);
    v_claims := v_claims + case when v_paid > 0 then v_count * v_small_pd / 100 else 0 end;
  end if;

  -- ------------------------------------------------ the year as a whole
  if v_gross > 0 then
    v_mean := v_gross / (1 - exp(-least(v_claims, 700)));
    v_net := v_gross * (exp(-least(v_afl / v_mean, 700))
                        - case when v_cap is null then 0 else exp(-least((v_afl + v_cap) / v_mean, 700)) end) * v_keep;
  else
    v_net := 0;
  end if;
  v_model := v_net / v_turnover * 100;

  -- ------------------------------------------------ the policyholder's own experience
  with own as (
    select p.id, p.currency_code, tci.latest_uzs_rate(p.currency_code) as fx,
           daterange(p.inception_date, least(p.expiry_date, tci.offer_today()), '[]') as days,
           coalesce((select sum(x.covered_turnover) from tci.premium_entries x where x.policy_id = p.id), 0) as covered,
           greatest(coalesce((select v.incurred from tci.v_policy_portfolio v where v.policy_id = p.id), 0), 0) as incurred
      from tci.policies p
     where p.entity_id = v_holder and p.status not in ('draft', 'annulled') and p.inception_date <= tci.offer_today()
       and p.inception_date > tci.offer_today() - ((a ->> 'experience_years')::numeric * 365.25)::integer
  )
  select coalesce(sum(o.covered * o.fx), 0), coalesce(sum(o.incurred * o.fx), 0),
         count(*) filter (where o.fx is null and (o.covered > 0 or o.incurred > 0)),
         coalesce((select sum(upper(r) - lower(r)) from unnest((select range_agg(z.days) from own z)) r), 0) / 365.25,
         jsonb_build_object('policies', count(*))
    into v_covered, v_incurred, v_exp_fx, v_years, v_exp
    from own o;
  if v_covered > 0 then
    v_burn := v_incurred / v_covered * 100;
    v_seen := least(v_years, v_covered / nullif(v_turnover * v_fx, 0));
    v_z := coalesce(v_seen / (v_seen + (a ->> 'credibility_years')::numeric), 0);
  end if;

  -- ------------------------------------------------ from the loss to the rate
  v_missing := array_remove(array[
    case when v_ccy is null then 'currency_code' end,
    case when v_turnover is null then 'estimated_annual_turnover' end,
    case when v_ins is null then 'insured_percentage' end,
    case when v_turnover is not null and v_days is null then 'max_payment_terms_days' end], null);
  if v_missing = '{}' then
    v_loss  := (1 - v_z) * v_model + v_z * coalesce(v_burn, 0);
    v_costs := ((a ->> 'expense_pct')::numeric + (a ->> 'acquisition_pct')::numeric + (a ->> 'reinsurance_pct')::numeric) / 100;
    v_load  := v_costs + (a ->> 'profit_pct')::numeric / 100;
    v_raw   := v_loss * (1 + (a ->> 'safety_pct')::numeric / 100) / (1 - v_load);
    v_tech  := round(greatest(v_raw, (a ->> 'minimum_rate_pct')::numeric), 3);
    v_even  := round(v_loss / (1 - v_costs), 3);
  end if;

  return jsonb_build_object(
    'currency', v_ccy, 'missing', to_jsonb(v_missing),
    'offered_rate', v_rate, 'technical_rate', v_tech, 'break_even_rate', v_even,
    'verdict', case when v_tech is null or v_rate is null then null
                    when v_rate >= v_tech then 'enough' when v_rate >= v_even then 'thin' else 'short' end,
    'technical_premium', round(v_turnover * v_tech / 100, 2),
    'offered_premium', round(v_turnover * v_rate / 100, 2),
    'minimum_premium', round(v_turnover * v_tech / 100 * (a ->> 'minimum_share_pct')::numeric / 100, 0),
    'loss_ratio_pct', round(v_loss / nullif(v_rate, 0) * 100, 1),
    'parts', case when v_tech is not null then jsonb_build_object(
        'loss', round(v_loss, 5), 'safety', round(v_loss * (a ->> 'safety_pct')::numeric / 100, 5),
        'expenses', round(v_raw * (a ->> 'expense_pct')::numeric / 100, 5),
        'acquisition', round(v_raw * (a ->> 'acquisition_pct')::numeric / 100, 5),
        'reinsurance', round(v_raw * (a ->> 'reinsurance_pct')::numeric / 100, 5),
        'profit', round(v_raw * (a ->> 'profit_pct')::numeric / 100, 5),
        'floor', round(greatest((a ->> 'minimum_rate_pct')::numeric - v_raw, 0), 5)) end,
    'model', jsonb_build_object('turnover', v_turnover, 'days', round(v_days, 0), 'outstanding', round(v_open, 2),
        'named_debt', round(v_named * v_factor, 2), 'capped', v_factor < 1,
        'small_debt', round(v_small, 2), 'small_size', round(v_size, 2), 'small_default_pct', v_small_pd,
        'small_expected', round(v_count * v_paid * v_small_pd / 100, 2), 'small_uncovered', coalesce(v_open > v_named and coalesce(v_dl, 0) = 0, false),
        'claims_expected', round(v_claims, 3), 'gross', round(v_gross, 2), 'net', round(v_net, 2),
        'aggregates', v_afl > 0 or v_cap is not null, 'rate', round(v_model, 5)),
    'experience', v_exp || jsonb_build_object('years', round(v_years, 1), 'counted_years', round(v_seen, 1), 'covered_turnover', round(v_covered / v_fx, 2),
        'incurred', round(v_incurred / v_fx, 2), 'rate', round(v_burn, 5), 'weight_pct', round(v_z * 100, 0), 'rates_missing', v_exp_fx),
    'buyers', v_buyers,
    'terms', (select jsonb_object_agg(k, t -> k) from unnest(array['currency_code', 'insured_percentage', 'nql_amount',
        'deductible_each_loss', 'aggregate_first_loss', 'max_liability_amount', 'max_liability_premium_multiple', 'minimum_premium',
        'estimated_annual_turnover', 'premium_rate_pct', 'discretionary_limit', 'max_payment_terms_days']) k),
    'assumptions', a);
end $$;

create function tci.tariff_quote(p_submission uuid, p_policy uuid, p_terms jsonb default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter', 'sales', 'admin');
  if (p_submission is null) = (p_policy is null) then
    raise exception 'tariff_scope: name a policy or a submission' using errcode = 'P0001';
  end if;
  if not exists (select 1 from tci.insurance_requests r where r.id = p_submission and r.is_demo = tci.demo_mode()
                 union all select 1 from tci.policies p where p.id = p_policy and p.is_demo = tci.demo_mode()) then
    raise exception 'nothing to price: not found' using errcode = 'P0002';
  end if;
  return tci.tariff_calculate(p_submission, p_policy, p_terms);
end $$;

-- ---------------------------------------------------------------------------
-- The calculation kept
-- ---------------------------------------------------------------------------

create table tci.tariff_calculations (
  id                    uuid primary key default gen_random_uuid(),
  insurance_request_id  uuid references tci.insurance_requests(id),
  policy_id             uuid references tci.policies(id),
  occasion              text not null check (occasion in ('kept', 'review_finished', 'policy_started')),
  note                  text check (length(note) <= 1000),
  offered_rate          numeric(8,5),
  technical_rate        numeric(8,4),
  break_even_rate       numeric(8,4),
  verdict               text check (verdict in ('enough', 'thin', 'short')),
  result                jsonb not null,
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default clock_timestamp(),
  is_demo               boolean not null default tci.demo_mode(),
  check ((insurance_request_id is null) <> (policy_id is null))
);
create index tariff_calculations_request_idx on tci.tariff_calculations (insurance_request_id, created_at desc);
create index tariff_calculations_policy_idx on tci.tariff_calculations (policy_id, created_at desc);

create function tci.tariff_rows_final()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'tariff_rows_final: a kept calculation never changes' using errcode = '42501';
end $$;

create function tci.store_tariff(p_submission uuid, p_policy uuid, p_occasion text, p_note text, p_actor uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v    jsonb;
  v_id uuid;
begin
  perform tci.require_internal_call();
  v := tci.tariff_calculate(p_submission, p_policy, null);
  insert into tci.tariff_calculations (insurance_request_id, policy_id, occasion, note, offered_rate, technical_rate,
                                       break_even_rate, verdict, result, created_by)
  values (p_submission, p_policy, p_occasion, nullif(btrim(coalesce(p_note, '')), ''), (v ->> 'offered_rate')::numeric,
          (v ->> 'technical_rate')::numeric, (v ->> 'break_even_rate')::numeric, v ->> 'verdict', v, p_actor)
  returning id into v_id;
  return v_id;
end $$;

create function tci.keep_tariff(p_submission uuid, p_policy uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter');
  perform tci.tariff_quote(p_submission, p_policy);
  perform tci.begin_trusted_call();
  return tci.store_tariff(p_submission, p_policy, 'kept', p_note, (select auth.uid()));
end $$;

-- Kept by itself when commercial underwriting finishes its review, and when a
-- policy starts. A calculation that fails never stops the step it follows.
create function tci.keep_tariff_at_step()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform tci.begin_trusted_call();
    if tg_table_name = 'workflow_events' then
      perform tci.store_tariff(new.object_id, null, 'review_finished', null, new.actor);
    else
      perform tci.store_tariff(null, new.policy_id, 'policy_started', null, (select auth.uid()));
    end if;
  exception when others then
    raise warning 'tariff not kept: %', sqlerrm;
  end;
  return null;
end $$;

create trigger workflow_events_zx_tariff after insert on tci.workflow_events for each row
  when (new.event_type = 'request.status_changed' and new.object_type = 'insurance_request'
        and new.payload ->> 'from' = 'commercial_review' and new.payload ->> 'to' = 'sales_confirmation')
  execute function tci.keep_tariff_at_step();
create trigger policy_started_tariff after insert on tci.policy_status_history for each row
  when (new.from_status = 'draft' and new.to_status = 'active')
  execute function tci.keep_tariff_at_step();

-- ---------------------------------------------------------------------------
-- Access, the demo world, grants
-- ---------------------------------------------------------------------------

do $$
declare f regprocedure; v_def text;
begin
  alter table tci.tariff_calculations enable row level security;
  revoke all on tci.tariff_calculations from public, anon, authenticated;
  grant select on tci.tariff_calculations to authenticated, service_role;
  create policy "tariff_calculations: desk read" on tci.tariff_calculations for select to authenticated
    using (tci.has_role('commercial_underwriter', 'sales', 'admin'));
  create policy "tariff_calculations: demo world" on tci.tariff_calculations as restrictive for all to authenticated
    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()));
  create trigger zz_demo_guard before insert or update on tci.tariff_calculations
    for each row execute function tci.demo_guard();
  create trigger rows_final before update on tci.tariff_calculations
    for each row execute function tci.tariff_rows_final();

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''reserve_valuation_lines'',%' then
    raise exception '0120: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''reserve_valuation_lines'',', '''reserve_valuation_lines'', ''tariff_calculations'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(*) from tci.demo_links where tbl = 'tariff_calculations') <> 2 then
    raise exception '0120: the demo guard does not know the kept calculations';
  end if;

  foreach f in array array[
    'tci.tariff_assumptions_valid(jsonb)', 'tci.set_tariff_assumptions(jsonb)', 'tci.tariff_quote(uuid, uuid, jsonb)',
    'tci.keep_tariff(uuid, uuid, text)', 'tci.tariff_rows_final()', 'tci.tariff_calculate(uuid, uuid, jsonb)',
    'tci.store_tariff(uuid, uuid, text, text, uuid)', 'tci.keep_tariff_at_step()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  grant execute on function tci.tariff_assumptions_valid(jsonb), tci.set_tariff_assumptions(jsonb),
    tci.tariff_quote(uuid, uuid, jsonb), tci.keep_tariff(uuid, uuid, text), tci.tariff_rows_final() to authenticated;
end $$;
