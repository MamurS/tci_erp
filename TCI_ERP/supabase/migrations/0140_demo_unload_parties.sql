-- 0140_demo_unload_parties.sql
--
-- What: «Удалить демо-данные» removes the demo beneficiaries, brokers and
--       commission payments of 0138 too, and the demo guard covers it.
-- Why:  the unload lists its tables. Apart from 0139 because it is the only
--       part that touches deletion (as 0104 … 0137).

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
