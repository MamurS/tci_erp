-- 0114_demo_reinsurance_accounts.sql
--
-- What: the demo book gets its technical accounts: every finished quarter of
--       the quota share but the last one, the oldest settled, so the last
--       quarter shows as work to do.
-- Why:  a demonstration of «Расчёты» with an empty list shows nothing.

create function tci._seed_demo_reinsurance_accounts()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid;
  v_first uuid;
  v_to    date;
  v_share record;
begin
  perform tci.require_internal_call();
  perform tci._demo_act('commercial');
  select t.id into v_id from tci.reinsurance_treaties t
   where t.is_demo and t.kind = 'quota_share' and t.status = 'active' order by t.period_from desc limit 1;
  if v_id is null or exists (select 1 from tci.reinsurance_accounts a where a.treaty_id = v_id) then
    return;
  end if;
  loop
    select n.period_to into v_to from tci.reinsurance_next_period(v_id) n;
    -- the quarter after this one must be over too: the last finished one stays open
    exit when v_to is null or (date_trunc('quarter', v_to + 1) + interval '3 months')::date > tci.offer_today();
    if v_first is null then
      v_first := tci.issue_reinsurance_account(v_id, v_to, tci.offer_today() + 30);
    else
      perform tci.issue_reinsurance_account(v_id, v_to, tci.offer_today() + 30);
    end if;
  end loop;
  for v_share in select s.entity_id, abs(s.outstanding) as amount from tci.v_reinsurance_account_shares s
                  where s.account_id = v_first and s.outstanding <> 0 loop
    perform tci.record_reinsurance_payment(v_first, v_share.entity_id, v_share.amount, tci.offer_today(), 'DEMO-PAY');
  end loop;
end $$;
revoke all on function tci._seed_demo_reinsurance_accounts() from public, anon, authenticated;

do $$
declare
  v_def    text;
  v_a      constant text := 'perform tci._seed_demo_reinsurance();';
  v_claims text := current_setting('request.jwt.claims', true);
begin
  v_def := replace(pg_get_functiondef('tci._seed_demo_world()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then
    raise exception '0114: _seed_demo_world has another text';
  end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  perform tci.begin_trusted_call();' || chr(10) ||
                              '  perform tci._seed_demo_reinsurance_accounts();');

  -- the demo book already loaded: complete it
  if exists (select 1 from tci.policies where is_demo) and tci._demo_user('commercial') is not null then
    perform tci.begin_trusted_call();
    perform tci._seed_demo_reinsurance_accounts();
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('tci.internal_call', '', true);
  end if;
end $$;
