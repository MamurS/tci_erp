-- 0137_demo_unload_debt.sql
--
-- What: «Удалить демо-данные» removes the demo debt reports of 0135 too, and
--       the demo guard covers their removal.
-- Why:  the unload lists its tables. Apart from 0136 because it is the only
--       part that touches deletion (as 0104 … 0126).

create or replace trigger zz_demo_guard before insert or update or delete on tci.debt_reports
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.debt_report_lines
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd80 as (delete from tci.premium_followups where is_demo returning 1),';
begin
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0137: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d81 as (delete from tci.debt_report_lines where is_demo returning 1),' || chr(10) ||
    '    d82 as (delete from tci.debt_reports where is_demo returning 1),');
end $$;
