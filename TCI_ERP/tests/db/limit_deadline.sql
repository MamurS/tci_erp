-- Tests for migration 0105: the deadline of a credit limit request.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/limit_deadline.sql
--
-- One transaction, rolled back. Admin, sales, credit underwriting, a client.

\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('99999999-0000-4000-8000-0000000105a1', 'ld-admin@t'), ('99999999-0000-4000-8000-0000000105a2', 'ld-sales@t'),
  ('99999999-0000-4000-8000-0000000105a3', 'ld-credit@t'), ('99999999-0000-4000-8000-0000000105a4', 'ld-client@t');
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
select gen_random_uuid(), '99999999-0000-4000-8000-0000000105a1', 'totp', 'verified', now(), now();
insert into tci.user_roles (user_id, role) values
  ('99999999-0000-4000-8000-0000000105a1', 'admin'), ('99999999-0000-4000-8000-0000000105a2', 'sales'),
  ('99999999-0000-4000-8000-0000000105a3', 'credit_underwriter'), ('99999999-0000-4000-8000-0000000105a4', 'client');
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'ld-%@t'
on conflict (user_id) do update set must_change_password = false;
select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000105a2"}', true);
insert into tci.legal_entities (id, name, country_code, created_by, registration_number, address, industry_id)
select ('99999999-0000-4000-8000-0000000105e' || n)::uuid, name, 'UZ', '99999999-0000-4000-8000-0000000105a2', reg, addr,
       case when reg is not null then (select code from tci.industries order by code limit 1) end
  from (values (1, 'LD Holder', 'LD1', 'x'), (2, 'LD Known Buyer', 'LD2', 'x'), (3, 'LD Bare Buyer', null, null)) t (n, name, reg, addr);
insert into tci.financial_statements (id, entity_id, period_end_date, fiscal_year, statement_kind, currency_code, created_by)
values ('99999999-0000-4000-8000-0000000105d1', '99999999-0000-4000-8000-0000000105e2', current_date - 100,
        extract(year from current_date - 100)::int, 'annual', 'UZS', '99999999-0000-4000-8000-0000000105a2');
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
values ('99999999-0000-4000-8000-0000000105f1', '99999999-0000-4000-8000-0000000105e1', 'LD-P1', 'whole_turnover', 'draft',
   current_date - 30, current_date + 330, 'UZS', 90, 0, 0.2, 12000, 50000, 30, 60, 90, 'monthly',
   '99999999-0000-4000-8000-0000000105a2', 10000000);
update tci.policies set status = 'active' where id = '99999999-0000-4000-8000-0000000105f1';
insert into tci.policyholder_users (entity_id, user_id, created_by)
values ('99999999-0000-4000-8000-0000000105e1', '99999999-0000-4000-8000-0000000105a4', '99999999-0000-4000-8000-0000000105a2');

create function pg_temp.act(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', format('{"sub": "%s", "role": "authenticated", "aal": "aal2"}', p_user), true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.refused(p_sql text, p_code text, p_name text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlstate <> p_code or sqlerrm not like p_name || '%' then
      raise exception 'limit_deadline: % was refused with % %', p_sql, sqlstate, sqlerrm;
    end if;
    return;
  end;
  raise exception 'limit_deadline: not refused: %', p_sql;
end $$;

do $$
declare
  c_admin  constant text := '99999999-0000-4000-8000-0000000105a1';
  c_sales  constant text := '99999999-0000-4000-8000-0000000105a2';
  c_credit constant text := '99999999-0000-4000-8000-0000000105a3';
  c_client constant text := '99999999-0000-4000-8000-0000000105a4';
  c_policy constant uuid := '99999999-0000-4000-8000-0000000105f1';
  c_known  constant uuid := '99999999-0000-4000-8000-0000000105e2';
  c_bare   constant uuid := '99999999-0000-4000-8000-0000000105e3';
  v_today  date := tci.offer_today();
  v_off    date;
  v_id     uuid;
  v_bare   uuid;
  v_due    date;
  v_row    record;
begin
  -- 1. The calendar and the term are admin's.
  perform pg_temp.act(c_sales);
  perform pg_temp.refused('select tci.set_limit_decision_days(5)', '42501', '');
  perform pg_temp.refused('select tci.set_calendar_exception(current_date, false, ''x'')', '42501', '');
  perform pg_temp.act(c_admin);
  perform pg_temp.refused('select tci.set_limit_decision_days(0)', 'P0001', 'limit_decision_days_invalid');
  perform tci.set_limit_decision_days(2);
  v_off := tci.add_working_days(v_today, 1);
  perform tci.set_calendar_exception(v_off, false, 'moved by decree');
  if tci.is_working_day(v_off) then raise exception 'limit_deadline: a day off still counts'; end if;

  -- 2. The policyholder's request: decided within two working days, answered
  --    one sales-window day later; the day off is skipped.
  perform pg_temp.act(c_client);
  v_id := (tci.client_request_limit(c_policy, c_known, null, null, null, 100000, 'UZS', 60, 'order') ->> 'id')::uuid;
  perform set_config('role', 'postgres', true);
  select decision_due_on into v_due from tci.credit_limit_requests where id = v_id;
  if v_due <> tci.add_working_days(v_today, 2) or v_due <= v_off then
    raise exception 'limit_deadline: due % for a request of %', v_due, v_today;
  end if;
  select min(due_at) into v_row from tci.tasks where object_id = v_id and task_type = 'limit_needs_decision' and status = 'open';
  if (v_row.min at time zone 'Asia/Tashkent')::date is distinct from v_due then
    raise exception 'limit_deadline: the task is due %, the request %', v_row.min, v_due;
  end if;
  perform pg_temp.act(c_client);
  if (select answer_by from tci.v_client_limit_requests where id = v_id) <> tci.add_working_days(v_due, 1) then
    raise exception 'limit_deadline: the policyholder is promised another day';
  end if;

  -- 3. Nobody sets the date by hand; a promise does not move with the setting.
  perform set_config('role', 'postgres', true);
  update tci.credit_limit_requests set decision_due_on = current_date + 300 where id = v_id;
  if (select decision_due_on from tci.credit_limit_requests where id = v_id) <> v_due then
    raise exception 'limit_deadline: the date was written by hand';
  end if;
  perform pg_temp.act(c_admin);
  perform tci.set_limit_decision_days(10);
  if (select decision_due_on from tci.credit_limit_requests where id = v_id) <> v_due then
    raise exception 'limit_deadline: the setting moved a promise';
  end if;

  -- 4. Reworded: the same deadline. Another amount: a new term.
  perform pg_temp.act(c_client);
  perform tci.client_amend_limit_request(v_id, 100000, 60, 'urgent order');
  perform set_config('role', 'postgres', true);
  if (select decision_due_on from tci.credit_limit_requests where id = v_id) <> v_due then
    raise exception 'limit_deadline: a reworded request restarted the clock';
  end if;
  perform pg_temp.act(c_client);
  perform tci.client_amend_limit_request(v_id, 200000, 60, 'urgent order');
  perform set_config('role', 'postgres', true);
  v_due := tci.add_working_days(v_today, 10);
  if (select decision_due_on from tci.credit_limit_requests where id = v_id) <> v_due then
    raise exception 'limit_deadline: a new amount kept the old term';
  end if;

  -- 5. In review the deadline stands and the queue shows it.
  perform pg_temp.act(c_credit);
  perform tci.start_limit_review(v_id);
  if (select decision_due_on from tci.v_limit_request_queue where request_id = v_id) is distinct from v_due then
    raise exception 'limit_deadline: the queue shows another day';
  end if;

  -- 6. A buyer without data: no deadline until the data are there.
  perform pg_temp.act(c_client);
  v_bare := (tci.client_request_limit(c_policy, c_bare, null, null, null, 50000, 'UZS', 60, null) ->> 'id')::uuid;
  select status, answer_by into v_row from tci.v_client_limit_requests where id = v_bare;
  if v_row.status <> 'information_gathering' or v_row.answer_by is not null then
    raise exception 'limit_deadline: % is promised %', v_row.status, v_row.answer_by;
  end if;
  perform pg_temp.act(c_credit);
  perform tci.waive_limit_information(v_bare, 'known to us');
  if (select decision_due_on from tci.credit_limit_requests where id = v_bare) is distinct from v_due then
    raise exception 'limit_deadline: the clock did not start once the request could be decided';
  end if;
  -- 7. Decided and not released yet: the policyholder still sees the day.
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  insert into tci.credit_limit_decisions (request_id, outcome, approved_amount, currency_code, valid_from, decided_by, comment)
  values (v_id, 'approved', 200000, 'UZS', v_today, c_credit::uuid, 'ok');
  update tci.credit_limit_requests set status = 'decided', decided_at = now() where id = v_id;
  perform pg_temp.act(c_client);
  if (select answer_by from tci.v_client_limit_requests where id = v_id) is null then
    raise exception 'limit_deadline: a decided request vanished before its answer';
  end if;
  perform set_config('role', 'postgres', true);
  perform tci.begin_trusted_call();
  update tci.credit_limit_decisions set released_at = now(), release_kind = 'immediate' where request_id = v_id;
  perform pg_temp.act(c_client);
  if (select answer_by from tci.v_client_limit_requests where id = v_id) is not null then
    raise exception 'limit_deadline: an answered request still waits';
  end if;
  raise notice 'limit_deadline: OK — working days with holidays and exceptions, a promise that does not move, the clock stopped while data are missing, the Agenda and the portal on the same date';
end $$;
rollback;
