-- Tests for migration 0100: the portal's notices and the receipts of reading.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/client_notices.sql
--
-- One transaction, rolled back. Two policyholders and a sales person impersonated.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000100a1', 'cn-sales@t'),
  ('99999999-0000-4000-8000-0000000100a2', 'cn-client@t'),
  ('99999999-0000-4000-8000-0000000100a3', 'cn-other@t');
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000100a1', 'sales'),
  ('99999999-0000-4000-8000-0000000100a2', 'client'),
  ('99999999-0000-4000-8000-0000000100a3', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password) values
  ('99999999-0000-4000-8000-0000000100a1', 'CN Sales', false),
  ('99999999-0000-4000-8000-0000000100a2', 'CN Client', false),
  ('99999999-0000-4000-8000-0000000100a3', 'CN Other', false)
on conflict (user_id) do update set must_change_password = false;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000100a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by) values
  ('99999999-0000-4000-8000-0000000100e1', 'CN Holder', 'UZ', '99999999-0000-4000-8000-0000000100a1'),
  ('99999999-0000-4000-8000-0000000100e2', 'CN Buyer One', 'KZ', '99999999-0000-4000-8000-0000000100a1'),
  ('99999999-0000-4000-8000-0000000100e3', 'CN Buyer Two', 'KZ', '99999999-0000-4000-8000-0000000100a1'),
  ('99999999-0000-4000-8000-0000000100e4', 'CN Other Holder', 'UZ', '99999999-0000-4000-8000-0000000100a1');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000100f1', '99999999-0000-4000-8000-0000000100e1', 'CN-P1', 'whole_turnover', 'draft',
   current_date - 30, current_date + 330, 'UZS', 90, 0, 0.15, 10000, 50000, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000100a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000100f1';
insert into tci.policyholder_users (entity_id, user_id, created_by, created_at) values
  ('99999999-0000-4000-8000-0000000100e1', '99999999-0000-4000-8000-0000000100a2', '99999999-0000-4000-8000-0000000100a1', now() - interval '20 days'),
  ('99999999-0000-4000-8000-0000000100e4', '99999999-0000-4000-8000-0000000100a3', '99999999-0000-4000-8000-0000000100a1', now() - interval '20 days');
update tci.workflow_settings set client_notices_since = now() - interval '15 days' where id;

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
values
  ('99999999-0000-4000-8000-0000000100c1', '99999999-0000-4000-8000-0000000100f1', '99999999-0000-4000-8000-0000000100e2',
   100000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000100a1', now()),
  ('99999999-0000-4000-8000-0000000100c2', '99999999-0000-4000-8000-0000000100f1', '99999999-0000-4000-8000-0000000100e3',
   100000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000100a1', now());
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions
  (id, request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, lifecycle, stage, released_at, release_kind, held)
values
  -- Buyer one: granted before the feed went live, released by silent consent;
  -- reduced; then an increase replaced before the sales window ran out (the
  -- policyholder never saw it); then withdrawn.
  ('99999999-0000-4000-8000-000000010011', '99999999-0000-4000-8000-0000000100c1', 'approved', 100000, 'UZS', current_date - 25, current_date + 300,
   '99999999-0000-4000-8000-0000000100a1', now() - interval '25 days', 'superseded', 'credit', null, null, false),
  ('99999999-0000-4000-8000-000000010012', '99999999-0000-4000-8000-0000000100c1', 'approved', 60000, 'UZS', current_date - 10, current_date + 300,
   '99999999-0000-4000-8000-0000000100a1', now() - interval '10 days', 'superseded', 'credit', now() - interval '10 days', 'immediate', false),
  ('99999999-0000-4000-8000-000000010013', '99999999-0000-4000-8000-0000000100c1', 'approved', 90000, 'UZS', current_date - 2, current_date + 300,
   '99999999-0000-4000-8000-0000000100a1', now() - interval '2 hours', 'superseded', 'credit', null, null, false),
  -- Buyer two: decided a minute ago, still in the sales window; and held.
  ('99999999-0000-4000-8000-000000010021', '99999999-0000-4000-8000-0000000100c2', 'approved', 50000, 'UZS', current_date, current_date + 300,
   '99999999-0000-4000-8000-0000000100a1', now() - interval '1 minute', 'effective', 'credit', null, null, false);
insert into tci.credit_limit_decisions
  (id, request_id, outcome, currency_code, valid_from, decided_by, decided_at, lifecycle, stage, released_at, release_kind)
values ('99999999-0000-4000-8000-000000010014', '99999999-0000-4000-8000-0000000100c1', 'revoked', 'UZS', current_date,
   '99999999-0000-4000-8000-0000000100a1', now() - interval '1 hour', 'effective', 'credit', now() - interval '1 hour', 'immediate');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end;
$$;

do $$
declare
  c_sales  constant text := '99999999-0000-4000-8000-0000000100a1';
  c_client constant text := '99999999-0000-4000-8000-0000000100a2';
  c_other  constant text := '99999999-0000-4000-8000-0000000100a3';
  c_revoked constant text := 'limit:99999999-0000-4000-8000-000000010014';
  v_kinds  text[];
  v_row    record;
  v_first  timestamptz;
  v_n      integer;
begin
  perform pg_temp.act(c_client);
  select array_agg(kind order by at desc) into v_kinds from tci.client_notices() where kind like 'limit%';
  if v_kinds is distinct from array['limit_revoked', 'limit_reduced', 'limit_granted'] then
    raise exception 'client_notices: limits read % — a decision still in the sales window or replaced inside it must not show', v_kinds;
  end if;
  select * into v_row from tci.client_notices() where notice_key = c_revoked;
  if v_row.severity <> 'critical' or not v_row.unread or v_row.params ->> 'buyer' <> 'CN Buyer One'
     or (v_row.params ->> 'previous')::numeric <> 60000 or v_row.policy_number <> 'CN-P1' then
    raise exception 'client_notices: the withdrawal reads %', to_jsonb(v_row);
  end if;
  if (select unread from tci.client_notices() where kind = 'limit_granted') then
    raise exception 'client_notices: a notice older than the feed counts as unread';
  end if;

  -- Reading: once, own notices only, the first moment kept.
  if tci.client_mark_notices_seen(array[c_revoked, 'limit:nonsense']) <> 1 then
    raise exception 'client_notices: marking read did not record exactly the own notice';
  end if;
  select seen_at into v_first from tci.client_notices() where notice_key = c_revoked and not unread;
  if v_first is null then raise exception 'client_notices: a read notice still shows as unread'; end if;
  if tci.client_mark_notices_seen(array[c_revoked]) <> 0 then
    raise exception 'client_notices: a second reading was recorded';
  end if;
  begin
    insert into tci.client_notice_receipts (user_id, notice_key) values (c_client::uuid, 'limit:forged');
    raise exception 'client_notices: a client wrote a receipt directly' using errcode = 'XX000';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from tci.limit_notice_receipts('99999999-0000-4000-8000-0000000100c1');
    raise exception 'client_notices: a client read the staff receipts' using errcode = 'XX000';
  exception when insufficient_privilege then null;
  end;

  -- Another policyholder sees none of it and cannot answer for it.
  perform pg_temp.act(c_other);
  select count(*) into v_n from tci.client_notices();
  if v_n <> 0 then raise exception 'client_notices: another policyholder sees % notices', v_n; end if;
  if tci.client_mark_notices_seen(array[c_revoked]) <> 0 then
    raise exception 'client_notices: another policyholder acknowledged a stranger''s notice';
  end if;
  select count(*) into v_n from tci.client_notice_receipts;
  if v_n <> 0 then raise exception 'client_notices: another policyholder reads % receipts', v_n; end if;

  -- Staff: who read it and when; the feed itself is not theirs.
  perform pg_temp.act(c_sales);
  select * into v_row from tci.limit_notice_receipts('99999999-0000-4000-8000-0000000100c1')
   where decision_id = '99999999-0000-4000-8000-000000010014';
  if v_row.seen_by <> 'CN Client' or v_row.seen_at <> v_first or v_row.portal_users <> 1 then
    raise exception 'client_notices: staff read %', to_jsonb(v_row);
  end if;
  select count(*) into v_n from tci.limit_notice_receipts('99999999-0000-4000-8000-0000000100c1') where seen_at is null;
  if v_n <> 2 then raise exception 'client_notices: % unread decisions shown to staff, expected 2', v_n; end if;
  begin
    perform * from tci.client_notices();
    raise exception 'client_notices: staff read a client feed' using errcode = 'XX000';
  exception when insufficient_privilege then null;
  end;

  -- Evidence never changes, not even by the owner.
  perform set_config('role', 'postgres', true);
  begin
    update tci.client_notice_receipts set seen_at = now() where notice_key = c_revoked;
    raise exception 'client_notices: a receipt was rewritten' using errcode = 'XX000';
  exception when raise_exception then null;
  end;
  raise notice 'client_notices: OK — a policyholder is told of each limit decision that reached them, a withdrawal first and critical; reading is recorded once, by themselves only, and shown to staff';
end $$;

rollback;
