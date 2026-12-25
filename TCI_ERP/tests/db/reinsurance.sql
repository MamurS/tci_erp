-- Tests for migration 0109: treaties, special acceptances and what the
-- company keeps, by hand-checked figures (every amount in UZS, rate 1).
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/reinsurance.sql
--
-- One transaction, rolled back.
--
--   quota share 40 %, at most 200 000 a buyer, 25 % commission, not DE, <= 90 days
--   excess of loss 50 000 xs 50 000 and 100 000 xs 100 000 a buyer, the first
--   layer restored once
--   policy 90 % insured, minimum premium 12 000

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000109a1', 'ri-comm@t'),
  ('99999999-0000-4000-8000-0000000109a2', 'ri-sales@t'),
  ('99999999-0000-4000-8000-0000000109a3', 'ri-client@t'),
  ('99999999-0000-4000-8000-0000000109a4', 'ri-credit@t'),
  ('99999999-0000-4000-8000-0000000109a5', 'ri-admin@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000109a1', 'commercial_underwriter'),
  ('99999999-0000-4000-8000-0000000109a2', 'sales'),
  ('99999999-0000-4000-8000-0000000109a3', 'client'),
  ('99999999-0000-4000-8000-0000000109a4', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000109a5', 'admin');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'ri-%@t'
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000109a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select ('99999999-0000-4000-8000-0000000109e' || n)::uuid, name, cc, '99999999-0000-4000-8000-0000000109a1'
  from (values (0, 'RI Holder', 'UZ'), (1, 'RI Buyer Small', 'KZ'), (2, 'RI Buyer Large', 'KZ'), (3, 'RI Buyer Excluded', 'DE'),
               (7, 'RI Reinsurer One', 'CH'), (8, 'RI Reinsurer Two', 'FR'), (9, 'RI Reinsurer Blocked', 'GB')) as t (n, name, cc);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000109f1', '99999999-0000-4000-8000-0000000109e0', 'RI-P1', 'whole_turnover', 'draft',
   current_date - 60, current_date + 304, 'UZS', 90, 0, 0.2, 12000, 0, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000109a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000109f1';

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select ('99999999-0000-4000-8000-0000000109c' || n)::uuid, '99999999-0000-4000-8000-0000000109f1',
       ('99999999-0000-4000-8000-0000000109e' || n)::uuid, amount, 'UZS', 'decided', '99999999-0000-4000-8000-0000000109a2', now()
  from (values (1, 100000), (2, 500000), (3, 100000)) as t (n, amount);
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions (request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, released_at, release_kind, payment_terms_days)
select r.id, 'approved', r.requested_amount, 'UZS', current_date - 50, current_date + 200,
       '99999999-0000-4000-8000-0000000109a4', now() - interval '50 days', now() - interval '50 days', 'immediate', 60
  from tci.credit_limit_requests r where r.policy_id = '99999999-0000-4000-8000-0000000109f1';

-- One claim: 200 000 approved, 150 000 of it paid nowhere yet; 0 recovered.
insert into tci.claims (id, claim_number, policy_id, entity_id, currency_code, status, cause_of_loss, filed_at, approved_indemnity, indemnity_trace, afl_consumed)
values ('99999999-0000-4000-8000-0000000109d1', 'CL-RI-1', '99999999-0000-4000-8000-0000000109f1',
        '99999999-0000-4000-8000-0000000109e2', 'UZS', 'approved', 'insolvency', now(), 200000, '{}', 0);
insert into tci.claim_invoices (claim_id, invoice_number, invoice_date, shipment_date, due_date, amount, currency_code) values
  ('99999999-0000-4000-8000-0000000109d1', 'RI-1', current_date - 40, current_date - 40, current_date - 10, 222222, 'UZS');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "99999999-0000-4000-8000-0000000109%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_like text, p_what text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'reinsurance: % was accepted', p_what;
exception when others then
  if sqlstate <> p_state or sqlerrm not like p_like || '%' then
    raise exception 'reinsurance: % answered % %', p_what, sqlstate, sqlerrm;
  end if;
end $$;
create function pg_temp.is(p_got numeric, p_want numeric, p_what text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'reinsurance: % is %, expected %', p_what, p_got, p_want;
  end if;
end $$;
grant execute on function pg_temp.act(text), pg_temp.refused(text, text, text, text), pg_temp.is(numeric, numeric, text) to authenticated;

do $$
declare
  e constant text := '99999999-0000-4000-8000-0000000109e';
  panel constant jsonb := jsonb_build_array(
    jsonb_build_object('entity_id', e || '7', 'share_pct', 60, 'is_lead', true),
    jsonb_build_object('entity_id', e || '8', 'share_pct', 40));
  terms jsonb := jsonb_build_object('name', 'RI Quota share', 'kind', 'quota_share', 'currency_code', 'UZS',
    'period_from', current_date - 100, 'period_to', current_date + 264, 'cession_pct', 40, 'max_buyer_liability', 200000,
    'commission_pct', 25, 'max_payment_terms_days', 90, 'excluded_countries', jsonb_build_array('DE'));
  v_qs tci.reinsurance_treaties;
  v_xl tci.reinsurance_treaties;
  v_sl tci.reinsurance_treaties;
  v_t  tci.reinsurance_treaties;
  v_a  tci.reinsurance_acceptances;
  b    record;
  j    jsonb;
  v_n  int;
begin
  -- Without a treaty everything stays with the company.
  perform pg_temp.act('a4');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '1')::uuid;
  perform pg_temp.is(b.net_uzs, 90000, 'net without a treaty');
  perform pg_temp.is(b.unattached_uzs, 90000, 'unattached without a treaty');

  -- Commercial underwriting alone keeps the treaties.
  perform pg_temp.refused(format('select tci.save_reinsurance_treaty(null, %L)', terms), '42501', '', 'credit underwriting drafting a treaty');
  perform pg_temp.act('a2');
  perform pg_temp.refused(format('select tci.save_reinsurance_treaty(null, %L)', terms), '42501', '', 'sales drafting a treaty');
  perform pg_temp.act('a5');
  perform pg_temp.refused(format('select tci.save_reinsurance_treaty(null, %L)', terms), '42501', '', 'admin drafting a treaty');

  perform pg_temp.act('a1');
  perform pg_temp.refused('insert into tci.reinsurance_treaties (name, kind, basis, period_from, period_to, currency_code)
    values (''x'', ''quota_share'', ''risks_attaching'', current_date, current_date + 1, ''UZS'')', '42501', '', 'a direct insert');
  v_qs := tci.save_reinsurance_treaty(null, terms, jsonb_build_array(jsonb_build_object('entity_id', e || '7', 'share_pct', 60, 'is_lead', true)));
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, ''Slip 1'')', v_qs.id), 'P0001', 'treaty_panel_share', 'a panel of 60 %');
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, '' '')', v_qs.id), 'P0001', 'treaty_reference_required', 'no reference');
  v_qs := tci.save_reinsurance_treaty(v_qs.id, terms, jsonb_build_array(
    jsonb_build_object('entity_id', e || '7', 'share_pct', 60), jsonb_build_object('entity_id', e || '8', 'share_pct', 40)));
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, ''Slip 1'')', v_qs.id), 'P0001', 'treaty_lead', 'a panel without a leader');
  perform pg_temp.refused(format('select tci.save_reinsurance_treaty(null, %L, %L)', terms,
    jsonb_build_array(panel -> 0, panel -> 0)), 'P0001', 'treaty_reinsurer_twice', 'one reinsurer twice');
  v_qs := tci.save_reinsurance_treaty(v_qs.id, terms, panel);

  -- A draft counts for nothing; from activation on it does.
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '1')::uuid;
  perform pg_temp.is(b.quota_share_uzs, 0, 'cession to a draft');
  v_qs := tci.activate_reinsurance_treaty(v_qs.id, 'Slip 1');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '1')::uuid;
  perform pg_temp.is(b.gross_uzs, 90000, 'small buyer gross');
  perform pg_temp.is(b.quota_share_uzs, 36000, 'small buyer ceded');
  perform pg_temp.is(b.net_uzs, 54000, 'small buyer net');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '2')::uuid;
  perform pg_temp.is(b.quota_share_uzs, 80000, 'large buyer ceded up to the capacity');
  perform pg_temp.is(b.over_capacity_uzs, 250000, 'large buyer above the capacity');
  if not b.needs_acceptance then raise exception 'reinsurance: the large buyer needs an acceptance'; end if;
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '3')::uuid;
  perform pg_temp.is(b.quota_share_uzs, 0, 'excluded country ceded');
  perform pg_temp.is(b.excluded_uzs, 90000, 'excluded amount');
  if b.exclusion is distinct from 'country' then raise exception 'reinsurance: exclusion %', b.exclusion; end if;

  -- An active treaty is never edited, and a second one cannot overlap it.
  perform pg_temp.refused(format('select tci.save_reinsurance_treaty(%L, %L, %L)', v_qs.id, terms, panel), 'P0001', 'treaty_not_draft', 'editing an active treaty');
  v_t := tci.save_reinsurance_treaty(null, terms, panel);
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, ''Slip 2'')', v_t.id), 'P0001', 'treaty_overlap', 'an overlapping treaty');
  perform pg_temp.refused(format('select tci.end_reinsurance_treaty(%L, null, '''')', v_t.id), 'P0001', 'treaty_reason_required', 'discarding without a reason');
  v_t := tci.end_reinsurance_treaty(v_t.id, null, 'Not needed');
  if v_t.status <> 'discarded' then raise exception 'reinsurance: a draft is %', v_t.status; end if;

  -- Excess of loss on what is left: layers stand one on another.
  v_xl := tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RI Excess', 'kind', 'excess_of_loss', 'currency_code', 'UZS',
      'period_from', current_date - 100, 'period_to', current_date + 264), panel,
    '[{"retention": 50000, "layer_limit": 50000}, {"retention": 120000, "layer_limit": 100000}]');
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, ''Slip 3'')', v_xl.id), 'P0001', 'treaty_layers_gap', 'a gap between layers');
  v_xl := tci.save_reinsurance_treaty(v_xl.id, jsonb_build_object('name', 'RI Excess', 'kind', 'excess_of_loss', 'currency_code', 'UZS',
      'period_from', current_date - 100, 'period_to', current_date + 264), panel,
    '[{"retention": 50000, "layer_limit": 50000, "reinstatements": 1, "deposit_premium": 1000, "rate_pct": 2},
      {"retention": 100000, "layer_limit": 100000, "deposit_premium": 100, "rate_pct": 5}]');
  v_xl := tci.activate_reinsurance_treaty(v_xl.id, 'Slip 3');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '1')::uuid;
  perform pg_temp.is(b.excess_uzs, 4000, 'small buyer excess');
  perform pg_temp.is(b.net_uzs, 50000, 'small buyer net after the excess');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '2')::uuid;
  perform pg_temp.is(b.excess_uzs, 150000, 'large buyer excess');
  perform pg_temp.is(b.net_uzs, 220000, 'large buyer net after the excess');

  -- What if: the small buyer's limit is raised to 200 000.
  j := tci.reinsurance_preflight((e || '1')::uuid, '99999999-0000-4000-8000-0000000109f1', 200000, 'UZS', 60);
  perform pg_temp.is((j ->> 'net_before_uzs')::numeric, 50000, 'net before');
  perform pg_temp.is((j ->> 'gross_uzs')::numeric, 180000, 'gross after');
  perform pg_temp.is((j ->> 'ceded_uzs')::numeric, 130000, 'ceded after');
  perform pg_temp.is((j ->> 'net_uzs')::numeric, 50000, 'net after');
  j := tci.reinsurance_preflight((e || '1')::uuid, '99999999-0000-4000-8000-0000000109f1', 200000, 'UZS', 120);
  if j ->> 'exclusion' is distinct from 'payment_terms' then raise exception 'reinsurance: 120 days answered %', j; end if;

  -- A special acceptance raises the capacity for one buyer.
  perform pg_temp.refused(format('select tci.add_reinsurance_acceptance(%L, %L, 450000, ''UZS'', current_date, current_date + 100, '''')',
    v_qs.id, e || '2'), 'P0001', 'acceptance_terms', 'an acceptance without a reference');
  v_a := tci.add_reinsurance_acceptance(v_qs.id, (e || '2')::uuid, 450000, 'UZS', current_date, current_date + 100, 'SA-1');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '2')::uuid;
  perform pg_temp.is(b.quota_share_uzs, 180000, 'large buyer ceded under the acceptance');
  perform pg_temp.is(b.over_capacity_uzs, 0, 'nothing above the capacity');
  perform pg_temp.is(b.net_uzs, 120000, 'large buyer net under the acceptance');
  v_a := tci.end_reinsurance_acceptance(v_a.id, 'Withdrawn');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '2')::uuid;
  perform pg_temp.is(b.over_capacity_uzs, 250000, 'the capacity after the acceptance ended');

  -- Premium: 40 % of 12 000, 25 % of it back as commission; the excess is
  -- priced on the net premium, the dearer of deposit and rate per layer.
  select count(*) into v_n from tci.v_reinsurance_premium p
   where p.policy_number = 'RI-P1' and p.ceded_premium = 4800 and p.commission = 1200;
  if v_n <> 1 then raise exception 'reinsurance: the ceded premium is wrong'; end if;
  select ceded_premium_uzs into b from tci.v_reinsurance_treaties where id = v_xl.id;
  perform pg_temp.is(b.ceded_premium_uzs, 1360, 'the price of the excess of loss');

  -- The claim: 200 000, 40 % to the quota share (80 000), 120 000 left: layer
  -- one pays 50 000, layer two 20 000.
  select * into b from tci.v_reinsurance_claims where claim_number = 'CL-RI-1';
  perform pg_temp.is(b.qs_incurred, 80000, 'the claim ceded to the quota share');
  perform pg_temp.is(b.xl_incurred, 70000, 'the claim ceded to the excess');
  perform pg_temp.is(b.net_incurred, 50000, 'the claim kept');

  -- Stop loss: attaches at 100 % of the net premium (7 200), pays 100 % more.
  v_sl := tci.save_reinsurance_treaty(null, jsonb_build_object('name', 'RI Stop', 'kind', 'stop_loss', 'currency_code', 'UZS',
      'period_from', current_date - 100, 'period_to', current_date + 264, 'sl_attachment_pct', 100, 'sl_limit_pct', 100), panel);
  v_sl := tci.activate_reinsurance_treaty(v_sl.id, 'Slip 4');
  select ceded_losses_uzs, net_premium_uzs into b from tci.v_reinsurance_treaties where id = v_sl.id;
  perform pg_temp.is(b.net_premium_uzs, 7200, 'the net premium');
  perform pg_temp.is(b.ceded_losses_uzs, 7200, 'the stop loss pays');

  -- Ended today, the quota share still carries the policy that attached to it.
  perform pg_temp.refused(format('select tci.end_reinsurance_treaty(%L, current_date + 900, ''x'')', v_qs.id), 'P0001', 'treaty_end_date', 'an end outside the period');
  v_qs := tci.end_reinsurance_treaty(v_qs.id, current_date, 'Renegotiated');
  select * into b from tci.v_reinsurance_buyers where entity_id = (e || '1')::uuid;
  perform pg_temp.is(b.quota_share_uzs, 36000, 'the run-off');

  -- A reinsurer under sanctions is refused.
  perform set_config('role', 'postgres', true);
  insert into tci.sanction_flags (scope, entity_id, regime, source, set_by)
  values ('entity', (e || '9')::uuid, 'OFAC', 'Test', '99999999-0000-4000-8000-0000000109a1');
  perform pg_temp.act('a1');
  v_t := tci.save_reinsurance_treaty(null, terms || jsonb_build_object('period_from', current_date + 300, 'period_to', current_date + 600),
    jsonb_build_array(jsonb_build_object('entity_id', e || '9', 'share_pct', 100, 'is_lead', true)));
  perform pg_temp.refused(format('select tci.activate_reinsurance_treaty(%L, ''Slip 5'')', v_t.id), 'P0001', 'treaty_reinsurer_blocked', 'a sanctioned reinsurer');

  -- Sales and the client see nothing.
  perform pg_temp.act('a2');
  if exists (select 1 from tci.reinsurance_treaties) or exists (select 1 from tci.v_reinsurance_treaties) then
    raise exception 'reinsurance: sales read a treaty';
  end if;
  perform pg_temp.refused(format('select tci.reinsurance_preflight(%L, %L, 1, ''UZS'')', e || '1', '99999999-0000-4000-8000-0000000109f1'), '42501', '', 'sales asking the retention');
  perform pg_temp.act('a3');
  if exists (select 1 from tci.v_reinsurance_treaties) or exists (select 1 from tci.v_reinsurance_buyers)
     or exists (select 1 from tci.v_reinsurance_claims) or exists (select 1 from tci.v_reinsurance_premium) then
    raise exception 'reinsurance: the client reads reinsurance';
  end if;
  perform set_config('role', 'postgres', true);
  raise notice 'reinsurance: OK — treaties are drafted, activated and ended by commercial underwriting alone with every incomplete slip refused by name, quota share, excess of loss, stop loss, acceptances, exclusions, premium and claims come to the hand-checked figures, the what-if agrees, and sales and clients see nothing';
end $$;

rollback;
