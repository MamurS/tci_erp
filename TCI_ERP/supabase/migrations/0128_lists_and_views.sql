-- 0128_lists_and_views.sql
--
-- What: (1) saved list views — tci.user_profiles.ui_saved_views jsonb, a
--       person's own named searches: [{id, name, path, search}], at most 60;
--       the browser reads and writes the person's own row (column grants).
--       (2) whole lists from the client portal: tci.client_match_buyers finds
--       the registry companies a pasted list means (exact matches only),
--       tci.client_request_limits raises one limit request per row and says
--       what became of each, tci.client_save_declaration_lines saves the lines
--       of a declaration together, all or none.
-- Why:  the audit of 2026-12: a filter set up every morning had to be typed
--       every morning, and a policyholder with eighty buyers typed eighty
--       limit requests and eighty turnover lines by hand. Both list functions
--       go through the one-row functions of 0025 and 0029, so no rule is
--       restated: cover, open requests, the policy's status, whose policy.

-- 1. Saved views ----------------------------------------------------------

alter table tci.user_profiles
  add column ui_saved_views jsonb
    constraint user_profiles_ui_saved_views_check check (
      jsonb_typeof(ui_saved_views) = 'array'
      and jsonb_array_length(ui_saved_views) <= 60
      and octet_length(ui_saved_views::text) <= 65536
      and not jsonb_path_exists(ui_saved_views, 'strict $[*] ? (@.type() != "object")')
      and not jsonb_path_exists(
        ui_saved_views,
        '$[*] ? (!(exists (@.id ? (@.type() == "string"))
                   && exists (@.name ? (@.type() == "string"))
                   && exists (@.path ? (@ like_regex "^/[a-z0-9/_-]{0,120}$"))
                   && exists (@.search ? (@.type() == "string"))))'
      )
    );

comment on column tci.user_profiles.ui_saved_views is
  'The person''s saved list views: [{id, name, path, search}] (0128, src/components/layout/savedViews.ts); NULL = none.';

grant select (ui_saved_views), update (ui_saved_views) on tci.user_profiles to authenticated;
grant select (ui_saved_views), insert (ui_saved_views), update (ui_saved_views) on tci.user_profiles to service_role;

-- 2. Which companies a pasted list means ----------------------------------

-- SECURITY DEFINER: a client reads no registry row (0025). It answers only
-- what client_search_entities would, and only for an exact match: the same
-- registration number, or the same name without its legal form when ONE
-- company carries it.
create function tci.client_match_buyers(p_rows jsonb)
returns table (ord integer, entity_id uuid, name text, country_code character, registration_number text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not tci.has_role('client') then
    raise exception 'this entry point is for portal users' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'list_too_long: at most 200 rows' using errcode = 'P0001';
  end if;

  return query
  with asked as (
    select t.o::int as o,
           regexp_replace(lower(coalesce(t.r ->> 'registration_number', '')), '[^[:alnum:]]', '', 'g') as reg,
           regexp_replace(tci.sanctions_normalise(t.r ->> 'name'), '^demo ', '') as nm
      from jsonb_array_elements(p_rows) with ordinality t(r, o)
  ), registry as materialized (
    select e.id, e.name, e.country_code, e.registration_number,
           regexp_replace(lower(coalesce(e.registration_number, '')), '[^[:alnum:]]', '', 'g') as reg,
           regexp_replace(tci.sanctions_normalise(e.name), '^demo ', '') as nm
      from tci.legal_entities e
     where e.is_demo = tci.demo_mode()
  ), hits as (
    select a.o, r.id, 1 as how from asked a join registry r on length(a.reg) >= 5 and r.reg = a.reg
    union all
    select a.o, r.id, 2 from asked a join registry r on length(a.nm) >= 3 and r.nm = a.nm
  ), best as (
    select h.o, h.id, h.how, count(*) over (partition by h.o, h.how) as n,
           min(h.how) over (partition by h.o) as first_how
      from hits h
  )
  select b.o, r.id, r.name, r.country_code, r.registration_number
    from best b join registry r on r.id = b.id
   where b.how = b.first_how and b.n = 1
   order by b.o;
end $$;

comment on function tci.client_match_buyers(jsonb) is
  'Portal: the registry company each row {name, registration_number} means — one exact match or nothing (0128).';

-- 3. One limit request per row --------------------------------------------

-- Each row stands alone: a buyer with an open request, or one we cannot
-- cover, is answered as refused and the rest go through.
create function tci.client_request_limits(p_policy_id uuid, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_policy tci.policies%rowtype;
  v_row jsonb;
  v_ord int := 0;
  v_one jsonb;
  v_out jsonb := '[]'::jsonb;
  v_entity uuid;
  v_name text;
begin
  v_policy := tci.client_policy_guard(p_policy_id);
  if v_policy.status <> 'active' then
    raise exception 'limits can only be requested under an active policy (this one is %)',
      v_policy.status using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'the list is empty' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 200 then
    raise exception 'list_too_long: at most 200 rows' using errcode = 'P0001';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_ord := v_ord + 1;
    begin
      v_entity := nullif(v_row ->> 'entity_id', '')::uuid;
      v_name := btrim(coalesce(v_row ->> 'proposed_name', ''));
      if v_entity is not null and exists (
        select 1 from tci.credit_limit_requests r
         where tci.limit_scope(r.policy_id, r.insurance_request_id) = p_policy_id
           and r.entity_id = v_entity
           and (r.status = 'draft' or tci.client_request_open(r.status::text))
      ) then
        raise exception 'already_open' using errcode = 'P0001';
      end if;
      if v_entity is null and exists (
        select 1 from tci.client_buyer_proposals b
         where b.policy_id = p_policy_id and b.status = 'pending_entity'
           and lower(btrim(b.proposed_name)) = lower(v_name)
      ) then
        raise exception 'already_open' using errcode = 'P0001';
      end if;
      v_one := tci.client_request_limit(
        p_policy_id, v_entity, v_name, v_row ->> 'registration_number', null,
        (v_row ->> 'amount')::numeric, v_policy.currency_code,
        (v_row ->> 'payment_terms_days')::int, nullif(btrim(coalesce(v_row ->> 'justification', '')), ''));
      v_out := v_out || jsonb_build_array(v_one || jsonb_build_object('ord', v_ord));
    exception when raise_exception or no_data_found then
      v_out := v_out || jsonb_build_array(jsonb_build_object('ord', v_ord, 'kind', 'refused', 'reason', sqlerrm));
    end;
  end loop;
  return v_out;
end $$;

comment on function tci.client_request_limits(uuid, jsonb) is
  'Portal: a list of limit requests in the policy''s currency; per row {ord, kind request | proposal | refused, reason} (0128).';

-- 4. The lines of a declaration -------------------------------------------

create function tci.client_save_declaration_lines(p_declaration_id uuid, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_policy uuid;
  v_row jsonb;
  v_n int := 0;
begin
  select policy_id into v_policy from tci.declarations where id = p_declaration_id;
  if not found then
    raise exception 'declaration not found' using errcode = 'P0002';
  end if;
  perform tci.client_policy_guard(v_policy);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'the list is empty' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'list_too_long: at most 1000 rows' using errcode = 'P0001';
  end if;
  if (select count(*) <> count(distinct r ->> 'entity_id') from jsonb_array_elements(p_rows) r) then
    raise exception 'buyer_twice: a buyer stands in the list twice' using errcode = 'P0001';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    perform tci.client_save_declaration_line(
      p_declaration_id, (v_row ->> 'entity_id')::uuid, (v_row ->> 'turnover')::numeric, null, null);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('result', 'saved', 'lines', v_n);
end $$;

comment on function tci.client_save_declaration_lines(uuid, jsonb) is
  'Portal: saves the turnover of several buyers on one declaration, all or none; a buyer already on it is replaced (0128).';

revoke all on function tci.client_match_buyers(jsonb) from public, anon;
revoke all on function tci.client_request_limits(uuid, jsonb) from public, anon;
revoke all on function tci.client_save_declaration_lines(uuid, jsonb) from public, anon;
grant execute on function tci.client_match_buyers(jsonb) to authenticated, service_role;
grant execute on function tci.client_request_limits(uuid, jsonb) to authenticated, service_role;
grant execute on function tci.client_save_declaration_lines(uuid, jsonb) to authenticated, service_role;

do $$
begin
  if has_column_privilege('anon', 'tci.user_profiles', 'ui_saved_views', 'select')
     or has_column_privilege('authenticated', 'tci.user_profiles', 'must_change_password', 'update')
     or has_column_privilege('authenticated', 'tci.user_profiles', 'temp_password_hash', 'select') then
    raise exception '0128: the column closure of user_profiles was widened';
  end if;
  if has_function_privilege('anon', 'tci.client_match_buyers(jsonb)', 'execute')
     or has_function_privilege('anon', 'tci.client_request_limits(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'tci.client_save_declaration_lines(uuid, jsonb)', 'execute') then
    raise exception '0128: a list function is open to anon';
  end if;
end $$;
