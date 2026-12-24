-- What: a maximum liability stated as a multiple of the premium caps the
--       claim payment: multiple × the MINIMUM premium of the policy.
--       tci.max_liability_of() is the one rule; calculate_indemnity and the
--       three views that show the cap read it.
-- Why:  the multiple was printed on the policy and capped nothing —
--       calculate_indemnity read max_liability_amount only. The owner,
--       2026-12-24: the multiple counts from the minimum premium, as Euler
--       Hermes always did. An amount, where stated, still wins.

create function tci.max_liability_of(p_amount numeric, p_multiple numeric, p_minimum_premium numeric)
returns numeric
language sql immutable parallel safe
set search_path to ''
as $$ select coalesce(p_amount, round(p_multiple * nullif(p_minimum_premium, 0), 2)) $$;

comment on function tci.max_liability_of(numeric, numeric, numeric) is
  'The maximum liability of a policy: the amount agreed, else the agreed multiple × the minimum premium. NULL = no cap agreed (or a multiple with no minimum premium, or a zero one, to count from).';

revoke all on function tci.max_liability_of(numeric, numeric, numeric) from public, anon;
grant execute on function tci.max_liability_of(numeric, numeric, numeric) to authenticated, service_role;

-- The readers are rebuilt from their own text by one replacement each.
do $$
declare
  v_def  text;
  v_was  text;
  v_view text;
  v_rule text := '(tci.max_liability_of(p.max_liability_amount, p.max_liability_premium_multiple, p.minimum_premium))::numeric(18,2)';
begin
  v_def := pg_get_functiondef('tci.calculate_indemnity(uuid)'::regprocedure);
  v_was := 'v_liab_total := v_policy.max_liability_amount;';
  if (length(v_def) - length(replace(v_def, v_was, ''))) <> length(v_was) then
    raise exception '0106: calculate_indemnity has another text';
  end if;
  execute replace(v_def, v_was,
    'v_liab_total := tci.max_liability_of(v_policy.max_liability_amount, v_policy.max_liability_premium_multiple, v_policy.minimum_premium);');

  -- The column keeps its name and type and now says the cap in force.
  for v_view, v_was in select * from (values
      ('v_claims', 'p.max_liability_amount,'), ('v_policy_portfolio', 'p.max_liability_amount,')) x(a, b) loop
    v_def := pg_get_viewdef(('tci.' || v_view)::regclass);
    if (length(v_def) - length(replace(v_def, v_was, ''))) <> length(v_was) then
      raise exception '0106: % has another text', v_view;
    end if;
    execute format('create or replace view tci.%I with (security_invoker = true) as ', v_view)
      || replace(v_def, v_was, v_rule || ' AS max_liability_amount,');
  end loop;

  v_def := pg_get_viewdef('tci.v_policy_liability'::regclass);
  if (length(v_def) - length(replace(v_def, 'max_liability_amount', ''))) <> 3 * length('max_liability_amount')
     or position('    max_liability_amount,' in v_def) = 0 then
    raise exception '0106: v_policy_liability has another text';
  end if;
  v_def := replace(v_def, '    max_liability_amount,', '    ' || v_rule || ' AS @,');
  v_def := replace(v_def, '(max_liability_amount', '(' || v_rule);
  v_def := replace(v_def, 'AS @,', 'AS max_liability_amount,');
  execute 'create or replace view tci.v_policy_liability with (security_invoker = true) as ' || v_def;
end $$;

do $$
begin
  if tci.max_liability_of(null, 30, 20000) <> 600000 or tci.max_liability_of(500000, 30, 20000) <> 500000
     or tci.max_liability_of(null, 30, null) is not null or tci.max_liability_of(null, 30, 0) is not null or tci.max_liability_of(null, null, 20000) is not null then
    raise exception '0106: the rule is wrong';
  end if;
  if exists (select 1 from tci.v_policy_liability v join tci.policies p on p.id = v.policy_id
              where v.max_liability_amount is distinct from
                    tci.max_liability_of(p.max_liability_amount, p.max_liability_premium_multiple, p.minimum_premium)) then
    raise exception '0106: v_policy_liability shows another cap';
  end if;
  if position('tci.max_liability_of(' in pg_get_functiondef('tci.calculate_indemnity(uuid)'::regprocedure)) = 0 then
    raise exception '0106: the claim payment does not read the rule';
  end if;
  if has_function_privilege('anon', 'tci.max_liability_of(numeric, numeric, numeric)', 'execute') then
    raise exception '0106: open to anon';
  end if;
end $$;
