-- 0115_demo_unload_reinsurance_accounts.sql
--
-- What: «Удалить демо-данные» removes the demo accounts and payments of the
--       reinsurers too, and the demo guard covers their removal.
-- Why:  the unload lists its tables. Apart from 0114 because it is the only
--       part that touches deletion (as 0104 and 0111).

do $$
declare
  t     text;
  v_def text;
  v_a   constant text := 'd68 as (delete from tci.reinsurance_acceptances where is_demo returning 1),';
begin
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
