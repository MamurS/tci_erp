-- 0100_client_notices.sql
--
-- What: what a policyholder must be TOLD, as a feed in the portal, and the
--       record of when each person read it.
--       * tci.client_notices(): the caller's own notices of the last year —
--         limit decisions as they reached them (granted, increased, reduced,
--         renewed, declined, WITHDRAWN), a limit or a policy about to end,
--         answers on declarations and claims, invoices and overdue premium,
--         offers and contract drafts. DERIVED from the facts, nothing stored:
--         a limit released by silent consent (0020) writes no event, so an
--         event-driven feed would never mention it.
--       * tci.client_notice_receipts: who read which notice and when. One row
--         per person and notice, never changed. Written only by
--         tci.client_mark_notices_seen(), which accepts only the caller's own
--         notices.
--       * tci.limit_notice_receipts(request): staff see, per decision that
--         reached the policyholder, since when it was visible and who read it.
--       * workflow_settings.client_notices_since: nothing older than the day
--         this went live counts as unread.
-- Why:  audit 2026-12: a limit withdrawn after an overdue notification took
--       effect at once and the policyholder was not told — it only stopped
--       being in a list. Shipping on cover that no longer exists is the
--       costliest misunderstanding in this business, and in a dispute the
--       insurer must be able to show when the policyholder was informed.

alter table tci.workflow_settings
  add column client_notices_since timestamptz not null default now();
comment on column tci.workflow_settings.client_notices_since is
  'Portal notices older than this are listed but never counted as unread (0100: the day the feed went live).';

create table tci.client_notice_receipts (
  -- No foreign key on purpose: the evidence outlives the account.
  user_id    uuid        not null,
  notice_key text        not null check (length(notice_key) between 3 and 120),
  seen_at    timestamptz not null default now(),
  primary key (user_id, notice_key)
);
create index client_notice_receipts_key_idx on tci.client_notice_receipts (notice_key);
comment on table tci.client_notice_receipts is
  'When a portal user read a notice (0100). Evidence: written once by client_mark_notices_seen, never changed.';

alter table tci.client_notice_receipts enable row level security;
create policy "client_notice_receipts: own or staff read" on tci.client_notice_receipts
  for select to authenticated
  using (user_id = (select auth.uid()) or tci.is_staff());
revoke all on tci.client_notice_receipts from public, anon, authenticated;
grant select on tci.client_notice_receipts to authenticated;
grant select, insert on tci.client_notice_receipts to service_role;

create function tci.guard_client_notice_receipt() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'client_notice_receipt_immutable: a receipt is never changed' using errcode = 'P0001';
end;
$$;
revoke all on function tci.guard_client_notice_receipt() from public, anon, authenticated;
create trigger client_notice_receipts_immutable
  before update on tci.client_notice_receipts
  for each row execute function tci.guard_client_notice_receipt();

-- ---------------------------------------------------------------------------
-- Limit decisions as they REACHED the policyholder
-- ---------------------------------------------------------------------------

-- A decision reaches them at decision_effective_from (released, or the sales
-- window run out) — unless a later decision on the same policy and buyer was
-- made first, in which case they never saw it. The previous amount is that of
-- the last decision that did reach them, so a change reads as they lived it.
-- Internal: no API role executes it; its callers carry the gate.
create function tci.limit_notices_of(p_policies uuid[])
returns table (
  decision_id uuid, request_id uuid, policy_id uuid, entity_id uuid, outcome tci.decision_outcome,
  amount numeric, currency_code text, previous_amount numeric, previous_currency text,
  valid_until date, lifecycle tci.decision_lifecycle, reached_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with d as (
    select d.id, d.request_id, r.policy_id, r.entity_id, d.outcome,
           case when d.outcome in ('approved', 'partial') then d.approved_amount end as amount,
           d.currency_code::text as currency_code, d.valid_until, d.lifecycle, d.decided_at,
           tci.decision_effective_from(d.released_at, d.decided_at, coalesce(d.held, false)) as reached_at
      from tci.credit_limit_decisions d
      join tci.credit_limit_requests r on r.id = d.request_id
     where r.policy_id = any (p_policies)
  ), reached as (
    select d.* from d
     where d.reached_at <= now()
       and not exists (
         select 1 from d later
          where later.policy_id = d.policy_id and later.entity_id = d.entity_id
            and later.id <> d.id
            and later.decided_at > d.decided_at and later.decided_at < d.reached_at)
  )
  select x.id, x.request_id, x.policy_id, x.entity_id, x.outcome, x.amount, x.currency_code,
         lag(x.amount) over w, lag(x.currency_code) over w,
         x.valid_until, x.lifecycle, x.reached_at
    from reached x
  window w as (partition by x.policy_id, x.entity_id order by x.reached_at, x.decided_at, x.id)
$$;
revoke all on function tci.limit_notices_of(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The feed
-- ---------------------------------------------------------------------------

create function tci.client_notices()
returns table (
  notice_key text, kind text, severity text, at timestamptz,
  policy_id uuid, policy_number text, object_id uuid, params jsonb,
  seen_at timestamptz, unread boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_policies uuid[];
  v_since    timestamptz;
begin
  perform tci.require_role('client');
  select array_agg(p.id) into v_policies
    from tci.policies p where p.entity_id in (select tci.my_client_entities());
  -- Nothing before the feed went live, nor before this person had an account.
  select greatest(s.client_notices_since,
                  (select min(u.created_at) from tci.policyholder_users u where u.user_id = (select auth.uid())))
    into v_since from tci.workflow_settings s limit 1;

  return query
  with own as (
    select p.id, p.policy_number, p.status, p.expiry_date
      from tci.policies p where p.id = any (coalesce(v_policies, '{}'))
  ), limits as (
    select n.*, b.name as buyer
      from tci.limit_notices_of(coalesce(v_policies, '{}')) n
      join tci.legal_entities b on b.id = n.entity_id
  ), notices (notice_key, kind, severity, at, policy_id, object_id, params) as (
    select 'limit:' || l.decision_id,
           case
             when l.outcome = 'revoked' then 'limit_revoked'
             when l.outcome = 'declined' then 'limit_declined'
             when l.previous_amount is null then 'limit_granted'
             when l.previous_currency is distinct from l.currency_code then 'limit_changed'
             when l.amount < l.previous_amount then 'limit_reduced'
             when l.amount > l.previous_amount then 'limit_increased'
             else 'limit_renewed'
           end,
           case
             when l.outcome = 'revoked' then 'critical'
             when l.previous_amount is not null and l.outcome <> 'declined'
                  and l.previous_currency = l.currency_code and l.amount < l.previous_amount then 'critical'
             when l.outcome = 'declined' then 'important'
             else 'info'
           end,
           l.reached_at, l.policy_id, l.decision_id,
           jsonb_build_object('buyer', l.buyer, 'amount', l.amount, 'currency', l.currency_code,
             'previous', l.previous_amount, 'previous_currency', l.previous_currency,
             'until', l.valid_until)
      from limits l
    union all
    -- The limit in force ends within 30 days and nothing replaced it.
    select 'limit_expiring:' || l.decision_id, 'limit_expiring', 'important',
           (l.valid_until - 30)::timestamp at time zone 'Asia/Tashkent', l.policy_id, l.decision_id,
           jsonb_build_object('buyer', l.buyer, 'amount', l.amount, 'currency', l.currency_code, 'until', l.valid_until)
      from limits l
     where l.lifecycle = 'effective' and l.outcome in ('approved', 'partial')
       and l.valid_until between tci.offer_today() and tci.offer_today() + 30
       and not exists (select 1 from limits n
                        where n.policy_id = l.policy_id and n.entity_id = l.entity_id and n.reached_at > l.reached_at)
    union all
    select 'policy_expiring:' || o.id, 'policy_expiring', 'important',
           (o.expiry_date - 60)::timestamp at time zone 'Asia/Tashkent', o.id, o.id,
           jsonb_build_object('until', o.expiry_date)
      from own o
     where o.status = 'active' and o.expiry_date between tci.offer_today() and tci.offer_today() + 60
    union all
    select 'declaration:' || d.id || ':accepted', 'declaration_accepted', 'info', d.accepted_at, d.policy_id, d.id,
           jsonb_build_object('from', d.period_start, 'to', d.period_end)
      from tci.declarations d join own o on o.id = d.policy_id
     where d.status = 'accepted' and d.accepted_at is not null
    union all
    select 'declaration:' || d.id || ':disputed', 'declaration_disputed', 'important', d.disputed_at, d.policy_id, d.id,
           jsonb_build_object('from', d.period_start, 'to', d.period_end)
      from tci.declarations d join own o on o.id = d.policy_id
     where d.status = 'disputed' and d.disputed_at is not null
    union all
    select 'claim:' || h.id, 'claim_' || h.to_status,
           case when h.to_status in ('info_requested', 'declined') then 'critical' else 'important' end,
           h.changed_at, c.policy_id, c.id,
           jsonb_build_object('claim', c.claim_number, 'amount', c.approved_indemnity, 'currency', c.currency_code)
      from tci.claim_status_history h
      join tci.claims c on c.id = h.claim_id
      join own o on o.id = c.policy_id
     where h.to_status in ('info_requested', 'approved', 'partially_approved', 'declined', 'paid')
    union all
    select 'instalment:' || i.id || ':invoiced', 'premium_invoiced', 'info', i.invoiced_at, i.policy_id, i.id,
           jsonb_build_object('invoice', i.invoice_number, 'amount', i.amount, 'currency', p.currency_code, 'due', i.due_date)
      from tci.premium_instalments i
      join own o on o.id = i.policy_id
      join tci.policies p on p.id = i.policy_id
     where i.invoiced_at is not null and i.status <> 'cancelled'
    union all
    select 'instalment:' || i.id || ':overdue', 'premium_overdue', 'important',
           (i.due_date + 1)::timestamp at time zone 'Asia/Tashkent', i.policy_id, i.id,
           jsonb_build_object('amount', i.outstanding, 'currency', p.currency_code, 'due', i.due_date)
      from tci.client_premium_instalments() i
      join tci.policies p on p.id = i.policy_id
     where i.overdue
    union all
    select 'offer:' || f.id || ':' || f.published_version_id, 'offer_published', 'important', f.published_at, null::uuid, f.id,
           jsonb_build_object('offer', f.offer_number, 'until', f.valid_until)
      from tci.commercial_offers f
     where f.entity_id in (select tci.my_client_entities())
       and f.published_at is not null and f.status not in ('draft', 'withdrawn')
    union all
    select 'contract:' || c.id || ':' || c.shared_version_id, 'contract_shared', 'info', c.shared_at, c.policy_id, c.id,
           jsonb_build_object('contract', c.draft_number)
      from tci.contract_drafts c
      left join tci.insurance_requests r on r.id = c.insurance_request_id
      left join tci.policies p on p.id = c.policy_id
     where c.shared_at is not null and c.shared_version_id is not null
       and c.status in ('under_review', 'agreed', 'signed')
       and coalesce(p.entity_id, r.entity_id) in (select tci.my_client_entities())
  )
  select n.notice_key, n.kind, n.severity, n.at, n.policy_id, o.policy_number, n.object_id, n.params,
         s.seen_at, s.seen_at is null and n.at >= v_since
    from notices n
    left join own o on o.id = n.policy_id
    left join tci.client_notice_receipts s
           on s.user_id = (select auth.uid()) and s.notice_key = n.notice_key
   where n.at <= now() and n.at > now() - interval '365 days'
   order by n.at desc, n.notice_key
   limit 300;
end;
$$;
revoke all on function tci.client_notices() from public, anon;
grant execute on function tci.client_notices() to authenticated, service_role;
comment on function tci.client_notices() is
  'The portal feed (0100): the caller''s own notices, derived from the facts, with when they read each. Client role only.';

-- Marks the caller's OWN notices read; any other key is ignored, and a notice
-- already read keeps its first moment.
create function tci.client_mark_notices_seen(p_keys text[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform tci.require_role('client');
  insert into tci.client_notice_receipts (user_id, notice_key)
  select (select auth.uid()), n.notice_key
    from tci.client_notices() n
   where n.notice_key = any (coalesce(p_keys, '{}')) and n.seen_at is null
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function tci.client_mark_notices_seen(text[]) from public, anon;
grant execute on function tci.client_mark_notices_seen(text[]) to authenticated, service_role;

-- What staff see on the limit request: since when each of its decisions was
-- visible to the policyholder, and who read it. No portal user: nobody to tell.
create function tci.limit_notice_receipts(p_request_id uuid)
returns table (decision_id uuid, reached_at timestamptz, portal_users integer, seen_at timestamptz, seen_by text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_policy uuid;
begin
  perform tci.require_staff();
  select r.policy_id into v_policy from tci.credit_limit_requests r
   where r.id = p_request_id and r.is_demo = tci.demo_mode();
  if v_policy is null then return; end if;
  return query
  select n.decision_id, n.reached_at,
         (select count(*)::integer from tci.policyholder_user_ids(v_policy)),
         s.seen_at, coalesce(nullif(u.full_name, ''), a.email::text)
    from tci.limit_notices_of(array[v_policy]) n
    left join lateral (
      select c.user_id, c.seen_at from tci.client_notice_receipts c
       where c.notice_key = 'limit:' || n.decision_id
       order by c.seen_at limit 1) s on true
    left join tci.user_profiles u on u.user_id = s.user_id
    left join auth.users a on a.id = s.user_id
   where n.request_id = p_request_id
   order by n.reached_at desc;
end;
$$;
revoke all on function tci.limit_notice_receipts(uuid) from public, anon;
grant execute on function tci.limit_notice_receipts(uuid) to authenticated, service_role;

do $$
begin
  if has_function_privilege('authenticated', 'tci.limit_notices_of(uuid[])', 'execute')
     or has_table_privilege('authenticated', 'tci.client_notice_receipts', 'insert')
     or has_function_privilege('anon', 'tci.client_notices()', 'execute') then
    raise exception '0100: a notice function or table is open to an API role it should not be';
  end if;
end $$;
