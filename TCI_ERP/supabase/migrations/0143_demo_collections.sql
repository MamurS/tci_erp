-- 0143_demo_collections.sql
--
-- What: the demo book gets two collection cases: one out of court on an
--       overdue account, with an outside firm and a repayment plan already
--       missed once, and one in court, with costs, on a claim where
--       the demo book has one.
-- Why:  a demonstration of «Взыскание» with an empty list shows nothing.

create function tci._seed_demo_collections()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_firm uuid;
  v_noa  tci.overdue_notifications%rowtype;
  v_clm  uuid;
  v_case uuid;
  v_ccy  text;
  v_part numeric;
  v_day  constant date := tci.offer_today();
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.collection_cases where is_demo) then
    return;
  end if;
  perform tci._demo_act('info');
  v_firm := tci._demo_company('Adolat Legal Partners MChJ', 'UZ', null, 'MChJ', 'DEMO-308441907', 2014, 'Tashkent', 0, 0, 0, 0, 'UZS', false);
  perform tci._demo_act('claims');

  select * into v_noa from tci.overdue_notifications n
   where n.is_demo and n.status = 'open' and n.first_due_date < v_day - 30
     and not exists (select 1 from tci.claims c where c.overdue_notification_id = n.id)
   order by n.overdue_amount desc, n.id limit 1;
  if v_noa.id is not null then
    v_part := round(v_noa.overdue_amount / 4, 2);
    v_case := tci.open_collection(null, v_noa.id, 'agent', v_firm, '8% of what is collected', null, null, null);
    perform tci.record_collection_step(v_case, 'letter', v_day - 28, 'Reminder with the statement of account.', null, true);
    perform tci.record_collection_step(v_case, 'call', v_day - 24, 'The finance director asks for time until the season closes.');
    perform tci.agree_collection_plan(v_case, v_day - 20, jsonb_build_array(
      jsonb_build_object('due_on', v_day - 14, 'amount', v_part), jsonb_build_object('due_on', v_day - 3, 'amount', v_part),
      jsonb_build_object('due_on', v_day + 25, 'amount', v_part), jsonb_build_object('due_on', v_day + 55, 'amount', v_part)), null);
    perform tci.record_collection_step(v_case, 'debtor_paid', v_day - 13, null, v_part, true, null, null, 'Call about the second payment', v_day + 2);
  end if;

  select c.id, c.currency_code into v_clm, v_ccy from tci.claims c
   where c.is_demo and c.status not in ('draft', 'withdrawn', 'declined', 'closed')
     and not exists (select 1 from tci.collection_cases k where k.claim_id = c.id)
   order by exists (select 1 from tci.claim_payments y where y.claim_id = c.id) desc, c.claimed_amount desc, c.id limit 1;
  if v_clm is null then
    select * into v_noa from tci.overdue_notifications n
     where n.is_demo and n.status = 'open' and n.first_due_date < v_day - 30
       and not exists (select 1 from tci.collection_cases k where k.overdue_notification_id = n.id)
     order by n.overdue_amount desc, n.id limit 1;
    v_ccy := v_noa.currency_code;
  end if;
  if v_clm is not null or v_noa.id is not null then
    v_case := tci.open_collection(v_clm, case when v_clm is null then v_noa.id end, 'insurer', null, null, null, null, null);
    perform tci.record_collection_step(v_case, 'demand', v_day - 40, 'Formal demand delivered by courier.', null, true);
    perform tci.record_collection_step(v_case, 'lawsuit', v_day - 18, 'Claim filed with the economic court.', null, true, 'legal',
      '4-1001-2604/118', 'First hearing', v_day + 9);
    perform tci.record_collection_cost(v_case, 'court_fee', 1200, v_ccy, v_day - 18, 'DEMO-CF-1', null);
    perform tci.record_collection_cost(v_case, 'lawyer', 800, v_ccy, v_day - 15, 'DEMO-LW-1', null);
  end if;
end $$;
revoke all on function tci._seed_demo_collections() from public, anon, authenticated;

do $$
declare
  v_def text := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  v_a   constant text := 'perform tci._seed_demo_parties();';
begin
  if (length(v_def) - length(replace(v_def, v_a, ''))) <> length(v_a) then
    raise exception '0143: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) || '  perform tci._seed_demo_collections();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('claims') is not null and tci._demo_user('info') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_collections();
    perform set_config('request.jwt.claims', '', true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
