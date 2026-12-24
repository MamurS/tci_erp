-- 0107: who may identify a submission's buyers, and that none is lost.
begin;
do $$
declare
  im uuid := '99999999-0000-4000-8000-0000000107a1';
  sa uuid := '99999999-0000-4000-8000-0000000107a2';
  cl uuid := '99999999-0000-4000-8000-0000000107a3';
  a uuid; b uuid; c uuid; r tci.insurance_requests; r1 uuid; r2 uuid; n int; code text; msg text;
begin
  insert into auth.users (id, email) values (im, 'im0107@test.invalid'), (sa, 'sa0107@test.invalid'), (cl, 'cl0107@test.invalid');
  insert into tci.user_roles (user_id, role) values (im, 'information_manager'), (sa, 'sales'), (cl, 'claims');
  insert into tci.user_profiles (user_id, full_name) values (im, 'IM'), (sa, 'SA'), (cl, 'CL')
    on conflict (user_id) do nothing;
  update tci.user_profiles set must_change_password = false where user_id in (im, sa, cl);

  perform set_config('request.jwt.claims', json_build_object('sub', sa)::text, true);
  perform set_config('role', 'authenticated', true); perform set_config('tci.internal_call', '', true);
  insert into tci.legal_entities (name, country_code, created_by) values ('T0107 Applicant', 'UZ', sa) returning id into a;
  insert into tci.legal_entities (name, country_code, created_by) values ('T0107 Buyer one', 'UZ', sa) returning id into b;
  insert into tci.legal_entities (name, country_code, created_by) values ('T0107 Buyer two', 'UZ', sa) returning id into c;

  -- a package that is refused leaves no submission behind
  begin
    perform tci.create_insurance_request(a, 'USD', null, jsonb_build_array(
      jsonb_build_object('proposed_name', 'x', 'requested_amount', 0)));
    raise exception 'a zero amount was accepted';
  exception when check_violation then null; end;
  begin
    perform tci.create_insurance_request(a, 'USD', null, '[]'::jsonb);
    raise exception 'an empty package was accepted';
  exception when raise_exception then
    get stacked diagnostics msg = message_text;
    if msg not like 'submission_buyers_required%' then raise; end if;
  end;
  begin
    perform tci.create_insurance_request(a, 'USD', null, jsonb_build_array(
      jsonb_build_object('entity_id', b, 'requested_amount', 1), jsonb_build_object('entity_id', b, 'requested_amount', 2)));
    raise exception 'one company twice was accepted';
  exception when raise_exception then
    get stacked diagnostics msg = message_text;
    if msg not like 'submission_buyer_twice%' then raise; end if;
  end;
  select count(*) into n from tci.insurance_requests where entity_id = a;
  if n <> 0 then raise exception 'a refused package left % submissions', n; end if;

  r := tci.create_insurance_request(a, 'USD', ' note ', jsonb_build_array(
    jsonb_build_object('proposed_name', 'Buyer one', 'requested_amount', 100, 'requested_payment_terms_days', 60),
    jsonb_build_object('proposed_name', 'Buyer two', 'requested_amount', 200)));
  if r.status <> 'draft' or r.currency_code <> 'USD' or r.notes <> 'note' then raise exception 'the draft is wrong: %', r; end if;
  select id into r1 from tci.insurance_request_buyers where request_id = r.id and requested_amount = 100;
  select id into r2 from tci.insurance_request_buyers where request_id = r.id and requested_amount = 200;

  -- claims may not
  perform set_config('request.jwt.claims', json_build_object('sub', cl)::text, true); perform set_config('tci.internal_call', '', true);
  begin
    perform tci.resolve_request_buyer(r1, b);
    raise exception 'claims identified a buyer';
  exception when insufficient_privilege then null; end;

  -- the information manager may, and the second buyer stays on the list
  perform set_config('request.jwt.claims', json_build_object('sub', im)::text, true); perform set_config('tci.internal_call', '', true);
  perform tci.resolve_request_buyer(r1, b);
  perform set_config('tci.internal_call', '', true);
  select count(*) into n from tci.tasks where task_type = 'buyer_needs_entity' and object_id = r.id and status = 'open'
     and params ->> 'buyer_row_id' = r2::text;
  if n <> 1 then raise exception 'the second buyer is on nobody''s list (%)', n; end if;
  begin
    perform tci.resolve_request_buyer(r2, b);
    raise exception 'one company was linked twice';
  exception when raise_exception then
    get stacked diagnostics msg = message_text;
    if msg not like 'submission_buyer_twice%' then raise; end if;
  end;
  -- but the amounts are not that desk's
  update tci.insurance_request_buyers set requested_amount = 999 where id = r2;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'the information manager changed an amount'; end if;
  begin
    perform tci.create_insurance_request(a, 'USD', null, jsonb_build_array(jsonb_build_object('proposed_name', 'x', 'requested_amount', 1)));
    raise exception 'the information manager created a submission';
  exception when insufficient_privilege then null; end;

  -- a buyer taken out of the package leaves no task behind
  perform set_config('request.jwt.claims', json_build_object('sub', sa)::text, true); perform set_config('tci.internal_call', '', true);
  delete from tci.insurance_request_buyers where id = r2;
  perform tci.refresh_agenda(); perform set_config('tci.internal_call', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', im)::text, true);
  select count(*) into n from tci.tasks where task_type = 'buyer_needs_entity' and object_id = r.id and status = 'open';
  if n <> 0 then raise exception 'a task is left for a buyer no longer in the package'; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'identify_buyers: OK — information manager identifies, no buyer lost, package created whole';
end $$;
rollback;
