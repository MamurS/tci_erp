-- 0126_demo_unload_receivables.sql
--
-- What: «Удалить демо-данные» removes the demo statements and contacts of
--       0124 too, and the demo guard covers their removal.
-- Why:  the unload lists its tables. Apart from 0125 because it is the only
--       part that touches deletion (as 0104, 0111, 0115, 0119 and 0121).

create or replace trigger zz_demo_guard before insert or update or delete on tci.premium_statements
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.premium_followups
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd78 as (delete from tci.tariff_calculations where is_demo returning 1),';
begin
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0126: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d79 as (delete from tci.premium_statements where is_demo returning 1),' || chr(10) ||
    '    d80 as (delete from tci.premium_followups where is_demo returning 1),');
end $$;
