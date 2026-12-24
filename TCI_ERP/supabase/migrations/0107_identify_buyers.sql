-- What: the information manager can identify the buyers of a submission; a
--       submission with several unidentified buyers keeps its task until the
--       last one is identified; a submission and its package are created in
--       one transaction.
-- Why:  (1) resolve_request_buyer (0020) names information_manager in its
--       gate but ran as the caller, whom "request_buyers: workflow write"
--       does not let write: the desk the task is addressed to was answered
--       "not found". The policy stays as it is — the amounts are not that
--       desk's — and the function writes the two columns itself.
--       (2) 'request.buyer_resolved' closes every buyer_needs_entity task of
--       the submission, so the remaining buyers were on nobody's list.
--       (3) the screen inserted the submission and then its buyers: a refused
--       buyer (0085) left an empty draft behind at every attempt.

-- SECURITY DEFINER: writes entity_id and resolution_status of a row the
-- information manager may read but not write. Past RLS, so it checks the
-- caller's world (0096) itself.
create or replace function tci.resolve_request_buyer(p_buyer_row_id uuid, p_entity_id uuid)
returns tci.insurance_request_buyers
language plpgsql security definer set search_path = '' as $$
declare
  v_row tci.insurance_request_buyers%rowtype;
  v_status tci.insurance_request_status;
begin
  perform tci.require_role('sales', 'information_manager', 'credit_underwriter');

  select b.* into v_row from tci.insurance_request_buyers b
   where b.id = p_buyer_row_id and b.is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'package buyer % not found or not accessible', p_buyer_row_id using errcode = 'P0002';
  end if;
  select r.status into v_status from tci.insurance_requests r where r.id = v_row.request_id;
  if v_status in ('declined', 'withdrawn', 'bound') then
    raise exception 'submission_closed: the submission is %', v_status using errcode = 'P0001';
  end if;
  if not exists (select 1 from tci.legal_entities e
                  where e.id = p_entity_id and e.is_demo = tci.demo_mode()) then
    raise exception 'company % not found', p_entity_id using errcode = 'P0002';
  end if;
  if exists (select 1 from tci.insurance_request_buyers b
              where b.request_id = v_row.request_id and b.entity_id = p_entity_id and b.id <> v_row.id) then
    raise exception 'submission_buyer_twice: this company is already in the package' using errcode = 'P0001';
  end if;

  perform tci.begin_trusted_call();
  update tci.insurance_request_buyers
     set entity_id = p_entity_id, resolution_status = 'ready'
   where id = p_buyer_row_id
  returning * into v_row;

  perform tci.emit_workflow_event(
    'request.buyer_resolved', 'insurance_request', v_row.request_id,
    jsonb_build_object('buyer_row_id', v_row.id, 'entity_id', p_entity_id),
    'credit_underwriter'::tci.user_role);
  perform tci.refresh_buyer_identification_tasks(v_row.request_id);
  return v_row;
end $$;

-- One open task per submission that still has an unidentified buyer, naming
-- the first of them; none once the last is identified, taken out of the
-- package, or the submission is over. Internal.
create function tci.refresh_buyer_identification_tasks(p_request_id uuid default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_opened int := 0;
begin
  perform tci.require_internal_call();
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.task_type = 'buyer_needs_entity' and t.object_type = 'insurance_request' and t.status = 'open'
     and (p_request_id is null or t.object_id = p_request_id)
     and not exists (
       select 1 from tci.insurance_request_buyers b
        join tci.insurance_requests r on r.id = b.request_id
        where b.id::text = t.params ->> 'buyer_row_id'
          and b.entity_id is null and r.status not in ('declined', 'withdrawn', 'bound'));

  for v_row in
    select distinct on (r.id) r.id as request_id, r.request_number, b.id as buyer_id, b.proposed_name
      from tci.insurance_requests r
      join tci.insurance_request_buyers b on b.request_id = r.id and b.entity_id is null
     where r.status not in ('declined', 'withdrawn', 'bound')
       and (p_request_id is null or r.id = p_request_id)
       and not exists (
         select 1 from tci.tasks t
          where t.task_type = 'buyer_needs_entity' and t.object_id = r.id and t.status = 'open')
     order by r.id, b.created_at, b.id
  loop
    perform tci.open_task(
      'buyer_needs_entity', 'insurance_request', v_row.request_id, 'agenda.tasks.buyer_needs_entity',
      jsonb_build_object('buyer_row_id', v_row.buyer_id, 'name', v_row.proposed_name,
                         'request_number', v_row.request_number),
      'information_manager'::tci.user_role, null, null, 'high', null);
    v_opened := v_opened + 1;
  end loop;
  return v_opened;
end $$;
revoke all on function tci.refresh_buyer_identification_tasks(uuid) from public, anon, authenticated;

-- The Agenda is lazy: it repairs the list on read. Rebuilt from its own text
-- by one addition.
do $$
declare
  v_def text := pg_get_functiondef('tci.refresh_agenda()'::regprocedure);
  v_was text := 'perform tci.retire_sanction_tasks();';
begin
  if (length(v_def) - length(replace(v_def, v_was, ''))) <> length(v_was) then
    raise exception '0107: refresh_agenda has another text';
  end if;
  execute replace(v_def, v_was, v_was || ' v_opened := v_opened + tci.refresh_buyer_identification_tasks();');
end $$;

-- SECURITY INVOKER: the caller's own policies decide what may be written.
create function tci.create_insurance_request(
  p_entity_id uuid, p_currency_code text, p_notes text, p_buyers jsonb)
returns tci.insurance_requests
language plpgsql set search_path = '' as $$
declare
  v_request tci.insurance_requests%rowtype;
begin
  perform tci.require_role('sales', 'commercial_underwriter', 'credit_underwriter');
  if p_buyers is null or jsonb_typeof(p_buyers) <> 'array'
     or jsonb_array_length(p_buyers) not between 1 and 500 then
    raise exception 'submission_buyers_required: a submission names 1 to 500 buyers' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_buyers) b
              where nullif(b ->> 'entity_id', '') is not null
              group by b ->> 'entity_id' having count(*) > 1) then
    raise exception 'submission_buyer_twice: a company is in the package twice' using errcode = 'P0001';
  end if;

  insert into tci.insurance_requests (entity_id, currency_code, notes)
  values (p_entity_id, p_currency_code, nullif(btrim(coalesce(p_notes, '')), ''))
  returning * into v_request;

  insert into tci.insurance_request_buyers
    (request_id, entity_id, proposed_name, requested_amount, requested_payment_terms_days, resolution_status)
  select v_request.id, b.entity_id,
         case when b.entity_id is null then nullif(btrim(coalesce(b.proposed_name, '')), '') end,
         b.requested_amount, b.requested_payment_terms_days,
         case when b.entity_id is null then 'pending_entity' else 'ready' end::tci.buyer_resolution_status
    from jsonb_to_recordset(p_buyers) as b(
      entity_id uuid, proposed_name text, requested_amount numeric, requested_payment_terms_days integer);
  return v_request;
end $$;
revoke all on function tci.create_insurance_request(uuid, text, text, jsonb) from public, anon;
grant execute on function tci.create_insurance_request(uuid, text, text, jsonb) to authenticated, service_role;

do $$
begin
  if not (select prosecdef from pg_proc where oid = 'tci.resolve_request_buyer(uuid, uuid)'::regprocedure)
     or has_function_privilege('anon', 'tci.resolve_request_buyer(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'tci.create_insurance_request(uuid, text, text, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'tci.refresh_buyer_identification_tasks(uuid)', 'execute') then
    raise exception '0107: a function is open to a role it should not be';
  end if;
  if position('refresh_buyer_identification_tasks' in pg_get_functiondef('tci.refresh_agenda()'::regprocedure)) = 0 then
    raise exception '0107: the Agenda does not repair the identification tasks';
  end if;
end $$;
