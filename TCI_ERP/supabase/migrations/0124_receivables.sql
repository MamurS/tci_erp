-- 0124_receivables.sql
--
-- What: settling the premium with the policyholders. Every open bill by age;
--       the premium earned above the minimum, billed at last; money returned
--       on an annulled policy; a journal of contacts and promises; and the
--       reconciliation statement (акт сверки), answered by the policyholder.
-- Why:  each policy knew its own schedule, and nobody could see who owes
--       what, since when, and whether the policyholder agrees. Premium above
--       the minimum was shown and could be neither billed nor paid.
--
-- Two corrections of what stood before:
--   * a corrected declaration left its premium entry behind, and the
--     correction added its own: the premium of the period counted twice in
--     the earned premium, the reinsurers' premium, the reserves and the
--     tariff. Only the declaration in force counts now.
--   * after an additional bill, a higher minimum premium (0102) would have
--     charged the same money again; the new instalment is lowered by it.
--
-- Rules:
--   * a bill is owed from its invoice date, or from its due date if that
--     comes first or it was never invoiced. Balance = billed - received:
--     above zero the policyholder owes, below zero we do.
--   * an annulled policy bills nothing; what was paid on it is to be returned.
--   * nothing here suspends cover or refuses a limit: it informs.
--   * a statement is frozen when it is issued; a correction is a new one.
--
-- Agenda (no cron; the first two are lazy, refresh_receivable_tasks):
--
--   additional_premium_due      commercial_underwriter   AUTO once it is billed
--   premium_promise_broken      whoever recorded it      AUTO on a new contact, or once paid
--   premium_statement_disputed  commercial_underwriter   AUTO once the statement is cancelled

-- ---------------------------------------------------------------------------
-- 1. Only the declaration in force earns premium
-- ---------------------------------------------------------------------------

create view tci.v_premium_entries with (security_invoker = true) as
  select e.* from tci.premium_entries e
    join tci.declarations d on d.id = e.declaration_id
   where d.status <> 'corrected';
comment on view tci.v_premium_entries is
  'Premium entries of the declarations in force: the entry of a corrected declaration stays on record and no longer counts.';
revoke all on tci.v_premium_entries from public, anon;
grant select on tci.v_premium_entries to authenticated, service_role;

do $$
declare
  f     regprocedure;
  v_def text;
begin
  foreach f in array array['tci.reinsurance_position(uuid, date)', 'tci.tariff_calculate(uuid, uuid, jsonb)',
                           'tci.policy_premium_written(uuid, date)', 'tci.policy_premium_earned(uuid, date)']::regprocedure[] loop
    v_def := replace(pg_get_functiondef(f), chr(13), '');
    if (length(v_def) - length(replace(v_def, 'from tci.premium_entries ', ''))) <> length('from tci.premium_entries ') then
      raise exception '0124: % has another text', f;
    end if;
    execute replace(v_def, 'from tci.premium_entries ', 'from tci.v_premium_entries ');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. A bill knows whether it is of the schedule or an additional one
-- ---------------------------------------------------------------------------

alter table tci.premium_instalments
  add column origin text not null default 'schedule' check (origin in ('schedule', 'additional'));
comment on column tci.premium_instalments.origin is
  'schedule: a part of the minimum premium; additional: premium earned above what was billed (0124).';

do $$
declare
  v_def text := pg_get_viewdef('tci.v_premium_instalments'::regclass, true);
  v_end constant text := 'AS settled_on';
begin
  if (length(v_def) - length(replace(v_def, v_end, ''))) <> length(v_end) then
    raise exception '0124: v_premium_instalments has another text';
  end if;
  execute 'create or replace view tci.v_premium_instalments with (security_invoker = true) as '
    || replace(v_def, v_end, v_end || ', (select o.origin from tci.premium_instalments o where o.id = a.id) as origin');

  v_def := pg_get_viewdef('tci.v_policy_premium'::regclass, true);
  if v_def not like '%FROM tci.premium_entries pe%' or v_def not like '%pp.kind = ''reversal''::tci.premium_payment_kind%' then
    raise exception '0124: v_policy_premium has another text';
  end if;
  execute 'create or replace view tci.v_policy_premium with (security_invoker = true) as '
    || replace(replace(v_def, 'FROM tci.premium_entries pe', 'FROM tci.v_premium_entries pe'),
               'pp.kind = ''reversal''::tci.premium_payment_kind', 'pp.kind <> ''payment''::tci.premium_payment_kind');
end $$;

-- What is still to be billed: the premium due by the policy's basis less
-- every live bill.
create view tci.v_additional_premium with (security_invoker = true) as
  select v.policy_id, v.policy_number, p.status as policy_status, v.entity_id, e.name as entity_name,
         v.currency_code, v.premium_basis, v.minimum_premium, v.earned_premium,
         v.premium_due_total as due_total, v.instalments_total as billed_total,
         v.premium_due_total - v.instalments_total as unbilled,
         p.expiry_date,
         -- the last word on the period: the policy is over
         (p.status in ('expired', 'cancelled') or p.expiry_date < tci.offer_today()) as final,
         v.premium_entry_count as declarations_accepted,
         tci.latest_uzs_rate(v.currency_code) as rate_uzs
    from tci.v_policy_premium v
    join tci.policies p on p.id = v.policy_id
    join tci.legal_entities e on e.id = v.entity_id
   where p.status not in ('draft', 'annulled') and v.premium_due_total > v.instalments_total;

create function tci.bill_additional_premium(
  p_policy_id uuid, p_invoice_number text, p_due_on date, p_invoice_date date default null, p_note text default null)
returns setof tci.v_premium_instalments language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric(18,2);
  v_id     uuid;
begin
  perform tci.require_role('commercial_underwriter');
  perform 1 from tci.policies p where p.id = p_policy_id and p.is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'policy_not_found' using errcode = 'P0002';
  end if;
  select a.unbilled into v_amount from tci.v_additional_premium a where a.policy_id = p_policy_id;
  if v_amount is null then
    raise exception 'additional_nothing: everything earned on this policy is billed' using errcode = 'P0001';
  end if;
  if p_due_on is null or p_due_on < coalesce(p_invoice_date, tci.offer_today()) then
    raise exception 'additional_due: the day to pay by is not before the invoice' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  insert into tci.premium_instalments (policy_id, sequence, due_date, amount, origin)
  values (p_policy_id, coalesce((select max(i.sequence) from tci.premium_instalments i where i.policy_id = p_policy_id), 0) + 1,
          p_due_on, v_amount, 'additional')
  returning id into v_id;
  perform tci.close_tasks(array['additional_premium_due']::tci.task_type[], p_policy_id);
  return query select * from tci.invoice_premium_instalment(v_id, p_invoice_number, p_invoice_date, p_note);
end $$;

-- A bill nobody has to pay any more: of a policy that was terminated, or an
-- additional one after a correction lowered the turnover.
create function tci.cancel_premium_instalment(p_instalment_id uuid, p_reason text)
returns setof tci.v_premium_instalments language plpgsql security definer set search_path = '' as $$
declare
  v_row    tci.v_premium_instalments%rowtype;
  v_policy tci.policies%rowtype;
  v_over   boolean;
begin
  perform tci.require_role('commercial_underwriter');
  select p.* into v_policy from tci.policies p
    join tci.premium_instalments i on i.policy_id = p.id
   where i.id = p_instalment_id and p.is_demo = tci.demo_mode() for update of p;
  if not found then
    raise exception 'instalment_not_found' using errcode = 'P0002';
  end if;
  select * into v_row from tci.v_premium_instalments vi where vi.policy_id = v_policy.id and vi.id = p_instalment_id;
  if v_row.status = 'cancelled' then
    raise exception 'instalment_cancelled: this bill is cancelled already' using errcode = 'P0001';
  end if;
  -- Payments fill the bills oldest first, so what lies on this one moves to
  -- the others, as long as they have room for it.
  if (select v.instalments_outstanding < v_row.amount from tci.v_policy_premium v where v.policy_id = v_policy.id) then
    raise exception 'instalment_has_payment: the money received on this policy needs this bill' using errcode = 'P0001';
  end if;
  select v.instalments_total > v.premium_due_total into v_over from tci.v_policy_premium v where v.policy_id = v_policy.id;
  if not (v_policy.status = 'cancelled' or (v_row.origin = 'additional' and v_over)) then
    raise exception 'instalment_still_owed: only a bill of a terminated policy, or an additional one above the premium earned, is cancelled'
      using errcode = 'P0001';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required: say why the bill is cancelled' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.premium_instalments set status = 'cancelled', note = left(btrim(p_reason), 1000) where id = p_instalment_id;
  perform tci.close_tasks(array['instalment_due', 'instalment_overdue']::tci.task_type[], p_instalment_id, 'cancelled');
  perform tci.emit_workflow_event('premium.instalment_cancelled', 'premium_instalment', p_instalment_id,
    jsonb_build_object('policy_id', v_policy.id, 'amount', v_row.amount, 'reason', btrim(p_reason)));
  return query select * from tci.v_premium_instalments vi where vi.policy_id = v_policy.id order by vi.sequence;
end $$;

-- 0102: an additional bill already took a part of a higher minimum.
do $$
declare
  v_def text := replace(pg_get_functiondef('tci.adjust_premium_schedule(uuid, numeric, date)'::regprocedure), chr(13), '');
  v_a   constant text := 'select expiry_date into v_until from tci.policies where id = p_policy_id;';
  v_b   constant text := 'greatest(least(p_from + 30, v_until), p_from), p_difference);';
begin
  if position(v_a in v_def) = 0 or position(v_b in v_def) = 0 then
    raise exception '0124: adjust_premium_schedule has another text';
  end if;
  v_def := replace(v_def, v_a, v_a || '
    -- (0124) v_left: what is billed above the minimum as it was
    select greatest(coalesce(sum(i.amount), 0) - (p.minimum_premium - p_difference), 0) into v_left
      from tci.policies p left join tci.premium_instalments i on i.policy_id = p.id and i.status <> ''cancelled''
     where p.id = p_policy_id group by p.id;
    if v_left >= p_difference then return; end if;');
  execute replace(v_def, v_b, replace(v_b, 'p_difference)', 'p_difference - v_left)'));
end $$;

-- ---------------------------------------------------------------------------
-- 3. Open bills, and money to return
-- ---------------------------------------------------------------------------

create view tci.v_premium_receivables with (security_invoker = true) as
  select vi.id as instalment_id, vi.policy_id, p.policy_number, p.status as policy_status,
         p.entity_id, e.name as entity_name, p.currency_code, vi.sequence, vi.origin, vi.due_date,
         vi.amount, vi.paid_amount, vi.outstanding, vi.invoice_number, vi.invoice_date, vi.derived_status,
         coalesce(vi.days_overdue, 0) as days_overdue,
         case when vi.days_overdue is null then 'not_due'
              when vi.days_overdue <= 30 then 'd30'
              when vi.days_overdue <= 60 then 'd60'
              when vi.days_overdue <= 90 then 'd90'
              else 'older' end as bucket,
         tci.latest_uzs_rate(p.currency_code) as rate_uzs
    from tci.v_premium_instalments vi
    join tci.policies p on p.id = vi.policy_id
    join tci.legal_entities e on e.id = p.entity_id
   where vi.outstanding > 0 and p.status not in ('draft', 'annulled');

create view tci.v_premium_to_return with (security_invoker = true) as
  select x.*, tci.latest_uzs_rate(x.currency_code) as rate_uzs
    from (select p.id as policy_id, p.policy_number, p.status as policy_status, p.entity_id, e.name as entity_name, p.currency_code,
                 (v.payments_total - v.reversals_total
                  - case when p.status = 'annulled' then 0 else v.instalments_total end)::numeric(18,2) as credit
            from tci.v_policy_premium v
            join tci.policies p on p.id = v.policy_id
            join tci.legal_entities e on e.id = p.entity_id) x
   where x.credit > 0;

do $$
declare
  v_def text := replace(pg_get_functiondef(
    'tci.record_premium_payment_internal(uuid, tci.premium_payment_kind, numeric, text, date, text, tci.premium_payment_source, text, uuid, uuid, text)'::regprocedure), chr(13), '');
  v_a constant text := 'case p_kind when ''payment'' then ''premium.payment_recorded'' else ''premium.payment_reversed'' end';
begin
  if position(v_a in v_def) = 0 then
    raise exception '0124: record_premium_payment_internal has another text';
  end if;
  execute replace(v_def, v_a,
    'case p_kind when ''payment'' then ''premium.payment_recorded'' when ''refund'' then ''premium.refunded'' else ''premium.payment_reversed'' end');
  v_def := replace(pg_get_functiondef('tci.reverse_premium_payment(uuid, text)'::regprocedure), chr(13), '');
  if position('if v_payment.kind = ''reversal'' then' in v_def) = 0 then
    raise exception '0124: reverse_premium_payment has another text';
  end if;
  execute replace(v_def, 'if v_payment.kind = ''reversal'' then', 'if v_payment.kind <> ''payment'' then');
end $$;

create function tci.record_premium_refund(p_policy_id uuid, p_amount numeric, p_paid_on date, p_reference text, p_note text default null)
returns numeric language plpgsql security definer set search_path = '' as $$
declare v_credit numeric; v_ccy text;
begin
  perform tci.require_role('commercial_underwriter');
  select p.currency_code into v_ccy from tci.policies p where p.id = p_policy_id and p.is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'policy_not_found' using errcode = 'P0002';
  end if;
  select r.credit into v_credit from tci.v_premium_to_return r where r.policy_id = p_policy_id;
  if p_amount is null or p_amount <= 0 or p_amount > coalesce(v_credit, 0) then
    raise exception 'refund_amount: at most % % is to be returned', coalesce(v_credit, 0), v_ccy using errcode = 'P0001';
  end if;
  if p_paid_on is null or p_paid_on > tci.offer_today() then
    raise exception 'payment_date_invalid: a payment is dated today or earlier' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_reference), '') is null then
    raise exception 'refund_reference: name the payment order' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  perform tci.record_premium_payment_internal(p_policy_id, 'refund', p_amount, v_ccy, p_paid_on, p_reference, 'manual', p_note, null, null, null);
  return v_credit - round(p_amount, 2);
end $$;

-- ---------------------------------------------------------------------------
-- 4. The journal of contacts
-- ---------------------------------------------------------------------------

create table tci.premium_followups (
  id           uuid primary key default gen_random_uuid(),
  entity_id    uuid not null references tci.legal_entities(id),
  channel      text not null check (channel in ('call', 'email', 'letter', 'meeting')),
  contacted_on date not null,
  note         text not null check (length(btrim(note)) between 1 and 2000),
  promised_on  date check (promised_on >= contacted_on),
  recorded_as  tci.user_role not null,
  created_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default clock_timestamp(),
  is_demo      boolean not null default tci.demo_mode()
);
create index premium_followups_entity_idx on tci.premium_followups (entity_id, created_at desc);

create function tci.record_premium_followup(
  p_entity_id uuid, p_channel text, p_note text, p_promised_on date default null, p_contacted_on date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_on date := coalesce(p_contacted_on, tci.offer_today());
begin
  perform tci.require_role('commercial_underwriter', 'sales');
  if not exists (select 1 from tci.policies p where p.entity_id = p_entity_id and p.is_demo = tci.demo_mode()) then
    raise exception 'followup_entity: this company holds no policy' using errcode = 'P0002';
  end if;
  if p_channel is null or p_channel not in ('call', 'email', 'letter', 'meeting') or nullif(btrim(p_note), '') is null then
    raise exception 'followup_note: say how you contacted them and what was agreed' using errcode = 'P0001';
  end if;
  if v_on > tci.offer_today() or p_promised_on < tci.offer_today() then
    raise exception 'followup_dates: a contact is not in the future, a promise is not in the past' using errcode = 'P0001';
  end if;
  insert into tci.premium_followups (entity_id, channel, contacted_on, note, promised_on, recorded_as)
  values (p_entity_id, p_channel, v_on, btrim(p_note), p_promised_on,
          case when tci.has_role('commercial_underwriter') then 'commercial_underwriter' else 'sales' end::tci.user_role)
  returning id into v_id;
  perform tci.begin_trusted_call();
  perform tci.close_tasks(array['premium_promise_broken']::tci.task_type[], p_entity_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. The reconciliation statement
-- ---------------------------------------------------------------------------

-- Every movement up to a day, in one currency: debit = billed or returned,
-- credit = received.
create function tci.premium_ledger(p_entity_id uuid, p_currency text, p_to date)
returns table (on_date date, kind text, policy_id uuid, policy_number text, document text, due_date date, debit numeric, credit numeric)
language sql stable set search_path = '' as $$
  select least(i.invoice_date, i.due_date), 'bill', p.id, p.policy_number, i.invoice_number, i.due_date, i.amount, 0::numeric
    from tci.premium_instalments i join tci.policies p on p.id = i.policy_id
   where p.entity_id = p_entity_id and p.currency_code = p_currency and p.status not in ('draft', 'annulled')
     and i.status <> 'cancelled' and i.amount > 0 and least(i.invoice_date, i.due_date) <= p_to
  union all
  select m.payment_date, m.kind::text, p.id, p.policy_number, m.reference, null::date,
         case when m.kind = 'payment' then 0 else m.amount end, case when m.kind = 'payment' then m.amount else 0 end
    from tci.premium_payments m join tci.policies p on p.id = m.policy_id
   where p.entity_id = p_entity_id and p.currency_code = p_currency and m.payment_date <= p_to
$$;

create function tci.premium_statement_figures(p_entity_id uuid, p_currency text, p_from date, p_to date)
returns jsonb language sql stable set search_path = '' as $$
  with l as (select * from tci.premium_ledger(p_entity_id, p_currency, p_to))
  select jsonb_build_object(
    'opening', coalesce(sum(debit - credit) filter (where on_date < p_from), 0),
    'debit',   coalesce(sum(debit) filter (where on_date >= p_from), 0),
    'credit',  coalesce(sum(credit) filter (where on_date >= p_from), 0),
    'closing', coalesce(sum(debit - credit), 0),
    'lines',   coalesce(jsonb_agg(jsonb_build_object('on', on_date, 'kind', kind, 'policy_number', policy_number, 'document', document,
                          'due', due_date, 'debit', debit, 'credit', credit)
                          order by on_date, (kind <> 'bill'), policy_number, document) filter (where on_date >= p_from), '[]'))
    from l
$$;

create sequence tci.premium_statement_seq;
create table tci.premium_statements (
  id               uuid primary key default gen_random_uuid(),
  statement_number text not null unique
                   default 'AS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('tci.premium_statement_seq')::text, 4, '0'),
  entity_id        uuid not null references tci.legal_entities(id),
  currency_code    char(3) not null references tci.currencies(code),
  period_from      date not null,
  period_to        date not null check (period_to >= period_from),
  figures          jsonb not null,
  closing_balance  numeric(18,2) not null,
  note             text check (length(note) <= 1000),
  status           text not null default 'issued' check (status in ('issued', 'confirmed', 'disputed', 'cancelled')),
  issued_by        uuid references auth.users(id) default auth.uid(),
  issued_at        timestamptz not null default now(),
  answered_at      timestamptz,
  answered_by      uuid references auth.users(id),
  answered_via     text check (answered_via in ('portal', 'paper')),
  their_balance    numeric(18,2),
  their_comment    text check (length(their_comment) <= 2000),
  cancelled_at     timestamptz,
  cancelled_by     uuid references auth.users(id),
  cancel_reason    text,
  is_demo          boolean not null default tci.demo_mode(),
  check ((answered_at is null) = (answered_via is null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index premium_statements_entity_idx on tci.premium_statements (entity_id, issued_at desc);
create unique index premium_statements_waiting_uq on tci.premium_statements (entity_id, currency_code)
  where status in ('issued', 'disputed');

create function tci.premium_rows_final()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'premium_statements' and old.status in ('issued', 'disputed') and new.status <> old.status
     and (to_jsonb(new) - array['status', 'answered_at', 'answered_by', 'answered_via', 'their_balance', 'their_comment',
                                'cancelled_at', 'cancelled_by', 'cancel_reason'])
       = (to_jsonb(old) - array['status', 'answered_at', 'answered_by', 'answered_via', 'their_balance', 'their_comment',
                                'cancelled_at', 'cancelled_by', 'cancel_reason']) then
    return new;
  end if;
  raise exception 'premium_rows_final: this record never changes' using errcode = '42501';
end $$;

create function tci.premium_statement_preview(p_entity_id uuid, p_currency text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter', 'sales', 'admin');
  if not exists (select 1 from tci.legal_entities e where e.id = p_entity_id and e.is_demo = tci.demo_mode()) then
    raise exception 'statement_entity: company not found' using errcode = 'P0002';
  end if;
  return tci.premium_statement_figures(p_entity_id, p_currency, p_from, p_to);
end $$;

create function tci.issue_premium_statement(p_entity_id uuid, p_currency text, p_from date, p_to date, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_f jsonb; v_id uuid;
begin
  perform tci.require_role('commercial_underwriter');
  if p_from is null or p_to is null or p_to < p_from or p_to > tci.offer_today() then
    raise exception 'statement_period: the period ends today or earlier' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.premium_statements s
              where s.entity_id = p_entity_id and s.currency_code = p_currency and s.status in ('issued', 'disputed')) then
    raise exception 'statement_waiting: an earlier statement in this currency is not settled' using errcode = 'P0001';
  end if;
  v_f := tci.premium_statement_preview(p_entity_id, p_currency, p_from, p_to);
  if jsonb_array_length(v_f -> 'lines') = 0 and (v_f ->> 'opening')::numeric = 0 then
    raise exception 'statement_empty: nothing was billed or received' using errcode = 'P0001';
  end if;
  insert into tci.premium_statements (entity_id, currency_code, period_from, period_to, figures, closing_balance, note)
  values (p_entity_id, p_currency, p_from, p_to, v_f, (v_f ->> 'closing')::numeric, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

create function tci.answer_premium_statement(p_id uuid, p_agreed boolean, p_balance numeric, p_comment text, p_via text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_s tci.premium_statements%rowtype;
begin
  perform tci.require_internal_call();
  select * into v_s from tci.premium_statements where id = p_id for update;
  if v_s.status <> 'issued' then
    raise exception 'statement_answered: this statement is not waiting for an answer' using errcode = 'P0001';
  end if;
  if p_agreed is null or (not p_agreed and nullif(btrim(p_comment), '') is null) then
    raise exception 'statement_comment: say what does not agree' using errcode = 'P0001';
  end if;
  update tci.premium_statements
     set status = case when p_agreed then 'confirmed' else 'disputed' end, answered_at = now(), answered_by = (select auth.uid()),
         answered_via = p_via, their_balance = case when p_agreed then closing_balance else p_balance end,
         their_comment = left(nullif(btrim(coalesce(p_comment, '')), ''), 2000)
   where id = p_id;
  if not p_agreed then
    perform tci.open_task('premium_statement_disputed', 'premium_statement', p_id, 'agenda.tasks.premium_statement_disputed',
      jsonb_build_object('statement_number', v_s.statement_number, 'entity_id', v_s.entity_id,
        'entity_name', (select e.name from tci.legal_entities e where e.id = v_s.entity_id),
        'amount', v_s.closing_balance, 'their_balance', p_balance, 'currency', v_s.currency_code, 'comment', btrim(p_comment)),
      'commercial_underwriter'::tci.user_role, null, now() + interval '3 days', 'high', null);
  end if;
end $$;

create function tci.record_premium_statement_answer(p_id uuid, p_agreed boolean, p_balance numeric default null, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter', 'sales');
  if not exists (select 1 from tci.premium_statements s where s.id = p_id and s.is_demo = tci.demo_mode()) then
    raise exception 'statement_not_found' using errcode = 'P0002';
  end if;
  perform tci.begin_trusted_call();
  perform tci.answer_premium_statement(p_id, p_agreed, p_balance, p_comment, 'paper');
end $$;

create function tci.client_answer_premium_statement(p_id uuid, p_agreed boolean, p_balance numeric default null, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform tci.require_role('client');
  if not exists (select 1 from tci.premium_statements s
                  where s.id = p_id and s.status <> 'cancelled' and s.entity_id in (select tci.my_client_entities())) then
    raise exception 'statement_not_found' using errcode = 'P0002';
  end if;
  perform tci.begin_trusted_call();
  perform tci.answer_premium_statement(p_id, p_agreed, p_balance, p_comment, 'portal');
end $$;

create function tci.cancel_premium_statement(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  perform tci.require_role('commercial_underwriter');
  select s.status into v_status from tci.premium_statements s where s.id = p_id and s.is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'statement_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('issued', 'disputed') then
    raise exception 'statement_answered: a confirmed statement stays as it is' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required: say why the statement is cancelled' using errcode = 'P0001';
  end if;
  perform tci.begin_trusted_call();
  update tci.premium_statements
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = left(btrim(p_reason), 1000)
   where id = p_id;
  perform tci.close_tasks(array['premium_statement_disputed']::tci.task_type[], p_id);
end $$;

-- ---------------------------------------------------------------------------
-- 6. The Agenda: lazily, as everything that depends on the date
-- ---------------------------------------------------------------------------

create view tci.v_broken_promises with (security_invoker = true) as
  select f.entity_id, f.promised_on, f.recorded_as, o.overdue_uzs, o.bills
    from (select distinct on (x.entity_id) x.* from tci.premium_followups x order by x.entity_id, x.created_at desc) f
    join lateral (select sum(r.outstanding * r.rate_uzs) as overdue_uzs, count(*) as bills
                    from tci.v_premium_receivables r where r.entity_id = f.entity_id and r.days_overdue > 0) o on o.bills > 0
   where f.promised_on < tci.offer_today();

create function tci.refresh_receivable_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0; v_row record;
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.status = 'open'
     and ((t.task_type = 'additional_premium_due' and not exists (select 1 from tci.v_additional_premium a where a.policy_id = t.object_id))
       or (t.task_type = 'premium_promise_broken' and not exists (select 1 from tci.v_broken_promises b where b.entity_id = t.object_id)));
  for v_row in select * from tci.v_additional_premium loop
    perform tci.open_task('additional_premium_due', 'policy', v_row.policy_id, 'agenda.tasks.additional_premium_due',
      jsonb_build_object('policy_id', v_row.policy_id, 'policy_number', v_row.policy_number, 'entity_id', v_row.entity_id,
                         'amount', v_row.unbilled, 'currency', v_row.currency_code),
      'commercial_underwriter'::tci.user_role, null, now() + interval '7 days',
      case when v_row.final then 'high' else 'normal' end::tci.task_priority, null);
    v_n := v_n + 1;
  end loop;
  for v_row in select b.*, e.name from tci.v_broken_promises b join tci.legal_entities e on e.id = b.entity_id loop
    perform tci.open_task('premium_promise_broken', 'legal_entity', v_row.entity_id, 'agenda.tasks.premium_promise_broken',
      jsonb_build_object('entity_id', v_row.entity_id, 'entity_name', v_row.name, 'promised_on', v_row.promised_on),
      v_row.recorded_as, null, (v_row.promised_on + 1)::timestamp at time zone 'Asia/Tashkent', 'high', null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

do $$
declare
  v_def text;
  v_a   constant text := 'v_opened := v_opened + tci.refresh_reserve_tasks();';
  v_b   constant text := $x$    union all
    select 'offer:' || f.id || ':' || f.published_version_id$x$;
begin
  v_def := replace(pg_get_functiondef('tci.refresh_agenda()'::regprocedure), chr(13), '');
  if position(v_a in v_def) = 0 then raise exception '0124: refresh_agenda has another text'; end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  v_opened := v_opened + tci.refresh_receivable_tasks();');

  v_def := replace(pg_get_functiondef('tci.client_notices()'::regprocedure), chr(13), '');
  if position(v_b in v_def) = 0 then raise exception '0124: client_notices has another text'; end if;
  execute replace(v_def, v_b, $x$    union all
    select 'statement:' || s.id, 'premium_statement', 'important', s.issued_at, null::uuid, s.id,
           jsonb_build_object('statement', s.statement_number, 'amount', s.closing_balance, 'currency', s.currency_code, 'until', s.period_to)
      from tci.premium_statements s
     where s.status <> 'cancelled' and s.entity_id in (select tci.my_client_entities())
$x$ || v_b);

  v_def := replace(pg_get_functiondef('tci.demo_object_table(text)'::regprocedure), chr(13), '');
  if position('when ''premium_instalment'' then ''premium_instalments''' in v_def) = 0 then
    raise exception '0124: demo_object_table has another text';
  end if;
  execute replace(v_def, 'when ''premium_instalment'' then ''premium_instalments''',
    'when ''premium_instalment'' then ''premium_instalments'' when ''premium_statement'' then ''premium_statements''');
end $$;

-- ---------------------------------------------------------------------------
-- 7. What each side reads
-- ---------------------------------------------------------------------------

create view tci.v_premium_statements with (security_invoker = true) as
  select s.*, e.name as entity_name, (select i.legal_name from tci.insurer_profile i) as insurer_name
    from tci.premium_statements s join tci.legal_entities e on e.id = s.entity_id;

create view tci.v_client_premium_statements as
  select s.id, s.statement_number, s.entity_id, e.name as entity_name, s.currency_code, s.period_from, s.period_to, s.figures,
         s.closing_balance, s.note, s.status, s.issued_at, s.answered_at, s.their_balance, s.their_comment,
         (select i.legal_name from tci.insurer_profile i) as insurer_name
    from tci.premium_statements s join tci.legal_entities e on e.id = s.entity_id
   where tci.has_role('client') and s.status <> 'cancelled' and s.entity_id in (select tci.my_client_entities());
comment on view tci.v_client_premium_statements is
  'The policyholder''s own statements, without who issued or cancelled them. Not security_invoker: clients read no base table.';

-- ---------------------------------------------------------------------------
-- 8. Access, the demo world, grants
-- ---------------------------------------------------------------------------

do $$
declare t text; f regprocedure; v_def text;
begin
  foreach t in array array['premium_followups', 'premium_statements'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format('create policy "%s: desk read" on tci.%I for select to authenticated
                    using (tci.has_role(''commercial_underwriter'', ''sales'', ''admin''))', t, t);
    execute format('create policy "%s: demo world" on tci.%I as restrictive for all to authenticated
                    using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))', t, t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I for each row execute function tci.demo_guard()', t);
    execute format('create trigger rows_final before update on tci.%I for each row execute function tci.premium_rows_final()', t);
  end loop;
  foreach t in array array['v_additional_premium', 'v_premium_receivables', 'v_premium_to_return', 'v_broken_promises',
                           'v_premium_statements', 'v_client_premium_statements'] loop
    execute format('revoke all on tci.%I from public, anon', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
  end loop;
  revoke all on sequence tci.premium_statement_seq from public, anon, authenticated;

  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''tariff_calculations'',%' then
    raise exception '0124: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''tariff_calculations'',', '''tariff_calculations'', ''premium_followups'', ''premium_statements'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
  if (select count(*) from tci.demo_links where tbl in ('premium_followups', 'premium_statements') and parent = 'legal_entities') <> 2 then
    raise exception '0124: the demo guard does not know the new tables';
  end if;

  foreach f in array array[
    'tci.bill_additional_premium(uuid, text, date, date, text)', 'tci.cancel_premium_instalment(uuid, text)',
    'tci.record_premium_refund(uuid, numeric, date, text, text)', 'tci.record_premium_followup(uuid, text, text, date, date)',
    'tci.premium_ledger(uuid, text, date)', 'tci.premium_statement_figures(uuid, text, date, date)', 'tci.premium_rows_final()',
    'tci.premium_statement_preview(uuid, text, date, date)', 'tci.issue_premium_statement(uuid, text, date, date, text)',
    'tci.answer_premium_statement(uuid, boolean, numeric, text, text)', 'tci.record_premium_statement_answer(uuid, boolean, numeric, text)',
    'tci.client_answer_premium_statement(uuid, boolean, numeric, text)', 'tci.cancel_premium_statement(uuid, text)',
    'tci.refresh_receivable_tasks()']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  grant execute on function tci.bill_additional_premium(uuid, text, date, date, text), tci.cancel_premium_instalment(uuid, text),
    tci.record_premium_refund(uuid, numeric, date, text, text), tci.record_premium_followup(uuid, text, text, date, date),
    tci.premium_statement_preview(uuid, text, date, date), tci.issue_premium_statement(uuid, text, date, date, text),
    tci.record_premium_statement_answer(uuid, boolean, numeric, text), tci.client_answer_premium_statement(uuid, boolean, numeric, text),
    tci.cancel_premium_statement(uuid, text), tci.refresh_receivable_tasks(), tci.premium_rows_final() to authenticated;
end $$;

-- What an open bill, an entry or a client's page must never do.
do $$
begin
  if exists (select 1 from tci.v_policy_premium v where v.earned_premium
               <> coalesce((select sum(e.amount) from tci.premium_entries e join tci.declarations d on d.id = e.declaration_id
                             where e.policy_id = v.policy_id and d.status <> 'corrected'), 0)) then
    raise exception '0124: the earned premium still counts a corrected declaration';
  end if;
  if has_table_privilege('authenticated', 'tci.premium_statements', 'insert, update, delete')
     or has_table_privilege('authenticated', 'tci.premium_followups', 'insert, update, delete')
     or has_table_privilege('anon', 'tci.v_client_premium_statements', 'select') then
    raise exception '0124: a table is open to writing';
  end if;
end $$;
