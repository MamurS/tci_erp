-- 0154_current_rating_score.sql
--
-- What: v_current_ratings answers grade_score, the score that goes with the
--       grade in force, shown beside it on every screen («B2 · 43»).
-- Why:  rating_score is the financials' score. After the country or the sector
--       moved the grade (0085) it lies in another grade's interval; the trace
--       keeps the score placed in the final grade. A grade a person set, or the
--       group's cap, has no score of its own: null, never the engine's.

do $$
declare
  v_def text := pg_get_viewdef('tci.v_current_ratings'::regclass);
  v_new text;
begin
  v_new := regexp_replace(v_def, 'AS limits_in_force\s+FROM',
    'AS limits_in_force,
     CASE WHEN a.rating_grade = a.engine_grade
          THEN COALESCE((a.calculation_trace #>> ''{rating,effective_score}'')::numeric, a.rating_score) END AS grade_score
     FROM');
  if v_new = v_def then raise exception '0154: v_current_ratings is not as it was written'; end if;
  execute 'create or replace view tci.v_current_ratings with (security_invoker = true) as ' || v_new;
end $$;
