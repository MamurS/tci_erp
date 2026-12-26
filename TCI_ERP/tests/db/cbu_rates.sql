-- Tests for migration 0127: the Central Bank's rates and who may write one.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/cbu_rates.sql
--
-- One transaction, rolled back.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000127a1', 'fx-admin@t'),
  ('99999999-0000-4000-8000-0000000127a2', 'fx-credit@t'),
  ('99999999-0000-4000-8000-0000000127a3', 'fx-sales@t'),
  ('99999999-0000-4000-8000-0000000127a4', 'fx-client@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000127a1', 'admin'),
  ('99999999-0000-4000-8000-0000000127a2', 'credit_underwriter'),
  ('99999999-0000-4000-8000-0000000127a3', 'sales'),
  ('99999999-0000-4000-8000-0000000127a4', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'fx-%@t'
on conflict (user_id) do update set must_change_password = false;

create function pg_temp.act(p text) returns void language plpgsql as $$
begin
  perform set_config('role', case p when 'service' then 'service_role' else 'authenticated' end, true);
  perform set_config('request.jwt.claims', case p when 'service' then '{"role":"service_role"}'
    else jsonb_build_object('sub', '99999999-0000-4000-8000-0000000127' || p, 'role', 'authenticated', 'aal', case p when 'a1' then 'aal2' else 'aal1' end)::text end, true);
  perform set_config('tci.internal_call', '', true);
end $$;
create function pg_temp.refused(p_sql text, p_state text, p_text text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'NOT REFUSED: %', p_sql;
exception when others then
  if sqlstate <> p_state or sqlerrm not like '%' || p_text || '%' then
    raise exception 'expected % %, got % % for %', p_state, p_text, sqlstate, sqlerrm, p_sql;
  end if;
end $$;

do $$
declare
  v_today date := tci.fx_today();
  v_n int;
  v_o jsonb;
begin
  -- The service: today is always due; a day answered with its own date is not.
  perform pg_temp.act('service');
  assert (select d from tci.fx_days_due(1) d) = v_today, 'today is not first';
  v_n := tci.record_cbu_rates(v_today - 10, v_today - 10,
    '[{"ccy":"USD","rate":"12000.50","nominal":"1"},{"ccy":"JPY","rate":"800","nominal":"10"},{"ccy":"VND","rate":"4.7","nominal":"10"}]');
  assert v_n = 2, 'an unknown currency was counted';
  assert (select rate_to_uzs from tci.fx_rates where currency_code = 'JPY' and rate_date = v_today - 10 and source = 'cbu') = 80,
    'the nominal was not applied';
  assert not exists (select 1 from tci.fx_days_due(100) d where d = v_today - 10), 'an answered day is still due';
  -- A Sunday keeps Friday's rate under its own day, and is not asked again.
  perform tci.record_cbu_rates(v_today - 8, v_today - 10, '[{"ccy":"USD","rate":"12000.50","nominal":"1"}]');
  assert not exists (select 1 from tci.fx_days_due(100) d where d = v_today - 8), 'a holiday is asked for again';
  -- Twice the same day replaces, never doubles.
  perform tci.record_cbu_rates(v_today, v_today, '[{"ccy":"USD","rate":"12100","nominal":"1"}]');
  perform tci.record_cbu_rates(v_today, v_today, '[{"ccy":"USD","rate":"12150","nominal":"1"}]');
  assert (select count(*) from tci.fx_rates where currency_code = 'USD' and rate_date = v_today and source = 'cbu') = 1, 'doubled';
  perform pg_temp.refused(format($q$select tci.record_cbu_rates(%L, %L, '[{"ccy":"USD","rate":"12.15","nominal":"1"}]')$q$, v_today, v_today), 'P0001', 'fx_rate_implausible');
  perform pg_temp.refused(format($q$select tci.record_cbu_rates(%L, %L, '[]')$q$, v_today, v_today), 'P0001', 'fx_rates_empty');
  perform pg_temp.refused(format($q$select tci.record_cbu_rates(%L, %L, '[]')$q$, v_today + 5, v_today), 'P0001', 'fx_day_invalid');

  -- A credit underwriter: no Central Bank rate, no direct write, no current rate.
  perform pg_temp.act('a2');
  perform pg_temp.refused(format($q$select tci.record_cbu_rates(%L, %L, '[]')$q$, v_today, v_today), '42501', 'permission denied');
  perform pg_temp.refused(format($q$insert into tci.fx_rates (currency_code, rate_to_uzs, rate_date, source) values ('USD', 1, %L, 'cbu')$q$, v_today), '42501', 'permission denied');
  perform pg_temp.refused($q$update tci.fx_rates set rate_to_uzs = 1 where currency_code = 'USD'$q$, '42501', 'permission denied');
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('USD', %L, 1)$q$, v_today), 'P0001', 'fx_cbu_rate_exists');
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('JPY', %L, 1)$q$, v_today), '42501', 'fx_current_rate_admin_only');
  perform tci.save_manual_fx_rate('USD', v_today - 5, 12050);
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('USD', %L, 1)$q$, v_today + 1), 'P0001', 'fx_date_future');
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('XXX', %L, 1)$q$, v_today - 5), 'P0001', 'fx_currency_unknown');
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('USD', %L, 0)$q$, v_today - 5), 'P0001', 'fx_rate_invalid');

  -- Admin may type the current one.
  perform pg_temp.act('a1');
  perform tci.save_manual_fx_rate('JPY', v_today - 1, 81);
  v_o := tci.fx_overview();
  assert (select x ->> 'source' from jsonb_array_elements(v_o -> 'currencies') x where x ->> 'code' = 'JPY') = 'manual', 'admin rate not in use';
  assert (select (x ->> 'previous')::numeric from jsonb_array_elements(v_o -> 'currencies') x where x ->> 'code' = 'JPY') = 80, 'previous rate';
  assert v_o ->> 'checked_at' is not null, 'no check time';
  assert (select count(*) from tci.fx_history('USD', 30)) = 4, 'history';

  -- Sales reads and does not write; a client reads nothing.
  perform pg_temp.act('a3');
  assert (select count(*) from tci.fx_history('USD', 30)) = 4, 'sales history';
  perform pg_temp.refused(format($q$select tci.save_manual_fx_rate('USD', %L, 5)$q$, v_today - 6), '42501', '');
  perform pg_temp.act('a4');
  assert (select count(*) from tci.fx_history('USD', 30)) = 0, 'a client read the rates';
  assert (select count(*) from tci.fx_feed_days) = 0, 'a client read the days';

  perform set_config('role', 'postgres', true);
  raise notice 'cbu_rates: OK — the feed writes, nobody else does, the current rate is admin''s';
end $$;
rollback;
