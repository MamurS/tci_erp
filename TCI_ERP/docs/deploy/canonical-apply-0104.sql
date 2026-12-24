-- canonical-apply-0104.sql — run ONCE in the SQL Editor of the canonical project
-- (tci_erp, reunqrpeumokqgarknge). It removes nothing: it teaches «Удалить
-- демо-данные» to remove demo endorsements as well. All or nothing.
begin;

-- 0104_demo_unload_endorsements.sql
--
-- What: «Удалить демо-данные» removes demo endorsements too, and the demo
--       guard covers their removal.
-- Why:  the unload lists its tables; without this line a demo policy with an
--       endorsement refuses to go. Apart from 0102 because it is the only part
--       that touches deletion.

create or replace trigger zz_demo_guard before insert or update or delete on tci.policy_endorsements
  for each row execute function tci.demo_guard();

do $$
declare v_def text;
begin
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if v_def not like '%d47 as (delete from tci.policies where is_demo returning 1),%' then
    raise exception '0104: delete_demo_data has another text';
  end if;
  execute replace(v_def, 'd47 as (delete from tci.policies where is_demo returning 1),',
    'd67 as (delete from tci.policy_endorsements where is_demo returning 1),' || chr(10) ||
    '    d47 as (delete from tci.policies where is_demo returning 1),');
end $$;

insert into supabase_migrations.schema_migrations (version, name, statements)
select to_char(now() at time zone 'utc', 'YYYYMMDDHH24MISS'), '0104_demo_unload_endorsements',
       array['applied by the owner with docs/deploy/canonical-apply-0104.sql']
 where not exists (select 1 from supabase_migrations.schema_migrations where name = '0104_demo_unload_endorsements');

commit;

select case when pg_get_functiondef('tci.delete_demo_data()'::regprocedure) like '%tci.policy_endorsements%'
            then 'OK: 0104 применена' else 'НЕ применена' end as "Результат";
