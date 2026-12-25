-- 0121_demo_unload_tariff.sql
--
-- What: «Удалить демо-данные» removes the demo tariff calculations too, and
--       the demo guard covers their removal.
-- Why:  the unload lists its tables. Apart from 0120 because it is the only
--       part that touches deletion (as 0104, 0111, 0115 and 0119).

create or replace trigger zz_demo_guard before insert or update or delete on tci.tariff_calculations
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd77 as (delete from tci.claim_estimates where is_demo returning 1),';
begin
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0121: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d78 as (delete from tci.tariff_calculations where is_demo returning 1),');
end $$;
