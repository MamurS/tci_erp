-- 0111_demo_unload_reinsurance.sql
--
-- What: «Удалить демо-данные» removes the demo reinsurance rows too, and the
--       demo guard covers their removal.
-- Why:  the unload lists its tables; without these lines a demo company that
--       is a reinsurer refuses to go. Apart from 0110 because it is the only
--       part that touches deletion (as 0104).

do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd47 as (delete from tci.policies where is_demo returning 1),';
begin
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
