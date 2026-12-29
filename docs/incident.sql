-- =====================================================================
-- TCI ERP — SQL на случай инцидента
-- =====================================================================
-- ЧТО: шесть фрагментов для Supabase → SQL Editor проекта tci_erp.
--      Они нужны, когда экран «Безопасность» недоступен или
--      скомпрометирована учётная запись самого администратора.
-- КТО: владелец системы. План целиком — docs/INCIDENT-PLAN.md.
-- КАК: выполняйте по одному. Почта и даты правятся в строках «ПРАВИТЬ».
--      Фрагменты 1, 2 и 6 меняют данные, остальные только читают.

-- ---------------------------------------------------------------------
-- 1. ЗАКРЫТЬ ДОСТУП ОДНОМУ ЧЕЛОВЕКУ (действует сразу)
-- ---------------------------------------------------------------------
-- Требование сменить пароль закрывает все данные немедленно, даже в уже
-- открытом окне. Сеансы удаляются, чтобы пароль не сменил злоумышленник.
-- Блокировка не даёт войти снова.
do $$
declare
  p_email constant text := 'person@example.com';   -- ПРАВИТЬ
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'Нет учётной записи %', p_email; end if;
  delete from auth.sessions where user_id = v_id;
  insert into tci.user_profiles (user_id, must_change_password) values (v_id, true)
  on conflict (user_id) do update set must_change_password = true;
  update auth.users set banned_until = now() + interval '100 years' where id = v_id;
end $$;
-- Вернуть доступ: docs/create-user.sql, фрагменты 2 (новый пароль) и 3.

-- ---------------------------------------------------------------------
-- 2. ЗАКРЫТЬ ДОСТУП ВСЕМ, КРОМЕ ОДНОГО АДМИНИСТРАТОРА (действует сразу)
-- ---------------------------------------------------------------------
-- Каждый войдёт заново старым паролем и сменит его. Старый пароль при этом
-- ещё впускает: если утекли сами пароли, сбросьте их каждому на экране
-- «Пользователи и роли». Служебная запись санкционных списков не затрагивается.
do $$
declare
  p_keep constant text := 'admin@example.com';     -- ПРАВИТЬ: кто продолжает работать
  v_keep uuid;
begin
  select u.id into v_keep from auth.users u join tci.user_roles r on r.user_id = u.id and r.role = 'admin'
   where lower(u.email) = lower(btrim(p_keep));
  if v_keep is null then raise exception 'Нет администратора %', p_keep; end if;
  delete from auth.sessions where user_id <> v_keep;
  insert into tci.user_profiles (user_id, must_change_password)
  select distinct r.user_id, true from tci.user_roles r where r.user_id <> v_keep
  on conflict (user_id) do update set must_change_password = true;
end $$;

-- ---------------------------------------------------------------------
-- 3. ЧТО ДЕЛАЛ ЧЕЛОВЕК: просмотры, печать, выгрузки, изменения
-- ---------------------------------------------------------------------
-- Сохраните результат: Export → CSV.
with who as (
  select id, timestamptz '2026-01-01 00:00+05' as t_from,             -- ПРАВИТЬ
             timestamptz '2027-01-01 00:00+05' as t_to                -- ПРАВИТЬ
    from auth.users where lower(email) = lower('person@example.com')  -- ПРАВИТЬ
)
select l.at at time zone 'Asia/Tashkent' as "когда", 'просмотр' as "журнал", l.action as "действие",
       l.object_type as "объект", coalesce(l.label, l.file_name) as "название", l.object_id as "id", l.ip_masked as "сеть"
  from tci.access_log l join who w on l.user_id = w.id and l.at between w.t_from and w.t_to
union all
select e.created_at at time zone 'Asia/Tashkent', 'изменение', e.event_type, e.object_type, null, e.object_id, null
  from tci.workflow_events e join who w on e.actor = w.id and e.created_at between w.t_from and w.t_to
order by 1;

-- ---------------------------------------------------------------------
-- 4. КТО ОТКРЫВАЛ ДАННЫЕ ОДНОЙ ОРГАНИЗАЦИИ
-- ---------------------------------------------------------------------
select l.at at time zone 'Asia/Tashkent' as "когда", u.email as "кто", l.role as "роль", l.action as "действие",
       l.object_type as "объект", l.label as "название", l.ip_masked as "сеть"
  from tci.access_log l
  left join auth.users u on u.id = l.user_id
 where exists (select 1 from tci.legal_entities e
                where e.id in (l.entity_id, l.holder_id) and e.name ilike '%часть названия%')   -- ПРАВИТЬ
 order by l.at desc;

-- ---------------------------------------------------------------------
-- 5. ВХОДЫ, РОЛИ И НОВЫЕ УЧЁТНЫЕ ЗАПИСИ ЗА ПОСЛЕДНИЕ 30 ДНЕЙ
-- ---------------------------------------------------------------------
select v.at at time zone 'Asia/Tashkent' as "когда", v.event_type as "событие", u.email as "чья запись",
       a.email as "кто сделал", v.details as "подробности"
  from tci.auth_events v
  left join auth.users u on u.id = v.user_id
  left join auth.users a on a.id = v.actor_user_id
 where v.at > now() - interval '30 days'
union all
select u.created_at at time zone 'Asia/Tashkent', 'учётная запись создана', u.email, null, null
  from auth.users u where u.created_at > now() - interval '30 days'
order by 1 desc;

-- ---------------------------------------------------------------------
-- 6. ПОСЛЕ СМЕНЫ ПАРОЛЯ СЛУЖЕБНОЙ ЗАПИСИ САНКЦИОННЫХ СПИСКОВ
-- ---------------------------------------------------------------------
-- Фрагмент 2 из create-user.sql требует сменить пароль при входе. Служебная
-- запись сделать этого не может, и списки перестают обновляться.
update tci.user_profiles p set must_change_password = false
 where p.user_id in (select f.user_id from tci.feed_accounts f where f.scope = 'sanctions_lists');
