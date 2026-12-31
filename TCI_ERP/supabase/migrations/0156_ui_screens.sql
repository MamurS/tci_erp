-- 0156_ui_screens.sql
--
-- What: the zoom and the text size a person chose, kept per SCREEN:
--       tci.user_profiles.ui_screens, e.g. {"1920x1080": {"scale": 125,
--       "text": 110}}. A screen that is not there, or a size left out, is
--       chosen by the application from the screen's own size
--       (src/lib/uiScale.ts). ui_scale (0076) and ui_text_scale (0081) stay
--       and are no longer read.
-- Why:  one size for every device: what suits a desktop monitor is too large
--       on a laptop, and setting one undid the other (owner, 2026-12-31).

create function tci.ui_screens_valid(p jsonb) returns boolean
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when jsonb_typeof(p) <> 'object' then false
    else (select count(*) from jsonb_object_keys(p)) <= 20
      and not exists (
        select 1 from jsonb_each(p) as s(screen, sizes)
         where s.screen !~ '^[0-9]{3,5}x[0-9]{3,5}$'
            or case
                 when jsonb_typeof(s.sizes) <> 'object' then true
                 else exists (
                   select 1 from jsonb_each(s.sizes) as v(name, size)
                    where not (
                      (v.name = 'scale' and v.size in ('100', '125', '150', '175', '200'))
                      or (v.name = 'text' and v.size in ('100', '110', '125', '140', '150'))))
               end)
  end
$$;

comment on function tci.ui_screens_valid(jsonb) is
  'The shape of user_profiles.ui_screens: screen "WxH" -> {scale?, text?}, offered sizes only, at most 20 screens (0156).';

revoke all on function tci.ui_screens_valid(jsonb) from public, anon;
grant execute on function tci.ui_screens_valid(jsonb) to authenticated, service_role;

alter table tci.user_profiles
  add column ui_screens jsonb
    constraint user_profiles_ui_screens_check check (tci.ui_screens_valid(ui_screens));

comment on column tci.user_profiles.ui_screens is
  'The person''s zoom and text size per screen; what is missing is chosen from the screen''s size (0156).';

-- Column grants, as 0076: a table-level grant would reopen the columns no
-- API role may see (temp_password_hash, sign_in_ack_at).
grant select (ui_screens), update (ui_screens) on tci.user_profiles to authenticated;
grant select (ui_screens), insert (ui_screens), update (ui_screens) on tci.user_profiles to service_role;

do $$
begin
  if has_column_privilege('anon', 'tci.user_profiles', 'ui_screens', 'select')
     or has_function_privilege('anon', 'tci.ui_screens_valid(jsonb)', 'execute') then
    raise exception '0156: open to anon';
  end if;
  if has_column_privilege('authenticated', 'tci.user_profiles', 'temp_password_hash', 'select')
     or has_column_privilege('authenticated', 'tci.user_profiles', 'must_change_password', 'update') then
    raise exception '0156: the 0048 column closure was widened';
  end if;
end;
$$;
