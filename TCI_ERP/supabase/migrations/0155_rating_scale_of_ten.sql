-- 0155_rating_scale_of_ten.sql
--
-- What: the rating scale has ten grades, each with its number, as at Allianz
--       Trade (Euler Hermes): A1 = 1 exceptional, A2 = 2 very strong, A3 = 3
--       strong, B1 = 4 good, B2 = 5 average, C1 = 6 watch, C2 = 7 weak, D1 = 8
--       distressed, D2 = 9 near bankruptcy, D3 = 10 bankrupt (a fact a person
--       records, never a calculation). Every rating carries grade_number, the
--       number with its tenth: how near it stands to the next grade («B2 · 4.6»).
-- Why:  the owner's decision (2026-12-30): the scale the market knows, in the
--       letters we use, and an average of the four pillars that can be read.
--
-- grade_number: the average of the pillars where a person set the grade it
-- gives; for a calculated grade, where the score lies inside the grade's
-- interval; otherwise the grade's whole number. A half belongs to the worse
-- grade: A1 is 1.0-1.4, A2 1.5-2.4 … D3 9.5-10. It informs; nothing reads it.
--
-- What does NOT change: the score, the recommended limit, B1, B2, C1, C2 and who
-- may decide (the band is still the letter). The old A2 is A3; the old A1 is A1
-- (score to 25) or A2 (to 30); the old D is D1 (to 85) or D2. Where no score
-- tells them apart A1 becomes A2 and D becomes D1: every old position then moves
-- by one, so an average of sub-grades stays an average.
--
-- Stored ratings, proposals, scorecards, caps, tariff assumptions and open tasks
-- are converted. The event log is not: it says what was said then. Sector grades
-- and Allianz Trade's country grades are other scales.

-- ---------------------------------------------------------------------------
-- 1. The scale
-- ---------------------------------------------------------------------------

create or replace function tci.rating_scale_codes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3']
$$;

create or replace function tci.rating_grade_normalised(p_grade text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when upper(btrim(coalesce(p_grade, ''))) = any (tci.rating_scale_codes()) then upper(btrim(p_grade)) end
$$;

-- The number of a grade with its tenth. The bounds are credit_engine's
-- GRADE_BANDS (src/lib/gradeScore.ts mirrors this function; tested).
create function tci.grade_number(p_grade text, p_score numeric, p_average numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
           when g.n is null then null
           when floor(p_average + 0.5) = g.n then least(greatest(round(p_average, 1), g.n - 0.5, 1), g.n + 0.4, 10)
           when p_score is not null and g.n < 10
             then least(greatest(round(
                    case when g.n = 1 then 1 else g.n - 0.5 end
                    + (case when g.n = 1 then 0.5 else 1 end) * (p_score - b.bounds[g.n]) / (b.bounds[g.n + 1] - b.bounds[g.n]), 1),
                    g.n - 0.5, 1), g.n + 0.4)
           else g.n::numeric
         end
    from (select array_position(tci.rating_scale_codes(), p_grade) as n) g,
         (select array[0, 25, 30, 38, 46, 55, 65, 75, 85, 100]::numeric[] as bounds) b
$$;
revoke all on function tci.grade_number(text, numeric, numeric) from public, anon;
grant execute on function tci.grade_number(text, numeric, numeric) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. The functions that named an old grade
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
      -- The average behind the grade travels to the row's trigger, once.
      ('apply_rating_proposal',
       array['if p_proposal.assessment_id is null then',
             'perform set_config(''tci.rating_average'', case when p_grade = p_proposal.scorecard ->> ''weighted_grade''
                                                    then coalesce(p_proposal.scorecard ->> ''weighted_value'', '''') else '''' end, true);
  if p_proposal.assessment_id is null then']),
      -- The demo book: the new grades, each with a score inside its interval
      -- (they carried scores on which higher was better).
      ('_seed_demo_world',
       array['''A2'', 82,', '''A3'', 34,', '''B1'', 68,', '''B1'', 42,', '''C1'', 44,', '''C1'', 60,',
             '''A1'', 88,', '''A1'', 22,', '''B2'', 61,', '''B2'', 51,', '''B1'', 70,', '''B1'', 41,',
             '''C2'', 37,', '''C2'', 70,', '''D'', 21,', '''D1'', 80,', '''A2'', 80,', '''A3'', 35,',
             '''B1'', 66,', '''B1'', 44,', '''B1'', 67,', '''B1'', 43,', '''B2'', 58,', '''B2'', 50,',
             '''B2'', 55,', '''B2'', 54,'])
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
-- 3. The checks that named an old grade, and the number's column
-- ---------------------------------------------------------------------------

alter table tci.rating_proposals drop constraint rating_proposals_proposed_grade_check;
alter table tci.rating_proposal_steps drop constraint rating_proposal_steps_resolved_grade_check;
alter table tci.group_ratings drop constraint group_ratings_grade_check;
alter table tci.risk_adjustment_settings drop constraint risk_adjustment_settings_cap_grade_check;

alter table tci.credit_assessments add column grade_number numeric(3, 1);
comment on column tci.credit_assessments.grade_number is
  'The grade in force as a number from 1 to 10 with its tenth (0155). Set by the database.';

-- After the guard (triggers fire by name), which has settled the grade.
create function tci.set_grade_number()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_average text := nullif(current_setting('tci.rating_average', true), '');
begin
  new.grade_number := tci.grade_number(
    new.rating_grade,
    case when new.rating_grade = new.engine_grade then
      coalesce((case when jsonb_typeof(new.calculation_trace) = 'object'
                     then new.calculation_trace #>> '{rating,effective_score}' end)::numeric, new.rating_score) end,
    case when new.group_rating_id is null then v_average::numeric end);
  if v_average is not null then
    perform set_config('tci.rating_average', '', true);
  end if;
  return new;
end $$;
revoke all on function tci.set_grade_number() from public, anon;
grant execute on function tci.set_grade_number() to authenticated, service_role;
create trigger credit_assessments_number before insert or update on tci.credit_assessments
  for each row execute function tci.set_grade_number();

-- ---------------------------------------------------------------------------
-- 4. What is stored
-- ---------------------------------------------------------------------------

-- An old grade in the new scale. p_top and p_bottom say what A1 and D become.
create function tci.rescaled_grade_0155(p_grade text, p_top text default 'A2', p_bottom text default 'D1')
returns text language sql immutable set search_path = '' as $$
  select case p_grade when 'A1' then p_top when 'A2' then 'A3' when 'D' then p_bottom else p_grade end
$$;

-- The same inside a document: only under the keys that hold a buyer's grade.
create function tci.rescaled_doc_0155(p_doc jsonb, p_top text default 'A2', p_bottom text default 'D1')
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v text := p_doc::text;
  g text;
begin
  -- A2 before A1, which may become A2.
  foreach g in array array['A2', 'A1', 'D'] loop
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
              then 'A1' else 'A2' end as top,
         case when coalesce((case when jsonb_typeof(a.calculation_trace) = 'object'
                                  then a.calculation_trace #>> '{rating,effective_score}' end)::numeric, a.rating_score) > 85
              then 'D2' else 'D1' end as bottom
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
 where true;
update tci.rating_proposal_steps set resolved_grade = tci.rescaled_grade_0155(resolved_grade) where resolved_grade is not null;
update tci.group_ratings set grade = tci.rescaled_grade_0155(grade) where grade is not null;
update tci.risk_adjustment_settings set cap_grade = tci.rescaled_grade_0155(cap_grade) where cap_grade is not null;
update tci.auto_decision_attempts set snapshot = tci.rescaled_doc_0155(snapshot) where snapshot is not null;
update tci.tariff_calculations set result = tci.rescaled_doc_0155(result) where result is not null;
update tci.tasks set params = tci.rescaled_doc_0155(params)
 where params ? 'grade' and task_type <> 'sector_downgrade_review' and object_type <> 'sector';

-- What a buyer of each grade is expected to fail with: the ends new, the
-- middle as it was.
update tci.workflow_settings s
   set tariff_assumptions = jsonb_set(s.tariff_assumptions, '{default_pct}', jsonb_build_object(
         'A1', least(0.03, (d ->> 'A1')::numeric), 'A2', (d ->> 'A1')::numeric, 'A3', (d ->> 'A2')::numeric,
         'B1', (d ->> 'B1')::numeric, 'B2', (d ->> 'B2')::numeric, 'C1', (d ->> 'C1')::numeric, 'C2', (d ->> 'C2')::numeric,
         'D1', (d ->> 'D')::numeric, 'D2', greatest(25, (d ->> 'D')::numeric), 'D3', 100,
         'unrated', (d ->> 'unrated')::numeric, 'small', (d ->> 'small')::numeric))
  from (select tariff_assumptions -> 'default_pct' as d from tci.workflow_settings) x
 where d ? 'D';
alter table tci.workflow_settings alter column tariff_assumptions set default
  '{"default_pct": {"A1": 0.03, "A2": 0.05, "A3": 0.15, "B1": 0.4, "B2": 0.9, "C1": 2, "C2": 5, "D1": 12, "D2": 25, "D3": 100, "unrated": 1.5, "small": 0.5},
    "usage_pct": 60, "recovery_pct": 20, "safety_pct": 10, "expense_pct": 15, "acquisition_pct": 10,
    "reinsurance_pct": 5, "profit_pct": 10, "minimum_rate_pct": 0.05, "minimum_share_pct": 80,
    "experience_years": 5, "credibility_years": 5}'::jsonb;

-- The number of every stored grade; the average where its scorecard is known.
update tci.credit_assessments a
   set grade_number = tci.grade_number(
         a.rating_grade,
         case when a.rating_grade = a.engine_grade then
           coalesce((case when jsonb_typeof(a.calculation_trace) = 'object'
                          then a.calculation_trace #>> '{rating,effective_score}' end)::numeric, a.rating_score) end,
         case when a.group_rating_id is null and a.confirmed_at is not null and c.card ->> 'weighted_grade' = a.rating_grade
              then (c.card ->> 'weighted_value')::numeric end)
  from (select b.id, tci.rating_scorecard_of(b.id) as card from tci.credit_assessments b) c
 where c.id = a.id;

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
  check (rating_grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3')
         and (engine_grade is null or engine_grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2')));
alter table tci.rating_proposals add constraint rating_proposals_proposed_grade_check
  check (proposed_grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3'));
alter table tci.rating_proposal_steps add constraint rating_proposal_steps_resolved_grade_check
  check (resolved_grade is null or resolved_grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3'));
alter table tci.group_ratings add constraint group_ratings_grade_check
  check (grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3'));
-- A cap is at most D2: D3 is a company that has failed.
alter table tci.risk_adjustment_settings add constraint risk_adjustment_settings_cap_grade_check
  check (cap_grade is null or cap_grade in ('A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2'));

alter table tci.credit_assessments alter column grade_number set not null;

do $$
declare
  v_def text := pg_get_viewdef('tci.v_current_ratings'::regclass);
  v_new text;
begin
  v_new := regexp_replace(v_def, 'AS grade_score\s+FROM', 'AS grade_score, a.grade_number FROM');
  v_new := replace(v_new, 'ca.is_demo', 'ca.is_demo, ca.grade_number');
  if v_new not like '%a.grade_number FROM%' or v_new not like '%ca.grade_number%' then
    raise exception '0155: v_current_ratings is not as it was written';
  end if;
  execute 'create or replace view tci.v_current_ratings with (security_invoker = true) as ' || v_new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Closing checks
-- ---------------------------------------------------------------------------

do $$
begin
  if tci.rating_grade_normalised(' a3 ') is distinct from 'A3' or tci.rating_grade_normalised('D') is not null
     or tci.rating_grade_normalised('B3') is not null or tci.rating_grade_normalised(null) is not null then
    raise exception '0155: a grade is read wrongly';
  end if;
  -- Worse is still the larger in byte order (0074).
  if (select array_agg(c order by c collate "C") from unnest(tci.rating_scale_codes()) c) <> tci.rating_scale_codes() then
    raise exception '0155: the scale is out of order';
  end if;
  if exists (select 1 from (values
       ('A1', 0::numeric, null::numeric, 1.0), ('A1', 15, null, 1.3), ('A1', 25, null, 1.4), ('A2', 28, null, 2.1),
       ('A3', 38, null, 3.4), ('B2', 47, null, 4.6), ('B2', 43, null, 4.5), ('D2', 92.5, null, 9.0), ('D2', 100, null, 9.4),
       ('B2', null, 4.7, 4.7), ('B2', null, 5.46, 5.4), ('B2', null, 4.5, 4.5), ('C1', null, 4.88, 6.0), ('B2', 47, 4.88, 4.9),
       ('D3', null, null, 10.0), ('D3', null, 9.5, 9.5), ('D3', null, 10, 10.0), ('C1', null, null, 6.0)
     ) t(grade, score, average, expected) where tci.grade_number(grade, score, average) is distinct from expected) then
    raise exception '0155: the number of a grade is wrong';
  end if;
  if exists (select 1 from tci.workflow_settings w where not tci.tariff_assumptions_valid(w.tariff_assumptions)) then
    raise exception '0155: the tariff assumptions are not valid';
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
  if has_function_privilege('anon', 'tci.grade_number(text, numeric, numeric)', 'execute') then
    raise exception '0155: open to anon';
  end if;
end $$;
