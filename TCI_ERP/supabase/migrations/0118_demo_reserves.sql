-- 0118_demo_reserves.sql
--
-- What: the demo book gets the claims desk's estimates and the reserves fixed
--       for the last quarter but one, so the last quarter shows as work to do.
-- Why:  a demonstration of «Резервы» with an empty list shows nothing.

create function tci._seed_demo_reserves()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (date_trunc('quarter', tci.offer_today()::timestamp) - interval '1 day')::date;
  v_c   record;
begin
  perform tci.require_internal_call();
  if exists (select 1 from tci.reserve_valuations where is_demo) or exists (select 1 from tci.claim_estimates where is_demo) then
    return;
  end if;
  perform tci._demo_act('commercial');
  v_day := (date_trunc('quarter', v_day::timestamp) - interval '1 day')::date;
  -- (a project without a rate for that day starts with no calculation)
  if not exists (select 1 from tci.reserve_items(v_day) i where i.rate_uzs is null) then
    perform tci.fix_reserve_valuation(v_day, 'Quarter-end calculation.');
  end if;
  perform tci._demo_act('claims');
  for v_c in select c.id, c.claimed_amount from tci.claims c
              where c.is_demo and c.status in ('submitted', 'under_assessment', 'info_requested') and c.claimed_amount > 0
              order by c.filed_at limit 1 loop
    perform tci.set_claim_estimate(v_c.id, round(v_c.claimed_amount * 0.6, -2), null,
      'The debtor confirmed a payment plan for part of the invoices.');
  end loop;
  for v_c in select c.id, sum(x.amount) as paid from tci.claims c join tci.claim_payments x on x.claim_id = c.id
              where c.is_demo and c.status <> 'closed' group by c.id order by 2 desc limit 1 loop
    perform tci.set_claim_estimate(v_c.id, null, round(v_c.paid * 0.2, -2), 'The court has seized the stock; a sale is expected.');
  end loop;
end $$;
revoke all on function tci._seed_demo_reserves() from public, anon, authenticated;

do $$
declare
  v_def    text;
  v_a      constant text := 'perform tci._seed_demo_reinsurance_accounts();';
  v_claims text := current_setting('request.jwt.claims', true);
begin
  v_def := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0118: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) ||
                              '  perform tci._seed_demo_reserves();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('commercial') is not null
     and tci._demo_user('claims') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_reserves();
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
