-- 0132_early_warning.sql
--
-- What: the early warning (audit 2026-12, the owner's go-ahead 2026-12-28):
--       for every buyer with a limit in force, the signs that it is getting
--       worse, read from what we already hold: overdue accounts and claims
--       under ANY policy, overdue amounts in declarations, two years of
--       statements, the rating, its sector and country, its group, sanctions
--       screening, and several policyholders asking for more at once. The
--       underwriter looks, says what they decided, and the buyer comes back
--       only when something NEW happens or on the day they named.
-- Why:  each of these facts was visible on its own screen; the pattern before
--       a loss is several of them together, across policyholders who do not
--       know of each other.
--
-- It informs, it never refuses: no limit, decision, rating or auto decision
-- reads a signal. Nothing is stored but the reviews, which are events
-- (buyer.signals_reviewed) in the append-only stream: they are immutable,
-- live in the demo world of their buyer and leave with it.
--
-- Agenda:
--   buyer_early_warning         credit_underwriter       AUTO with the answer, or once
--                               nothing new is left
--
-- A signal's `marks` name the facts it rests on (key:id). A review records the
-- marks the person saw; a signal is new while one of its marks was never seen.
--
-- Weights: 3 act now, 2 serious, 1 worth knowing. Level: 'act' with any 3 or a
-- sum of 5, 'watch' from 2, else 'note'. src/features/limits/signals/model.ts
-- mirrors the keys and the outcomes (contract-tested).

-- 1. The signals -------------------------------------------------------------

create function tci.buyer_signals_of(p_demo boolean, p_entity uuid default null)
returns table (entity_id uuid, key text, weight integer, since timestamptz, marks text[], params jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c_today constant date := tci.offer_today();
begin
  return query
  with book as materialized (
    select distinct p.buyer_entity_id as id
      from tci.v_credit_portfolio p
      join tci.legal_entities e on e.id = p.buyer_entity_id
     where e.is_demo = p_demo and (p_entity is null or e.id = p_entity)
  ),
  noas as materialized (
    select n.id, n.entity_id, n.status, n.reported_at, greatest(c_today - n.first_due_date, 0) as days
      from tci.overdue_notifications n
     where n.is_demo = p_demo and n.status <> 'withdrawn'
  ),
  losses as materialized (
    select c.id, c.entity_id, coalesce(c.filed_at, c.created_at) as at
      from tci.claims c
     where c.is_demo = p_demo
       and c.status in ('submitted', 'under_assessment', 'info_requested', 'approved', 'partially_approved', 'paid')
  ),
  -- the last turnover declared under each policy, while it is recent
  declared as (
    select distinct on (d.policy_id) d.id, d.policy_id, d.currency_code, d.period_end,
           coalesce(d.submitted_at, d.created_at) as at
      from tci.declarations d
     where d.is_demo = p_demo and d.status in ('submitted', 'accepted', 'disputed')
     order by d.policy_id, d.period_end desc
  ),
  -- the two latest annual statements of the kind the latest one is of
  annual as (
    select s.*, first_value(s.report_type) over w as kind
      from tci.financial_statements s join book b on b.id = s.entity_id
     where s.statement_kind = 'annual'
    window w as (partition by s.entity_id order by s.period_end_date desc, s.created_at desc)
  ),
  years as (
    select a.entity_id, a.id, a.fiscal_year, a.currency_code, a.created_at,
           row_number() over (partition by a.entity_id order by a.fiscal_year desc, a.period_end_date desc, a.created_at desc) as n,
           i.revenue * case a.unit when 'thousands' then 1000 when 'millions' then 1000000 else 1 end as revenue,
           i.net_profit,
           b.total_equity / nullif(b.total_assets, 0) as equity_ratio,
           b.trade_payables / nullif(i.cost_of_sales, 0) * 365 as payables_days
      from annual a
      left join tci.balance_sheets b on b.statement_id = a.id
      left join tci.income_statements i on i.statement_id = a.id
     where a.report_type = a.kind
  ),
  pair as (
    select y.*, p.fiscal_year as p_year, p.currency_code as p_ccy, p.revenue as p_revenue,
           p.equity_ratio as p_equity, p.payables_days as p_days
      from years y
      left join years p on p.entity_id = y.entity_id and p.n = 2 and p.fiscal_year = y.fiscal_year - 1
     where y.n = 1
  ),
  held as (
    select b.id as entity_id, l.id as statement_id, l.period_end_date
      from book b
      left join lateral (select s.id, s.period_end_date from tci.financial_statements s
                          where s.entity_id = b.id order by s.period_end_date desc, s.created_at desc limit 1) l on true
  ),
  grades as (
    select a.entity_id, a.id, a.rating_grade as grade, a.created_at,
           lead(a.rating_grade) over (partition by a.entity_id order by a.created_at desc) as before,
           row_number() over (partition by a.entity_id order by a.created_at desc) as n
      from tci.credit_assessments a join book b on b.id = a.entity_id
  ),
  reviews as (
    select r.sector_id, r.id, r.grade::text as grade, r.decided_at,
           lead(r.grade::text) over (partition by r.sector_id order by r.decided_at desc, r.created_at desc) as before,
           row_number() over (partition by r.sector_id order by r.decided_at desc, r.created_at desc) as n
      from tci.sector_reviews r where r.status = 'approved'
  ),
  lists as (
    select i.id, i.imported_at, row_number() over (order by i.effective_date desc, i.imported_at desc) as n
      from tci.country_risk_imports i
  ),
  -- the rest of the buyer's group, where it has one
  kin as (
    select b.id as entity_id, g.entity_id as member
      from book b
      cross join lateral tci.entity_group(b.id) g
     where g.entity_id <> b.id
       and exists (select 1 from tci.entity_relationships r
                    where (r.parent_entity_id = b.id or r.child_entity_id = b.id)
                      and tci.relationship_is_live(r.valid_from, r.valid_to))
  ),
  trouble as (
    select k.entity_id, k.member, 'noa:' || n.id as mark, n.reported_at as at
      from kin k join noas n on n.entity_id = k.member and n.status in ('open', 'escalated_to_claim')
    union all
    select k.entity_id, k.member, 'claim:' || l.id, l.at from kin k join losses l on l.entity_id = k.member
  ),
  -- a policyholder asks for more than it was given before
  asked as (
    select r.id, r.entity_id, p.entity_id as holder, r.submitted_at
      from tci.credit_limit_requests r
      join tci.policies p on p.id = r.policy_id
     where r.is_demo = p_demo and r.status <> 'draft' and r.submitted_at >= c_today - 60
       and exists (select 1 from tci.credit_limit_decisions d
                    join tci.credit_limit_requests q on q.id = d.request_id
                   where q.policy_id = r.policy_id and q.entity_id = r.entity_id and q.id <> r.id
                     and d.outcome in ('approved', 'partial') and d.decided_at < r.submitted_at
                     and d.currency_code = r.currency_code and d.approved_amount < r.requested_amount)
  ),
  found as (
    -- payment
    select n.entity_id, 'overdue_open' as key, 3 as weight, min(n.reported_at) as since,
           array_agg('noa:' || n.id order by n.id) as marks,
           jsonb_build_object('count', count(*), 'days', max(n.days)) as params
      from noas n where n.status = 'open' group by n.entity_id
    union all
    select l.entity_id, 'claim_open', 3, min(l.at), array_agg('claim:' || l.id order by l.id),
           jsonb_build_object('count', count(*))
      from losses l group by l.entity_id
    union all
    select n.entity_id, 'overdue_repeat', 2, max(n.reported_at), array_agg('repeat:' || n.id order by n.id),
           jsonb_build_object('count', count(*))
      from noas n where n.reported_at >= c_today - 365 group by n.entity_id having count(*) >= 2
    union all
    select x.entity_id, 'overdue_declared', 2, min(d.at), array_agg('line:' || x.id order by x.id),
           jsonb_build_object('count', count(*), 'amount_uzs', round(sum(tci.to_uzs(x.overdue_amount, d.currency_code))))
      from declared d join tci.declaration_lines x on x.declaration_id = d.id
     where x.overdue_amount > 0 and d.period_end >= c_today - 180
     group by x.entity_id
    union all
    -- statements
    select p.entity_id, 'negative_equity', 3, p.created_at, array['equity:' || p.id],
           jsonb_build_object('year', p.fiscal_year)
      from pair p where p.equity_ratio < 0
    union all
    select p.entity_id, 'loss', 2, p.created_at, array['loss:' || p.id], jsonb_build_object('year', p.fiscal_year)
      from pair p where p.net_profit < 0
    union all
    select p.entity_id, 'equity_fell', 2, p.created_at, array['equity:' || p.id],
           jsonb_build_object('from', round(p.p_equity * 100), 'to', round(p.equity_ratio * 100))
      from pair p where p.equity_ratio >= 0 and p.p_equity - p.equity_ratio >= 0.10
    union all
    select p.entity_id, 'revenue_fell', 2, p.created_at, array['revenue:' || p.id],
           jsonb_build_object('pct', round((1 - p.revenue / p.p_revenue) * 100))
      from pair p where p.p_ccy = p.currency_code and p.p_revenue > 0 and p.revenue <= p.p_revenue * 0.80
    union all
    select p.entity_id, 'pays_later', 2, p.created_at, array['payables:' || p.id],
           jsonb_build_object('days', round(p.payables_days - p.p_days))
      from pair p where round(p.payables_days - p.p_days) >= 15
    union all
    select h.entity_id, 'statements_old', 1, h.period_end_date::timestamptz,
           array['old:' || coalesce(h.statement_id::text, 'none')], jsonb_build_object('period_end', h.period_end_date)
      from held h where h.period_end_date is null or h.period_end_date < c_today - interval '18 months'
    union all
    -- rating
    select g.entity_id, 'rated_d', 3, g.created_at, array['rating:' || g.id], jsonb_build_object('grade', g.grade)
      from grades g where g.n = 1 and g.grade like 'D%'
    union all
    select g.entity_id, 'downgraded', 2, g.created_at, array['rating:' || g.id],
           jsonb_build_object('from', g.before, 'to', g.grade)
      from grades g
     where g.n = 1 and g.grade not like 'D%' and g.before is not null and g.grade <> g.before
       and tci.grade_worse(g.before, g.grade) = g.grade and g.created_at >= c_today - 365
    union all
    -- around the buyer
    select b.id, 'sanctions_match', 3, min(m.created_at), array_agg('match:' || m.id order by m.id),
           jsonb_build_object('count', count(*))
      from book b join tci.sanctions_matches m on m.entity_id = b.id and m.status = 'pending' group by b.id
    union all
    select t.entity_id, 'group_trouble', 2, min(t.at), array_agg('kin_' || t.mark order by t.mark),
           jsonb_build_object('members', count(distinct t.member),
             'name', (array_agg(e.name order by t.at desc))[1])
      from trouble t join tci.legal_entities e on e.id = t.member group by t.entity_id
    union all
    select b.id, 'sector_down', 1, r.decided_at, array['sector:' || r.id],
           jsonb_build_object('from', r.before, 'to', r.grade)
      from book b
      join tci.legal_entities e on e.id = b.id
      join tci.sectors s on s.industry_code = e.industry_id
      join reviews r on r.sector_id = s.id and r.n = 1
     where r.before < r.grade and r.grade in ('C', 'D') and r.decided_at >= c_today - 180
    union all
    select b.id, 'country_worse', 1, l.imported_at, array['country:' || l.id],
           jsonb_build_object('from', o.category, 'to', c.category)
      from book b
      join tci.legal_entities e on e.id = b.id
      join lists l on l.n = 1
      join lists q on q.n = 2
      join tci.country_risk_classifications o on o.import_id = q.id and o.country_code = e.country_code
      left join tci.country_risk_classifications c on c.import_id = l.id and c.country_code = e.country_code
     where coalesce(c.category, 8) > o.category and l.imported_at >= c_today - 365
    union all
    select a.entity_id, 'demand', 2, max(a.submitted_at), array_agg('request:' || a.id order by a.id),
           jsonb_build_object('count', count(distinct a.holder))
      from asked a group by a.entity_id having count(distinct a.holder) >= 2
  )
  select f.entity_id, f.key, f.weight, f.since, f.marks, f.params
    from found f join book b on b.id = f.entity_id;
end $$;
revoke all on function tci.buyer_signals_of(boolean, uuid) from public, anon, authenticated;

create function tci.signal_level(p_weights integer[])
returns text language sql immutable set search_path = '' as $$
  select case when max(w) >= 3 or sum(w) >= 5 then 'act' when sum(w) >= 2 then 'watch' else 'note' end
    from unnest(p_weights) w
$$;
revoke all on function tci.signal_level(integer[]) from public, anon, authenticated;

-- 2. The list ----------------------------------------------------------------

-- Security definer: a signal counts what other policyholders reported, their
-- declarations and the reviews, in one reading.
create function tci.buyer_watch_of(p_demo boolean, p_entity uuid default null)
returns table (entity_id uuid, name text, country_code char(2), grade text, limits_count integer,
               policyholders_count integer, exposure_uzs numeric, missing_rates integer,
               level text, is_new boolean, since timestamptz, signals jsonb, last_review jsonb)
language sql stable security definer set search_path = '' as $$
  with sig as materialized (
    select * from tci.buyer_signals_of(p_demo, p_entity)
  ),
  seen as (
    select distinct on (w.object_id) w.object_id as entity_id, w.payload, w.actor, w.created_at
      from tci.workflow_events w
     where w.event_type = 'buyer.signals_reviewed' and w.object_id in (select s.entity_id from sig s)
     order by w.object_id, w.created_at desc, w.id
  ),
  marked as (
    select s.*, not (to_jsonb(s.marks) <@ coalesce(n.payload -> 'marks', '[]'::jsonb)) as fresh
      from sig s left join seen n on n.entity_id = s.entity_id
  ),
  summed as (
    select m.entity_id, tci.signal_level(array_agg(m.weight)) as level, bool_or(m.fresh) as fresh, max(m.since) as since,
           jsonb_agg(jsonb_build_object('key', m.key, 'weight', m.weight, 'since', m.since, 'marks', to_jsonb(m.marks),
                                        'params', m.params, 'new', m.fresh)
                     order by m.fresh desc, m.weight desc, m.since desc, m.key) as signals
      from marked m group by m.entity_id
  ),
  book as (
    select p.buyer_entity_id as id, min(p.buyer_name) as name, min(p.buyer_country) as country, min(p.current_grade) as grade,
           count(*)::integer as limits, count(distinct p.policyholder_entity_id)::integer as holders,
           sum(p.amount_uzs) as uzs, count(*) filter (where p.amount_uzs is null)::integer as missing
      from tci.v_credit_portfolio p
     where p.buyer_entity_id in (select s.entity_id from summed s)
     group by p.buyer_entity_id
  )
  select b.id, b.name, b.country, b.grade, b.limits, b.holders, b.uzs, b.missing,
         s.level,
         s.fresh or coalesce((n.payload ->> 'next_on')::date <= tci.offer_today(), false),
         s.since, s.signals,
         case when n.entity_id is not null then
           jsonb_build_object('outcome', n.payload ->> 'outcome', 'note', n.payload ->> 'note', 'next_on', n.payload ->> 'next_on',
                              'at', n.created_at, 'by', n.actor,
                              'by_name', (select u.full_name from tci.user_profiles u where u.user_id = n.actor)) end
    from summed s join book b on b.id = s.entity_id left join seen n on n.entity_id = s.entity_id
$$;
revoke all on function tci.buyer_watch_of(boolean, uuid) from public, anon, authenticated;

create function tci.buyer_watchlist()
returns table (entity_id uuid, name text, country_code char(2), grade text, limits_count integer,
               policyholders_count integer, exposure_uzs numeric, missing_rates integer,
               level text, is_new boolean, since timestamptz, signals jsonb, last_review jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_role('credit_underwriter', 'credit_analyst', 'admin');
  return query select * from tci.buyer_watch_of(tci.demo_mode());
end $$;
revoke all on function tci.buyer_watchlist() from public, anon;
grant execute on function tci.buyer_watchlist() to authenticated;
comment on function tci.buyer_watchlist() is
  'Buyers with limits in force that show signs of getting worse (0132). Read by the credit desk and admin; informs, never refuses.';

-- 3. The review --------------------------------------------------------------

-- Security definer: writes the event stream, which no API role may.
create function tci.review_buyer_signals(p_entity uuid, p_outcome text, p_note text, p_seen text[], p_next_on date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_marks text[];
begin
  -- the limit is the underwriter's, so is the answer; an analyst reads
  perform tci.require_role('credit_underwriter');
  if p_outcome is null or p_outcome not in ('keep', 'watch', 'cut') then
    raise exception 'signals_outcome_unknown' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_note, '')) = '' then
    raise exception 'signals_note_required' using errcode = 'P0001';
  end if;
  if p_outcome = 'watch' and p_next_on is null then
    raise exception 'signals_date_required' using errcode = 'P0001';
  end if;
  if p_next_on is not null and p_next_on not between tci.offer_today() + 1 and tci.offer_today() + 366 then
    raise exception 'signals_date_range' using errcode = 'P0001';
  end if;
  perform 1 from tci.legal_entities e where e.id = p_entity and e.is_demo = tci.demo_mode() for share;
  if not found then
    raise exception 'signals_none' using errcode = 'P0002';
  end if;
  select array_agg(m order by m) into v_marks
    from tci.buyer_signals_of(tci.demo_mode(), p_entity) s cross join lateral unnest(s.marks) m;
  if v_marks is null then
    raise exception 'signals_none' using errcode = 'P0002';
  end if;
  -- what appeared while the form was open is not reviewed unseen
  if not (v_marks <@ coalesce(p_seen, '{}')) then
    raise exception 'signals_changed' using errcode = 'P0001';
  end if;

  perform tci.begin_trusted_call();
  perform tci.emit_workflow_event('buyer.signals_reviewed', 'legal_entity', p_entity,
    jsonb_build_object('outcome', p_outcome, 'note', left(btrim(p_note), 2000), 'next_on', p_next_on, 'marks', to_jsonb(v_marks)));
  perform tci.close_tasks(array['buyer_early_warning']::tci.task_type[], p_entity, 'done');
end $$;
revoke all on function tci.review_buyer_signals(uuid, text, text, text[], date) from public, anon;
grant execute on function tci.review_buyer_signals(uuid, text, text, text[], date) to authenticated;

-- 4. The Agenda ----------------------------------------------------------------

-- One task per buyer nobody has looked at, for credit underwriting; a signal
-- that is only worth knowing opens none. Lazy, like every reminder.
create function tci.refresh_early_warning_tasks()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_row  record;
  v_demo constant boolean := tci.demo_mode();
  v_live uuid[] := '{}';
  v_n    integer := 0;
begin
  perform tci.require_staff_or_internal();
  perform tci.begin_trusted_call();
  for v_row in select * from tci.buyer_watch_of(v_demo) w where w.is_new and w.level in ('act', 'watch') loop
    v_live := v_live || v_row.entity_id;
    perform tci.open_task('buyer_early_warning', 'legal_entity', v_row.entity_id, 'agenda.tasks.buyer_early_warning',
      jsonb_build_object('entity_id', v_row.entity_id, 'entity_name', v_row.name),
      'credit_underwriter'::tci.user_role, null,
      now() + case v_row.level when 'act' then interval '1 day' else interval '5 days' end,
      case v_row.level when 'act' then 'urgent' else 'high' end::tci.task_priority, null);
    -- the open task says what is known today
    update tci.tasks t
       set params = t.params || jsonb_build_object('entity_name', v_row.name, 'level', v_row.level, 'grade', v_row.grade,
                      'exposure_uzs', round(v_row.exposure_uzs), 'limits', v_row.limits_count,
                      'signals', (select jsonb_agg(x -> 'key') from jsonb_array_elements(v_row.signals) x)),
           priority = case v_row.level when 'act' then 'urgent' else t.priority::text end::tci.task_priority
     where t.task_type = 'buyer_early_warning' and t.object_id = v_row.entity_id and t.status = 'open';
    v_n := v_n + 1;
  end loop;
  update tci.tasks t set status = 'cancelled', completed_at = now()
   where t.task_type = 'buyer_early_warning' and t.status = 'open' and t.is_demo = v_demo and t.object_id <> all (v_live);
  return v_n;
end $$;
revoke all on function tci.refresh_early_warning_tasks() from public, anon, authenticated;

do $$
declare
  v_def text := replace(pg_get_functiondef('tci.refresh_agenda()'::regprocedure), chr(13), '');
  v_a   constant text := 'v_opened := v_opened + tci.refresh_receivable_tasks();';
begin
  if position(v_a in v_def) = 0 then raise exception '0132: refresh_agenda has another text'; end if;
  execute replace(v_def, v_a, v_a || chr(10) || '  v_opened := v_opened + tci.refresh_early_warning_tasks();');
end $$;

-- 5. It informs, it never refuses ----------------------------------------------

do $$
declare v_bad text;
begin
  select string_agg(p.proname, ', ') into v_bad from pg_proc p
   where p.pronamespace = 'tci'::regnamespace
     and p.proname not in ('buyer_signals_of', 'buyer_watch_of', 'buyer_watchlist', 'review_buyer_signals', 'refresh_early_warning_tasks')
     and p.prosrc ~ 'buyer_signals_of|buyer_watch_of|buyer_watchlist|signals_reviewed';
  if v_bad is not null then raise exception '0132: a signal is read by %', v_bad; end if;
  if has_function_privilege('authenticated', 'tci.buyer_signals_of(boolean, uuid)', 'execute')
     or has_function_privilege('authenticated', 'tci.buyer_watch_of(boolean, uuid)', 'execute')
     or has_function_privilege('anon', 'tci.buyer_watchlist()', 'execute') then
    raise exception '0132: an internal reader is open to the API';
  end if;
end $$;
