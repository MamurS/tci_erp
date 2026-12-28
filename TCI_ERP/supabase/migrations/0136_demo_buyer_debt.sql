-- 0136_demo_buyer_debt.sql
--
-- What: the demo policies get two reports of what the buyers owe, two months
--       ago and last week: limits well used, one overrun, one hardly touched,
--       a little past due, and one policy that has not reported at all.
-- Why:  a demonstration of «Задолженность» with an empty list shows nothing.

create function tci._seed_demo_debt()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p    record;
  v_rows jsonb;
  v_n    integer := 0;
  v_day  integer;
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.debt_reports where is_demo) then
    return;
  end if;
  for v_p in
    select p.id from tci.policies p
     where p.is_demo and p.status = 'active' and p.inception_date <= tci.offer_today() - 70
       and exists (select 1 from tci.v_effective_limits l where l.policy_id = p.id and l.outcome in ('approved', 'partial'))
     order by p.inception_date, p.id
  loop
    v_n := v_n + 1;
    foreach v_day in array array[62, 6] loop
      -- the third policy has reported only once, two months ago
      continue when v_n = 3 and v_day = 6;
      select jsonb_agg(jsonb_build_object('entity_id', x.entity_id, 'outstanding', round(x.amount * x.used, -2),
                                          'overdue', case when x.n = 3 and v_day = 6 then round(x.amount * 0.07, -2) else 0 end))
        into v_rows
        from (select l.entity_id, l.approved_amount as amount, l.n,
                     (array[0.71, 0.08, 0.93, 1.16, 0.55])[(l.n - 1) % 5 + 1] * case v_day when 62 then 0.82 else 1 end as used
                from (select v.entity_id, v.approved_amount, row_number() over (order by v.approved_amount desc, v.entity_id)::int as n
                        from tci.v_effective_limits v
                       where v.policy_id = v_p.id and v.outcome in ('approved', 'partial') and v.approved_amount > 0) l) x;
      perform tci._demo_act('sales');
      perform tci.record_debt_report(v_p.id, tci.offer_today() - v_day, v_rows, null);
    end loop;
  end loop;
end $$;
revoke all on function tci._seed_demo_debt() from public, anon, authenticated;

do $$
declare
  v_def text := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  v_a   constant text := 'perform tci._seed_demo_receivables();';
begin
  if (length(v_def) - length(replace(v_def, v_a, ''))) <> length(v_a) then
    raise exception '0136: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) || '  perform tci._seed_demo_debt();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('sales') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_debt();
    perform set_config('request.jwt.claims', '', true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
