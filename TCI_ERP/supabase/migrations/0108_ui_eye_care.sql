-- 0108_ui_eye_care.sql
--
-- What: each person's EYE CARE mode — tci.user_profiles.ui_eye_care ('off' |
--       'on' | 'evening'), NULL meaning the application default, off
--       (src/lib/uiTheme.ts). On, every colour of the interface is warmer and
--       the white page dimmer (less blue light, less glare) at the same
--       contrast (src/design/palette.ts eyeCareTokens); «evening» switches it
--       on by itself from 19:00 to 07:00 on the person's own clock. Paper and
--       print are not affected. A person reads and writes their own value
--       through the existing "user_profiles: read own / update own" policies.
-- Why:  the owner asked for an eye protection mode each person can switch
--       (2026-12-25).

alter table tci.user_profiles
  add column ui_eye_care text
    constraint user_profiles_ui_eye_care_check check (ui_eye_care in ('off', 'on', 'evening'));

comment on column tci.user_profiles.ui_eye_care is
  'The person''s eye care mode (off, on, evening = 19:00–07:00); NULL = the application default, off (0108).';

-- Column grants, as 0076 … 0089.
grant select (ui_eye_care), update (ui_eye_care) on tci.user_profiles to authenticated;
grant select (ui_eye_care), insert (ui_eye_care), update (ui_eye_care) on tci.user_profiles to service_role;

do $$
begin
  if has_column_privilege('anon', 'tci.user_profiles', 'ui_eye_care', 'select') then
    raise exception '0108: anon may read ui_eye_care';
  end if;
  if has_column_privilege('authenticated', 'tci.user_profiles', 'temp_password_hash', 'select')
     or has_column_privilege('authenticated', 'tci.user_profiles', 'must_change_password', 'update') then
    raise exception '0108: the 0048 column closure was widened';
  end if;
end;
$$;
