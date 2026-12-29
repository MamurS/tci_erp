-- 0152_rating_by_the_service.sql
--
-- What: a calculated rating is written by the analytics service, on figures the
--       DATABASE composed. The browser names a statement and nothing else;
--       authenticated can no longer insert an assessment.
-- Why:  until now the browser collected the statements, asked the service and
--       stored the answer itself, so whoever may rate could store any score and
--       any recommended limit as «calculated». Auto decisions (0061) rest on
--       that limit.
--
-- The path: rating_inputs(statement), called AS THE PERSON, checks that they may
-- rate and answers the engine's whole input with its fingerprint. The service
-- calculates and calls record_engine_rating with its own key; the inputs are
-- composed again there, refused if anything changed meanwhile, and it is THESE
-- that are stored as the snapshot.
--
-- Nothing is assumed: without the rate of the statement's day the calculation is
-- refused (the engine used to fall back on a rate written in its code).

-- Registered in a free zone, by the legal form, the name or the address: the
-- mirror of limitFacts.ts isFreeZone, which the buyer dossier shows.
create function tci.is_free_zone(p_name text, p_legal_form text, p_address text)
returns boolean language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_legal_form, ''), '[.\s]', '', 'g')) ~ '^(FZE|FZCO|FZC|FZ-?LLC|DMCC)$'
      or coalesce(p_name, '') ~* '\y(FZE|FZCO|FZC|FZ-?LLC|DMCC)\y'
      or coalesce(p_address, '') ~* 'free\s*(trade\s*|economic\s*)?zone|freezone|свободн\S*\s+(экономическ\S*\s+)?зон|\yСЭЗ\y|erkin\s+iqtisodiy'
$$;
revoke all on function tci.is_free_zone(text, text, text) from public, anon;
grant execute on function tci.is_free_zone(text, text, text) to authenticated, service_role;

-- UZS per unit on that very day; the Central Bank's rate before a typed one.
create function tci.uzs_rate_on(p_currency text, p_day date)
returns numeric language sql stable set search_path = '' as $$
  select case when p_currency = 'UZS' then 1::numeric
              else (select f.rate_to_uzs from tci.fx_rates f
                     where f.currency_code = p_currency and f.rate_date = p_day
                     order by (f.source = 'cbu') desc limit 1) end
$$;
revoke all on function tci.uzs_rate_on(text, date) from public, anon, authenticated;

-- Internal: everything the engine is told, in the shape of the service's
-- StatementPayload + limit_facts. Read in the world of whoever is signed in.
create function tci.rating_inputs_internal(p_statement uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s         tci.financial_statements%rowtype;
  e         tci.legal_entities%rowtype;
  v_country record;
  v_active  boolean;
  v_usd     numeric;
  v_own     numeric;
begin
  select * into s from tci.financial_statements x where x.id = p_statement and x.is_demo = tci.demo_mode();
  if not found then
    raise exception 'rating_statement_unknown: statement not found' using errcode = 'P0002';
  end if;
  select * into e from tci.legal_entities x where x.id = s.entity_id;
  select * into v_country from tci.country_risk(e.country_code);
  -- The country is silent until an OECD list exists (0085), and not classified
  -- is never category 0.
  v_active := (tci.oecd_latest_import()).id is not null or v_country.internal_category is not null;
  v_usd := tci.uzs_rate_on('USD', s.period_end_date);
  v_own := tci.uzs_rate_on(s.currency_code, s.period_end_date);

  return jsonb_build_object(
    'buyer', jsonb_build_object('name', e.name, 'country_code', e.country_code,
      'age_years', case when e.founded_date < s.period_end_date then round((s.period_end_date - e.founded_date) / 365.2425, 6) end),
    'currency', s.currency_code,
    'unit', s.unit,
    'exchange_rate_usd', case when s.currency_code = 'USD' then 1 else round(v_usd / nullif(v_own, 0), 8) end,
    'report_type', s.report_type,
    'risk_context', jsonb_build_object(
      'sector_grade', tci.entity_sector_grade(e.id),
      'country_category', case when v_active then v_country.category end,
      'country_classified', v_active and v_country.category is not null,
      'country_source', case when v_active then v_country.source end,
      'adjustments', jsonb_build_object(
        'sector', (select coalesce(jsonb_object_agg(a.key, jsonb_build_object('notch', a.notch, 'cap_grade', a.cap_grade)), '{}'::jsonb)
                     from tci.risk_adjustment_settings a where a.dimension = 'sector'),
        'country', (select coalesce(jsonb_object_agg(a.key, jsonb_build_object('notch', a.notch, 'cap_grade', a.cap_grade)), '{}'::jsonb)
                      from tci.risk_adjustment_settings a where a.dimension = 'country' and v_active))),
    'limit_facts', jsonb_build_object(
      'audited', s.audited,
      'free_zone', tci.is_free_zone(e.name, e.legal_form, e.address),
      -- a director is not an owner
      'owners_known', exists (select 1 from tci.entity_beneficial_owners o
                               where o.entity_id = e.id and o.ended_at is null and o.role <> 'director')),
    -- up to three periods of the same kind and report type, oldest first
    'periods', (select jsonb_agg(jsonb_build_object(
                         'fiscal_year', p.fiscal_year, 'statement_kind', p.statement_kind,
                         'balance_sheet', coalesce((select to_jsonb(b) - array['statement_id', 'is_demo'] from tci.balance_sheets b where b.statement_id = p.id), '{}'::jsonb),
                         'income_statement', coalesce((select to_jsonb(i) - array['statement_id', 'is_demo'] from tci.income_statements i where i.statement_id = p.id), '{}'::jsonb))
                       order by p.period_end_date, p.created_at, p.id)
                  from (select x.* from tci.financial_statements x
                         where x.entity_id = s.entity_id and x.statement_kind = s.statement_kind and x.report_type = s.report_type
                           and (x.id = s.id or x.period_end_date < s.period_end_date)
                         order by x.period_end_date desc, x.created_at desc, x.id desc limit 3) p));
end $$;
revoke all on function tci.rating_inputs_internal(uuid) from public, anon, authenticated;

create function tci.rating_inputs(p_statement uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_inputs jsonb;
begin
  perform tci.require_staff();
  if not tci.has_capability('rate') then
    raise exception 'rating_not_allowed: ratings are calculated by credit analysis' using errcode = '42501';
  end if;
  v_inputs := tci.rating_inputs_internal(p_statement);
  return jsonb_build_object(
    'person', (select auth.uid()),
    'inputs', v_inputs,
    'fingerprint', md5(v_inputs::text),
    'rate_missing', v_inputs ->> 'exchange_rate_usd' is null,
    'day', (select s.period_end_date from tci.financial_statements s where s.id = p_statement));
end $$;
revoke all on function tci.rating_inputs(uuid) from public, anon;
grant execute on function tci.rating_inputs(uuid) to authenticated;
comment on function tci.rating_inputs(uuid) is
  'What the engine is told about a statement''s company, composed by the database for a person who may rate (0152). Asked by the analytics service with the person''s own token.';

create function tci.record_engine_rating(p_statement uuid, p_person uuid, p_fingerprint text, p_rating jsonb, p_limit jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_inputs jsonb;
  v_id     uuid;
begin
  perform tci.require_service_role();
  if not exists (select 1 from tci.user_roles r join auth.users u on u.id = r.user_id
                  where r.user_id = p_person and r.role = 'credit_analyst'
                    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())) then
    raise exception 'rating_not_allowed: ratings are calculated by credit analysis' using errcode = '42501';
  end if;
  -- From here on it is the person who acts: their world, their name on the row,
  -- on the event and on the tasks. For this transaction only, and put back.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_person, 'role', 'authenticated')::text, true);
  v_inputs := tci.rating_inputs_internal(p_statement);
  if md5(v_inputs::text) is distinct from p_fingerprint then
    raise exception 'rating_inputs_changed: the figures changed during the calculation' using errcode = 'P0001';
  end if;
  if v_inputs ->> 'exchange_rate_usd' is null then
    raise exception 'rating_rate_missing: no exchange rate on the statement''s day' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rating -> 'score') is distinct from 'number'
     or jsonb_typeof(p_limit -> 'suggested_limit') is distinct from 'number'
     or not (p_rating ->> 'score')::numeric between 0 and 100
     or not coalesce(p_rating ->> 'grade' = any (tci.rating_scale_codes()), false)
     or (p_limit ->> 'suggested_limit')::numeric < 0
     or p_limit ->> 'currency' is distinct from v_inputs ->> 'currency'
     or coalesce(p_rating ->> 'engine_version', '') !~ '^\d+\.\d+\.\d+' then
    raise exception 'rating_result_invalid: the engine''s answer cannot be stored' using errcode = 'P0001';
  end if;
  insert into tci.credit_assessments (entity_id, statement_id, rating_score, rating_grade, suggested_limit, limit_currency,
                                      inputs_snapshot, calculation_trace, engine_version, created_by, is_demo)
  select s.entity_id, s.id, (p_rating ->> 'score')::numeric, p_rating ->> 'grade', (p_limit ->> 'suggested_limit')::numeric,
         s.currency_code, v_inputs, jsonb_build_object('rating', p_rating, 'limit', p_limit), p_rating ->> 'engine_version', p_person, s.is_demo
    from tci.financial_statements s where s.id = p_statement
  returning id into v_id;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return v_id;
end $$;
revoke all on function tci.record_engine_rating(uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function tci.record_engine_rating(uuid, uuid, text, jsonb, jsonb) to service_role;
comment on function tci.record_engine_rating(uuid, uuid, text, jsonb, jsonb) is
  'The analytics service stores a calculated rating in the name of the person who asked for it (0152).';

-- No other way in: a person reads assessments, functions write them.
revoke insert on tci.credit_assessments from authenticated;
revoke insert, update on tci.credit_assessments from service_role;
drop policy "credit_assessments: credit write" on tci.credit_assessments;

do $$
begin
  if has_table_privilege('authenticated', 'tci.credit_assessments', 'insert, update, delete')
     or has_table_privilege('service_role', 'tci.credit_assessments', 'insert, update')
     or has_function_privilege('authenticated', 'tci.record_engine_rating(uuid, uuid, text, jsonb, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'tci.rating_inputs_internal(uuid)', 'execute')
     or has_function_privilege('anon', 'tci.rating_inputs(uuid)', 'execute')
     or not has_function_privilege('service_role', 'tci.record_engine_rating(uuid, uuid, text, jsonb, jsonb)', 'execute') then
    raise exception '0152: the grants are not what they must be';
  end if;
  if tci.is_free_zone('Freezer Parts GmbH', 'GmbH', null) or not tci.is_free_zone('Trade', null, 'Навои, СЭЗ') then
    raise exception '0152: the free zone is read wrongly';
  end if;
end $$;
