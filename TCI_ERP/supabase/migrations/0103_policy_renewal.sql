-- 0103_policy_renewal.sql
--
-- What: policy renewal. A renewal is a NEW policy linked to the one it
--       continues, prepared as a draft with the agreed terms; when it is
--       activated, the credit limits in force move with it. The Agenda reminds
--       commercial underwriting before a policy ends, and a decision not to
--       renew is recorded with its reason.
-- Why:  a renewal was typed in from scratch: nothing reminded anyone, the
--       terms were copied by hand, and every buyer lost their limit on the
--       first day of the new policy — a refused or revoked buyer even fell
--       back under the discretionary limit.
--
-- Agenda (the enum value is 0101's):
--   policy_renewal_due    commercial_underwriter  high ≤30d, else normal  AUTO once
--                         renewed, declined or no longer in force

alter table tci.workflow_settings add column renewal_notice_days integer not null default 60
  check (renewal_notice_days between 7 and 180);
comment on column tci.workflow_settings.renewal_notice_days is
  'How many days before its end a policy asks to be renewed (0103).';

alter table tci.policies
  add column renewed_from_id uuid references tci.policies (id),
  add column renewal_declined_at timestamptz,
  add column renewal_declined_by uuid,
  add column renewal_decline_reason text,
  add constraint policies_renewed_from_other check (renewed_from_id <> id),
  add constraint policies_renewal_declined check
    ((renewal_declined_at is null) = (renewal_decline_reason is null));
comment on column tci.policies.renewed_from_id is 'The policy this one renews (0103).';
create unique index policies_one_renewal_uq on tci.policies (renewed_from_id)
  where renewed_from_id is not null and status <> 'annulled';

do $$
begin
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
end $$;

-- The renewal columns are the functions' to write, a draft included.
create or replace function tci.guard_policy_terms()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.renewed_from_id is not null or new.renewal_declined_at is not null then
      perform tci.require_trusted_write();
    end if;
    return new;
  end if;
  if new.renewed_from_id is distinct from old.renewed_from_id
     or new.renewal_declined_at is distinct from old.renewal_declined_at
     or new.renewal_declined_by is distinct from old.renewal_declined_by
     or new.renewal_decline_reason is distinct from old.renewal_decline_reason then
    perform tci.require_trusted_write();
  end if;
  if old.status <> 'draft'
     and (to_jsonb(new) - array['status', 'notes', 'updated_at'])
         is distinct from (to_jsonb(old) - array['status', 'notes', 'updated_at']) then
    raise exception 'policy_terms_need_endorsement: the terms of a policy that is no longer a draft change by an endorsement'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger policies_terms_guard_insert before insert on tci.policies
  for each row execute function tci.guard_policy_terms();

-- ---------------------------------------------------------------------------
-- 1. The renewal
-- ---------------------------------------------------------------------------

create function tci.renew_policy(p_policy_id uuid, p_policy_number text, p_inception_date date, p_expiry_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old tci.policies%rowtype;
  v_id  uuid;
begin
  perform tci.require_role('commercial_underwriter');
  perform tci.begin_trusted_call();
  select * into v_old from tci.policies where id = p_policy_id and is_demo = tci.demo_mode() for update;
  if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
  if v_old.status not in ('active', 'suspended', 'expired') then
    raise exception 'renewal_policy_status: a policy that is % is not renewed', v_old.status using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.policies p where p.renewed_from_id = p_policy_id and p.status <> 'annulled') then
    raise exception 'renewal_exists: this policy already has a renewal' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_policy_number), '') = '' then
    raise exception 'renewal_number_required: a policy needs a number' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.policies p
              where p.policy_number in (btrim(p_policy_number), 'DEMO-' || btrim(p_policy_number))) then
    raise exception 'renewal_number_taken: another policy has this number' using errcode = 'P0001';
  end if;
  -- The terms it ends on, endorsements still to come included.
  v_old := tci.policy_terms_at(p_policy_id, greatest(v_old.expiry_date, (tci.policy_terms_at(p_policy_id, 'infinity')).expiry_date));
  if p_inception_date is null or p_inception_date <= v_old.expiry_date then
    raise exception 'renewal_overlaps: the renewal starts after the policy it continues has ended' using errcode = 'P0001';
  end if;
  if p_expiry_date is null or p_expiry_date <= p_inception_date then
    raise exception 'renewal_period: the end is after the beginning' using errcode = 'P0001';
  end if;
  insert into tci.policies (
    entity_id, policy_number, product_structure, status, inception_date, expiry_date, currency_code,
    insured_percentage, max_liability_amount, max_liability_premium_multiple, nql_amount, deductible_each_loss,
    aggregate_first_loss, premium_rate_pct, minimum_premium, estimated_annual_turnover, discretionary_limit,
    waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency,
    premium_basis, noa_window_days, created_by, renewed_from_id, is_demo)
  values (
    v_old.entity_id, btrim(p_policy_number), v_old.product_structure, 'draft', p_inception_date, p_expiry_date,
    v_old.currency_code, v_old.insured_percentage, v_old.max_liability_amount, v_old.max_liability_premium_multiple,
    v_old.nql_amount, v_old.deductible_each_loss, v_old.aggregate_first_loss, v_old.premium_rate_pct,
    v_old.minimum_premium, v_old.estimated_annual_turnover, v_old.discretionary_limit, v_old.waiting_period_days,
    v_old.max_extension_period_days, v_old.max_payment_terms_days, v_old.declaration_frequency,
    v_old.premium_basis, v_old.noa_window_days, (select auth.uid()), p_policy_id, v_old.is_demo)
  returning id into v_id;
  update tci.policies
     set renewal_declined_at = null, renewal_declined_by = null, renewal_decline_reason = null
   where id = p_policy_id and renewal_declined_at is not null;
  perform tci.close_tasks(array['policy_renewal_due']::tci.task_type[], p_policy_id);
  perform tci.emit_workflow_event('policy.renewal_prepared', 'policy', v_id,
    jsonb_build_object('renewed_from', p_policy_id), 'sales'::tci.user_role);
  return v_id;
end $$;
revoke all on function tci.renew_policy(uuid, text, date, date) from public, anon;
grant execute on function tci.renew_policy(uuid, text, date, date) to authenticated, service_role;

create function tci.decline_policy_renewal(p_policy_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_policy tci.policies%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_policy from tci.policies where id = p_policy_id and is_demo = tci.demo_mode() for update;
  if not found then raise exception 'policy not found' using errcode = 'P0002'; end if;
  if v_policy.status not in ('active', 'suspended', 'expired') then
    raise exception 'renewal_policy_status: a policy that is % is not renewed', v_policy.status using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'renewal_reason_required: say why the policy is not renewed' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.policies p where p.renewed_from_id = p_policy_id and p.status <> 'annulled') then
    raise exception 'renewal_exists: this policy already has a renewal' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.policies
     set renewal_declined_at = now(), renewal_declined_by = (select auth.uid()), renewal_decline_reason = btrim(p_reason)
   where id = p_policy_id;
  perform tci.close_tasks(array['policy_renewal_due']::tci.task_type[], p_policy_id);
  perform tci.emit_workflow_event('policy.renewal_declined', 'policy', p_policy_id, '{}'::jsonb, 'sales'::tci.user_role);
end $$;
revoke all on function tci.decline_policy_renewal(uuid, text) from public, anon;
grant execute on function tci.decline_policy_renewal(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. The limits move with the policy
-- ---------------------------------------------------------------------------

-- Every decision in force on the old policy — the refusals and revocations
-- too, or a refused buyer would come back under the discretionary limit — is
-- repeated on the renewal, valid from its first day and for as long as it was
-- given. It is system-made; a buyer who may not have cover now (sanctions) or
-- waits for a sanctions review is left out and named in the event.
create function tci.carry_limits_to_renewal(p_policy_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_new     tci.policies%rowtype;
  v_row     record;
  v_request uuid;
  v_dec     uuid;
  v_from    timestamptz;
  v_count   integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  perform tci.require_internal_call();
  select * into v_new from tci.policies where id = p_policy_id;
  -- Told from the first day of the renewal, even when it is activated late.
  v_from := least(now(), v_new.inception_date::timestamp at time zone 'Asia/Tashkent');
  for v_row in
    select v.* from tci.v_effective_limits v
     where v.policy_id = v_new.renewed_from_id and v.client_visible and not v.held
       and (v.valid_until is null or v.valid_until >= v_new.inception_date)
     order by v.entity_id
  loop
    if v_row.outcome in ('approved', 'partial')
       and (tci.cover_block_internal(v_row.entity_id) is not null
            or exists (select 1 from tci.sanctions_matches m where m.entity_id = v_row.entity_id and m.status = 'pending')) then
      v_skipped := v_skipped || to_jsonb(v_row.entity_id);
      continue;
    end if;
    insert into tci.credit_limit_requests
      (policy_id, entity_id, requested_amount, currency_code, requested_payment_terms_days, status,
       requested_by, submitted_at, decided_at, is_demo)
    select p_policy_id, v_row.entity_id, v_row.requested_amount, v_row.currency_code,
           least(r.requested_payment_terms_days, v_new.max_payment_terms_days), 'decided',
           r.requested_by, now(), now(), v_new.is_demo
      from tci.credit_limit_requests r where r.id = v_row.request_id
    returning id into v_request;
    insert into tci.credit_limit_decisions
      (request_id, outcome, approved_amount, currency_code, valid_from, valid_until, based_on_assessment_id,
       decided_by, payment_terms_days, released_at, release_kind, system_generated, system_reason_key, is_demo)
    values
      (v_request, v_row.outcome, v_row.approved_amount, v_row.currency_code, v_new.inception_date, v_row.valid_until,
       v_row.based_on_assessment_id, null, least(v_row.payment_terms_days, v_new.max_payment_terms_days),
       v_from, 'immediate', true, 'limits.auto.renewal', v_new.is_demo)
    returning id into v_dec;
    -- 0021 stamps a revocation "now"; on a late activation it held before.
    update tci.credit_limit_decisions set released_at = v_from where id = v_dec and released_at <> v_from;
    insert into tci.decision_conditions (decision_id, condition_type, description, is_demo)
    select v_dec, c.condition_type, c.description, v_new.is_demo
      from tci.decision_conditions c where c.decision_id = v_row.credit_decision_id;
    v_count := v_count + 1;
  end loop;
  perform tci.emit_workflow_event('policy.limits_carried', 'policy', p_policy_id,
    jsonb_build_object('renewed_from', v_new.renewed_from_id, 'carried', v_count, 'skipped', v_skipped),
    'credit_underwriter'::tci.user_role);
  return v_count;
end $$;
revoke all on function tci.carry_limits_to_renewal(uuid) from public, anon, authenticated;

create function tci.handle_renewal_activated()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tci.begin_trusted_call();
  perform tci.carry_limits_to_renewal(new.id);
  return null;
end $$;
revoke all on function tci.handle_renewal_activated() from public, anon;
create trigger policies_renewal_activated after update on tci.policies
  for each row when (old.status = 'draft' and new.status = 'active' and new.renewed_from_id is not null)
  execute function tci.handle_renewal_activated();

-- A draft's schedule follows the draft: it used to keep the minimum premium
-- and the dates it was first saved with.
create function tci.sync_draft_schedule()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from tci.premium_instalments i where i.policy_id = new.id)
     and not exists (select 1 from tci.v_premium_instalments vi
                      where vi.policy_id = new.id and (vi.status <> 'pending' or vi.paid_amount > 0)) then
    perform tci.begin_trusted_call();
    perform tci.generate_premium_instalments(new.id, true);
  end if;
  return null;
end $$;
revoke all on function tci.sync_draft_schedule() from public, anon;
create trigger policies_draft_schedule after update on tci.policies
  for each row when (old.status = 'draft' and new.status = 'draft'
    and (old.minimum_premium, old.inception_date, old.expiry_date, old.declaration_frequency)
        is distinct from (new.minimum_premium, new.inception_date, new.expiry_date, new.declaration_frequency))
  execute function tci.sync_draft_schedule();

-- One buyer, one exposure: while both policies carry the limit, the running
-- one counts — the old until the renewal's first day, the renewal after it.
create function tci.limit_counts_once(p_policy_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select not exists (
    select 1 from tci.policies p
     where (p.id = p_policy_id and p.renewed_from_id is not null and p.inception_date > current_date)
        or (p.renewed_from_id = p_policy_id and p.status in ('active', 'suspended') and p.inception_date <= current_date))
$$;
revoke all on function tci.limit_counts_once(uuid) from public, anon;
grant execute on function tci.limit_counts_once(uuid) to authenticated, service_role;

do $$
declare
  v_name text;
  v_def  text;
begin
  foreach v_name in array array['v_group_exposure_lines', 'v_buyer_exposure', 'v_credit_portfolio'] loop
    v_def := pg_get_viewdef(('tci.' || v_name)::regclass);
    if (length(v_def) - length(replace(v_def, '(v.policy_id IS NOT NULL)', ''))) <> length('(v.policy_id IS NOT NULL)')
       and (length(v_def) - length(replace(v_def, '(policy_id IS NOT NULL)', ''))) <> length('(policy_id IS NOT NULL)') then
      raise exception '0103: % does not hold the expected text once', v_name;
    end if;
    v_def := replace(v_def, '(v.policy_id IS NOT NULL)', '((v.policy_id IS NOT NULL) AND tci.limit_counts_once(v.policy_id))');
    v_def := replace(v_def, '(policy_id IS NOT NULL)', '((policy_id IS NOT NULL) AND tci.limit_counts_once(policy_id))');
    execute format('create or replace view tci.%I with (security_invoker = true) as %s', v_name, v_def);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The reminder
-- ---------------------------------------------------------------------------

create function tci.refresh_policy_renewal_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_days  integer;
  v_row   record;
  v_count integer := 0;
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();
  perform tci.apply_due_endorsements();
  select s.renewal_notice_days into v_days from tci.workflow_settings s where s.id;
  update tci.tasks t
     set status = 'cancelled', completed_at = now()
   where t.task_type = 'policy_renewal_due' and t.status = 'open'
     and not exists (select 1 from tci.policies p
                      where p.id = t.object_id and p.status in ('active', 'expired')
                        and p.expiry_date = (t.params ->> 'expiry_date')::date
                        and p.renewal_declined_at is null
                        and not exists (select 1 from tci.policies n where n.renewed_from_id = p.id and n.status <> 'annulled'));
  for v_row in
    select p.id, p.policy_number, p.expiry_date, e.name
      from tci.policies p join tci.legal_entities e on e.id = p.entity_id
     where p.status = 'active' and p.renewal_declined_at is null
       and p.expiry_date <= tci.offer_today() + v_days
       and not exists (select 1 from tci.policies n where n.renewed_from_id = p.id and n.status <> 'annulled')
  loop
    perform tci.open_task('policy_renewal_due', 'policy', v_row.id, 'agenda.tasks.policy_renewal_due',
      jsonb_build_object('policy_id', v_row.id, 'policy_number', v_row.policy_number,
                         'policyholder', v_row.name, 'expiry_date', v_row.expiry_date),
      'commercial_underwriter'::tci.user_role, null,
      (v_row.expiry_date + time '23:59') at time zone 'Asia/Tashkent',
      case when v_row.expiry_date <= tci.offer_today() + 30 then 'high' else 'normal' end::tci.task_priority, null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function tci.refresh_policy_renewal_tasks() from public, anon;
grant execute on function tci.refresh_policy_renewal_tasks() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Agenda and the policyholder's notices
-- ---------------------------------------------------------------------------

do $$
declare
  v_patch record;
  v_def   text;
begin
  for v_patch in
    select * from (values
      ('tci.refresh_agenda()', 'perform tci.apply_due_endorsements();',
       'v_opened := v_opened + tci.refresh_policy_renewal_tasks();'),
      -- A carried limit is not news; the renewal is told once.
      ('tci.client_notices()', 'from tci.limit_notices_of(coalesce(v_policies, ''{}'')) n',
       'from (select x.* from tci.limit_notices_of(coalesce(v_policies, ''{}'')) x'
       || ' where not exists (select 1 from tci.credit_limit_decisions c where c.id = x.decision_id and c.system_reason_key = ''limits.auto.renewal'')) n'),
      ('tci.client_notices()', 'where o.status = ''active'' and o.expiry_date between tci.offer_today() and tci.offer_today() + 60',
       'where o.status = ''active'' and o.expiry_date between tci.offer_today() and tci.offer_today() + 60'
       || ' and not exists (select 1 from tci.policies n where n.renewed_from_id = o.id and n.status = ''active'')'),
      ('tci.client_notices()', '-- The limit in force ends within 30 days and nothing replaced it.', $q$-- Endorsements and renewals (0102, 0103).
    select 'endorsement:' || e.id || ':proposed', 'endorsement_proposed', 'important', e.proposed_at, e.policy_id, e.id,
           jsonb_build_object('number', e.endorsement_number, 'from', e.effective_date)
      from tci.policy_endorsements e join own o on o.id = e.policy_id
     where e.status = 'proposed'
    union all
    select 'endorsement:' || e.id || ':agreed', 'endorsement_agreed', 'info', e.answered_at, e.policy_id, e.id,
           jsonb_build_object('number', e.endorsement_number, 'from', e.in_force_from)
      from tci.policy_endorsements e join own o on o.id = e.policy_id
     where e.status = 'agreed'
    union all
    select 'renewal:' || p.id, 'policy_renewed', 'important', h.changed_at, p.id, p.id,
           jsonb_build_object('from', p.inception_date, 'until', p.expiry_date)
      from tci.policies p
      join own o on o.id = p.id
      join lateral (select min(x.changed_at) as changed_at from tci.policy_status_history x
                     where x.policy_id = p.id and x.to_status = 'active') h on true
     where p.renewed_from_id is not null and h.changed_at is not null
    union all
    -- The limit in force ends within 30 days and nothing replaced it.$q$)
    ) as t (fn, was, now)
  loop
    v_def := replace(pg_get_functiondef(v_patch.fn::regprocedure), chr(13), '');
    if (length(v_def) - length(replace(v_def, v_patch.was, ''))) <> length(v_patch.was) then
      raise exception '0103: % does not hold the expected text exactly once: %', v_patch.fn, v_patch.was;
    end if;
    execute replace(v_def, v_patch.was, v_patch.now);
  end loop;
  if has_function_privilege('authenticated', 'tci.carry_limits_to_renewal(uuid)', 'execute')
     or has_function_privilege('anon', 'tci.renew_policy(uuid, text, date, date)', 'execute') then
    raise exception '0103: a renewal function is open to an API role it should not be';
  end if;
end $$;
