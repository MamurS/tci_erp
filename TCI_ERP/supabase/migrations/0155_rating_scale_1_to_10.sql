-- 0155_rating_scale_1_to_10.sql
--
-- What: buyers are rated 1 to 10, as at Allianz Trade (Euler Hermes), instead
--       of A1 … D: 1 exceptional, 2 very strong, 3 strong, 4 good, 5 average,
--       6 watch, 7 weak, 8 distressed, 9 uninsurable, 10 failed (default,
--       liquidation, bankruptcy — a fact a person records, never a calculation).
-- Why:  the owner's decision (2026-12-30): the scale the market knows.
--
-- What does NOT change: the score, the recommended limit and who may decide.
-- Authority stays by band — 1–3 = A, 4–5 = B, 6–7 = C, 8–10 = D — and the old
-- grades keep their bounds: A2 = 3, B1 = 4, B2 = 5, C1 = 6, C2 = 7. Only the
-- ends are split: A1 into 1 (score to 25) and 2 (to 30), D into 8 (to 85) and
-- 9. Where no score tells them apart A1 becomes 2 and D becomes 8: every old
-- position then moves by exactly one, so an average of sub-grades stays an
-- average and keeps its rounding.
--
-- Stored ratings, proposals, scorecards, caps, tariff assumptions and open
-- tasks are converted. The event log is not: it says what was said then.
--
-- The sector grades and Allianz Trade's country grades are other scales and
-- keep their letters.

-- ---------------------------------------------------------------------------
-- 1. The scale
-- ---------------------------------------------------------------------------

create or replace function tci.rating_scale_codes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
$$;

-- The authority band of a grade; null for anything that is not a grade.
create function tci.grade_band_of(p_grade text)
returns tci.grade_band
language sql
immutable
set search_path = ''
as $$
  select case
           when p_grade in ('1', '2', '3') then 'A'::tci.grade_band
           when p_grade in ('4', '5') then 'B'::tci.grade_band
           when p_grade in ('6', '7') then 'C'::tci.grade_band
           when p_grade in ('8', '9', '10') then 'D'::tci.grade_band
         end
$$;
revoke all on function tci.grade_band_of(text) from public, anon;
grant execute on function tci.grade_band_of(text) to authenticated, service_role;

-- The worse of two grades, by their place on the scale ('10' sorts before '2'
-- as text). A missing grade never wins.
create or replace function tci.grade_worse(p_a text, p_b text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when p_a is null then p_b
           when p_b is null then p_a
           when array_position(tci.rating_scale_codes(), p_a) >= array_position(tci.rating_scale_codes(), p_b) then p_a
           else p_b
         end
$$;

create or replace function tci.rating_grade_normalised(p_grade text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when btrim(coalesce(p_grade, '')) = any (tci.rating_scale_codes()) then btrim(p_grade) end
$$;

create or replace function tci.grade_band_for_assessment(p_assessment_id uuid)
returns tci.grade_band
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select tci.grade_band_of(a.rating_grade) from tci.credit_assessments a where a.id = p_assessment_id),
    'unrated'::tci.grade_band
  )
$$;

-- ---------------------------------------------------------------------------
-- 2. The functions that named a letter
-- ---------------------------------------------------------------------------

do $$
declare
  v_def   text;
  r       record;
  v_pairs text[];
begin
  for r in
    select * from (values
      ('confirm_rating',
       array['v_grade is null or v_grade !~ ''^[A-D][0-9]{0,2}$''',
             'v_grade is null or not v_grade = any (tci.rating_scale_codes())']),
      ('buyer_signals_of',
       array['g.grade like ''D%''', 'tci.grade_band_of(g.grade) = ''D''',
             'g.grade not like ''D%''', 'tci.grade_band_of(g.grade) <> ''D''']),
      -- The demo book: its ratings in the new grades, each with a score inside
      -- its grade (they carried scores on which higher was better).
      ('_seed_demo_world',
       array['''A2'', 82,', '''3'', 34,', '''B1'', 68,', '''4'', 42,', '''C1'', 44,', '''6'', 60,',
             '''A1'', 88,', '''1'', 22,', '''B2'', 61,', '''5'', 51,', '''B1'', 70,', '''4'', 41,',
             '''C2'', 37,', '''7'', 70,', '''D'', 21,', '''8'', 80,', '''A2'', 80,', '''3'', 35,',
             '''B1'', 66,', '''4'', 44,', '''B1'', 67,', '''4'', 43,', '''B2'', 58,', '''5'', 50,',
             '''B2'', 55,', '''5'', 54,', '''grade'', ''B1''', '''grade'', ''4''']),
      ('_seed_demo_early_warning',
       array['''B2'', 52,', '''5'', 52,', '''B2'', 50,', '''5'', 50,', '63, ''C1'',', '63, ''6'','])
    ) x(name, pairs)
  loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into strict v_def
      from pg_proc p where p.pronamespace = 'tci'::regnamespace and p.proname = r.name;
    v_pairs := r.pairs;
    for i in 1 .. cardinality(v_pairs) / 2 loop
      if position(v_pairs[2 * i - 1] in v_def) = 0 then
        raise exception '0155: % has another text (%)', r.name, v_pairs[2 * i - 1];
      end if;
      v_def := replace(v_def, v_pairs[2 * i - 1], v_pairs[2 * i]);
    end loop;
    execute v_def;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The checks that named a letter
-- ---------------------------------------------------------------------------

alter table tci.rating_proposals drop constraint rating_proposals_proposed_grade_check;
alter table tci.rating_proposal_steps drop constraint rating_proposal_steps_resolved_grade_check;
alter table tci.group_ratings drop constraint group_ratings_grade_check;
alter table tci.risk_adjustment_settings drop constraint risk_adjustment_settings_cap_grade_check;

-- ---------------------------------------------------------------------------
-- 4. What is stored
-- ---------------------------------------------------------------------------

-- An old grade in the new scale. p_top and p_bottom say what A1 and D become.
create function tci.rescaled_grade_0155(p_grade text, p_top text default '2', p_bottom text default '8')
returns text language sql immutable set search_path = '' as $$
  select case p_grade when 'A1' then p_top when 'A2' then '3' when 'B1' then '4' when 'B2' then '5'
                      when 'C1' then '6' when 'C2' then '7' when 'D' then p_bottom else p_grade end
$$;

-- The same inside a document: only under the keys that hold a buyer's grade.
create function tci.rescaled_doc_0155(p_doc jsonb, p_top text default '2', p_bottom text default '8')
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v text := p_doc::text;
  g text;
begin
  foreach g in array array['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D'] loop
    v := regexp_replace(v,
      '"(grade|base_grade|from_grade|to_grade|cap_grade|previous_grade|proposed_grade|engine_grade|rating_grade|weighted_grade|resolved_grade)": "' || g || '"',
      '"\1": "' || tci.rescaled_grade_0155(g, p_top, p_bottom) || '"', 'g');
  end loop;
  return v::jsonb;
end $$;

-- Ratings are history that nobody edits; the scale they are written in is what
-- changes here, once, so the guards step aside for these statements only.
alter table tci.credit_assessments disable trigger user;
alter table tci.rating_proposals disable trigger user;
alter table tci.rating_proposal_steps disable trigger user;
alter table tci.group_ratings disable trigger user;
alter table tci.auto_decision_attempts disable trigger user;
alter table tci.tariff_calculations disable trigger user;
alter table tci.tasks disable trigger user;

-- The demo ratings carried scores on which higher was better.
update tci.credit_assessments
   set rating_score = case rating_grade when 'A1' then 22 when 'A2' then 34 when 'B1' then 42 when 'B2' then 51
                                        when 'C1' then 60 when 'C2' then 70 else 80 end
 where engine_version = 'demo'
   and rating_score is not null
   and not case rating_grade when 'A1' then rating_score <= 30 when 'A2' then rating_score > 30 and rating_score <= 38
                             when 'B1' then rating_score > 38 and rating_score <= 46
                             when 'B2' then rating_score > 46 and rating_score <= 55
                             when 'C1' then rating_score > 55 and rating_score <= 65
                             when 'C2' then rating_score > 65 and rating_score <= 75
                             else rating_score > 75 end;

with ends as (
  select a.id,
         case when coalesce((case when jsonb_typeof(a.calculation_trace) = 'object'
                                  then a.calculation_trace #>> '{rating,effective_score}' end)::numeric, a.rating_score) <= 25
              then '1' else '2' end as top,
         case when coalesce((case when jsonb_typeof(a.calculation_trace) = 'object'
                                  then a.calculation_trace #>> '{rating,effective_score}' end)::numeric, a.rating_score) > 85
              then '9' else '8' end as bottom
    from tci.credit_assessments a
)
update tci.credit_assessments a
   set rating_grade = case when a.rating_grade is not distinct from a.engine_grade
                           then tci.rescaled_grade_0155(a.rating_grade, e.top, e.bottom)
                           else tci.rescaled_grade_0155(a.rating_grade) end,
       engine_grade = tci.rescaled_grade_0155(a.engine_grade, e.top, e.bottom),
       calculation_trace = tci.rescaled_doc_0155(a.calculation_trace, e.top, e.bottom),
       inputs_snapshot = tci.rescaled_doc_0155(a.inputs_snapshot)
  from ends e
 where e.id = a.id;

-- A scorecard's positions all move by one, and so does their average.
update tci.rating_proposals p
   set proposed_grade = tci.rescaled_grade_0155(p.proposed_grade),
       scorecard = case when p.scorecard is null then null
                        when p.scorecard ? 'weighted_value'
                        then jsonb_set(tci.rescaled_doc_0155(p.scorecard), '{weighted_value}',
                                       to_jsonb((p.scorecard ->> 'weighted_value')::numeric + 1))
                        else tci.rescaled_doc_0155(p.scorecard) end
 where p.proposed_grade ~ '^[A-D]';
update tci.rating_proposal_steps set resolved_grade = tci.rescaled_grade_0155(resolved_grade) where resolved_grade ~ '^[A-D]';
update tci.group_ratings set grade = tci.rescaled_grade_0155(grade) where grade ~ '^[A-D]';
update tci.risk_adjustment_settings set cap_grade = tci.rescaled_grade_0155(cap_grade) where cap_grade is not null;
update tci.auto_decision_attempts set snapshot = tci.rescaled_doc_0155(snapshot) where snapshot is not null;
update tci.tariff_calculations set result = tci.rescaled_doc_0155(result) where result is not null;
update tci.tasks set params = tci.rescaled_doc_0155(params)
 where params ? 'grade' and task_type <> 'sector_downgrade_review' and object_type <> 'sector';

-- What a buyer of each grade is expected to fail with: the ends new, the
-- middle as it was.
update tci.workflow_settings s
   set tariff_assumptions = jsonb_set(s.tariff_assumptions, '{default_pct}', jsonb_build_object(
         '1', least(0.03, (d ->> 'A1')::numeric), '2', (d ->> 'A1')::numeric, '3', (d ->> 'A2')::numeric,
         '4', (d ->> 'B1')::numeric, '5', (d ->> 'B2')::numeric, '6', (d ->> 'C1')::numeric, '7', (d ->> 'C2')::numeric,
         '8', (d ->> 'D')::numeric, '9', greatest(25, (d ->> 'D')::numeric), '10', 100,
         'unrated', (d ->> 'unrated')::numeric, 'small', (d ->> 'small')::numeric))
  from (select tariff_assumptions -> 'default_pct' as d from tci.workflow_settings) x
 where d ? 'A1';
alter table tci.workflow_settings alter column tariff_assumptions set default
  '{"default_pct": {"1": 0.03, "2": 0.05, "3": 0.15, "4": 0.4, "5": 0.9, "6": 2, "7": 5, "8": 12, "9": 25, "10": 100, "unrated": 1.5, "small": 0.5},
    "usage_pct": 60, "recovery_pct": 20, "safety_pct": 10, "expense_pct": 15, "acquisition_pct": 10,
    "reinsurance_pct": 5, "profit_pct": 10, "minimum_rate_pct": 0.05, "minimum_share_pct": 80,
    "experience_years": 5, "credibility_years": 5}'::jsonb;

alter table tci.credit_assessments enable trigger user;
alter table tci.rating_proposals enable trigger user;
alter table tci.rating_proposal_steps enable trigger user;
alter table tci.group_ratings enable trigger user;
alter table tci.auto_decision_attempts enable trigger user;
alter table tci.tariff_calculations enable trigger user;
alter table tci.tasks enable trigger user;

drop function tci.rescaled_doc_0155(jsonb, text, text);
drop function tci.rescaled_grade_0155(text, text, text);

alter table tci.credit_assessments add constraint credit_assessments_grade_check
  check (rating_grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10')
         and (engine_grade is null or engine_grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9')));
alter table tci.rating_proposals add constraint rating_proposals_proposed_grade_check
  check (proposed_grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10'));
alter table tci.rating_proposal_steps add constraint rating_proposal_steps_resolved_grade_check
  check (resolved_grade is null or resolved_grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10'));
alter table tci.group_ratings add constraint group_ratings_grade_check
  check (grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10'));
-- A cap is at most 9: 10 is a company that has failed.
alter table tci.risk_adjustment_settings add constraint risk_adjustment_settings_cap_grade_check
  check (cap_grade is null or cap_grade in ('1', '2', '3', '4', '5', '6', '7', '8', '9'));

-- ---------------------------------------------------------------------------
-- 5. Closing checks
-- ---------------------------------------------------------------------------

do $$
declare
  v_bad text;
begin
  if tci.grade_worse('10', '2') <> '10' or tci.grade_worse('9', '10') <> '10' or tci.grade_worse('4', '4') <> '4'
     or tci.grade_worse(null, '3') <> '3' or tci.grade_worse('3', null) <> '3' then
    raise exception '0155: the worse of two grades is wrong';
  end if;
  if tci.rating_grade_normalised(' 10 ') is distinct from '10' or tci.rating_grade_normalised('B2') is not null
     or tci.rating_grade_normalised('11') is not null or tci.rating_grade_normalised(null) is not null then
    raise exception '0155: a grade is read wrongly';
  end if;
  if exists (select 1 from unnest(tci.rating_scale_codes()) c where tci.grade_band_of(c) is null)
     or tci.grade_band_of('3') <> 'A' or tci.grade_band_of('4') <> 'B' or tci.grade_band_of('7') <> 'C' or tci.grade_band_of('8') <> 'D' then
    raise exception '0155: the authority bands moved';
  end if;
  if exists (select 1 from tci.workflow_settings w where not tci.tariff_assumptions_valid(w.tariff_assumptions)) then
    raise exception '0155: the tariff assumptions are not valid';
  end if;
  select string_agg(p.proname, ', ') into v_bad
    from pg_proc p where p.pronamespace = 'tci'::regnamespace and p.prosrc ~ '''(A1|A2|B1|B2|C1|C2)''';
  if v_bad is not null then
    raise exception '0155: still in letters: %', v_bad;
  end if;
  if exists (select 1 from tci.credit_assessments a
              where jsonb_typeof(a.calculation_trace) = 'object' and a.source = 'engine' and a.engine_grade is not null
                and a.calculation_trace #>> '{rating,grade}' is distinct from a.engine_grade
                and a.calculation_trace #>> '{rating,grade}' is not null) then
    raise exception '0155: a stored calculation and its grade disagree';
  end if;
  if exists (select 1 from pg_trigger t where t.tgrelid in ('tci.credit_assessments'::regclass, 'tci.rating_proposals'::regclass,
                'tci.rating_proposal_steps'::regclass, 'tci.group_ratings'::regclass, 'tci.auto_decision_attempts'::regclass,
                'tci.tariff_calculations'::regclass, 'tci.tasks'::regclass) and not t.tgisinternal and t.tgenabled <> 'O') then
    raise exception '0155: a guard was left off';
  end if;
  if has_function_privilege('anon', 'tci.grade_band_of(text)', 'execute') then
    raise exception '0155: open to anon';
  end if;
end $$;
