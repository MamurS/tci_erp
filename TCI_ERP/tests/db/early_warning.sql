-- Tests for migration 0132: the early warning, by hand-checked facts, who may
-- read and answer it, and that an answer holds until something new happens.
--
--   psql -v ON_ERROR_STOP=1 -f tests/db/early_warning.sql
--
-- One transaction, rolled back. Buyers, each with a limit in force:
--   1 healthy, just inside every threshold     2 overdue with one of two holders
--   3 weaker year in another unit              4 downgraded B1 -> C1
--   5 of buyer 2's group                       6 two holders ask for more
--   7 country made worse (worth knowing only)

\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email)
select ('99999999-0000-4000-8000-0000000132a' || n)::uuid, 'ew-' || r || '@t'
  from (values (1, 'credit'), (2, 'analyst'), (3, 'sales'), (4, 'client'), (5, 'admin')) t (n, r);
insert into tci.user_roles (user_id, role)
select u.id, case split_part(split_part(u.email, '@', 1), '-', 2) when 'credit' then 'credit_underwriter' when 'analyst' then 'credit_analyst'
         else split_part(split_part(u.email, '@', 1), '-', 2) end::tci.user_role
  from auth.users u where u.email like 'ew-%@t';
insert into tci.user_profiles (user_id, full_name, must_change_password)
select u.id, u.email, false from auth.users u where u.email like 'ew-%@t'
on conflict (user_id) do update set must_change_password = false;

create function pg_temp.act(p_n integer) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '99999999-0000-4000-8000-0000000132a' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('tci.internal_call', '', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.e(p_n integer) returns uuid language sql immutable as $$ select ('99999999-0000-4000-8000-0000000132e' || p_n)::uuid $$;
create function pg_temp.keys(p_n integer) returns text language sql as $$
  select string_agg(x ->> 'key', ',' order by x ->> 'key') from tci.buyer_watchlist() w cross join lateral jsonb_array_elements(w.signals) x
   where w.entity_id = pg_temp.e(p_n)
$$;
create function pg_temp.par(p_n integer, p_key text) returns jsonb language sql as $$
  select x -> 'params' from tci.buyer_watchlist() w cross join lateral jsonb_array_elements(w.signals) x
   where w.entity_id = pg_temp.e(p_n) and x ->> 'key' = p_key
$$;
create function pg_temp.same(p_what text, p_got anyelement, p_want anyelement) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception '%: got %, expected %', p_what, p_got, p_want; end if;
end $$;
create function pg_temp.refused(p_what text, p_sql text, p_state text, p_text text default null) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception using errcode = 'XX999', message = p_what || ': not refused';
exception when sqlstate 'XX999' then raise;
  when others then
    if sqlstate <> p_state or (p_text is not null and sqlerrm not like p_text || '%') then
      raise exception '%: % %', p_what, sqlstate, sqlerrm;
    end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

select set_config('request.jwt.claims', '{"sub": "99999999-0000-4000-8000-0000000132a1", "aal": "aal2"}', true);
insert into tci.legal_entities (id, name, country_code, created_by)
select pg_temp.e(n), name, cc, '99999999-0000-4000-8000-0000000132a1'
  from (values (0, 'EW Holder One', 'UZ'), (9, 'EW Holder Two', 'UZ'), (1, 'EW Healthy', 'KZ'), (2, 'EW Overdue', 'KZ'), (3, 'EW Weaker', 'KZ'),
               (4, 'EW Downgraded', 'KZ'), (5, 'EW Sister', 'KZ'), (6, 'EW Demanded', 'KZ'), (7, 'EW Country', 'GE')) as t (n, name, cc);
insert into tci.policies (id, entity_id, policy_number, product_structure, status, inception_date, expiry_date,
  currency_code, insured_percentage, nql_amount, premium_rate_pct, minimum_premium, discretionary_limit,
  waiting_period_days, max_extension_period_days, max_payment_terms_days, declaration_frequency, created_by, max_liability_amount)
select ('99999999-0000-4000-8000-0000000132f' || n)::uuid, pg_temp.e(case n when 1 then 0 else 9 end), 'EW-P' || n, 'whole_turnover', 'draft',
   current_date - 200, current_date + 164, 'UZS', 90, 0, 0.2, 1000, 0, 30, 60, 90, 'monthly', '99999999-0000-4000-8000-0000000132a1', 100000
  from generate_series(1, 2) n;
update tci.policies set status = 'active' where policy_number like 'EW-P%';

-- limits in force: everyone under policy 1, buyers 2 and 6 under both
insert into tci.credit_limit_requests (id, policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select ('99999999-0000-4000-8000-0000000132c' || (p * 8 - 8 + b))::uuid, ('99999999-0000-4000-8000-0000000132f' || p)::uuid, pg_temp.e(b), 1000, 'UZS',
       'decided', '99999999-0000-4000-8000-0000000132a3', now() - interval '100 days'
  from generate_series(1, 1) p, generate_series(1, 7) b;
insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select '99999999-0000-4000-8000-0000000132f2', pg_temp.e(b), 1000, 'UZS', 'decided', '99999999-0000-4000-8000-0000000132a3', now() - interval '100 days'
  from unnest(array[2, 6]) b;
select tci.begin_trusted_call();
insert into tci.credit_limit_decisions (request_id, outcome, approved_amount, currency_code, valid_from, valid_until, decided_by, decided_at, released_at, release_kind, payment_terms_days)
select r.id, 'approved', 1000, 'UZS', current_date - 90, current_date + 200, '99999999-0000-4000-8000-0000000132a1',
       now() - interval '90 days', now() - interval '90 days', 'immediate', 60
  from tci.credit_limit_requests r join tci.policies p on p.id = r.policy_id where p.policy_number like 'EW-P%';

-- 1 and 3: two years. 1: revenue -19 %, equity 40 % -> 31 %, payables +14 days
--          3: revenue 1 000 000 -> 750 (thousands), equity 40 % -> 25 %, +20 days, a loss
create function pg_temp.year(p_b integer, p_ago integer, p_unit tci.statement_unit, p_rev numeric, p_np numeric, p_eq numeric, p_days numeric)
returns void language plpgsql as $$
declare v uuid; y integer := extract(year from current_date)::integer - p_ago;
begin
  insert into tci.financial_statements (entity_id, statement_kind, fiscal_year, period_end_date, currency_code, unit, audited, source,
                                        accounting_basis, report_type, mapping_status, created_by)
  values (pg_temp.e(p_b), 'annual', y, make_date(y, 12, 31), 'USD', p_unit, true, 't', 'ifrs', 'statutory', 'n/a', '99999999-0000-4000-8000-0000000132a1')
  returning id into v;
  insert into tci.balance_sheets (statement_id, total_assets, total_equity, trade_payables) values (v, 1000, p_eq * 1000, p_days);
  insert into tci.income_statements (statement_id, revenue, cost_of_sales, net_profit) values (v, p_rev, 365, p_np);
end $$;
select pg_temp.year(1, 2, 'units', 1000, 10, 0.40, 50), pg_temp.year(1, 1, 'units', 810, 1, 0.31, 64);
select pg_temp.year(3, 2, 'units', 1000000, 10, 0.40, 50), pg_temp.year(3, 1, 'thousands', 750, -5, 0.25, 70);
-- the others: one good year each, so that their statements are not old
select pg_temp.year(b, 1, 'units', 1000, 10, 0.40, 50) from unnest(array[2, 4, 5, 6, 7]) b;

insert into tci.credit_assessments (entity_id, statement_id, rating_score, rating_grade, suggested_limit, limit_currency,
                                    engine_version, inputs_snapshot, calculation_trace, created_by, created_at)
select pg_temp.e(b), (select f.id from tci.financial_statements f where f.entity_id = pg_temp.e(b) order by f.period_end_date desc limit 1),
       score, grade, 1000, 'USD', 't', '{}', '[]', '99999999-0000-4000-8000-0000000132a2', now() - make_interval(days => ago)
  from (values (4, 45, 'B1', 80), (4, 62, 'C1', 3), (1, 62, 'C1', 80), (1, 45, 'B1', 3)) t (b, score, grade, ago);

insert into tci.overdue_notifications (id, policy_id, entity_id, first_due_date, overdue_amount, currency_code, reported_by)
values ('99999999-0000-4000-8000-0000000132d1', '99999999-0000-4000-8000-0000000132f1', pg_temp.e(2), tci.offer_today() - 40, 100, 'UZS', '99999999-0000-4000-8000-0000000132a3');
insert into tci.entity_relationships (parent_entity_id, child_entity_id, relationship_type, valid_from, created_by)
values (pg_temp.e(2), pg_temp.e(5), 'control', current_date - 100, '99999999-0000-4000-8000-0000000132a1');

-- 6: both holders ask for more; 7's country goes from 5 to 7
insert into tci.credit_limit_requests (policy_id, entity_id, requested_amount, currency_code, status, requested_by, submitted_at)
select p.id, pg_temp.e(6), 1500, 'UZS', 'submitted', '99999999-0000-4000-8000-0000000132a3', now() - interval '5 days' from tci.policies p where p.policy_number like 'EW-P%';
insert into tci.country_risk_imports (id, effective_date, file_name, row_count, imported_by)
values ('99999999-0000-4000-8000-0000000132b1', current_date - 2, 'a', 1, '99999999-0000-4000-8000-0000000132a5'),
       ('99999999-0000-4000-8000-0000000132b2', current_date - 1, 'b', 1, '99999999-0000-4000-8000-0000000132a5');
insert into tci.country_risk_classifications (import_id, country_code, category)
values ('99999999-0000-4000-8000-0000000132b1', 'GE', 5), ('99999999-0000-4000-8000-0000000132b2', 'GE', 7),
       ('99999999-0000-4000-8000-0000000132b1', 'KZ', 5), ('99999999-0000-4000-8000-0000000132b2', 'KZ', 5);

-- who may read ---------------------------------------------------------------
select pg_temp.act(3);
select pg_temp.refused('sales reads', 'select * from tci.buyer_watchlist()', '42501');
select pg_temp.act(4);
select pg_temp.refused('client reads', 'select * from tci.buyer_watchlist()', '42501');
select pg_temp.refused('client answers', format('select tci.review_buyer_signals(%L, ''keep'', ''x'', ''{}'')', pg_temp.e(2)), '42501');
select pg_temp.act(5);
select pg_temp.same('admin reads', (select count(*)::integer from tci.buyer_watchlist()), 6);
select pg_temp.refused('admin answers', format('select tci.review_buyer_signals(%L, ''keep'', ''x'', ''{}'')', pg_temp.e(2)), '42501');

-- what is found --------------------------------------------------------------
select pg_temp.act(1);
select pg_temp.same('healthy', pg_temp.keys(1), null::text);
select pg_temp.same('overdue', pg_temp.keys(2), 'overdue_open');
select pg_temp.same('overdue by', pg_temp.par(2, 'overdue_open'), '{"count": 1, "days": 40}'::jsonb);
select pg_temp.same('weaker', pg_temp.keys(3), 'equity_fell,loss,pays_later,revenue_fell');
select pg_temp.same('revenue, units apart', pg_temp.par(3, 'revenue_fell'), '{"pct": 25}'::jsonb);
select pg_temp.same('equity', pg_temp.par(3, 'equity_fell'), '{"from": 40, "to": 25}'::jsonb);
select pg_temp.same('payables', pg_temp.par(3, 'pays_later'), '{"days": 20}'::jsonb);
select pg_temp.same('downgraded', pg_temp.par(4, 'downgraded'), '{"from": "B1", "to": "C1"}'::jsonb);
select pg_temp.same('sister', pg_temp.par(5, 'group_trouble'), '{"name": "EW Overdue", "members": 1}'::jsonb);
select pg_temp.same('demand', pg_temp.par(6, 'demand'), '{"count": 2}'::jsonb);
select pg_temp.same('country', pg_temp.par(7, 'country_worse'), '{"from": 5, "to": 7}'::jsonb);
select pg_temp.same('levels', (select string_agg(right(w.entity_id::text, 1) || w.level, ',' order by w.entity_id) from tci.buyer_watchlist() w),
                    '2act,3act,4watch,5watch,6watch,7note');
select pg_temp.same('book', (select array[w.limits_count, w.policyholders_count, w.exposure_uzs::integer] from tci.buyer_watchlist() w where w.entity_id = pg_temp.e(2)),
                    array[2, 2, 2000]);

-- the Agenda -----------------------------------------------------------------
select tci.refresh_agenda();
select tci.refresh_agenda();
select pg_temp.same('tasks', (select string_agg(right(t.object_id::text, 1) || t.priority, ',' order by t.object_id) from tci.tasks t
                               where t.task_type = 'buyer_early_warning' and t.status = 'open' and t.target_role = 'credit_underwriter'),
                    '2urgent,3urgent,4high,5high,6high');

-- the answer -----------------------------------------------------------------
create function pg_temp.seen(p_n integer) returns text[] language sql as $$
  select array_agg(m) from tci.buyer_watchlist() w cross join lateral jsonb_array_elements(w.signals) x
    cross join lateral jsonb_array_elements_text(x -> 'marks') m where w.entity_id = pg_temp.e(p_n)
$$;
grant execute on function pg_temp.seen(integer) to authenticated;
select pg_temp.act(2);
select pg_temp.same('an analyst reads', (select count(*)::integer from tci.buyer_watchlist()), 6);
select pg_temp.refused('an analyst answers', format('select tci.review_buyer_signals(%L, ''keep'', ''n'', %L)', pg_temp.e(2), pg_temp.seen(2)), '42501');
select pg_temp.act(1);
select pg_temp.refused('no note', format('select tci.review_buyer_signals(%L, ''keep'', '' '', %L)', pg_temp.e(2), pg_temp.seen(2)), 'P0001', 'signals_note_required');
select pg_temp.refused('unknown', format('select tci.review_buyer_signals(%L, ''x'', ''n'', %L)', pg_temp.e(2), pg_temp.seen(2)), 'P0001', 'signals_outcome_unknown');
select pg_temp.refused('watch, no day', format('select tci.review_buyer_signals(%L, ''watch'', ''n'', %L)', pg_temp.e(2), pg_temp.seen(2)), 'P0001', 'signals_date_required');
select pg_temp.refused('a past day', format('select tci.review_buyer_signals(%L, ''watch'', ''n'', %L, %L)', pg_temp.e(2), pg_temp.seen(2), tci.offer_today()), 'P0001', 'signals_date_range');
select pg_temp.refused('unseen', format('select tci.review_buyer_signals(%L, ''keep'', ''n'', ''{}'')', pg_temp.e(2)), 'P0001', 'signals_changed');
select pg_temp.refused('healthy', format('select tci.review_buyer_signals(%L, ''keep'', ''n'', ''{}'')', pg_temp.e(1)), 'P0002', 'signals_none');
select tci.review_buyer_signals(pg_temp.e(2), 'keep', 'Paid by instalments.', pg_temp.seen(2));
select pg_temp.same('answered', (select array[w.is_new::text, w.last_review ->> 'outcome', w.last_review ->> 'by_name'] from tci.buyer_watchlist() w where w.entity_id = pg_temp.e(2)),
                    array['false', 'keep', 'ew-credit@t']);
select pg_temp.act(1);
select tci.refresh_agenda();
select pg_temp.same('task closed, not reopened', (select string_agg(t.status::text, ',') from tci.tasks t
                      where t.task_type = 'buyer_early_warning' and t.object_id = pg_temp.e(2)), 'done');

-- something new brings it back, and only that is new
select set_config('role', 'postgres', true);
insert into tci.overdue_notifications (policy_id, entity_id, first_due_date, overdue_amount, currency_code, reported_by)
values ('99999999-0000-4000-8000-0000000132f2', pg_temp.e(2), tci.offer_today() - 10, 100, 'UZS', '99999999-0000-4000-8000-0000000132a3');
select tci.begin_trusted_call();
-- buyer 4 was to be looked at again yesterday
insert into tci.workflow_events (event_type, object_type, object_id, payload)
select 'buyer.signals_reviewed', 'legal_entity', pg_temp.e(4),
       jsonb_build_object('outcome', 'watch', 'note', 'n', 'next_on', tci.offer_today() - 1, 'marks', to_jsonb(array['rating:' || a.id]))
  from tci.credit_assessments a where a.entity_id = pg_temp.e(4) and a.rating_grade = 'C1';
select pg_temp.act(1);
select pg_temp.same('back', (select w.is_new from tci.buyer_watchlist() w where w.entity_id = pg_temp.e(2)), true);
select pg_temp.same('repeated too', pg_temp.keys(2), 'overdue_open,overdue_repeat');
select pg_temp.same('the day came', (select array[w.is_new, (w.signals -> 0 ->> 'new')::boolean] from tci.buyer_watchlist() w where w.entity_id = pg_temp.e(4)), array[true, false]);

-- the demo world sees none of it ----------------------------------------------
select set_config('role', 'postgres', true);
update tci.user_profiles set ui_demo_mode = true where user_id = '99999999-0000-4000-8000-0000000132a1';
select pg_temp.act(1);
select pg_temp.same('demo mode', (select count(*)::integer from tci.buyer_watchlist() w where w.name like 'EW %'), 0);
select pg_temp.refused('across worlds', format('select tci.review_buyer_signals(%L, ''keep'', ''n'', ''{}'')', pg_temp.e(3)), 'P0002', 'signals_none');

select set_config('role', 'postgres', true);
do $$ begin raise notice 'early_warning: OK — signals, thresholds, levels, tasks, answers and worlds'; end $$;
rollback;
