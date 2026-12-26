-- 0125_demo_receivables.sql
--
-- What: the demo book gets premium earned above the minimum, a promise that
--       was not kept, and reconciliation statements: one confirmed, one
--       waiting for the policyholder, one they do not agree with.
-- Why:  a demonstration of «Расчёты по премии» with empty lists shows nothing.

create function tci._seed_demo_receivables()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p     record;
  v_e     record;
  v_day   date;
  v_from  date;
  v_need  numeric;
  v_id    uuid;
  v_n     integer := 0;
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.premium_statements where is_demo) or exists (select 1 from tci.premium_followups where is_demo) then
    return;
  end if;
  perform tci._demo_act('commercial');

  -- a strong year: two periods of turnover above the minimum premium
  for v_p in
    select p.id, p.currency_code, p.declaration_frequency, p.inception_date, l.entity_id as buyer,
           round(p.minimum_premium * 1.12 / p.premium_rate_pct * 100, -4) as turnover
      from tci.policies p
      join lateral (select x.entity_id from tci.v_effective_limits x where x.policy_id = p.id and x.outcome in ('approved', 'partial')
                     order by x.approved_amount desc, x.entity_id limit 1) l on true
     where p.is_demo and p.status = 'active' and p.minimum_premium > 0 and p.premium_rate_pct > 0
       and not exists (select 1 from tci.declarations d where d.policy_id = p.id)
     order by p.inception_date, p.id limit 1
  loop
    v_from := tci.declaration_period_start(tci.offer_today(), v_p.declaration_frequency);
    for v_n in 1..2 loop
      v_from := tci.declaration_period_start(v_from - 1, v_p.declaration_frequency);
      v_need := round(v_p.turnover * case v_n when 1 then 0.55 else 0.45 end, -3);
      insert into tci.declarations (policy_id, period_start, period_end, status, currency_code)
      values (v_p.id, v_from, tci.declaration_period_end(v_from, v_p.declaration_frequency), 'draft', v_p.currency_code)
      returning id into v_id;
      insert into tci.declaration_lines (declaration_id, entity_id, insurable_turnover) values (v_id, v_p.buyer, v_need);
      perform tci.submit_declaration(v_id);
      perform tci.accept_declaration(v_id);
    end loop;
  end loop;

  v_n := 0;
  for v_e in
    select r.entity_id, min(r.currency_code) as ccy, sum(r.outstanding * coalesce(r.rate_uzs, 1)) as due,
           bool_or(exists (select 1 from tci.policyholder_users u where u.entity_id = r.entity_id)) as has_portal
      from tci.v_premium_receivables r join tci.legal_entities e on e.id = r.entity_id
     where e.is_demo and r.days_overdue > 0 group by r.entity_id order by 4 desc, 3 desc, 1 limit 2
  loop
    v_n := v_n + 1;
    v_day := tci.offer_today() - 40;
    perform tci._demo_act('commercial');
    if v_n = 1 then
      begin
        v_id := tci.issue_premium_statement(v_e.entity_id, v_e.ccy, v_day - 365, v_day);
        perform tci.record_premium_statement_answer(v_id, true, null, 'Signed copy received.');
      exception when sqlstate 'P0001' then null;   -- nothing was billed by that day
      end;
      perform tci.issue_premium_statement(v_e.entity_id, v_e.ccy, v_day + 1, tci.offer_today() - 1, 'Please confirm the balance.');
      perform tci._demo_act('sales');
      perform tci.record_premium_followup(v_e.entity_id, 'call', 'The accountant is waiting for the bank to release the payment.',
                                          tci.offer_today() + 5);
    else
      v_id := tci.issue_premium_statement(v_e.entity_id, v_e.ccy, v_day - 365, tci.offer_today() - 1);
      perform tci.record_premium_statement_answer(v_id, false,
        (select greatest(s.closing_balance - 500, 0) from tci.premium_statements s where s.id = v_id),
        'Our books show one more payment, made last week.');
      perform tci.begin_trusted_call();
      insert into tci.premium_followups (entity_id, channel, contacted_on, note, promised_on, recorded_as, created_by, created_at)
      values (v_e.entity_id, 'email', tci.offer_today() - 12, 'They promised to pay the overdue instalment within the week.',
              tci.offer_today() - 5, 'sales', tci._demo_user('sales'), now() - interval '12 days');
    end if;
  end loop;
end $$;
revoke all on function tci._seed_demo_receivables() from public, anon, authenticated;

do $$
declare
  v_def    text;
  v_a      constant text := 'perform tci._seed_demo_reserves();';
  v_claims text := current_setting('request.jwt.claims', true);
begin
  v_def := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0125: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) ||
                              '  perform tci._seed_demo_receivables();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('commercial') is not null
     and tci._demo_user('sales') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_receivables();
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
