-- 0134_own_initiative_limits.sql
--
-- What: a credit underwriter sets or changes a buyer's limit on a policy
--       without a limit request («Задать лимит» on the company card):
--       tci.set_buyer_limit. The request behind the decision is created by the
--       same call and marked own_initiative.
-- Why:  owner, 2026-12-28 — an underwriter reviewing a buyer had to ask a
--       colleague to raise a request before the limit could be changed.
--
-- What does NOT change: band authority, the cover matrix, sanctions, the group
-- limit, the commercial stage, the sales window, the immutable decision rows.
-- The ONE exception to four eyes (0063) is the credit decision on one's own
-- own_initiative request; beyond authority it goes to validation by OTHERS as
-- before, and the author still never adjusts it commercially. While the credit
-- roles are apart, whoever rated the buyer still does not decide (0069).

alter table tci.credit_limit_requests
  add column own_initiative boolean not null default false;
comment on column tci.credit_limit_requests.own_initiative is
  '0134: raised by the credit underwriter who decides it (tci.set_buyer_limit), not asked for by anyone. Written by that function only.';

-- 1. Nobody marks a request, or says who raised it, by hand -----------------
-- SECURITY INVOKER on purpose: current_user is `authenticated` only for a
-- direct REST write; inside a SECURITY DEFINER function it is the owner.
create function tci.guard_limit_request_origin()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.own_initiative or new.requested_by is distinct from (select auth.uid()) then
      raise exception 'limit_request_origin: a request is raised in one''s own name, and only the limit form marks it as own initiative'
        using errcode = '42501';
    end if;
  elsif new.own_initiative is distinct from old.own_initiative or new.requested_by is distinct from old.requested_by then
    raise exception 'limit_request_origin: who raised a request does not change' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function tci.guard_limit_request_origin() from public, anon, authenticated;
create trigger credit_limit_requests_origin
  before insert or update on tci.credit_limit_requests
  for each row execute function tci.guard_limit_request_origin();

-- 2. The functions and views that must know ---------------------------------
do $$
declare
  p record;
  v_def text;
begin
  for p in
    select * from (values
      ('tci.limit_four_eyes_refusal(uuid, uuid, tci.authority_scope)',
       'when r.requested_by = p_user then',
       '-- 0134: a limit set on one''s own initiative is one''s own credit decision.
    when r.requested_by = p_user and not (r.own_initiative and p_stream = ''credit'') then'),
      -- A refused initiative leaves the limit in force as it was: nobody asked
      -- for a new one, so there is nothing to decline.
      ('tci.resolve_limit_validation(uuid, text, numeric, integer, text, uuid)',
       'elsif v_action = ''reject'' then
    if v_row.stream = ''credit'' then',
       'elsif v_action = ''reject'' then
    if v_row.stream = ''credit'' and v_request.own_initiative then
      update tci.credit_limit_requests
         set status = ''withdrawn'', withdrawn_at = now(), withdrawn_by = (select auth.uid()), withdrawn_via = ''staff'',
             withdraw_comment = btrim(p_comment)
       where id = v_row.request_id;
    elsif v_row.stream = ''credit'' then'),
      -- Two policyholders asking for more is a signal; our own work is not.
      ('tci.buyer_signals_of(boolean, uuid)',
       'where r.is_demo = p_demo and r.status <> ''draft'' and r.submitted_at',
       'where r.is_demo = p_demo and not r.own_initiative and r.status <> ''draft'' and r.submitted_at'),
      -- The policyholder neither sees nor touches what they did not ask for.
      ('tci.client_withdraw_limit_request(uuid, text)',
       'where r.id = p_id and p.entity_id in',
       'where r.id = p_id and not r.own_initiative and p.entity_id in'),
      ('tci.client_replace_limit_request(uuid, numeric, integer, text, text)',
       'where r.id = p_id and p.entity_id in',
       'where r.id = p_id and not r.own_initiative and p.entity_id in')
    ) x(fn, was, now)
  loop
    v_def := replace(pg_get_functiondef(p.fn::regprocedure), chr(13), '');
    if (length(v_def) - length(replace(v_def, p.was, ''))) <> length(p.was) then
      raise exception '0134: % has another text', p.fn;
    end if;
    execute replace(v_def, p.was, p.now);
  end loop;

  for p in
    select * from (values
      ('tci.v_client_limit_requests', '',
       'r.status <> ''draft''::tci.limit_request_status', '(r.status <> ''draft''::tci.limit_request_status AND NOT r.own_initiative)'),
      ('tci.v_limit_request_queue', 'with (security_invoker = true) ',
       '(r.requested_by = ( SELECT auth.uid() AS uid)) AS own_request',
       '(r.requested_by = ( SELECT auth.uid() AS uid) AND NOT r.own_initiative) AS own_request')
    ) x(fn, options, was, now)
  loop
    v_def := replace(pg_get_viewdef(p.fn::regclass), chr(13), '');
    if (length(v_def) - length(replace(v_def, p.was, ''))) <> length(p.was) then
      raise exception '0134: % has another text: %', p.fn, v_def;
    end if;
    execute format('create or replace view %s %sas %s', p.fn, p.options, replace(v_def, p.was, p.now));
  end loop;
end $$;

-- 3. Setting the limit ------------------------------------------------------
-- SECURITY DEFINER: it screens the buyer (internal) and marks the request,
-- which no API role may do. It therefore checks the caller's world itself.
create function tci.set_buyer_limit(
  p_policy_id     uuid,
  p_entity_id     uuid,
  p_amount        numeric,
  p_reason        text,
  p_payment_terms integer default null,
  p_valid_from    date    default current_date,
  p_valid_until   date    default null,
  p_conditions    jsonb   default '[]'::jsonb,
  p_assessment_id uuid    default null,
  p_validate      boolean default false
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_policy  tci.policies%rowtype;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
  v_open    uuid;
  v_request uuid;
  v_result  jsonb;
begin
  perform tci.require_role('credit_underwriter');
  perform tci.begin_trusted_call();

  select * into v_policy from tci.policies where id = p_policy_id and is_demo = tci.demo_mode();
  if not found or not exists (
       select 1 from tci.legal_entities e where e.id = p_entity_id and e.is_demo = v_policy.is_demo) then
    raise exception 'policy or company not found' using errcode = 'P0002';
  end if;
  if v_policy.status <> 'active' then
    raise exception 'own_limit_policy: a limit is set on an active policy (this one is %)', v_policy.status using errcode = 'P0001';
  end if;
  if v_policy.entity_id = p_entity_id then
    raise exception 'own_limit_holder: the policyholder is not a buyer of its own policy' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'own_limit_amount: a limit needs a positive amount' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'own_limit_reason: say why the limit is set — nobody asked for it' using errcode = 'P0001';
  end if;
  if p_payment_terms is not null
     and (p_payment_terms < 0 or p_payment_terms > coalesce(v_policy.max_payment_terms_days, p_payment_terms)) then
    raise exception 'own_limit_terms: payment terms go up to the policy''s maximum of % days', v_policy.max_payment_terms_days
      using errcode = 'P0001';
  end if;

  -- One open request per policy and buyer: the asked-for one is decided there.
  select r.id into v_open from tci.credit_limit_requests r
   where tci.limit_scope(r.policy_id, r.insurance_request_id) = p_policy_id and r.entity_id = p_entity_id
     and r.status in ('draft', 'submitted', 'information_gathering', 'under_review', 'escalated');
  if v_open is not null then
    return jsonb_build_object('result', 'open_request', 'request_id', v_open);
  end if;

  perform tci.require_cover_available(p_entity_id);
  -- Screened here as on a submitted request (0091); the match is kept, so this
  -- answers instead of raising.
  if (tci.screen_entity_internal(p_entity_id, 'limit_request') ->> 'pending')::int > 0 then
    return jsonb_build_object('result', 'sanctions_pending');
  end if;

  begin
    -- Straight under review: no task for the department, no information
    -- routing, no auto decision and no deadline — the decision is being made.
    insert into tci.credit_limit_requests (
      policy_id, entity_id, requested_amount, currency_code, requested_payment_terms_days, justification,
      status, submitted_at, requested_by, own_initiative)
    values (
      p_policy_id, p_entity_id, p_amount, v_policy.currency_code, p_payment_terms, v_reason,
      'under_review', now(), (select auth.uid()), true)
    returning id into v_request;

    if p_validate then
      v_result := tci.submit_limit_for_validation(
        v_request, null, 'approved', p_amount, v_policy.currency_code, p_valid_from, p_valid_until,
        p_conditions, v_reason, p_assessment_id);
    else
      v_result := tci.decide_limit_request(
        v_request, 'approved', p_amount, v_policy.currency_code, p_valid_from, p_valid_until,
        p_conditions, v_reason, p_assessment_id);
    end if;
    -- Beyond authority nothing is recorded, the request included.
    if v_result ->> 'result' = 'needs_validation' then
      raise exception using errcode = 'TC134', message = 'needs_validation';
    end if;
  exception when sqlstate 'TC134' then
    return v_result;
  end;
  return v_result || jsonb_build_object('request_id', v_request);
end $$;
revoke all on function tci.set_buyer_limit(uuid, uuid, numeric, text, integer, date, date, jsonb, uuid, boolean) from public, anon;
grant execute on function tci.set_buyer_limit(uuid, uuid, numeric, text, integer, date, date, jsonb, uuid, boolean) to authenticated, service_role;

do $$
begin
  if has_function_privilege('anon', 'tci.set_buyer_limit(uuid, uuid, numeric, text, integer, date, date, jsonb, uuid, boolean)', 'execute') then
    raise exception '0134: open to anon';
  end if;
  if exists (select 1 from tci.credit_limit_requests where own_initiative) then
    raise exception '0134: a request is marked already';
  end if;
  if not (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'tci.v_limit_request_queue'::regclass) then
    raise exception '0134: the queue lost its row security';
  end if;
end $$;
