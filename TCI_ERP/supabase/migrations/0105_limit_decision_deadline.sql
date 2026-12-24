-- 0105_limit_decision_deadline.sql
--
-- What: a deadline for deciding a credit limit request. It is counted in
--       working days from the moment underwriting can work on the request,
--       kept on the request, shown to the underwriter as «decide by», put on
--       the Agenda tasks, and told to the policyholder as «answer by» — the
--       same day plus the sales window. Working days follow the national
--       holidays and the exceptions admin enters.
-- Why:  a request only showed how long it had waited. Nobody was told when it
--       had to be decided, and the policyholder, who waits with the shipment
--       ready, was told nothing at all.
--
-- The rules:
--   * the clock starts when the request becomes `submitted`; while the buyer's
--     data are being gathered (0067) there is no deadline, and it starts anew
--     once they are complete;
--   * a changed amount or payment terms (0075) is a new request to assess, so
--     the clock restarts; a reworded justification does not move it;
--   * a deadline once set is a promise: changing the setting or the calendar
--     moves only the requests that come after.

-- ---------------------------------------------------------------------------
-- 1. The working calendar
-- ---------------------------------------------------------------------------

create table tci.calendar_exceptions (
  day        date primary key,
  -- true: a working day although it is a weekend or a holiday; false: a day off.
  working    boolean not null,
  note       text check (char_length(note) <= 120),
  active     boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
comment on table tci.calendar_exceptions is
  'Working days that differ from the week and the fixed national holidays (0105): religious holidays, days moved by decree. Written by set_calendar_exception.';
alter table tci.calendar_exceptions enable row level security;
create policy "calendar_exceptions: read" on tci.calendar_exceptions for select to authenticated using (true);
revoke all on tci.calendar_exceptions from public, anon, authenticated;
grant select on tci.calendar_exceptions to authenticated;
grant select, insert, update on tci.calendar_exceptions to service_role;

-- Uzbekistan's fixed holidays; the religious ones move every year and are
-- entered as exceptions.
create function tci.is_working_day(p_day date)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(
    (select x.working from tci.calendar_exceptions x where x.day = p_day and x.active),
    extract(isodow from p_day) < 6
      and to_char(p_day, 'MM-DD') not in ('01-01', '03-08', '03-21', '05-09', '09-01', '10-01', '12-08'))
$$;
revoke all on function tci.is_working_day(date) from public, anon;
grant execute on function tci.is_working_day(date) to authenticated, service_role;

-- The p_days-th working day after p_from; p_from itself never counts.
create function tci.add_working_days(p_from date, p_days integer)
returns date language sql stable set search_path = '' as $$
  select case when p_from is null or p_days is null or p_days <= 0 then p_from
    else (select d.day::date
            from generate_series(p_from + 1, p_from + p_days * 3 + 45, interval '1 day') d (day)
           where tci.is_working_day(d.day::date)
           order by d.day offset p_days - 1 limit 1) end
$$;
revoke all on function tci.add_working_days(date, integer) from public, anon;
grant execute on function tci.add_working_days(date, integer) to authenticated, service_role;

create function tci.set_calendar_exception(p_day date, p_working boolean, p_note text, p_active boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if p_day is null or p_working is null then
    raise exception 'calendar_day_required: name the day and whether it is a working one' using errcode = 'P0001';
  end if;
  insert into tci.calendar_exceptions as x (day, working, note, active, updated_by)
  values (p_day, p_working, nullif(btrim(left(coalesce(p_note, ''), 120)), ''), coalesce(p_active, true), (select auth.uid()))
  on conflict (day) do update
    set working = excluded.working, note = excluded.note, active = excluded.active,
        updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function tci.set_calendar_exception(date, boolean, text, boolean) from public, anon;
grant execute on function tci.set_calendar_exception(date, boolean, text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. The deadline on the request
-- ---------------------------------------------------------------------------

alter table tci.workflow_settings add column limit_decision_days integer not null default 3
  check (limit_decision_days between 1 and 30);
comment on column tci.workflow_settings.limit_decision_days is
  'Working days underwriting has to decide a credit limit request (0105).';

create function tci.set_limit_decision_days(p_days integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('admin');
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'limit_decision_days_invalid: between 1 and 30 working days' using errcode = 'P0001';
  end if;
  update tci.workflow_settings
     set limit_decision_days = p_days, updated_by = (select auth.uid()), updated_at = now()
   where id;
  return p_days;
end $$;
revoke all on function tci.set_limit_decision_days(integer) from public, anon;
grant execute on function tci.set_limit_decision_days(integer) to authenticated, service_role;

alter table tci.credit_limit_requests add column decision_due_on date;
comment on column tci.credit_limit_requests.decision_due_on is
  'The day by which underwriting decides (0105). Set by the request''s own trigger only; null while nobody can decide yet.';

-- Requests open today get a full term from today: the rule did not exist when
-- they came, and a backlog must not arrive overdue.
update tci.credit_limit_requests r
   set decision_due_on = tci.add_working_days(tci.offer_today(), s.limit_decision_days)
  from tci.workflow_settings s
 where s.id and r.status in ('submitted', 'under_review', 'escalated');

-- SECURITY DEFINER to read the setting whoever submits; no caller chooses the
-- date: whatever a write says, the column follows these rules.
create function tci.set_limit_decision_due()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'submitted'
     and (tg_op = 'INSERT'
          or old.status not in ('submitted', 'under_review', 'escalated')
          or old.requested_amount is distinct from new.requested_amount
          or old.requested_payment_terms_days is distinct from new.requested_payment_terms_days) then
    new.decision_due_on := tci.add_working_days(tci.offer_today(),
      (select s.limit_decision_days from tci.workflow_settings s where s.id));
  elsif tg_op = 'INSERT' or new.status in ('draft', 'information_gathering') then
    new.decision_due_on := null;
  else
    new.decision_due_on := old.decision_due_on;
  end if;
  return new;
end $$;
revoke all on function tci.set_limit_decision_due() from public, anon;
create trigger credit_limit_requests_decision_due before insert or update on tci.credit_limit_requests
  for each row execute function tci.set_limit_decision_due();

-- What the policyholder is told: the decision reaches them after the sales
-- window (0021), so the promise includes it.
create function tci.client_answer_by(p_decision_due date)
returns date language sql stable set search_path = '' as $$
  select tci.add_working_days(p_decision_due, ceil(tci.sales_window_hours() / 24.0)::integer)
$$;
revoke all on function tci.client_answer_by(date) from public, anon;
grant execute on function tci.client_answer_by(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The Agenda: the task is due when the request is
-- ---------------------------------------------------------------------------

create function tci.limit_task_due(p_task_type tci.task_type, p_object_id uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare v_day date;
begin
  perform tci.require_internal_call();
  if p_task_type in ('limit_needs_decision', 'limit_escalated') then
    select r.decision_due_on into v_day from tci.credit_limit_requests r where r.id = p_object_id;
  elsif p_task_type = 'limit_validation' then
    -- a commercial step comes after the credit decision, inside the promise
    select case when v.stream = 'commercial' then tci.client_answer_by(r.decision_due_on) else r.decision_due_on end
      into v_day
      from tci.limit_validations v join tci.credit_limit_requests r on r.id = v.request_id
     where v.id = p_object_id;
  end if;
  return (v_day + time '23:59') at time zone 'Asia/Tashkent';
end $$;
revoke all on function tci.limit_task_due(tci.task_type, uuid) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_was text := 'p_target_user, p_due_at, p_priority, p_event_id';
begin
  select replace(pg_get_functiondef(p.oid), chr(13), '') into strict v_def
    from pg_proc p where p.pronamespace = 'tci'::regnamespace and p.proname = 'open_task';
  if (length(v_def) - length(replace(v_def, v_was, ''))) <> length(v_was) then
    raise exception '0105: open_task does not hold the expected text exactly once';
  end if;
  execute replace(v_def, v_was,
    'p_target_user, coalesce(p_due_at, tci.limit_task_due(p_task_type, p_object_id)), p_priority, p_event_id');
  -- the tasks already open take the deadline their request just got
  perform tci.begin_trusted_call();
  update tci.tasks t set due_at = tci.limit_task_due(t.task_type, t.object_id)
   where t.status = 'open' and t.due_at is null
     and t.task_type in ('limit_needs_decision', 'limit_escalated', 'limit_validation');
  perform set_config('tci.internal_call', '', true);
end $$;

-- ---------------------------------------------------------------------------
-- 4. The queue and the portal
-- ---------------------------------------------------------------------------

do $$
declare
  v_def  text;
  v_was  text;
begin
  v_def := pg_get_viewdef('tci.v_limit_request_queue'::regclass);
  v_was := 'END AS information_gaps';
  if (length(v_def) - length(replace(v_def, v_was, ''))) <> length(v_was) then
    raise exception '0105: v_limit_request_queue has another text';
  end if;
  execute 'create or replace view tci.v_limit_request_queue with (security_invoker = true) as '
    || replace(v_def, v_was, v_was || ', r.decision_due_on');

  v_def := pg_get_viewdef('tci.v_client_limit_requests'::regclass);
  if (length(v_def) - length(replace(v_def, 'r.replaces_request_id', ''))) <> length('r.replaces_request_id')
     or (length(v_def) - length(replace(v_def, 'NULL::uuid AS replaces_request_id', ''))) <> length('NULL::uuid AS replaces_request_id') then
    raise exception '0105: v_client_limit_requests has another text';
  end if;
  v_def := replace(v_def, 'NULL::uuid AS replaces_request_id', 'NULL::uuid AS replaces_request_id, NULL::date AS answer_by');
  v_def := replace(v_def, 'r.replaces_request_id',
    'r.replaces_request_id, CASE WHEN r.status IN (''submitted'', ''under_review'', ''escalated'')'
    -- decided, but not yet with the policyholder: the answer is still owed
    || ' OR (r.status = ''decided'' AND EXISTS (SELECT 1 FROM tci.credit_limit_decisions d'
    || ' WHERE d.request_id = r.id AND d.lifecycle = ''effective'') AND NOT EXISTS (SELECT 1 FROM tci.credit_limit_decisions d'
    || ' WHERE d.request_id = r.id AND d.lifecycle = ''effective'' AND tci.decision_is_released(d.released_at, d.decided_at, d.held)))'
    || ' THEN tci.client_answer_by(r.decision_due_on) END AS answer_by');
  execute 'create or replace view tci.v_client_limit_requests as ' || v_def;
end $$;

do $$
begin
  -- 2026-12-31 is a Thursday; New Year's Day and the weekend do not count.
  if tci.add_working_days('2026-12-31', 1) <> '2027-01-04' or tci.add_working_days('2026-12-24', 3) <> '2026-12-29'
     or tci.is_working_day('2027-03-08') then
    raise exception '0105: the working calendar is wrong';
  end if;
  if exists (select 1 from tci.credit_limit_requests r
              where (r.status in ('submitted', 'under_review', 'escalated')) <> (r.decision_due_on is not null)) then
    raise exception '0105: an open request without a deadline, or a closed one with it';
  end if;
  if has_function_privilege('authenticated', 'tci.limit_task_due(tci.task_type, uuid)', 'execute')
     or has_function_privilege('anon', 'tci.set_limit_decision_days(integer)', 'execute')
     or has_table_privilege('authenticated', 'tci.calendar_exceptions', 'insert') then
    raise exception '0105: a function or table is open to an API role it should not be';
  end if;
end $$;
