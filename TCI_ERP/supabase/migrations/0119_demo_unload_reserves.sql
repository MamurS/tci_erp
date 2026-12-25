-- 0119_demo_unload_reserves.sql
--
-- What: «Удалить демо-данные» removes the demo claim estimates and
--       reserve calculations too, and the demo guard covers their removal.
-- Why:  the unload lists its tables. Apart from 0118 because it is the only
--       part that touches deletion (as 0104, 0111 and 0115).

do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd72 as (delete from tci.reinsurance_payments where is_demo returning 1),';
begin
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
