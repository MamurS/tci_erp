-- canonical-apply-0104-0144.sql — run ONCE in the SQL Editor of the canonical
-- project (tci_erp, reunqrpeumokqgarknge), after 0142 is applied. It
-- removes nothing: it teaches «Удалить демо-данные» to remove demo endorsements
-- (0104), demo reinsurance (0111), the accounts with reinsurers (0115) and the
-- reserves (0119), the tariff calculations (0121) and the premium statements
-- (0126), the buyers' debts (0137), banks and brokers (0140) and the
-- collection cases (0144) as well. All or nothing; a second run changes nothing, also where an
-- earlier version of this script was run.
begin;

-- 0104 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.policy_endorsements
  for each row execute function tci.demo_guard();

do $$
declare v_def text;
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0104_demo_unload_endorsements') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if v_def not like '%d47 as (delete from tci.policies where is_demo returning 1),%' then
    raise exception '0104: delete_demo_data has another text';
  end if;
  execute replace(v_def, 'd47 as (delete from tci.policies where is_demo returning 1),',
    'd67 as (delete from tci.policy_endorsements where is_demo returning 1),' || chr(10) ||
    '    d47 as (delete from tci.policies where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 0, '0104_demo_unload_endorsements',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0104_demo_unload_endorsements');

-- 0111 ---------------------------------------------------------------------
do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd47 as (delete from tci.policies where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0111_demo_unload_reinsurance') then
    return;
  end if;
  foreach t in array array['reinsurance_treaties', 'reinsurance_treaty_layers',
                           'reinsurance_treaty_participants', 'reinsurance_acceptances'] loop
    execute format('create or replace trigger zz_demo_guard before insert or update or delete on tci.%I
      for each row execute function tci.demo_guard()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0111: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a,
    'd68 as (delete from tci.reinsurance_acceptances where is_demo returning 1),' || chr(10) ||
    '    d69 as (delete from tci.reinsurance_treaty_layers where is_demo returning 1),' || chr(10) ||
    '    d70 as (delete from tci.reinsurance_treaty_participants where is_demo returning 1),' || chr(10) ||
    '    d71 as (delete from tci.reinsurance_treaties where is_demo returning 1),' || chr(10) ||
    '    ' || v_a);
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 1, '0111_demo_unload_reinsurance',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0111_demo_unload_reinsurance');

-- 0115 ---------------------------------------------------------------------
do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd68 as (delete from tci.reinsurance_acceptances where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0115_demo_unload_reinsurance_accounts') then
    return;
  end if;
  foreach t in array array['reinsurance_accounts', 'reinsurance_account_lines', 'reinsurance_payments'] loop
    execute format('create or replace trigger zz_demo_guard before insert or update or delete on tci.%I
      for each row execute function tci.demo_guard()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0115: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a,
    'd72 as (delete from tci.reinsurance_payments where is_demo returning 1),' || chr(10) ||
    '    d73 as (delete from tci.reinsurance_account_lines where is_demo returning 1),' || chr(10) ||
    '    d74 as (delete from tci.reinsurance_accounts where is_demo returning 1),' || chr(10) ||
    '    ' || v_a);
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 2, '0115_demo_unload_reinsurance_accounts',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0115_demo_unload_reinsurance_accounts');

-- 0119 ---------------------------------------------------------------------
do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd72 as (delete from tci.reinsurance_payments where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0119_demo_unload_reserves') then
    return;
  end if;
  foreach t in array array['claim_estimates', 'reserve_valuations', 'reserve_valuation_lines'] loop
    execute format('create or replace trigger zz_demo_guard before insert or update or delete on tci.%I
      for each row execute function tci.demo_guard()', t);
  end loop;

  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0119: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a,
    'd75 as (delete from tci.reserve_valuation_lines where is_demo returning 1),' || chr(10) ||
    '    d76 as (delete from tci.reserve_valuations where is_demo returning 1),' || chr(10) ||
    '    d77 as (delete from tci.claim_estimates where is_demo returning 1),' || chr(10) ||
    '    ' || v_a);
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 3, '0119_demo_unload_reserves',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0119_demo_unload_reserves');

-- 0121 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.tariff_calculations
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd77 as (delete from tci.claim_estimates where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0121_demo_unload_tariff') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0121: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d78 as (delete from tci.tariff_calculations where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 4, '0121_demo_unload_tariff',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0121_demo_unload_tariff');

-- 0126 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.premium_statements
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.premium_followups
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd78 as (delete from tci.tariff_calculations where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0126_demo_unload_receivables') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0126: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d79 as (delete from tci.premium_statements where is_demo returning 1),' || chr(10) ||
    '    d80 as (delete from tci.premium_followups where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 5, '0126_demo_unload_receivables',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0126_demo_unload_receivables');

-- 0137 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.debt_reports
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.debt_report_lines
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd80 as (delete from tci.premium_followups where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0137_demo_unload_debt') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0137: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d81 as (delete from tci.debt_report_lines where is_demo returning 1),' || chr(10) ||
    '    d82 as (delete from tci.debt_reports where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 6, '0137_demo_unload_debt',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0137_demo_unload_debt');

-- 0140 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.policy_payees
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.policy_payee_buyers
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.policy_brokers
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.broker_payments
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd82 as (delete from tci.debt_reports where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0140_demo_unload_parties') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0140: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d83 as (delete from tci.policy_payee_buyers where is_demo returning 1),' || chr(10) ||
    '    d84 as (delete from tci.policy_payees where is_demo returning 1),' || chr(10) ||
    '    d85 as (delete from tci.broker_payments where is_demo returning 1),' || chr(10) ||
    '    d86 as (delete from tci.policy_brokers where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 7, '0140_demo_unload_parties',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0140_demo_unload_parties');

-- 0144 ---------------------------------------------------------------------
create or replace trigger zz_demo_guard before insert or update or delete on tci.collection_cases
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.collection_steps
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.collection_costs
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.collection_plans
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.collection_plan_payments
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd86 as (delete from tci.policy_brokers where is_demo returning 1),';
begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '0144_demo_unload_collections') then
    return;
  end if;
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0144: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d87 as (delete from tci.collection_plan_payments where is_demo returning 1),' || chr(10) ||
    '    d88 as (delete from tci.collection_plans where is_demo returning 1),' || chr(10) ||
    '    d89 as (delete from tci.collection_costs where is_demo returning 1),' || chr(10) ||
    '    d90 as (delete from tci.collection_steps where is_demo returning 1),' || chr(10) ||
    '    d91 as (delete from tci.collection_cases where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISS')::bigint + 8, '0144_demo_unload_collections',
       array['applied by the owner with docs/deploy/canonical-apply-0104-0144.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0144_demo_unload_collections');

commit;

select case when pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.policy_endorsements%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.reinsurance_treaties%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.reinsurance_accounts%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.reserve_valuations%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.tariff_calculations%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.premium_statements%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.debt_reports%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.policy_brokers%'
             and pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.collection_cases%'
            then 'OK: 0104, 0111, 0115, 0119, 0121, 0126, 0137, 0140 и 0144 применены' else 'НЕ применены' end as "Результат";
