-- 0127_cbu_rates.sql
--
-- What: the Central Bank's exchange rates are written by the analytics service
--       alone (`record_cbu_rates`), day by day, with a record of which days
--       were asked for; a rate typed by a person goes through
--       `save_manual_fx_rate`; the screens read `fx_overview` and `fx_history`.
-- Why:  every amount in UZS - authority, group limits, the auto decision,
--       reserves, the tariff - rests on the latest rate, and the latest one was
--       a year old. The table was also open to direct writes: whoever decides
--       limits could store a "Central Bank" rate of 1 and bring any amount
--       within their own authority. Now nobody but the service writes a Central
--       Bank rate, and only admin may type a rate that becomes the current one.

-- ---------------------------------------------------------------------------
-- 1. Which days were asked for
-- ---------------------------------------------------------------------------

create table tci.fx_feed_days (
  day        date primary key,
  -- The date the Central Bank itself puts on the rates: earlier than the day
  -- on weekends and holidays, when the last rates stay in force.
  cbu_date   date not null,
  checked_at timestamptz not null default now(),
  constraint fx_feed_days_order check (cbu_date <= day)
);
comment on table tci.fx_feed_days is
  'Days whose Central Bank rates were asked for, by the analytics service (0127).';
alter table tci.fx_feed_days enable row level security;
create policy "fx_feed_days: staff read" on tci.fx_feed_days
  for select to authenticated using (tci.is_staff());
revoke all on tci.fx_feed_days from public, anon, authenticated;
grant select on tci.fx_feed_days to authenticated;
grant select, insert, update on tci.fx_feed_days to service_role;

-- Rates themselves: read by staff, written by the functions below.
revoke insert, update, delete, truncate on tci.fx_rates from authenticated;

create or replace function tci.fx_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Tashkent')::date
$$;
revoke execute on function tci.fx_today() from public, anon;
grant execute on function tci.fx_today() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. The feed (service role only)
-- ---------------------------------------------------------------------------

-- The days still to ask for, the newest first: today always (its rates may
-- have been set since), then every day without an answer back to 31 December of
-- the year before last - far enough for the year-ends reserves and statements
-- of the running year are converted at.
create or replace function tci.fx_days_due(p_limit int default 40)
returns setof date
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tci.require_service_role();
  return query
    select d::date
    from generate_series(
           make_date(extract(year from tci.fx_today())::int - 2, 12, 31)::timestamp,
           tci.fx_today()::timestamp, interval '1 day') d
    where d::date = tci.fx_today()
       or not exists (
            select 1 from tci.fx_feed_days f
            where f.day = d::date
              -- An answer given before the day was over is asked again.
              and (f.cbu_date = f.day
                   or (f.checked_at at time zone 'Asia/Tashkent')::date > f.day))
    order by 1 desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100);
end $$;

-- One day's rates as the Central Bank publishes them: [{ccy, rate, nominal}].
-- Currencies we do not keep are left out. A rate more than ten times away from
-- the last one we hold is refused with the whole day: a changed format must
-- stop, not reprice the book.
create or replace function tci.record_cbu_rates(p_day date, p_cbu_date date, p_rates jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_last numeric;
  v_written int := 0;
begin
  perform tci.require_service_role();
  if p_day is null or p_cbu_date is null or p_cbu_date > p_day
     or p_day > tci.fx_today() + 1 or p_day - p_cbu_date > 30 then
    raise exception 'fx_day_invalid' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rates) is distinct from 'array' then
    raise exception 'fx_rates_invalid' using errcode = 'P0001';
  end if;

  for r in
    select c.code, (x->>'rate')::numeric / (x->>'nominal')::numeric as rate
    from jsonb_array_elements(p_rates) x
    join tci.currencies c on c.code = x->>'ccy'
    where c.code <> 'UZS' and (x->>'rate')::numeric > 0 and (x->>'nominal')::numeric > 0
  loop
    select f.rate_to_uzs into v_last
    from tci.fx_rates f
    where f.currency_code = r.code and f.source = 'cbu'
    order by abs(f.rate_date - p_cbu_date), f.rate_date desc
    limit 1;
    if v_last is not null and (r.rate > v_last * 10 or r.rate < v_last / 10) then
      raise exception 'fx_rate_implausible: %', r.code using errcode = 'P0001';
    end if;
    -- Under the day asked for, so that a statement dated on a Sunday finds its
    -- rate; the Central Bank's own date is kept in fx_feed_days.
    insert into tci.fx_rates (currency_code, rate_to_uzs, rate_date, source, created_by)
    values (r.code, round(r.rate, 6), p_day, 'cbu', null)
    on conflict (currency_code, rate_date, source)
      do update set rate_to_uzs = excluded.rate_to_uzs, created_by = null, created_at = now();
    v_written := v_written + 1;
  end loop;

  if v_written = 0 then
    raise exception 'fx_rates_empty' using errcode = 'P0001';
  end if;
  insert into tci.fx_feed_days (day, cbu_date) values (p_day, p_cbu_date)
  on conflict (day) do update set cbu_date = excluded.cbu_date, checked_at = now();
  return v_written;
end $$;

-- ---------------------------------------------------------------------------
-- 3. A rate typed by a person
-- ---------------------------------------------------------------------------

-- For a day the Central Bank has no rate for (or before the service has asked).
-- Credit underwriters and analysts may add one for a day in the past, to convert
-- a statement; a rate that would become the CURRENT one changes what every
-- authority is worth and is admin's.
create or replace function tci.save_manual_fx_rate(p_ccy text, p_date date, p_rate numeric)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_latest date;
begin
  perform tci.require_role('admin', 'credit_underwriter', 'credit_analyst');
  if p_ccy is null or p_ccy = 'UZS'
     or not exists (select 1 from tci.currencies c where c.code = p_ccy) then
    raise exception 'fx_currency_unknown' using errcode = 'P0001';
  end if;
  if p_rate is null or p_rate <= 0 or p_rate >= 1000000000 then
    raise exception 'fx_rate_invalid' using errcode = 'P0001';
  end if;
  if p_date is null or p_date > tci.fx_today() then
    raise exception 'fx_date_future' using errcode = 'P0001';
  end if;
  if exists (select 1 from tci.fx_rates f
             where f.currency_code = p_ccy and f.rate_date = p_date and f.source = 'cbu') then
    raise exception 'fx_cbu_rate_exists' using errcode = 'P0001';
  end if;
  if not tci.has_role('admin') then
    select max(f.rate_date) into v_latest from tci.fx_rates f where f.currency_code = p_ccy;
    if v_latest is null or p_date >= v_latest then
      raise exception 'fx_current_rate_admin_only' using errcode = '42501';
    end if;
  end if;
  insert into tci.fx_rates (currency_code, rate_to_uzs, rate_date, source, created_by)
  values (p_ccy, round(p_rate, 6), p_date, 'manual', auth.uid())
  on conflict (currency_code, rate_date, source)
    do update set rate_to_uzs = excluded.rate_to_uzs, created_by = auth.uid(), created_at = now();
end $$;

-- ---------------------------------------------------------------------------
-- 4. What the screens read
-- ---------------------------------------------------------------------------

-- Every currency with the rate in use (the rule of latest_uzs_rate) and the
-- one before it that differed.
create or replace function tci.fx_overview()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'checked_at', (select max(f.checked_at) from tci.fx_feed_days f),
    'cbu_date', (select f.cbu_date from tci.fx_feed_days f order by f.day desc limit 1),
    'currencies', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'code', c.code,
        'rate', cur.rate_to_uzs,
        'rate_date', cur.rate_date,
        'source', cur.source,
        'previous', prev.rate_to_uzs,
        'previous_date', prev.rate_date
      ) order by c.code), '[]'::jsonb)
      from tci.currencies c
      left join lateral (
        select f.* from tci.fx_rates f
        where f.currency_code = c.code and f.rate_date <= current_date
        order by f.rate_date desc, (f.source = 'cbu') desc limit 1
      ) cur on true
      left join lateral (
        select f.* from tci.fx_rates f
        where f.currency_code = c.code and f.rate_date < cur.rate_date
          and f.rate_to_uzs <> cur.rate_to_uzs
        order by f.rate_date desc, (f.source = 'cbu') desc limit 1
      ) prev on true
      where c.code <> 'UZS'
    ))
$$;

create or replace function tci.fx_history(p_ccy text, p_days int default 365)
returns table (rate_date date, rate_to_uzs numeric, source tci.fx_source)
language sql stable security invoker set search_path = '' as $$
  select distinct on (f.rate_date) f.rate_date, f.rate_to_uzs, f.source
  from tci.fx_rates f
  where f.currency_code = p_ccy
    and f.rate_date between tci.fx_today() - least(greatest(coalesce(p_days, 365), 7), 800)
                        and tci.fx_today()
  order by f.rate_date, (f.source = 'cbu') desc
$$;

do $$
declare f text;
begin
  foreach f in array array['fx_days_due(int)', 'record_cbu_rates(date, date, jsonb)'] loop
    execute format('revoke execute on function tci.%s from public, anon, authenticated', f);
    execute format('grant execute on function tci.%s to service_role', f);
  end loop;
  foreach f in array array['save_manual_fx_rate(text, date, numeric)', 'fx_overview()', 'fx_history(text, int)'] loop
    execute format('revoke execute on function tci.%s from public, anon', f);
    execute format('grant execute on function tci.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Closing assertions
-- ---------------------------------------------------------------------------

do $$
begin
  if has_table_privilege('authenticated', 'tci.fx_rates', 'insert, update, delete')
     or has_table_privilege('authenticated', 'tci.fx_feed_days', 'insert, update, delete') then
    raise exception '0127: exchange rates are still open to direct writes';
  end if;
  if has_function_privilege('authenticated', 'tci.record_cbu_rates(date, date, jsonb)', 'execute') then
    raise exception '0127: a person may write a Central Bank rate';
  end if;
end $$;
