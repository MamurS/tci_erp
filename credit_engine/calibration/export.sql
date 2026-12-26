-- Our own corpus for the calibration (README.md): one row per company-year.
-- Read-only. Run in the SQL Editor of the canonical project and download the
-- result as CSV; the file holds real companies' figures - never commit it.
--
-- Failed = within 18 months of the balance sheet date (six for the statement to
-- reach us, twelve of cover) the buyer had a claim that was not refused, or an
-- account that stayed unpaid 90 days past its due date. Only buyers we insured
-- are counted: of the others nobody would have told us.
select e.id as company, s.fiscal_year as year,
  case
    when f.failed then '1'
    when s.period_end_date + interval '18 months' <= current_date then '0'
    else ''  -- too early to tell; still serves as the previous year
  end as failed_12m,
  round((s.period_end_date - e.founded_date) / 365.25, 1) as age_years,
  case when s.currency_code = 'USD' then 1
       else usd.rate / nullif(coalesce(own.rate, 1), 0) end as usd_rate,
  b.total_assets * u.k as total_assets,
  b.total_non_current_assets * u.k as non_current_assets,
  (coalesce(b.intangible_assets, 0) + coalesce(b.goodwill, 0)) * u.k as intangible_assets,
  b.inventories * u.k as inventories,
  b.trade_receivables * u.k as accounts_receivable,
  b.cash_and_equivalents * u.k as cash,
  b.total_current_assets * u.k as current_assets,
  b.total_equity * u.k as equity,
  b.long_term_borrowings * u.k as long_term_debt,
  b.short_term_borrowings * u.k as short_term_debt,
  b.trade_payables * u.k as accounts_payable,
  b.total_current_liabilities * u.k as current_liabilities,
  i.revenue * u.k as revenue,
  i.cost_of_sales * u.k as cost_of_sales,
  i.gross_profit * u.k as gross_profit,
  i.operating_profit * u.k as operating_profit,
  i.finance_income * u.k as interest_income,
  i.finance_costs * u.k as interest_expenses,
  i.profit_before_tax * u.k as profit_before_tax,
  i.net_profit * u.k as net_profit
from (
  select distinct on (entity_id, fiscal_year) *
  from tci.financial_statements
  where statement_kind = 'annual' and not is_demo
  order by entity_id, fiscal_year, (report_type = 'statutory') desc, updated_at desc
) s
join tci.legal_entities e on e.id = s.entity_id
left join tci.balance_sheets b on b.statement_id = s.id
left join tci.income_statements i on i.statement_id = s.id
cross join lateral (
  select case s.unit::text when 'thousands' then 1000 when 'millions' then 1000000 else 1 end as k
) u
left join lateral (
  select r.rate_to_uzs as rate from tci.fx_rates r
  where r.currency_code = 'USD' and r.rate_date <= s.period_end_date
  order by r.rate_date desc, (r.source = 'cbu') desc limit 1
) usd on true
left join lateral (
  select r.rate_to_uzs as rate from tci.fx_rates r
  where r.currency_code = s.currency_code and r.rate_date <= s.period_end_date
  order by r.rate_date desc, (r.source = 'cbu') desc limit 1
) own on s.currency_code <> 'UZS'
cross join lateral (
  select exists (
      select 1 from tci.claims c
      where c.entity_id = e.id and c.status::text not in ('draft', 'declined', 'withdrawn')
        and c.created_at::date between s.period_end_date and s.period_end_date + interval '18 months'
    ) or exists (
      select 1 from tci.overdue_notifications o
      where o.entity_id = e.id
        and o.first_due_date between s.period_end_date and s.period_end_date + interval '18 months'
        and coalesce(o.resolved_at::date, current_date) - o.first_due_date >= 90
    ) as failed
) f
where exists (select 1 from tci.credit_limit_requests q
              join tci.credit_limit_decisions d on d.request_id = q.id
              where q.entity_id = e.id and d.outcome in ('approved', 'partial'))
order by 1, 2;
