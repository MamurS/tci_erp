-- 0133_demo_early_warning.sql
--
-- What: two demo buyers that are getting worse: one trading with two
--       policyholders, overdue with one of them while the other's limit still
--       stands; one downgraded after two weaker years, already looked at and
--       to be looked at again in a month.
-- Why:  a demonstration of the early warning with an empty list shows nothing;
--       every demo buyer with a limit in force was in good health.

create function tci._seed_demo_early_warning()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_izm  uuid;
  v_war  uuid;
  v_req  uuid;
  v_p1   uuid;
  v_p2   uuid;
  v_seen text[];
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.legal_entities e where e.is_demo and e.registration_number = 'DEMO-TR-5528104') then
    return;
  end if;
  select p.id into v_p1 from tci.policies p join tci.legal_entities e on e.id = p.entity_id
   where p.is_demo and p.status = 'active' and p.currency_code = 'USD' and e.name = 'DEMO Samarkand Textile MChJ' limit 1;
  select p.id into v_p2 from tci.policies p join tci.legal_entities e on e.id = p.entity_id
   where p.is_demo and p.status = 'active' and p.currency_code = 'USD' and e.name = 'DEMO Navoi Copper Trade MChJ' limit 1;
  if v_p1 is null or v_p2 is null then
    return;
  end if;

  perform tci._demo_act('info');
  v_izm := tci._demo_company('Izmir Trading House A.S.', 'TR', 'RETL', 'A.S.', 'DEMO-TR-5528104', 2008, 'Izmir', 31000, 0.09, 0.24, -0.24, 'USD');
  v_war := tci._demo_company('Warsaw Home Retail Sp. z o.o.', 'PL', 'RETL', 'Sp. z o.o.', 'DEMO-PL-0000718843', 2011, 'Warsaw', 28000, 0.11, 0.28, -0.22, 'USD');

  perform tci._demo_act('analyst');
  perform tci._demo_rating(v_izm, 'B2', 52, 90000, 'USD');
  perform tci._demo_rating(v_war, 'B2', 50, 80000, 'USD');
  v_req := tci._demo_request(v_p1, null, v_izm, 60000, 'USD', 60, 'Regular deliveries');
  perform tci._demo_decide(v_req, 'credit', 'approved', 60000, 'In line with the rating.');
  v_req := tci._demo_request(v_p2, null, v_izm, 70000, 'USD', 60, 'New distribution contract');
  perform tci._demo_decide(v_req, 'credit', 'approved', 70000, 'In line with the rating.');
  v_req := tci._demo_request(v_p1, null, v_war, 50000, 'USD', 60, 'Seasonal deliveries');
  perform tci._demo_decide(v_req, 'credit', 'approved', 50000, 'In line with the rating.');

  -- overdue with one policyholder; the other one's limit stands
  perform tci._demo_act('sales');
  perform tci.file_overdue_notification(v_p1, v_izm, current_date - 38, 21000, 'USD');

  perform tci._demo_act('analyst');
  perform tci.begin_trusted_call();
  insert into tci.credit_assessments (entity_id, statement_id, rating_score, rating_grade, suggested_limit, limit_currency,
                                      inputs_snapshot, calculation_trace, engine_version, source, created_by, created_at)
  select a.entity_id, a.statement_id, 63, 'C1', 30000, 'USD', a.inputs_snapshot, a.calculation_trace, a.engine_version, 'engine',
         a.created_by, clock_timestamp() + interval '1 second'
    from tci.credit_assessments a where a.entity_id = v_war;
  perform tci._demo_act('credit');
  select array_agg(m) into v_seen from tci.buyer_signals_of(true, v_war) s cross join lateral unnest(s.marks) m;
  perform tci.review_buyer_signals(v_war, 'watch', 'Sales are seasonal. Quarterly figures are promised next month.', v_seen, tci.offer_today() + 30);
  perform tci.begin_trusted_call();
end $$;
revoke all on function tci._seed_demo_early_warning() from public, anon, authenticated;

do $$
declare
  v_def    text;
  v_a      constant text := 'perform tci._seed_demo_receivables();';
  v_claims text := current_setting('request.jwt.claims', true);
begin
  v_def := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0133: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) ||
                              '  perform tci._seed_demo_early_warning();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo)
     and (select count(*) from unnest(array['info', 'analyst', 'credit', 'sales']) k where tci._demo_user(k) is not null) = 4 then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_early_warning();
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
