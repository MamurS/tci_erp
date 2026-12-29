-- 0149_access_log_retention.sql
--
-- What: rows of the access log older than three years are removed, and
--       «Удалить демо-данные» removes the demo payment permits of 0148.
-- Why:  owner, 2026-12-29: three years, the general limitation period — while
--       a dispute is possible one can see who opened what; longer than that
--       there is no ground to keep data about colleagues. Apart from 0148
--       because it is the only part that touches deletion (as 0104 … 0144).
--
-- No schedule: the log trims itself when it is written.

create function tci.access_log_kept_from()
returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '3 years' $$;
comment on function tci.access_log_kept_from() is 'The access log keeps rows from this moment on (0149).';

create function tci.trim_access_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from tci.access_log l where l.at < tci.access_log_kept_from()) then
    delete from tci.access_log l where l.at < tci.access_log_kept_from();
  end if;
  return null;
end $$;
create trigger access_log_trim after insert on tci.access_log for each statement execute function tci.trim_access_log();
revoke all on function tci.trim_access_log() from public, anon, authenticated;
revoke all on function tci.access_log_kept_from() from public, anon, authenticated;

create or replace trigger zz_demo_guard before insert or update or delete on tci.payment_permits
  for each row execute function tci.demo_guard();
create or replace trigger zz_demo_guard before insert or update or delete on tci.payment_permit_answers
  for each row execute function tci.demo_guard();

do $$
declare
  v_def text;
  v_a   constant text := 'd86 as (delete from tci.policy_brokers where is_demo returning 1),';
begin
  v_def := replace(pg_get_functiondef('tci.delete_demo_data()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0149: delete_demo_data has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) ||
    '    d92 as (delete from tci.payment_permit_answers where is_demo returning 1),' || chr(10) ||
    '    d93 as (delete from tci.payment_permits where is_demo returning 1),');
end $$;
