-- 0151_workflow_tables_guarded.sql
--
-- What: limit requests, submissions and their packages, declarations and their
--       lines, and buyer proposals change through their workflow functions only.
--       What a screen writes directly stays possible, in the stage it belongs
--       to: a draft request, a draft declaration and its lines while it is a
--       draft or disputed, the package before underwriting, the proposed terms
--       before the policyholder has them. Premium payments on one policy are
--       recorded one after another.
-- Why:  0047 did this for decisions and histories; these tables relied on the
--       screens for the order of steps. The rules now stand in the database,
--       like the rest: a status, a buyer or an amount moves only by the function
--       that checks it, and terms the policyholder agreed to are final.
--
-- Owner code (SECURITY DEFINER functions, migrations, the service) passes; an API
-- role passes from inside a trusted workflow function (0043), as in 0047.

create or replace function tci.is_direct_write()
returns boolean language plpgsql stable set search_path to '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return false;
  end if;
  perform tci.require_trusted_write();  -- the token itself stays closed to API roles
  return false;
exception when insufficient_privilege then
  return true;
end $$;
comment on function tci.is_direct_write() is
  'True while an API role writes a table itself, outside a trusted workflow function (0151). For triggers.';
revoke all on function tci.is_direct_write() from public, anon;
grant execute on function tci.is_direct_write() to authenticated, service_role;

-- 1. Limit requests: a person raises a draft; every later step is a function. ----

create or replace function tci.guard_limit_request_write()
returns trigger language plpgsql set search_path to '' as $$
begin
  if tci.is_direct_write() and (tg_op <> 'INSERT' or new.status <> 'draft') then
    perform tci.require_trusted_write();
  end if;
  return coalesce(new, old);
end $$;
revoke all on function tci.guard_limit_request_write() from public, anon, authenticated;

create trigger credit_limit_requests_write
  before insert or update or delete on tci.credit_limit_requests
  for each row execute function tci.guard_limit_request_write();

-- Taking a request into review was the one step that did not mark itself trusted.
create or replace function tci.start_limit_review(p_request_id uuid)
returns tci.credit_limit_requests language plpgsql set search_path to '' as $$
declare
  v_request tci.credit_limit_requests%rowtype;
  v_refusal text;
begin
  -- 0063: taking a request into review is credit underwriting's step, and
  -- never on a request one raised oneself.
  if not tci.has_role('credit_underwriter') then
    raise exception 'only credit underwriting may take a request into review' using errcode = '42501';
  end if;
  select * into v_request from tci.credit_limit_requests where id = p_request_id for update;
  if not found then
    raise exception 'limit request % not found or not accessible', p_request_id
      using errcode = 'P0002';
  end if;
  -- 0063: four eyes (tci.limit_four_eyes_refusal).
  v_refusal := tci.limit_four_eyes_refusal(p_request_id, (select auth.uid()), 'credit');
  if v_refusal is not null then
    raise exception '%', v_refusal using errcode = '42501';
  end if;
  if v_request.status <> 'submitted' then
    raise exception 'only submitted requests can move to review (current: %)', v_request.status
      using errcode = 'P0001';
  end if;
  perform tci.begin_internal_call();
  update tci.credit_limit_requests set status = 'under_review'
   where id = p_request_id returning * into v_request;
  return v_request;
end $$;

-- Withdrawing marked itself only after the write.
create or replace function tci.withdraw_limit_request(p_request_id uuid, p_comment text default null)
returns tci.credit_limit_requests language plpgsql set search_path to '' as $$
declare
  v_request tci.credit_limit_requests%rowtype;
begin
  select * into v_request from tci.credit_limit_requests where id = p_request_id for update;
  if not found then
    raise exception 'limit request % not found or not accessible', p_request_id
      using errcode = 'P0002';
  end if;
  if v_request.status not in ('draft', 'submitted', 'information_gathering', 'under_review', 'escalated') then
    raise exception 'request is already % and cannot be withdrawn', v_request.status
      using errcode = 'P0001';
  end if;

  -- The requester, or anyone who may decide (credit underwriting).
  if not (v_request.requested_by = (select auth.uid())
          or tci.has_role('credit_underwriter')) then
    raise exception 'only the requester or credit underwriting may withdraw'
      using errcode = '42501';
  end if;

  perform tci.begin_internal_call();
  update tci.credit_limit_requests
     set status = 'withdrawn', withdrawn_at = now(), withdraw_comment = p_comment
   where id = p_request_id
   returning * into v_request;
  -- 0067: the withdrawal is an event, so the request's open limit tasks close.
  perform tci.emit_workflow_event(
    'limit.request_withdrawn', 'credit_limit_request', p_request_id,
    jsonb_build_object('entity_id', v_request.entity_id), null);
  return v_request;
end $$;

-- 2. Submissions. ---------------------------------------------------------------

create or replace function tci.submission_agreed_fields()
returns text[] language sql immutable set search_path to '' as $$
  select array['product_structure', 'currency_code', 'insured_percentage', 'max_liability_amount',
               'max_liability_premium_multiple', 'nql_amount', 'deductible_each_loss', 'aggregate_first_loss',
               'premium_rate_pct', 'minimum_premium', 'estimated_annual_turnover', 'discretionary_limit',
               'waiting_period_days', 'max_extension_period_days', 'max_payment_terms_days', 'declaration_frequency']
$$;
comment on function tci.submission_agreed_fields() is
  'The columns of a submission that are its proposed terms (0151).';
revoke all on function tci.submission_agreed_fields() from public, anon;
grant execute on function tci.submission_agreed_fields() to authenticated, service_role;

create or replace function tci.guard_submission_write()
returns trigger language plpgsql set search_path to '' as $$
declare
  o jsonb;
  n jsonb;
  -- Without these no policy can be issued (bind_insurance_request), so one that
  -- was never stated may still be filled in after the agreement.
  c_needed constant text[] := array['product_structure', 'currency_code', 'insured_percentage', 'nql_amount',
    'premium_rate_pct', 'minimum_premium', 'discretionary_limit', 'waiting_period_days',
    'max_extension_period_days', 'max_payment_terms_days', 'declaration_frequency'];
  f text;
begin
  if not tci.is_direct_write() then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    perform tci.require_trusted_write();
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.bound_policy_id is not null
       or new.created_by is distinct from (select auth.uid()) then
      perform tci.require_trusted_write();
    end if;
    return new;
  end if;

  o := to_jsonb(old); n := to_jsonb(new);
  -- Everything but the terms, the note and who works on it belongs to a function.
  if (n - tci.submission_agreed_fields() - array['notes', 'assigned_sales', 'assigned_commercial', 'assigned_credit', 'updated_at'])
     is distinct from
     (o - tci.submission_agreed_fields() - array['notes', 'assigned_sales', 'assigned_commercial', 'assigned_credit', 'updated_at']) then
    perform tci.require_trusted_write();
  end if;
  foreach f in array tci.submission_agreed_fields() loop
    continue when n -> f is not distinct from o -> f;
    if not tci.has_role('commercial_underwriter') then
      raise exception 'submission_terms_commercial_only: the proposed terms are set by commercial underwriting'
        using errcode = '42501';
    end if;
    if old.status in ('declined', 'withdrawn', 'bound') then
      raise exception 'submission_terms_closed: the submission is %', old.status using errcode = 'P0001';
    end if;
    if old.status in ('client_review', 'accepted')
       and not (f = any (c_needed) and jsonb_typeof(o -> f) = 'null') then
      raise exception 'submission_terms_agreed: the policyholder already has these terms; take the submission back to change them'
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
revoke all on function tci.guard_submission_write() from public, anon, authenticated;

create trigger insurance_requests_write
  before insert or update or delete on tci.insurance_requests
  for each row execute function tci.guard_submission_write();

create or replace function tci.guard_submission_buyer_write()
returns trigger language plpgsql set search_path to '' as $$
declare
  v_request uuid := case when tg_op = 'DELETE' then old.request_id else new.request_id end;
begin
  if not tci.is_direct_write() then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.request_id is distinct from old.request_id then
    perform tci.require_trusted_write();
  end if;
  if not exists (select 1 from tci.insurance_requests r
                  where r.id = v_request and r.status in ('draft', 'submitted', 'entity_resolution')) then
    raise exception 'submission_package_closed: the package changes only before underwriting' using errcode = 'P0001';
  end if;
  -- How far a buyer has come is worked out from the facts (0059), never typed.
  if tg_op <> 'DELETE' and new.resolution_status not in ('pending_entity', 'ready')
     and (tg_op = 'INSERT' or new.resolution_status is distinct from old.resolution_status) then
    perform tci.require_trusted_write();
  end if;
  return coalesce(new, old);
end $$;
revoke all on function tci.guard_submission_buyer_write() from public, anon, authenticated;

create trigger insurance_request_buyers_write
  before insert or update or delete on tci.insurance_request_buyers
  for each row execute function tci.guard_submission_buyer_write();

-- 3. Declarations: premium is earned from their lines. ---------------------------

create or replace function tci.guard_declaration_write()
returns trigger language plpgsql set search_path to '' as $$
begin
  if tci.is_direct_write()
     and (tg_op <> 'INSERT' or new.status <> 'draft' or new.supersedes_id is not null) then
    perform tci.require_trusted_write();
  end if;
  return coalesce(new, old);
end $$;
revoke all on function tci.guard_declaration_write() from public, anon, authenticated;

create trigger declarations_write
  before insert or update or delete on tci.declarations
  for each row execute function tci.guard_declaration_write();

create or replace function tci.guard_declaration_line_write()
returns trigger language plpgsql set search_path to '' as $$
declare
  v_declaration uuid := case when tg_op = 'DELETE' then old.declaration_id else new.declaration_id end;
begin
  if not tci.is_direct_write() then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.declaration_id is distinct from old.declaration_id then
    perform tci.require_trusted_write();
  end if;
  if not exists (select 1 from tci.declarations d
                  where d.id = v_declaration and d.status in ('draft', 'disputed')) then
    raise exception 'declaration_lines_closed: lines change only while the declaration is a draft or disputed'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function tci.guard_declaration_line_write() from public, anon, authenticated;

create trigger declaration_lines_write
  before insert or update or delete on tci.declaration_lines
  for each row execute function tci.guard_declaration_line_write();

-- 4. Written by functions alone: proposals change, companies and policies go. ----

create trigger client_buyer_proposals_write
  before update on tci.client_buyer_proposals
  for each row execute function tci.guard_workflow_write();

revoke delete on tci.legal_entities, tci.policies, tci.insurance_requests from authenticated;

-- 5. Two payments recorded at the same moment both compared themselves with the
--    same outstanding amount. ---------------------------------------------------

create or replace function tci.record_premium_payment_internal(p_policy_id uuid, p_kind tci.premium_payment_kind, p_amount numeric, p_currency text, p_payment_date date, p_reference text, p_source tci.premium_payment_source, p_note text, p_reverses_id uuid, p_bank_line_id uuid, p_external_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_policy      tci.policies%rowtype;
  v_outstanding numeric(18,2);
  v_id          uuid;
  v_row         record;
begin
  perform tci.require_internal_call();

  -- One payment at a time per policy: the next one reads what this one left.
  select * into v_policy from tci.policies where id = p_policy_id for update;
  if not found then
    raise exception 'policy_not_found' using errcode = 'P0002';
  end if;

  if p_kind = 'payment' then
    if v_policy.status in ('draft', 'annulled') then
      raise exception 'policy_not_billable: a % policy takes no premium payments', v_policy.status
        using errcode = 'P0001';
    end if;
    if p_amount is null or p_amount <= 0 then
      raise exception 'payment_amount_positive: a payment must be a positive amount' using errcode = 'P0001';
    end if;
    if upper(coalesce(p_currency, '')) <> v_policy.currency_code then
      raise exception 'payment_currency_mismatch: the policy is in %, the payment in %',
        v_policy.currency_code, coalesce(p_currency, '?') using errcode = 'P0001';
    end if;
    if p_payment_date is null or p_payment_date > current_date then
      raise exception 'payment_date_invalid: a payment is dated today or earlier' using errcode = 'P0001';
    end if;
    select coalesce(sum(vi.outstanding), 0) into v_outstanding
      from tci.v_premium_instalments vi where vi.policy_id = p_policy_id;
    if p_amount > v_outstanding then
      raise exception 'payment_exceeds_outstanding: % % is more than the % % still owed on this policy',
        p_amount, v_policy.currency_code, v_outstanding, v_policy.currency_code
        using errcode = 'P0001';
    end if;
  end if;

  insert into tci.premium_payments (
    policy_id, kind, amount, currency_code, payment_date, reference, source, note,
    reverses_id, bank_line_id, external_id, recorded_by
  ) values (
    p_policy_id, p_kind, round(p_amount, 2), v_policy.currency_code,
    coalesce(p_payment_date, current_date),
    nullif(btrim(p_reference), ''), p_source, nullif(btrim(p_note), ''),
    p_reverses_id, p_bank_line_id, nullif(btrim(p_external_id), ''), auth.uid()
  )
  returning id into v_id;

  -- A payment settles instalments: their chasing tasks are answered, now -
  -- not at the next refresh of somebody's Agenda.
  for v_row in
    select vi.id from tci.v_premium_instalments vi
     where vi.policy_id = p_policy_id and vi.derived_status = 'paid'
  loop
    perform tci.close_tasks(array['instalment_due', 'instalment_overdue']::tci.task_type[], v_row.id, 'done');
  end loop;

  perform tci.emit_workflow_event(
    case p_kind when 'payment' then 'premium.payment_recorded' when 'refund' then 'premium.refunded' else 'premium.payment_reversed' end,
    'policy', p_policy_id,
    jsonb_build_object('payment_id', v_id, 'amount', round(p_amount, 2), 'currency', v_policy.currency_code,
                       'source', p_source, 'reverses_id', p_reverses_id));
  return v_id;
end;
$$;

-- 6. The new functions are closed to people who are not signed in. ---------------

do $$
declare t text;
begin
  foreach t in array array['is_direct_write()', 'guard_limit_request_write()', 'guard_submission_write()',
    'guard_submission_buyer_write()', 'guard_declaration_write()', 'guard_declaration_line_write()', 'submission_agreed_fields()'] loop
    if has_function_privilege('anon', 'tci.' || t, 'execute') then
      raise exception '0151: % is open to anon', t;
    end if;
  end loop;
  if (select prosrc from pg_proc where oid = 'tci.start_limit_review(uuid)'::regprocedure) !~ 'begin_internal_call' then
    raise exception '0151: taking a request into review does not mark itself trusted';
  end if;
  if (select prosrc from pg_proc where pronamespace = 'tci'::regnamespace and proname = 'record_premium_payment_internal')
     !~ 'where id = p_policy_id for update' then
    raise exception '0151: premium payments are not recorded one after another';
  end if;
end $$;
