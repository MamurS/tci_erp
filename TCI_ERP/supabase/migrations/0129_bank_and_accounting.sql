-- What: a bank-statement line keeps the payer's tax number and account, and a
--       payment whose text names no bill or policy is suggested by the payer's
--       tax number; the movements of a period for the accounting department.
-- Why:  banks here give the statement as the exchange file made for 1C, which
--       states who paid by tax number, and half of the payment texts name no
--       policy; the accountant typed premium, claims and reinsurance money
--       into their own program a second time.
--
-- The rules:
--   * a tax number only ever SUGGESTS: it says who paid, not what for, so a
--     person still confirms, and an integration never records such a payment.
--   * the movements are read, never stored: every row carries the id of the
--     record it comes from, so a second export of a period repeats the ids and
--     the accounting program can tell what it already has.
--   * a correction is its own row with a minus on its own day, never a change
--     of an earlier row.
--   * the rate is the one of the day of the movement; without one it is empty.

alter table tci.bank_statement_lines
  add column payer_tax_id text,
  add column payer_account text;

-- Digits only: «ИНН 301 234 567» and «301234567» are the same payer.
create function tci.match_payer(
  p_tax_id   text,
  p_amount   numeric,
  p_currency text,
  out policy_id     uuid,
  out instalment_id uuid,
  out status        tci.bank_line_status,
  out reason        text
)
language plpgsql stable set search_path = '' as $$
declare
  v_tax  text := regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g');
  v_hits uuid[];
begin
  status := 'unmatched';
  reason := 'no_reference';
  if length(v_tax) < 9 then
    return;
  end if;
  select array_agg(x.id) into v_hits from (
    select p.id
      from tci.policies p
      join tci.legal_entities e on e.id = p.entity_id
      join tci.v_premium_instalments vi on vi.policy_id = p.id
     where regexp_replace(coalesce(e.registration_number, ''), '\D', '', 'g') = v_tax
       and p.is_demo = tci.demo_mode()
       and p.status not in ('draft', 'annulled')
       and p.currency_code = upper(p_currency)
     group by p.id having sum(vi.outstanding) >= p_amount) x;
  if coalesce(array_length(v_hits, 1), 0) = 0 then
    return;
  end if;
  if array_length(v_hits, 1) > 1 then
    reason := 'ambiguous';
    return;
  end if;
  policy_id := v_hits[1];
  select vi.id into instalment_id from tci.v_premium_instalments vi
   where vi.policy_id = v_hits[1] and vi.outstanding > 0 order by vi.due_date, vi.sequence limit 1;
  status := 'suggested';
  reason := 'payer';
end $$;
revoke execute on function tci.match_payer(text, numeric, text) from public, anon, authenticated;

-- The import keeps the two new fields and asks the payer when the text said
-- nothing. The rest of the function is 0056's, changed in three places.
do $$
declare
  v_def text := replace(pg_get_functiondef('tci.import_statement_lines(uuid, jsonb)'::regprocedure), chr(13), '');
  v_change text[];
begin
  foreach v_change slice 1 in array array[
    [$a$               v_amount, v_ccy, v_date) m;
$a$, $b$               v_amount, v_ccy, v_date) m;
      if v_reason = 'no_reference' then
        select m.policy_id, m.instalment_id, m.status, m.reason
          into v_pol, v_inst, v_status, v_reason
          from tci.match_payer(v_line->>'payer_tax_id', v_amount, v_ccy) m;
      end if;
$b$],
    [$a$match_instalment_id, match_reason
    ) values ($a$, $b$match_instalment_id, match_reason, payer_tax_id, payer_account
    ) values ($b$],
    [$a$      v_reason
    );$a$, $b$      v_reason,
      left(nullif(btrim(v_line->>'payer_tax_id'), ''), 40), left(nullif(btrim(v_line->>'payer_account'), ''), 40)
    );$b$]
  ] loop
    if (length(v_def) - length(replace(v_def, v_change[1], ''))) <> length(v_change[1]) then
      raise exception '0129: import_statement_lines has another text at «%»', left(btrim(v_change[1]), 40);
    end if;
    v_def := replace(v_def, v_change[1], v_change[2]);
  end loop;
  execute v_def;
end $$;

-- Money and bills of a period, for the accounting department. SECURITY
-- DEFINER: a cancelled bill's day is on the event stream, which not everybody
-- reads; the caller's role and world are checked here.
--   flow: accrued (a bill, or what is owed), received, paid
create function tci.accounting_movements(p_from date, p_to date)
returns table (
  movement_id text, kind text, flow text, moved_on date, document text, counterparty text, tax_id text,
  country_code text, policy_number text, claim_number text, currency_code text, amount numeric,
  rate_uzs numeric, amount_uzs numeric, note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('commercial_underwriter', 'admin');
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'movements_period: choose a period of at most one year' using errcode = 'P0001';
  end if;
  return query
  with bills as (
    select i.*, p.policy_number as pol, p.currency_code as ccy, p.entity_id as holder,
           case when i.status = 'cancelled' then coalesce(
                  (select max(w.created_at) from tci.workflow_events w
                    where w.event_type = 'premium.instalment_cancelled' and w.object_id = i.id), i.updated_at)
                when p.status = 'annulled' then
                  (select max(h.changed_at) from tci.policy_status_history h
                    where h.policy_id = p.id and h.to_status = 'annulled') end as void_at
      from tci.premium_instalments i join tci.policies p on p.id = i.policy_id
     where i.is_demo = tci.demo_mode() and i.invoice_number is not null
  ), m as (
    select 'bill:' || b.id as id, 'premium_bill' as k, 'accrued' as f, coalesce(b.invoice_date, b.invoiced_at::date) as d,
           b.invoice_number as doc, b.holder as entity, b.pol, null::text as clm, b.ccy, b.amount as amt, null::text as n
      from bills b
    union all
    select 'bill-void:' || b.id, 'premium_bill_void', 'accrued', (b.void_at at time zone 'Asia/Tashkent')::date,
           b.invoice_number, b.holder, b.pol, null, b.ccy, -b.amount, b.note
      from bills b where b.void_at is not null
    union all
    select 'premium:' || y.id,
           case when y.kind = 'refund' or r.kind = 'refund' then 'premium_refund' else 'premium_payment' end,
           case when y.kind = 'refund' or r.kind = 'refund' then 'paid' else 'received' end,
           y.payment_date, y.reference, p.entity_id, p.policy_number, null, y.currency_code,
           case when y.kind = 'reversal' then -y.amount else y.amount end, y.note
      from tci.premium_payments y join tci.policies p on p.id = y.policy_id
      left join tci.premium_payments r on r.id = y.reverses_id
     where y.is_demo = tci.demo_mode()
    union all
    select 'claim:' || y.id, 'claim_payment', 'paid', y.paid_at, y.reference, p.entity_id, p.policy_number,
           c.claim_number, y.currency_code, y.amount, null
      from tci.claim_payments y join tci.claims c on c.id = y.claim_id join tci.policies p on p.id = c.policy_id
     where y.is_demo = tci.demo_mode()
    union all
    select x.key || ':' || y.id, x.kind, x.flow, y.received_at, null, x.entity, p.policy_number,
           c.claim_number, y.currency_code, x.amount, y.note
      from tci.recoveries y join tci.claims c on c.id = y.claim_id join tci.policies p on p.id = c.policy_id
      cross join lateral (values
        ('recovery', 'recovery', 'received', c.entity_id, y.gross_amount),
        ('recovery-costs', 'recovery_costs', 'paid', null::uuid, y.recovery_costs),
        ('recovery-share', 'recovery_share', 'accrued', p.entity_id, y.policyholder_share)) as x (key, kind, flow, entity, amount)
     where y.is_demo = tci.demo_mode() and x.amount <> 0
    union all
    select 'reinsurance:' || y.id, 'reinsurance', case when s.balance >= 0 then 'paid' else 'received' end, y.paid_on,
           y.reference, y.entity_id, null, null, a.currency_code,
           case when y.reverses_id is null then y.amount else -y.amount end, a.account_number
      from tci.reinsurance_payments y
      join tci.reinsurance_accounts a on a.id = y.account_id
      join tci.v_reinsurance_account_shares s on s.account_id = y.account_id and s.entity_id = y.entity_id
     where y.is_demo = tci.demo_mode()
  )
  select m.id, m.k, m.f, m.d, m.doc, e.name, e.registration_number, e.country_code::text, m.pol, m.clm, m.ccy::text,
         m.amt::numeric, r.rate, round(m.amt * r.rate, 2), m.n
    from m left join tci.legal_entities e on e.id = m.entity
    cross join lateral (select tci.uzs_rate_on(m.ccy, m.d) as rate) r
   where m.d between p_from and p_to
   order by m.d, m.k, m.id;
end $$;
revoke execute on function tci.accounting_movements(date, date) from public, anon;
grant execute on function tci.accounting_movements(date, date) to authenticated;

do $$
begin
  if has_function_privilege('anon', 'tci.accounting_movements(date, date)', 'execute')
     or has_function_privilege('authenticated', 'tci.match_payer(text, numeric, text)', 'execute') then
    raise exception '0129: a function is open to the wrong role';
  end if;
  if pg_get_functiondef('tci.import_statement_lines(uuid, jsonb)'::regprocedure) not like '%tci.match_payer(%' then
    raise exception '0129: the import does not ask the payer';
  end if;
end $$;
