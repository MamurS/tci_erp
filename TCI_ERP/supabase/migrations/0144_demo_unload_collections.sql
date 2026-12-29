-- 0144_demo_unload_collections.sql
--
-- What: «Удалить демо-данные» removes the demo collection cases of 0142 with
--       their journal, costs and plans, and the demo guard covers it.
-- Why:  the unload lists its tables. Apart from 0143 because it is the only
--       part that touches deletion (as 0104 … 0140).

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
