-- 0110_demo_reinsurance.sql
--
-- What: the demo book gets a reinsurance programme: a quota share and an
--       excess of loss in force, a stop loss in draft, three invented
--       reinsurers and one special acceptance. Loaded with the rest of the
--       demo data, and added at once where the demo book is already loaded.
-- Why:  an empty section shows nothing; one buyer is left above the treaty's
--       capacity on purpose, so the demo shows what asks for a decision.

-- SECURITY DEFINER, called by the demo load alone: like every _demo_ helper it
-- impersonates the demo desks through the real workflow functions.
create function tci._seed_demo_reinsurance() returns void
language plpgsql security definer set search_path = '' as $$
declare
  y       int := extract(year from current_date)::int;
  v_from  date := current_date - 330;
  v_to    date := current_date + 34;
  r_one   uuid; r_two uuid; r_three uuid;
  v_ham   uuid;
  v_panel jsonb;
  v_id    uuid;
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.reinsurance_treaties where is_demo) then
    return;
  end if;
  perform tci._demo_act('info');
  r_one := tci._demo_company('Alpenrueck Re AG', 'CH', null, 'AG', 'DEMO-CH-RE1', 1994, 'Zurich', 0, 0, 0, 0, 'USD', false);
  r_two := tci._demo_company('Rheinfels Rueck SE', 'DE', null, 'SE', 'DEMO-DE-RE2', 1988, 'Cologne', 0, 0, 0, 0, 'EUR', false);
  r_three := tci._demo_company('Marmara Reasurans A.S.', 'TR', null, 'A.S.', 'DEMO-TR-RE3', 2005, 'Istanbul', 0, 0, 0, 0, 'USD', false);
  select id into v_ham from tci.legal_entities where is_demo and registration_number = 'DEMO-DE-HRB88127';

  perform tci._demo_act('commercial');
  v_panel := jsonb_build_array(
    jsonb_build_object('entity_id', r_one, 'share_pct', 50, 'is_lead', true),
    jsonb_build_object('entity_id', r_two, 'share_pct', 30),
    jsonb_build_object('entity_id', r_three, 'share_pct', 20));
  v_id := (tci.save_reinsurance_treaty(null, jsonb_build_object(
    'name', 'Trade credit quota share ' || y, 'kind', 'quota_share', 'currency_code', 'USD',
    'period_from', v_from, 'period_to', v_to, 'cession_pct', 40, 'max_buyer_liability', 250000, 'commission_pct', 27.5,
    'max_payment_terms_days', 120, 'excluded_countries', jsonb_build_array('RU', 'BY')), v_panel)).id;
  perform tci.activate_reinsurance_treaty(v_id, 'DEMO-QS-' || y);
  if v_ham is not null then
    perform tci.add_reinsurance_acceptance(v_id, v_ham, 2000000, 'EUR', current_date - 20, v_to, 'DEMO-SA-1',
                                           'Agreed for the annual cathode contract.');
  end if;

  v_id := (tci.save_reinsurance_treaty(null, jsonb_build_object(
    'name', 'Excess of loss per buyer ' || y, 'kind', 'excess_of_loss', 'basis', 'losses_occurring', 'currency_code', 'USD',
    'period_from', v_from, 'period_to', v_to), v_panel, jsonb_build_array(
      jsonb_build_object('retention', 250000, 'layer_limit', 250000, 'reinstatements', 2, 'deposit_premium', 9000, 'rate_pct', 6),
      jsonb_build_object('retention', 500000, 'layer_limit', 500000, 'reinstatements', 1, 'deposit_premium', 5000, 'rate_pct', 3)))).id;
  perform tci.activate_reinsurance_treaty(v_id, 'DEMO-XL-' || y);

  perform tci.save_reinsurance_treaty(null, jsonb_build_object(
    'name', 'Stop loss ' || (y + 1), 'kind', 'stop_loss', 'currency_code', 'USD', 'period_from', v_to + 1,
    'period_to', v_to + 365, 'sl_attachment_pct', 90, 'sl_limit_pct', 60),
    jsonb_build_array(jsonb_build_object('entity_id', r_one, 'share_pct', 60, 'is_lead', true)));
end $$;
revoke all on function tci._seed_demo_reinsurance() from public, anon, authenticated;

do $$
declare
  v_def    text;
  v_claims text := current_setting('request.jwt.claims', true);
begin
  v_def := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  if v_def not like '%the lazy Agenda, for the demo world' || chr(10) || '%' then
    raise exception '0110: _seed_demo_world has another text';
  end if;
  execute regexp_replace(v_def, E'(\n  -- -+ the lazy Agenda, for the demo world\n)',
    E'\n  -- ---------------------------------------------------------- the reinsurance programme\n' ||
    E'  perform tci.begin_trusted_call();\n  perform tci._seed_demo_reinsurance();\n' || E'\\1');
  if position('_seed_demo_reinsurance' in pg_get_functiondef('tci._seed_demo_world()'::regprocedure)) = 0 then
    raise exception '0110: the demo load does not call the reinsurance part';
  end if;

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('commercial') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_reinsurance();
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
