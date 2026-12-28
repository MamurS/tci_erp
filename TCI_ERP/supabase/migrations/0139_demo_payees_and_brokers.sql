-- 0139_demo_payees_and_brokers.sql
--
-- What: the demo book gets a bank named as beneficiary on one policy whole and
--       on another for one buyer, and a broker with commission partly paid.
-- Why:  a demonstration of the two with empty lists shows nothing.

create function tci._seed_demo_parties()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_bank   uuid;
  v_broker uuid;
  v_p      record;
  v_a      record;
  v_n      integer := 0;
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.policy_brokers where is_demo) or exists (select 1 from tci.policy_payees where is_demo) then
    return;
  end if;
  perform tci._demo_act('info');
  v_bank := tci._demo_company('Silk Road Trade Bank AJ', 'UZ', null, 'AJ', 'DEMO-300118844', 1998, 'Tashkent', 0, 0, 0, 0, 'UZS', false);
  v_broker := tci._demo_company('Registan Insurance Brokers MChJ', 'UZ', null, 'MChJ', 'DEMO-309774120', 2016, 'Tashkent', 0, 0, 0, 0, 'UZS', false);
  perform tci._demo_act('commercial');
  for v_p in
    select p.id, p.inception_date,
           (select l.entity_id from tci.v_effective_limits l where l.policy_id = p.id and l.outcome in ('approved', 'partial')
             order by l.approved_amount desc, l.entity_id limit 1) as buyer
      from tci.policies p
     where p.is_demo and p.status = 'active'
       and exists (select 1 from tci.premium_payments y where y.policy_id = p.id)
     order by p.inception_date, p.id limit 2
  loop
    v_n := v_n + 1;
    perform tci.add_policy_payee(v_p.id, v_bank, case when v_n = 2 and v_p.buyer is not null then array[v_p.buyer] end,
      'Assignment agreement No. ' || (40 + v_n), v_p.inception_date + 14, v_p.inception_date + 10, null);
    perform tci.set_broker(v_p.id, null, v_broker, case v_n when 1 then 10 else 8 end, 'Brokerage agreement No. 7', null, null);
  end loop;
  for v_a in select a.currency_code, round(a.balance * 0.6, 2) as due from tci.v_broker_accounts a
              where a.broker_id = v_broker and a.balance > 0 order by a.currency_code limit 1 loop
    perform tci.record_broker_payment(v_broker, v_a.currency_code, v_a.due, tci.offer_today() - 20, 'DEMO-BRK-1', null);
  end loop;
end $$;
revoke all on function tci._seed_demo_parties() from public, anon, authenticated;

do $$
declare
  v_def text := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  v_a   constant text := 'perform tci._seed_demo_debt();';
begin
  if (length(v_def) - length(replace(v_def, v_a, ''))) <> length(v_a) then
    raise exception '0139: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) || '  perform tci._seed_demo_parties();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('commercial') is not null and tci._demo_user('info') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_parties();
    perform set_config('request.jwt.claims', '', true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
