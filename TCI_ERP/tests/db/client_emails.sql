-- Tests for migration 0130: the portal's notices by e-mail.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/client_emails.sql
--
-- One transaction, rolled back. The service key, an admin, a sales person and
-- the portal users of two policyholders impersonated.

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email, banned_until) values
  ('99999999-0000-4000-8000-0000000130a1', 'ce-sales@t', null),
  ('99999999-0000-4000-8000-0000000130a2', 'ce-client@t', null),
  ('99999999-0000-4000-8000-0000000130a3', 'ce-critical@t', null),
  ('99999999-0000-4000-8000-0000000130a4', 'ce-blocked@t', now() + interval '10 years'),
  ('99999999-0000-4000-8000-0000000130a5', 'ce-other@t', null),
  ('99999999-0000-4000-8000-0000000130a6', 'ce-admin@t', null),
  ('99999999-0000-4000-8000-0000000130a7', 'ce@demo.invalid', null);
insert into tci.user_roles (user_id, role)
select ('99999999-0000-4000-8000-0000000130a' || n)::uuid, r::tci.user_role
  from (values (1, 'sales'), (2, 'client'), (3, 'client'), (4, 'client'), (5, 'client'), (6, 'admin'), (7, 'client')) x (n, r);
insert into tci.user_profiles (user_id, full_name, must_change_password)
select ('99999999-0000-4000-8000-0000000130a' || n)::uuid, 'CE ' || n, false from generate_series(1, 7) n
on conflict (user_id) do update set full_name = excluded.full_name, must_change_password = false;
update tci.user_profiles set notice_email_level = 'critical', notice_email_language = 'uz'
 where user_id = '99999999-0000-4000-8000-0000000130a3';

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000130a1"}', true);
insert into tci.legal_entities (id, name, country_code, created_by) values
  ('99999999-0000-4000-8000-0000000130e1', 'CE Holder', 'UZ', '99999999-0000-4000-8000-0000000130a1'),
  ('99999999-0000-4000-8000-0000000130e2', 'CE Buyer', 'KZ', '99999999-0000-4000-8000-0000000130a1'),
  ('99999999-0000-4000-8000-0000000130e4', 'CE Other Holder', 'UZ', '99999999-0000-4000-8000-0000000130a1');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000130f1', '99999999-0000-4000-8000-0000000130e1', 'CE-P1', 'whole_turnover', 'draft',
   current_date - 30, current_date + 330, 'UZS', 90, 0, 0.15, 10000, 50000, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000130a1', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000130f1';
insert into tci.policyholder_users (entity_id, user_id, created_by, created_at)
select (case n when 5 then '99999999-0000-4000-8000-0000000130e4' else '99999999-0000-4000-8000-0000000130e1' end)::uuid,
       ('99999999-0000-4000-8000-0000000130a' || n)::uuid, '99999999-0000-4000-8000-0000000130a1', now() - interval '20 days'
  from unnest(array[2, 3, 4, 5]) n;
update tci.workflow_settings set client_notices_since = now() - interval '15 days' where id;

insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
values ('99999999-0000-4000-8000-0000000130c1', '99999999-0000-4000-8000-0000000130f1', '99999999-0000-4000-8000-0000000130e2',
   100000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000130a1', now());

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('tci.internal_call', '', true);
  if p_user = 'owner' then return; end if;
  perform set_config('request.jwt.claims', case p_user when 'service' then '{"role": "service_role"}'
    else format('{"sub": "99999999-0000-4000-8000-0000000130%s", "role": "authenticated", "aal": "aal2"}', p_user) end, true);
  perform set_config('role', case p_user when 'service' then 'service_role' else 'authenticated' end, true);
end;
$$;
create function pg_temp.decide(p_id text, p_outcome tci.decision_outcome, p_amount numeric, p_at timestamptz) returns void language plpgsql as $$
begin
  perform pg_temp.act('owner');
  perform tci.begin_trusted_call();
  insert into tci.credit_limit_decisions (id, request_id, outcome, approved_amount, currency_code, valid_from, valid_until,
    decided_by, decided_at, lifecycle, stage, released_at, release_kind)
  values (p_id::uuid, '99999999-0000-4000-8000-0000000130c1', p_outcome, p_amount, 'UZS', current_date,
    case when p_amount is not null then current_date + 300 end, '99999999-0000-4000-8000-0000000130a1', p_at,
    'superseded', 'credit', p_at, 'immediate');
end;
$$;
create function pg_temp.refused(p_sql text, p_state text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'client_emails: not refused: %', p_sql using errcode = 'XX000';
exception when others then
  if sqlstate <> p_state then raise exception 'client_emails: % answered % %', p_sql, sqlstate, sqlerrm; end if;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

do $$
declare
  d constant text := '99999999-0000-4000-8000-0000000130b';
  v_mail record;
  v_n integer;
  v_rows jsonb;
begin
  perform pg_temp.decide(d || '1', 'approved', 100000, now() - interval '3 days');

  -- Off: nothing is written, and only admin switches it on.
  perform pg_temp.act('service');
  if tci.client_emails_due() <> 0 then raise exception 'client_emails: letters while switched off'; end if;
  perform pg_temp.act('a1');
  perform pg_temp.refused('select tci.set_client_emails(true)', '42501');
  perform pg_temp.refused('select tci.client_emails_due()', '42501');
  perform pg_temp.refused('select * from tci.client_emails_claim(5)', '42501');
  perform pg_temp.refused('select * from tci.client_notices_for(''99999999-0000-4000-8000-0000000130a2'')', '42501');
  perform pg_temp.refused('select * from tci.client_email_log()', '42501');
  if exists (select 1 from tci.client_emails) then raise exception 'client_emails: sales reads the letters'; end if;
  perform pg_temp.act('a6');
  perform tci.set_client_emails(true);
  perform pg_temp.act('owner');
  update tci.workflow_settings set client_emails_since = now() - interval '2 days' where id;

  -- What happened before the switch is not written about.
  perform pg_temp.act('service');
  if tci.client_emails_due() <> 0 then raise exception 'client_emails: an old notice was written about'; end if;

  -- An increase and a withdrawal: one letter for the person who wants all, the
  -- critical one alone for the other; nobody else.
  perform pg_temp.decide(d || '2', 'approved', 120000, now() - interval '2 hours');
  perform pg_temp.decide(d || '3', 'revoked', null, now() - interval '1 hour');
  perform pg_temp.act('service');
  if tci.client_emails_due() <> 2 or tci.client_emails_due() <> 2 then
    raise exception 'client_emails: expected two letters, once';
  end if;
  perform pg_temp.act('owner');
  if exists (select 1 from tci.client_emails where address not in ('ce-client@t', 'ce-critical@t')) then
    raise exception 'client_emails: a blocked, demo or strange account was written to';
  end if;

  perform pg_temp.act('service');
  select jsonb_agg(to_jsonb(c)) into v_rows from tci.client_emails_claim(10) c;
  if jsonb_array_length(v_rows) <> 2 or exists (select 1 from tci.client_emails_claim(10)) then
    raise exception 'client_emails: letters handed out wrongly: %', v_rows;
  end if;
  select * into v_mail from jsonb_to_recordset(v_rows) x (id uuid, address text, full_name text, language text, severity text, notices jsonb)
   where x.address = 'ce-client@t';
  if v_mail.language <> 'ru' or v_mail.severity <> 'critical' or v_mail.full_name <> 'CE 2'
     or jsonb_path_query_array(v_mail.notices, '$[*].kind') <> '["limit_revoked", "limit_increased"]'::jsonb then
    raise exception 'client_emails: the letter reads %', to_jsonb(v_mail);
  end if;
  if not exists (select 1 from jsonb_to_recordset(v_rows) x (address text, language text, notices jsonb)
                  where address = 'ce-critical@t' and language = 'uz' and jsonb_array_length(notices) = 1) then
    raise exception 'client_emails: the choice of critical ones only was not kept: %', v_rows;
  end if;

  -- Sent once; a passing trouble waits; a refused address does not come back.
  if tci.client_email_result(v_mail.id, true, 'm-1') <> 'sent' or tci.client_email_result(v_mail.id, true, 'm-2') is not null then
    raise exception 'client_emails: a sent letter was reported twice';
  end if;
  select id into v_mail from jsonb_to_recordset(v_rows) x (id uuid, address text) where address = 'ce-critical@t';
  if tci.client_email_result(v_mail.id, false, null, 'timeout') <> 'queued' or exists (select 1 from tci.client_emails_claim(10)) then
    raise exception 'client_emails: a letter was tried again at once';
  end if;
  perform pg_temp.act('owner');
  update tci.client_emails set next_attempt_at = now() where id = v_mail.id;
  perform pg_temp.act('service');
  select count(*) into v_n from tci.client_emails_claim(10);
  if v_n <> 1 or tci.client_email_result(v_mail.id, false, null, 'no such mailbox', true) <> 'failed' then
    raise exception 'client_emails: a refused address was not given up';
  end if;

  -- Admin sees it and sends the failed one again, never the sent one.
  perform pg_temp.act('a6');
  if (tci.client_email_state() ->> 'sent')::integer <> 1 or (tci.client_email_state() ->> 'failed')::integer <> 1 then
    raise exception 'client_emails: the state reads %', tci.client_email_state();
  end if;
  if not exists (select 1 from tci.client_email_log() where company = 'CE Holder' and status = 'sent') then
    raise exception 'client_emails: the log does not name the company';
  end if;
  perform tci.retry_client_email(v_mail.id);
  perform pg_temp.refused(format('select tci.retry_client_email(%L)', v_mail.id), 'P0001');

  -- Staff see on the request what went out.
  perform pg_temp.act('a1');
  if (select count(*) from tci.limit_notice_emails('99999999-0000-4000-8000-0000000130c1') where status = 'sent') <> 2 then
    raise exception 'client_emails: the request does not show its letters';
  end if;

  -- The person chooses for themselves only; choosing «all» brings no old ones.
  perform pg_temp.act('a3');
  if tci.client_email_settings() <> '{"enabled": true, "level": "critical", "language": "uz"}'::jsonb then
    raise exception 'client_emails: the person reads %', tci.client_email_settings();
  end if;
  update tci.user_profiles set notice_email_level = 'all' where user_id = '99999999-0000-4000-8000-0000000130a3';
  update tci.user_profiles set notice_email_level = 'critical' where user_id = '99999999-0000-4000-8000-0000000130a2';
  perform pg_temp.refused('select * from tci.limit_notice_emails(''99999999-0000-4000-8000-0000000130c1'')', '42501');
  perform pg_temp.act('owner');
  if (select notice_email_level from tci.user_profiles where user_id = '99999999-0000-4000-8000-0000000130a2') is not null then
    raise exception 'client_emails: a client changed another person''s choice';
  end if;
  perform pg_temp.act('service');
  if tci.client_emails_due() <> 1 then raise exception 'client_emails: a new choice brought old notices'; end if;

  -- Read in the portal first: no letter.
  perform pg_temp.decide(d || '4', 'approved', 90000, now() - interval '10 minutes');
  perform pg_temp.act('a2');
  perform tci.client_mark_notices_seen(array['limit:' || d || '4']);
  perform pg_temp.act('service');
  perform tci.client_emails_due();
  perform pg_temp.act('owner');
  if exists (select 1 from tci.client_email_items where user_id = '99999999-0000-4000-8000-0000000130a2' and notice_key = 'limit:' || d || '4') then
    raise exception 'client_emails: a notice already read was written about';
  end if;

  -- Switched off: what waits is dropped, and stays dropped when switched on.
  perform pg_temp.act('a6');
  perform tci.set_client_emails(false);
  perform tci.set_client_emails(true);
  perform pg_temp.act('service');
  if tci.client_emails_due() <> 0 then raise exception 'client_emails: letters came back after the switch'; end if;
  raise notice 'client_emails: OK — one letter per person with what they chose, critical ones always; nothing old, read, demo or blocked; sent once, retried, and seen by admin and on the limit request';
end $$;

rollback;
