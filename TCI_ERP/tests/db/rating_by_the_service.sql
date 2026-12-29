-- tests/db/rating_by_the_service.sql — migration 0152, one transaction rolled back.
--
-- The database composes what the engine is told; only the service stores the
-- result, in the name of a person who may rate, and only on unchanged figures.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000152a1', 'rs-analyst@t'), ('99999999-0000-4000-8000-0000000152a2', 'rs-credit@t'),
  ('99999999-0000-4000-8000-0000000152a3', 'rs-info@t'), ('99999999-0000-4000-8000-0000000152a4', 'rs-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000152a1', 'credit_analyst'), ('99999999-0000-4000-8000-0000000152a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000152a3', 'information_manager'), ('99999999-0000-4000-8000-0000000152a4', 'client');
insert into tci.fx_rates (currency_code, rate_to_uzs, rate_date, source) values
  ('USD', 12000, '1999-12-31', 'manual'), ('USD', 12600, '1999-12-31', 'cbu'), ('EUR', 14000, '1999-12-31', 'cbu')
on conflict (currency_code, rate_date, source) do update set rate_to_uzs = excluded.rate_to_uzs;
select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000152a1"}', true);
insert into tci.legal_entities (id, name, country_code, legal_form, founded_date, created_by) values
  ('99999999-0000-4000-8000-0000000152e1', 'Zzrs Trading', 'AE', 'F.Z.E', '1990-01-01', '99999999-0000-4000-8000-0000000152a1');
insert into tci.financial_statements (id, entity_id, statement_kind, fiscal_year, period_end_date, currency_code, unit, audited, report_type, created_by)
select ('99999999-0000-4000-8000-0000000152d' || n)::uuid, '99999999-0000-4000-8000-0000000152e1', kind::tci.statement_kind, y, d::date, ccy, 'thousands', true, rt::tci.report_type, '99999999-0000-4000-8000-0000000152a1'
  from (values (1, 'annual', 1996, '1996-12-31', 'EUR', 'statutory'), (2, 'annual', 1997, '1997-12-31', 'EUR', 'statutory'), (3, 'annual', 1998, '1998-12-31', 'EUR', 'statutory'),
               (4, 'annual', 1999, '1999-12-31', 'EUR', 'statutory'), (5, 'annual', 1999, '1999-12-31', 'EUR', 'management'), (6, 'annual', 2000, '2000-12-31', 'EUR', 'statutory')) v(n, kind, y, d, ccy, rt);
insert into tci.balance_sheets (statement_id, total_assets, total_equity) values ('99999999-0000-4000-8000-0000000152d4', 1000.55, 400);
insert into tci.income_statements (statement_id, revenue) values ('99999999-0000-4000-8000-0000000152d4', 5000);

create function pg_temp.act(p_user uuid, p_role text default 'authenticated') returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', p_user, 'role', p_role, 'aal', 'aal2'))::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', p_role, true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_fragment text) returns void language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = p_state and position(p_fragment in v_msg) > 0 then return; end if;
    raise exception 'rating_by_the_service: % refused with % (%)', p_fragment, v_state, v_msg;
  end;
  raise exception 'rating_by_the_service: % was NOT refused', p_fragment;
end $$;
create function pg_temp.same(p_label text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'rating_by_the_service: % — got %, want %', p_label, p_got, p_want; end if;
end $$;
grant execute on function pg_temp.act(uuid, text), pg_temp.refused(text, text, text), pg_temp.same(text, anyelement, anyelement) to authenticated, service_role;

do $$
declare
  c_analyst constant uuid := '99999999-0000-4000-8000-0000000152a1'; c_credit constant uuid := '99999999-0000-4000-8000-0000000152a2';
  c_info constant uuid := '99999999-0000-4000-8000-0000000152a3'; c_client constant uuid := '99999999-0000-4000-8000-0000000152a4';
  c_st constant uuid := '99999999-0000-4000-8000-0000000152d4'; c_e constant uuid := '99999999-0000-4000-8000-0000000152e1';
  c_rating constant jsonb := '{"score": 41.5, "grade": "B1", "engine_version": "0.5.0"}';
  c_limit constant jsonb := '{"suggested_limit": 90000, "currency": "EUR"}';
  a jsonb; i jsonb; v_id uuid; r tci.credit_assessments;
  v_call text;
begin
  -- 1. What the engine is told.
  perform pg_temp.act(c_analyst);
  a := tci.rating_inputs(c_st); i := a -> 'inputs';
  perform pg_temp.same('person', a ->> 'person', c_analyst::text);
  perform pg_temp.same('rate', a -> 'rate_missing', 'false'::jsonb);
  perform pg_temp.same('EUR per USD, the Central Bank''s before the typed one', (i ->> 'exchange_rate_usd')::numeric, 0.9);
  perform pg_temp.same('three statutory periods, oldest first', i -> 'periods' @> '[{"fiscal_year": 1997}, {"fiscal_year": 1998}, {"fiscal_year": 1999}]' and jsonb_array_length(i -> 'periods') = 3
    and (i #>> '{periods,0,fiscal_year}') = '1997' and (i #>> '{periods,2,fiscal_year}') = '1999', true);
  perform pg_temp.same('figures', (i #>> '{periods,2,balance_sheet,total_assets}')::numeric, 1000.55);
  perform pg_temp.same('no technical columns', (i #> '{periods,2,balance_sheet}') ?| array['statement_id', 'is_demo'], false);
  perform pg_temp.same('facts', i -> 'limit_facts', '{"audited": true, "free_zone": true, "owners_known": false}'::jsonb);
  perform pg_temp.same('age', round((i #>> '{buyer,age_years}')::numeric, 1), 10.0);
  perform pg_temp.same('unit', i ->> 'unit', 'thousands');

  -- The country is silent until there is a list, and not classified is not 0.
  perform pg_temp.same('no list, no country', i #> '{risk_context,adjustments,country}', '{}'::jsonb);
  perform pg_temp.same('the admin''s sector table', i #> '{risk_context,adjustments,sector,D}',
    (select jsonb_build_object('notch', notch, 'cap_grade', cap_grade) from tci.risk_adjustment_settings where dimension = 'sector' and key = 'D'));
  perform set_config('role', 'postgres', true);
  insert into tci.country_risk_imports (id, effective_date, file_name, row_count, imported_by) values ('99999999-0000-4000-8000-0000000152f1', '2099-01-01', 't', 1, c_analyst);
  insert into tci.country_risk_classifications (import_id, country_code, category) values ('99999999-0000-4000-8000-0000000152f1', 'AE', 6);
  perform set_config('role', 'authenticated', true);
  perform pg_temp.same('the category in use', tci.rating_inputs(c_st) #> '{inputs,risk_context}' @> '{"country_category": 6, "country_classified": true, "country_source": "oecd"}', true);
  perform set_config('role', 'postgres', true);
  update tci.legal_entities set country_code = 'AF' where id = c_e;
  perform set_config('role', 'authenticated', true);
  perform pg_temp.same('not classified', tci.rating_inputs(c_st) #> '{inputs,risk_context}' @> '{"country_category": null, "country_classified": false}'
    and tci.rating_inputs(c_st) #> '{inputs,risk_context,adjustments,country,unclassified}' is not null, true);
  perform set_config('role', 'postgres', true);
  update tci.legal_entities set country_code = 'AE' where id = c_e;
  perform set_config('role', 'authenticated', true);
  a := tci.rating_inputs(c_st); i := a -> 'inputs';

  -- 2. Without the day's rate nothing is assumed.
  perform pg_temp.same('rate missing', tci.rating_inputs('99999999-0000-4000-8000-0000000152d6') -> 'rate_missing', 'true'::jsonb);

  -- 3. Who may ask, and nobody writes past the function.
  perform pg_temp.refused(format('insert into tci.credit_assessments (entity_id, statement_id, rating_score, rating_grade, suggested_limit, limit_currency, inputs_snapshot, calculation_trace, engine_version) values (%L, %L, 1, ''A1'', 9e9, ''EUR'', ''{}'', ''{}'', ''0.5.0'')', c_e, c_st), '42501', 'permission denied');
  v_call := format('select tci.record_engine_rating(%L, %L, %L, %L, %L)', c_st, c_analyst, a ->> 'fingerprint', c_rating, c_limit);
  perform pg_temp.refused(v_call, '42501', 'permission denied');
  perform pg_temp.act(c_credit); perform pg_temp.refused(format('select tci.rating_inputs(%L)', c_st), '42501', 'rating_not_allowed');
  perform pg_temp.act(c_info); perform pg_temp.refused(format('select tci.rating_inputs(%L)', c_st), '42501', 'rating_not_allowed');
  perform pg_temp.act(c_client); perform pg_temp.refused(format('select tci.rating_inputs(%L)', c_st), '42501', '');

  -- 4. The service: a sound answer, for someone who may rate, on these figures.
  perform pg_temp.act(null, 'service_role');
  perform pg_temp.refused(format('insert into tci.credit_assessments (entity_id, statement_id, rating_grade, inputs_snapshot, calculation_trace, engine_version) values (%L, %L, ''A1'', ''{}'', ''{}'', ''x'')', c_e, c_st), '42501', 'permission denied');
  perform pg_temp.refused(replace(v_call, c_analyst::text, c_credit::text), '42501', 'rating_not_allowed');
  perform pg_temp.refused(replace(v_call, a ->> 'fingerprint', 'x'), 'P0001', 'rating_inputs_changed');
  perform pg_temp.refused(replace(v_call, '"B1"', '"Z9"'), 'P0001', 'rating_result_invalid');
  perform pg_temp.refused(replace(v_call, '"B1"', 'null'), 'P0001', 'rating_result_invalid');
  perform pg_temp.refused(replace(v_call, '41.5', '"41.5"'), 'P0001', 'rating_result_invalid');
  perform pg_temp.refused(replace(v_call, '"EUR"', '"USD"'), 'P0001', 'rating_result_invalid');
  perform pg_temp.refused(replace(v_call, '90000', '-1'), 'P0001', 'rating_result_invalid');
  v_id := tci.record_engine_rating(c_st, c_analyst, a ->> 'fingerprint', c_rating, c_limit);
  perform pg_temp.same('the caller is the service again', current_setting('request.jwt.claims')::jsonb ->> 'role', 'service_role');

  -- 5. The row, the event and its author.
  perform pg_temp.act(c_analyst);
  select * into r from tci.credit_assessments where id = v_id;
  perform pg_temp.same('author', r.created_by, c_analyst);
  perform pg_temp.same('grade', r.rating_grade || '/' || r.engine_grade || '/' || r.source, 'B1/B1/engine');
  perform pg_temp.same('limit', r.suggested_limit, 90000::numeric);
  perform pg_temp.same('the snapshot is the database''s own', r.inputs_snapshot, i);
  perform pg_temp.same('trace', r.calculation_trace -> 'rating', c_rating);
  perform pg_temp.refused(format('select tci.confirm_rating(%L)', v_id), '42501', 'four_eyes_own_rating');
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('event', (select actor from tci.workflow_events where event_type = 'rating.created' and object_id = v_id), c_analyst);

  -- 6. Figures changed after they were read: nothing is stored.
  update tci.balance_sheets set total_equity = 1 where statement_id = c_st;
  perform pg_temp.act(null, 'service_role');
  perform pg_temp.refused(v_call, 'P0001', 'rating_inputs_changed');

  -- 7. Free zones.
  perform set_config('role', 'postgres', true);
  perform pg_temp.same('free zone: ' || n, tci.is_free_zone(n, f, ad), want)
     from (values ('Gulf Commodities', 'FZE', null, true), ('Trade', 'FZ-LLC', null, true), ('Trade DMCC', null, null, true),
                  ('Trade', null, 'Dubai, Jebel Ali Free Zone, LOB 15', true), ('Trade', null, 'Свободная экономическая зона «Навои»', true),
                  ('Trade', null, 'г. Навои, СЭЗ «Навои»', true), ('Dubai Fresh Foods LLC', 'LLC', 'Dubai, Al Aweer Central Market 7', false),
                  ('Freezer Parts GmbH', 'GmbH', null, false)) v(n, f, ad, want);
  raise notice 'rating_by_the_service: OK — inputs composed by the database, the result stored only by the service';
end $$;
rollback;
