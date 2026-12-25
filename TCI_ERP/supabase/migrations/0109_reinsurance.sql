-- 0109_reinsurance.sql
--
-- What: outward reinsurance. Treaties (quota share, excess of loss per buyer,
--       stop loss) with their panel of reinsurers, layers and special
--       acceptances; and, derived from them, what the insurer keeps: exposure
--       per buyer gross / ceded / net, premium ceded per policy, the
--       reinsurers' share of every claim, a position per treaty, and the
--       effect of a credit limit on the net retention before it is decided.
-- Why:  a limit was judged against authority and the group limit only; nobody
--       could see how much of it stays with the company.
--
-- Rules (all in SQL):
--   * exposure = effective limit x the policy's insured percentage: what the
--     insurer can be asked to pay. A treaty's limits are stated on that basis.
--   * a QUOTA SHARE takes policies INCEPTING in its period (risks attaching),
--     for their whole life, up to its liability per buyer; the rest of the
--     buyer stays with the company unless a special acceptance raises it.
--   * an EXCESS OF LOSS works per buyer on what is left after the quota share.
--   * a STOP LOSS works on the year's net losses against its net premium.
--   * an excluded country or a longer payment term is not ceded without a
--     special acceptance for that buyer.
--   * nothing here refuses a limit: reinsurance informs the decision.
--   * an active treaty is never edited: it is terminated and a new one made.
-- Amounts are compared in UZS at the latest rate; a missing rate is counted,
-- never read as zero cover by accident.

create sequence tci.reinsurance_treaty_seq;

create table tci.reinsurance_treaties (
  id                     uuid primary key default gen_random_uuid(),
  treaty_number          text not null unique
                           default ('RT-' || to_char(now(), 'YYYY') || '-' ||
                                    lpad(nextval('tci.reinsurance_treaty_seq')::text, 4, '0')),
  name                   text not null check (btrim(name) <> '' and length(name) <= 200),
  kind                   text not null check (kind in ('quota_share', 'excess_of_loss', 'stop_loss')),
  basis                  text not null check (basis in ('risks_attaching', 'losses_occurring')),
  status                 text not null default 'draft'
                           check (status in ('draft', 'active', 'terminated', 'discarded')),
  period_from            date not null,
  period_to              date not null,
  currency_code          char(3) not null references tci.currencies(code),
  -- quota share
  cession_pct            numeric(6,3) check (cession_pct > 0 and cession_pct <= 100),
  max_buyer_liability    numeric(18,2) check (max_buyer_liability > 0),
  commission_pct         numeric(6,3) check (commission_pct >= 0 and commission_pct < 100),
  -- stop loss, in per cent of the net premium
  sl_attachment_pct      numeric(7,3) check (sl_attachment_pct > 0),
  sl_limit_pct           numeric(7,3) check (sl_limit_pct > 0),
  -- what the treaty does not take without a special acceptance
  max_payment_terms_days integer check (max_payment_terms_days > 0),
  excluded_countries     text[] not null default '{}',
  reference              text check (length(reference) <= 200),
  notes                  text check (length(notes) <= 2000),
  created_by             uuid default auth.uid() references auth.users(id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  activated_by           uuid references auth.users(id),
  activated_at           timestamptz,
  terminated_on          date,
  terminated_by          uuid references auth.users(id),
  termination_reason     text,
  is_demo                boolean not null default tci.demo_mode(),
  constraint reinsurance_treaties_period check (period_to > period_from),
  -- the written premium of a policy is ceded whole, so a quota share takes
  -- policies, never a slice of them
  constraint reinsurance_treaties_qs_basis check (kind <> 'quota_share' or basis = 'risks_attaching')
);
create index reinsurance_treaties_status_idx on tci.reinsurance_treaties (status, kind, period_from);
create index reinsurance_treaties_currency_idx on tci.reinsurance_treaties (currency_code);

-- A line taken off a draft is switched off, not removed.
create table tci.reinsurance_treaty_layers (
  id              uuid primary key default gen_random_uuid(),
  treaty_id       uuid not null references tci.reinsurance_treaties(id),
  layer_no        integer not null check (layer_no between 1 and 20),
  retention       numeric(18,2) not null check (retention > 0),
  layer_limit     numeric(18,2) not null check (layer_limit > 0),
  -- how many times the layer is restored after a loss; null = without limit
  reinstatements  integer check (reinstatements between 0 and 20),
  deposit_premium numeric(18,2) not null default 0 check (deposit_premium >= 0),
  -- per cent of the net premium; the dearer of the two is the price
  rate_pct        numeric(8,4) not null default 0 check (rate_pct >= 0 and rate_pct < 100),
  active          boolean not null default true,
  is_demo         boolean not null default tci.demo_mode(),
  unique (treaty_id, layer_no)
);

create table tci.reinsurance_treaty_participants (
  id         uuid primary key default gen_random_uuid(),
  treaty_id  uuid not null references tci.reinsurance_treaties(id),
  entity_id  uuid not null references tci.legal_entities(id),
  share_pct  numeric(6,3) not null check (share_pct > 0 and share_pct <= 100),
  is_lead    boolean not null default false,
  active     boolean not null default true,
  is_demo    boolean not null default tci.demo_mode(),
  unique (treaty_id, entity_id)
);
create index reinsurance_treaty_participants_entity_idx on tci.reinsurance_treaty_participants (entity_id);

-- «Special acceptance»: the reinsurers agreed to one buyer beyond the treaty.
create table tci.reinsurance_acceptances (
  id            uuid primary key default gen_random_uuid(),
  treaty_id     uuid not null references tci.reinsurance_treaties(id),
  entity_id     uuid not null references tci.legal_entities(id),
  max_liability numeric(18,2) not null check (max_liability > 0),
  currency_code char(3) not null references tci.currencies(code),
  valid_from    date not null,
  valid_to      date not null,
  reference     text not null check (btrim(reference) <> '' and length(reference) <= 200),
  note          text check (length(note) <= 1000),
  created_by    uuid default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now(),
  ended_by      uuid references auth.users(id),
  ended_at      timestamptz,
  end_reason    text,
  is_demo       boolean not null default tci.demo_mode(),
  -- an acceptance ended before its first day covers no day at all
  constraint reinsurance_acceptances_period check (valid_to >= valid_from - 1)
);
create index reinsurance_acceptances_treaty_idx on tci.reinsurance_acceptances (treaty_id, entity_id);
create index reinsurance_acceptances_entity_idx on tci.reinsurance_acceptances (entity_id);

-- Access: the desks that decide on, price and settle the risk read it; the
-- functions below are the only writers.
do $$
declare t text;
begin
  foreach t in array array['reinsurance_treaties', 'reinsurance_treaty_layers',
                           'reinsurance_treaty_participants', 'reinsurance_acceptances'] loop
    execute format('alter table tci.%I enable row level security', t);
    execute format('revoke all on tci.%I from public, anon, authenticated', t);
    execute format('grant select on tci.%I to authenticated, service_role', t);
    execute format($p$create policy %I on tci.%I for select to authenticated
      using (tci.has_role('commercial_underwriter', 'credit_underwriter', 'claims', 'admin'))$p$, t || ': desk read', t);
    execute format($p$create policy %I on tci.%I as restrictive for all to authenticated
      using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))$p$, t || ': demo world', t);
    execute format('create trigger zz_demo_guard before insert or update on tci.%I
      for each row execute function tci.demo_guard()', t);
  end loop;
end $$;
revoke all on sequence tci.reinsurance_treaty_seq from public, anon, authenticated;

do $$
declare v_def text;
begin
  v_def := replace(pg_get_functiondef('tci.demo_world_tables()'::regprocedure), chr(13), '');
  if v_def not like '%''policies'', ''policy_endorsements'',%' then
    raise exception '0109: demo_world_tables has another text';
  end if;
  execute replace(v_def, '''policies'', ''policy_endorsements'',',
    '''policies'', ''policy_endorsements'', ''reinsurance_treaties'', ''reinsurance_treaty_layers'',' || chr(10) ||
    '    ''reinsurance_treaty_participants'', ''reinsurance_acceptances'',');
  perform tci.begin_trusted_call();
  perform tci.refresh_demo_links();
  perform set_config('tci.internal_call', '', true);
end $$;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER: no API role writes these tables.
create function tci.save_reinsurance_treaty(
  p_id uuid, p_terms jsonb, p_participants jsonb default '[]'::jsonb, p_layers jsonb default '[]'::jsonb)
returns tci.reinsurance_treaties
language plpgsql security definer set search_path = '' as $$
declare
  v_t   tci.reinsurance_treaties%rowtype;
  v_new tci.reinsurance_treaties%rowtype;
  v_x   jsonb;
begin
  perform tci.require_role('commercial_underwriter');
  if jsonb_typeof(p_participants) <> 'array' or jsonb_typeof(p_layers) <> 'array' then
    raise exception 'treaty_lines_malformed: participants and layers are lists' using errcode = 'P0001';
  end if;
  v_new := jsonb_populate_record(null::tci.reinsurance_treaties, p_terms);
  if coalesce(btrim(v_new.name), '') = '' or v_new.kind is null or v_new.currency_code is null
     or v_new.period_from is null or v_new.period_to is null then
    raise exception 'treaty_terms_missing: a treaty needs a name, a type, a period and a currency' using errcode = 'P0001';
  end if;
  if v_new.period_to <= v_new.period_from then
    raise exception 'treaty_period: the period ends before it starts' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_participants) x group by x ->> 'entity_id' having count(*) > 1) then
    raise exception 'treaty_reinsurer_twice: a reinsurer is on the panel twice' using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into tci.reinsurance_treaties (name, kind, basis, period_from, period_to, currency_code)
    values (btrim(v_new.name), v_new.kind,
            case when v_new.kind = 'quota_share' then 'risks_attaching' else coalesce(v_new.basis, 'losses_occurring') end,
            v_new.period_from, v_new.period_to, v_new.currency_code)
    returning * into v_t;
  else
    select * into v_t from tci.reinsurance_treaties where id = p_id and is_demo = tci.demo_mode() for update;
    if not found then
      raise exception 'treaty not found' using errcode = 'P0002';
    end if;
    if v_t.status <> 'draft' then
      raise exception 'treaty_not_draft: only a draft is edited' using errcode = 'P0001';
    end if;
  end if;

  -- Terms of another type are dropped rather than kept out of sight.
  update tci.reinsurance_treaties set
    name = btrim(v_new.name), kind = v_new.kind,
    basis = case when v_new.kind = 'quota_share' then 'risks_attaching' else coalesce(v_new.basis, 'losses_occurring') end,
    period_from = v_new.period_from, period_to = v_new.period_to, currency_code = v_new.currency_code,
    cession_pct = case when v_new.kind = 'quota_share' then v_new.cession_pct end,
    max_buyer_liability = case when v_new.kind = 'quota_share' then v_new.max_buyer_liability end,
    commission_pct = case when v_new.kind = 'quota_share' then v_new.commission_pct end,
    sl_attachment_pct = case when v_new.kind = 'stop_loss' then v_new.sl_attachment_pct end,
    sl_limit_pct = case when v_new.kind = 'stop_loss' then v_new.sl_limit_pct end,
    max_payment_terms_days = case when v_new.kind <> 'stop_loss' then v_new.max_payment_terms_days end,
    excluded_countries = case when v_new.kind <> 'stop_loss' then coalesce(v_new.excluded_countries, '{}') else '{}' end,
    reference = nullif(btrim(coalesce(v_new.reference, '')), ''),
    notes = nullif(btrim(coalesce(v_new.notes, '')), ''),
    updated_at = now()
  where id = v_t.id returning * into v_t;

  update tci.reinsurance_treaty_participants set active = false, is_lead = false where treaty_id = v_t.id;
  for v_x in select * from jsonb_array_elements(p_participants) loop
    if not exists (select 1 from tci.legal_entities e
                    where e.id = (v_x ->> 'entity_id')::uuid and e.is_demo = tci.demo_mode()) then
      raise exception 'company not found' using errcode = 'P0002';
    end if;
    insert into tci.reinsurance_treaty_participants (treaty_id, entity_id, share_pct, is_lead)
    values (v_t.id, (v_x ->> 'entity_id')::uuid, (v_x ->> 'share_pct')::numeric, coalesce((v_x ->> 'is_lead')::boolean, false))
    on conflict (treaty_id, entity_id) do update
      set share_pct = excluded.share_pct, is_lead = excluded.is_lead, active = true;
  end loop;

  update tci.reinsurance_treaty_layers set active = false where treaty_id = v_t.id;
  if v_t.kind = 'excess_of_loss' then
    insert into tci.reinsurance_treaty_layers
      (treaty_id, layer_no, retention, layer_limit, reinstatements, deposit_premium, rate_pct)
    select v_t.id, x.n::int, (x.v ->> 'retention')::numeric, (x.v ->> 'layer_limit')::numeric,
           nullif(x.v ->> 'reinstatements', '')::int,
           coalesce(nullif(x.v ->> 'deposit_premium', '')::numeric, 0), coalesce(nullif(x.v ->> 'rate_pct', '')::numeric, 0)
      from jsonb_array_elements(p_layers) with ordinality as x(v, n)
    on conflict (treaty_id, layer_no) do update set
      retention = excluded.retention, layer_limit = excluded.layer_limit, reinstatements = excluded.reinstatements,
      deposit_premium = excluded.deposit_premium, rate_pct = excluded.rate_pct, active = true;
  end if;
  return v_t;
end $$;

-- From here the treaty counts. Everything a slip must say is checked by name.
create function tci.activate_reinsurance_treaty(p_id uuid, p_reference text)
returns tci.reinsurance_treaties
language plpgsql security definer set search_path = '' as $$
declare
  v_t     tci.reinsurance_treaties%rowtype;
  v_share numeric;
  v_other text;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_t from tci.reinsurance_treaties where id = p_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'treaty not found' using errcode = 'P0002';
  end if;
  if v_t.status <> 'draft' then
    raise exception 'treaty_not_draft: the treaty is %', v_t.status using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reference), '') = '' then
    raise exception 'treaty_reference_required: name the signed contract' using errcode = 'P0001';
  end if;
  if (v_t.kind = 'quota_share' and (v_t.cession_pct is null or v_t.max_buyer_liability is null or v_t.commission_pct is null))
     or (v_t.kind = 'stop_loss' and (v_t.sl_attachment_pct is null or v_t.sl_limit_pct is null))
     or (v_t.kind = 'excess_of_loss'
         and not exists (select 1 from tci.reinsurance_treaty_layers l where l.treaty_id = p_id and l.active)) then
    raise exception 'treaty_incomplete: the terms of this type of treaty are not complete' using errcode = 'P0001';
  end if;
  -- layers stand one on another: a gap would be an unseen retention
  if exists (select 1 from (
       select l.retention, lag(l.retention + l.layer_limit) over (order by l.layer_no) as below
         from tci.reinsurance_treaty_layers l where l.treaty_id = p_id and l.active) x
      where x.below is not null and x.below <> x.retention) then
    raise exception 'treaty_layers_gap: each layer starts where the one below it ends' using errcode = 'P0001';
  end if;
  select sum(share_pct) into v_share from tci.reinsurance_treaty_participants where treaty_id = p_id and active;
  if v_share is distinct from 100 then
    raise exception 'treaty_panel_share: the reinsurers'' shares add up to %, not 100', coalesce(v_share, 0) using errcode = 'P0001';
  end if;
  if (select count(*) from tci.reinsurance_treaty_participants where treaty_id = p_id and active and is_lead) <> 1 then
    raise exception 'treaty_lead: name one leading reinsurer' using errcode = 'P0001';
  end if;
  -- a sanctioned reinsurer cannot pay us, nor we them
  if exists (select 1 from tci.reinsurance_treaty_participants x
              where x.treaty_id = p_id and x.active and tci.cover_block_internal(x.entity_id) is not null) then
    raise exception 'treaty_reinsurer_blocked: a reinsurer, or its country, is under sanctions' using errcode = 'P0001';
  end if;
  -- one treaty of a type at a time, so a policy or a loss is never ceded twice
  select o.treaty_number into v_other from tci.reinsurance_treaties o
   where o.id <> p_id and o.kind = v_t.kind and o.is_demo = v_t.is_demo and o.status in ('active', 'terminated')
     and o.period_from <= v_t.period_to
     and least(o.period_to, coalesce(o.terminated_on, o.period_to)) >= v_t.period_from
   limit 1;
  if v_other is not null then
    raise exception 'treaty_overlap: % of this type covers part of the period', v_other using errcode = 'P0001';
  end if;

  update tci.reinsurance_treaties
     set status = 'active', reference = btrim(p_reference), activated_by = (select auth.uid()), activated_at = now(), updated_at = now()
   where id = p_id returning * into v_t;
  return v_t;
end $$;

-- A draft is discarded; an active treaty takes nothing new after the day named
-- and keeps what it already carries (run-off).
create function tci.end_reinsurance_treaty(p_id uuid, p_on date, p_reason text)
returns tci.reinsurance_treaties
language plpgsql security definer set search_path = '' as $$
declare v_t tci.reinsurance_treaties%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_t from tci.reinsurance_treaties where id = p_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'treaty not found' using errcode = 'P0002';
  end if;
  if v_t.status not in ('draft', 'active') then
    raise exception 'treaty_ended: the treaty is %', v_t.status using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'treaty_reason_required: say why' using errcode = 'P0001';
  end if;
  if v_t.status = 'active' and (p_on is null or p_on < v_t.period_from or p_on > v_t.period_to) then
    raise exception 'treaty_end_date: the last day lies within the treaty period' using errcode = 'P0001';
  end if;
  update tci.reinsurance_treaties
     set status = case when v_t.status = 'draft' then 'discarded' else 'terminated' end,
         terminated_on = case when v_t.status = 'active' then p_on end,
         terminated_by = (select auth.uid()), termination_reason = btrim(p_reason), updated_at = now()
   where id = p_id returning * into v_t;
  return v_t;
end $$;

create function tci.add_reinsurance_acceptance(
  p_treaty_id uuid, p_entity_id uuid, p_max_liability numeric, p_currency char(3),
  p_valid_from date, p_valid_to date, p_reference text, p_note text default null)
returns tci.reinsurance_acceptances
language plpgsql security definer set search_path = '' as $$
declare
  v_t   tci.reinsurance_treaties%rowtype;
  v_row tci.reinsurance_acceptances%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_t from tci.reinsurance_treaties where id = p_treaty_id and is_demo = tci.demo_mode() for update;
  if not found or not exists (select 1 from tci.legal_entities e where e.id = p_entity_id and e.is_demo = tci.demo_mode()) then
    raise exception 'treaty or company not found' using errcode = 'P0002';
  end if;
  if v_t.status <> 'active' or v_t.kind = 'stop_loss' then
    raise exception 'acceptance_treaty: a special acceptance belongs to an active quota share or excess of loss' using errcode = 'P0001';
  end if;
  if coalesce(p_max_liability, 0) <= 0 or p_currency is null or p_valid_from is null or p_valid_to is null
     or p_valid_to < p_valid_from or coalesce(btrim(p_reference), '') = '' then
    raise exception 'acceptance_terms: an acceptance needs an amount, a period and the reinsurers'' reference' using errcode = 'P0001';
  end if;
  -- the new acceptance replaces the one in force
  update tci.reinsurance_acceptances
     set valid_to = greatest(p_valid_from - 1, valid_from - 1), ended_at = now(), ended_by = (select auth.uid()), end_reason = 'replaced'
   where treaty_id = p_treaty_id and entity_id = p_entity_id and valid_to >= p_valid_from;
  insert into tci.reinsurance_acceptances
    (treaty_id, entity_id, max_liability, currency_code, valid_from, valid_to, reference, note)
  values (p_treaty_id, p_entity_id, p_max_liability, p_currency, p_valid_from, p_valid_to,
          btrim(p_reference), nullif(btrim(coalesce(p_note, '')), ''))
  returning * into v_row;
  return v_row;
end $$;

create function tci.end_reinsurance_acceptance(p_id uuid, p_reason text)
returns tci.reinsurance_acceptances
language plpgsql security definer set search_path = '' as $$
declare v_row tci.reinsurance_acceptances%rowtype;
begin
  perform tci.require_role('commercial_underwriter');
  select * into v_row from tci.reinsurance_acceptances where id = p_id and is_demo = tci.demo_mode() for update;
  if not found then
    raise exception 'acceptance not found' using errcode = 'P0002';
  end if;
  if v_row.valid_to < current_date then
    raise exception 'acceptance_ended: the acceptance is over' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'treaty_reason_required: say why' using errcode = 'P0001';
  end if;
  update tci.reinsurance_acceptances
     set valid_to = greatest(current_date - 1, valid_from - 1), ended_at = now(), ended_by = (select auth.uid()), end_reason = btrim(p_reason)
   where id = p_id returning * into v_row;
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- Reading: SECURITY INVOKER throughout, the caller's policies decide
-- ---------------------------------------------------------------------------

-- The treaty of a type a policy, or a loss, belongs to.
create function tci.reinsurance_treaty_for(p_kind text, p_inception date, p_loss_date date, p_is_demo boolean)
returns uuid language sql stable set search_path = '' as $$
  select t.id from tci.reinsurance_treaties t
   where t.kind = p_kind and t.is_demo = p_is_demo and t.status in ('active', 'terminated')
     and case when t.basis = 'risks_attaching' then p_inception else p_loss_date end
         between t.period_from and least(t.period_to, coalesce(t.terminated_on, t.period_to))
   order by t.period_from desc limit 1
$$;

-- Why a treaty does not take a buyer (null: it does). A special acceptance
-- live on the day lifts it.
create function tci.reinsurance_exclusion(p_treaty_id uuid, p_entity_id uuid, p_terms integer, p_on date)
returns text language sql stable set search_path = '' as $$
  select case
      when exists (select 1 from tci.reinsurance_acceptances a
                    where a.treaty_id = t.id and a.entity_id = p_entity_id and p_on between a.valid_from and a.valid_to) then null
      when e.country_code = any (t.excluded_countries) then 'country'
      when p_terms > t.max_payment_terms_days then 'payment_terms'
    end
    from tci.reinsurance_treaties t cross join tci.legal_entities e
   where t.id = p_treaty_id and e.id = p_entity_id
$$;

-- The most a quota share takes of one buyer, in UZS (null: no rate).
create function tci.reinsurance_buyer_cap_uzs(p_treaty_id uuid, p_entity_id uuid, p_on date)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(
    (select a.max_liability * tci.latest_uzs_rate(a.currency_code) from tci.reinsurance_acceptances a
      where a.treaty_id = t.id and a.entity_id = p_entity_id and p_on between a.valid_from and a.valid_to
      order by a.created_at desc limit 1),
    t.max_buyer_liability * tci.latest_uzs_rate(t.currency_code))
  from tci.reinsurance_treaties t where t.id = p_treaty_id
$$;

-- What the layers of an excess of loss pay on one buyer, in UZS.
create function tci.reinsurance_layers_pay_uzs(p_treaty_id uuid, p_amount_uzs numeric)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(least(l.layer_limit * r.rate, greatest(p_amount_uzs - l.retention * r.rate, 0))), 0)
    from tci.reinsurance_treaties t
    cross join lateral (select tci.latest_uzs_rate(t.currency_code) as rate) r
    join tci.reinsurance_treaty_layers l on l.treaty_id = t.id and l.active
   where t.id = p_treaty_id
$$;

-- Every limit in force and the treaties it falls under. With a scope (policy
-- or submission) named, its limit on the buyer is replaced by the proposed
-- one: the same arithmetic answers "what is" and "what if".
create function tci.reinsurance_lines(
  p_entity_id uuid default null, p_scope_id uuid default null,
  p_amount numeric default null, p_currency char(3) default null, p_terms integer default null)
returns table (
  scope_id uuid, policy_id uuid, policy_number text, policyholder_id uuid, entity_id uuid, country_code text,
  limit_amount numeric, currency_code char(3), insured_percentage numeric, payment_terms_days integer,
  liability_uzs numeric, rate_missing boolean, proposed boolean,
  qs_id uuid, qs_exclusion text, xl_id uuid, xl_exclusion text)
language sql stable set search_path = '' as $$
  with base as (
    select v.scope_id, p.id as policy_id, p.policy_number, p.entity_id as policyholder_id, v.entity_id,
           v.approved_amount as amount, v.currency_code, p.insured_percentage as pct,
           coalesce(v.payment_terms_days, p.max_payment_terms_days) as terms, p.inception_date as inception,
           p.is_demo, false as proposed
      from tci.v_effective_limits v
      join tci.policies p on p.id = v.policy_id
     where v.outcome in ('approved', 'partial') and tci.limit_counts_once(v.policy_id)
       and (p_entity_id is null or v.entity_id = p_entity_id)
       and (p_scope_id is null or v.scope_id <> p_scope_id)
    union all
    select p_scope_id, p.id, p.policy_number, coalesce(p.entity_id, r.entity_id), p_entity_id,
           p_amount, p_currency, coalesce(p.insured_percentage, r.insured_percentage),
           coalesce(p_terms, p.max_payment_terms_days, r.max_payment_terms_days),
           coalesce(p.inception_date, current_date), coalesce(p.is_demo, r.is_demo), true
      from (select 1) one
      left join tci.policies p on p.id = p_scope_id
      left join tci.insurance_requests r on r.id = p_scope_id
     where p_scope_id is not null and p_amount > 0 and coalesce(p.id, r.id) is not null
  )
  select b.scope_id, b.policy_id, b.policy_number, b.policyholder_id, b.entity_id, e.country_code::text,
         b.amount, b.currency_code, coalesce(b.pct, 100), b.terms,
         coalesce(b.amount * coalesce(b.pct, 100) / 100 * rate.r, 0), rate.r is null, b.proposed,
         q.id, tci.reinsurance_exclusion(q.id, b.entity_id, b.terms, current_date),
         x.id, tci.reinsurance_exclusion(x.id, b.entity_id, b.terms, current_date)
    from base b
    join tci.legal_entities e on e.id = b.entity_id
    cross join lateral (select tci.latest_uzs_rate(b.currency_code) as r) rate
    cross join lateral (select tci.reinsurance_treaty_for('quota_share', b.inception, current_date, b.is_demo) as id) q
    cross join lateral (select tci.reinsurance_treaty_for('excess_of_loss', b.inception, current_date, b.is_demo) as id) x
$$;

-- Per buyer: gross, the quota share's part, the excess of loss's part, net.
create function tci.reinsurance_buyers(
  p_entity_id uuid default null, p_scope_id uuid default null,
  p_amount numeric default null, p_currency char(3) default null, p_terms integer default null)
returns table (
  entity_id uuid, entity_name text, country_code text, limits_count integer, policies_count integer,
  gross_uzs numeric, quota_share_uzs numeric, excess_uzs numeric, net_uzs numeric,
  over_capacity_uzs numeric, excluded_uzs numeric, exclusion text, unattached_uzs numeric,
  missing_rates integer, needs_acceptance boolean)
language sql stable set search_path = '' as $$
  with l as (
    select * from tci.reinsurance_lines(p_entity_id, p_scope_id, p_amount, p_currency, p_terms)
  ), q as (
    select l.entity_id, l.qs_id, sum(l.liability_uzs) as eligible,
           tci.reinsurance_buyer_cap_uzs(l.qs_id, l.entity_id, current_date) as cap
      from l where l.qs_id is not null and l.qs_exclusion is null
     group by l.entity_id, l.qs_id
  ), ln as (
    select l.*, case when q.eligible > 0
                     then l.liability_uzs / q.eligible * least(q.eligible, coalesce(q.cap, 0)) * t.cession_pct / 100
                     else 0 end as ceded
      from l
      left join q on q.entity_id = l.entity_id and q.qs_id = l.qs_id and l.qs_exclusion is null
      left join tci.reinsurance_treaties t on t.id = q.qs_id
  ), x as (
    select s.entity_id, sum(tci.reinsurance_layers_pay_uzs(s.xl_id, s.net)) as pays
      from (select ln.entity_id, ln.xl_id, sum(ln.liability_uzs - ln.ceded) as net from ln
             where ln.xl_id is not null and ln.xl_exclusion is null group by ln.entity_id, ln.xl_id) s
     group by s.entity_id
  ), o as (
    select q.entity_id, sum(greatest(q.eligible - q.cap, 0)) as over, count(*) filter (where q.cap is null) as no_cap
      from q group by q.entity_id
  ), a as (
    select ln.entity_id, count(*)::int as limits_count, count(distinct ln.policy_id)::int as policies_count,
           sum(ln.liability_uzs) as gross, sum(ln.ceded) as qs,
           coalesce(sum(ln.liability_uzs) filter (where ln.qs_exclusion is not null), 0) as excluded,
           min(ln.qs_exclusion) as exclusion,
           coalesce(sum(ln.liability_uzs) filter (where ln.qs_id is null), 0) as unattached,
           count(*) filter (where ln.rate_missing)::int as missing
      from ln group by ln.entity_id
  )
  select a.entity_id, e.name, e.country_code::text, a.limits_count, a.policies_count,
         round(a.gross, 2), round(a.qs, 2), round(coalesce(x.pays, 0), 2),
         round(a.gross - a.qs - coalesce(x.pays, 0), 2),
         round(coalesce(o.over, 0), 2), round(a.excluded, 2), a.exclusion, round(a.unattached, 2),
         a.missing + coalesce(o.no_cap, 0)::int,
         coalesce(o.over, 0) > 0 or a.excluded > 0
    from a
    join tci.legal_entities e on e.id = a.entity_id
    left join x on x.entity_id = a.entity_id
    left join o on o.entity_id = a.entity_id
$$;

create view tci.v_reinsurance_buyers with (security_invoker = true) as
  select * from tci.reinsurance_buyers();

-- What a limit would leave with the company, before it is decided.
create function tci.reinsurance_preflight(
  p_entity_id uuid, p_scope_id uuid, p_amount numeric, p_currency char(3), p_terms integer default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_before record;
  v_after  record;
begin
  perform tci.require_role('commercial_underwriter', 'credit_underwriter', 'claims', 'admin');
  select * into v_before from tci.reinsurance_buyers(p_entity_id);
  select * into v_after from tci.reinsurance_buyers(p_entity_id, p_scope_id, p_amount, p_currency, p_terms);
  return jsonb_build_object(
    'has_treaties', exists (select 1 from tci.reinsurance_treaties where status in ('active', 'terminated')),
    'net_before_uzs', coalesce(v_before.net_uzs, 0),
    'gross_uzs', coalesce(v_after.gross_uzs, 0),
    'ceded_uzs', coalesce(v_after.quota_share_uzs, 0) + coalesce(v_after.excess_uzs, 0),
    'net_uzs', coalesce(v_after.net_uzs, 0),
    'over_capacity_uzs', coalesce(v_after.over_capacity_uzs, 0),
    'excluded_uzs', coalesce(v_after.excluded_uzs, 0),
    'exclusion', v_after.exclusion,
    'unattached_uzs', coalesce(v_after.unattached_uzs, 0),
    'missing_rates', coalesce(v_after.missing_rates, 0));
end $$;

-- Premium ceded to the quota share, per policy, in the policy's currency.
create view tci.v_reinsurance_premium with (security_invoker = true) as
  select p.id as policy_id, p.policy_number, p.entity_id as policyholder_id, e.name as policyholder_name,
         p.inception_date, p.currency_code, t.id as treaty_id, t.treaty_number,
         b.base as premium_base,
         round(b.base * t.cession_pct / 100, 2) as ceded_premium,
         round(b.base * t.cession_pct / 100 * t.commission_pct / 100, 2) as commission,
         tci.latest_uzs_rate(p.currency_code) as rate_uzs
    from tci.policies p
    join tci.legal_entities e on e.id = p.entity_id
    join tci.v_policy_premium pr on pr.policy_id = p.id
    join tci.reinsurance_treaties t on t.id = tci.reinsurance_treaty_for('quota_share', p.inception_date, p.inception_date, p.is_demo)
    cross join lateral (
      select greatest(coalesce(pr.earned_premium, 0),
                      case when p.premium_basis = 'as_declared' then 0 else coalesce(p.minimum_premium, 0) end)::numeric(18,2) as base) b
   where p.status not in ('draft', 'annulled');

-- The reinsurers' share of every claim with an indemnity, in its currency.
-- The day of loss is the first due date of the debt; the buyer cap and the
-- layers apply to all claims on the buyer together and are spread over them.
create view tci.v_reinsurance_claims with (security_invoker = true) as
  with c as (
    select cp.claim_id, cp.claim_number, cp.policy_id, p.policy_number, cp.entity_id, e.name as entity_name, cp.status,
           cp.currency_code, d.loss_date, cp.paid_total, cp.outstanding_indemnity, cp.recovery_insurer,
           cp.paid_total + cp.outstanding_indemnity - cp.recovery_insurer as incurred,
           rate.r as rate_uzs, q.id as qs_id, x.id as xl_id,
           tci.reinsurance_exclusion(q.id, cp.entity_id, terms.days, d.loss_date) as qs_exclusion,
           tci.reinsurance_exclusion(x.id, cp.entity_id, terms.days, d.loss_date) as xl_exclusion
      from tci.v_claim_position cp
      join tci.claims cl on cl.id = cp.claim_id
      join tci.policies p on p.id = cp.policy_id
      join tci.legal_entities e on e.id = cp.entity_id
      left join tci.overdue_notifications n on n.id = cl.overdue_notification_id
      cross join lateral (select coalesce(n.first_due_date, cl.filed_at::date, cl.created_at::date) as loss_date) d
      cross join lateral (select tci.latest_uzs_rate(cp.currency_code) as r) rate
      cross join lateral (select max(i.payment_terms_days) as days from tci.claim_invoices i where i.claim_id = cp.claim_id) terms
      cross join lateral (select tci.reinsurance_treaty_for('quota_share', p.inception_date, d.loss_date, p.is_demo) as id) q
      cross join lateral (select tci.reinsurance_treaty_for('excess_of_loss', p.inception_date, d.loss_date, p.is_demo) as id) x
     where cp.approved_indemnity is not null and cp.status not in ('declined', 'withdrawn')
  ), qf as (
    select c.entity_id, c.qs_id,
           case when sum(c.incurred * c.rate_uzs) > 0
                then least(1, coalesce(tci.reinsurance_buyer_cap_uzs(c.qs_id, c.entity_id, max(c.loss_date)), 0) / sum(c.incurred * c.rate_uzs))
                else 1 end as factor
      from c where c.qs_id is not null and c.qs_exclusion is null group by c.entity_id, c.qs_id
  ), s as (
    select c.*, coalesce(t.cession_pct / 100 * qf.factor, 0) as qs_share
      from c
      left join qf on qf.entity_id = c.entity_id and qf.qs_id = c.qs_id and c.qs_exclusion is null
      left join tci.reinsurance_treaties t on t.id = qf.qs_id
  ), xb as (  -- one buyer's net loss against each layer
    select s.entity_id, s.xl_id, l.id as layer_id, sum(s.incurred * (1 - s.qs_share) * s.rate_uzs) as net_uzs,
           least(l.layer_limit * r.rate,
                 greatest(sum(s.incurred * (1 - s.qs_share) * s.rate_uzs) - l.retention * r.rate, 0)) as pays,
           l.layer_limit * r.rate * (1 + l.reinstatements) as aggregate
      from s
      join tci.reinsurance_treaties t on t.id = s.xl_id
      cross join lateral (select tci.latest_uzs_rate(t.currency_code) as rate) r
      join tci.reinsurance_treaty_layers l on l.treaty_id = s.xl_id and l.active
     where s.xl_exclusion is null
     group by s.entity_id, s.xl_id, l.id, l.layer_limit, l.retention, l.reinstatements, r.rate
  ), xf as (  -- the layer's total for the year is capped by its reinstatements
    select xb.*, case when xb.aggregate is null or sum(xb.pays) over w <= xb.aggregate then 1
                      else xb.aggregate / sum(xb.pays) over w end as factor
      from xb window w as (partition by xb.layer_id)
  ), xs as (
    select xf.entity_id, xf.xl_id, case when max(xf.net_uzs) > 0 then sum(xf.pays * xf.factor) / max(xf.net_uzs) else 0 end as share
      from xf group by xf.entity_id, xf.xl_id
  )
  select s.claim_id, s.claim_number, s.policy_id, s.policy_number, s.entity_id, s.entity_name, s.status, s.currency_code,
         s.loss_date, s.paid_total, s.outstanding_indemnity, s.recovery_insurer, s.incurred, s.rate_uzs,
         s.qs_id, s.qs_exclusion, s.xl_id, s.xl_exclusion,
         round(s.paid_total * s.qs_share, 2) as qs_paid,
         round(s.outstanding_indemnity * s.qs_share, 2) as qs_outstanding,
         round(s.recovery_insurer * s.qs_share, 2) as qs_recovery,
         round(s.incurred * s.qs_share, 2) as qs_incurred,
         round(coalesce(s.incurred * (1 - s.qs_share) * xs.share, 0), 2) as xl_incurred,
         s.incurred - round(s.incurred * s.qs_share, 2)
           - round(coalesce(s.incurred * (1 - s.qs_share) * xs.share, 0), 2) as net_incurred
    from s
    left join xs on xs.entity_id = s.entity_id and xs.xl_id = s.xl_id and s.xl_exclusion is null;

-- A treaty with its panel, layers, derived state and its result so far, in UZS.
create view tci.v_reinsurance_treaties with (security_invoker = true) as
  with book as (  -- net premium and net losses of the policies / losses of a period, for XL price and stop loss
    select t.id,
           (select sum((b.base - coalesce(rp.ceded_premium, 0)) * tci.latest_uzs_rate(p.currency_code))
              from tci.policies p
              join tci.v_policy_premium pr on pr.policy_id = p.id
              left join tci.v_reinsurance_premium rp on rp.policy_id = p.id
              cross join lateral (select greatest(coalesce(pr.earned_premium, 0),
                case when p.premium_basis = 'as_declared' then 0 else coalesce(p.minimum_premium, 0) end) as base) b
             where p.status not in ('draft', 'annulled') and p.is_demo = t.is_demo
               and p.inception_date between t.period_from and least(t.period_to, coalesce(t.terminated_on, t.period_to))) as net_premium_uzs,
           (select sum(c.net_incurred * c.rate_uzs) from tci.v_reinsurance_claims c
              join tci.policies p on p.id = c.policy_id
             where p.is_demo = t.is_demo
               and case when t.basis = 'risks_attaching' then p.inception_date else c.loss_date end
                   between t.period_from and least(t.period_to, coalesce(t.terminated_on, t.period_to))) as net_losses_uzs
      from tci.reinsurance_treaties t where t.kind <> 'quota_share'
  )
  select t.*,
         case when t.status = 'active' and current_date > t.period_to then 'expired'
              when t.status = 'active' and current_date < t.period_from then 'upcoming'
              else t.status end as state,
         coalesce((select jsonb_agg(jsonb_build_object('entity_id', x.entity_id, 'name', e.name, 'country_code', e.country_code,
                            'share_pct', x.share_pct, 'is_lead', x.is_lead) order by x.is_lead desc, x.share_pct desc, e.name)
                     from tci.reinsurance_treaty_participants x join tci.legal_entities e on e.id = x.entity_id
                    where x.treaty_id = t.id and x.active), '[]'::jsonb) as participants,
         coalesce((select jsonb_agg(jsonb_build_object('layer_no', l.layer_no, 'retention', l.retention, 'layer_limit', l.layer_limit,
                            'reinstatements', l.reinstatements, 'deposit_premium', l.deposit_premium, 'rate_pct', l.rate_pct)
                            order by l.layer_no)
                     from tci.reinsurance_treaty_layers l where l.treaty_id = t.id and l.active), '[]'::jsonb) as layers,
         round(case t.kind
           when 'quota_share' then (select coalesce(sum(p.ceded_premium * p.rate_uzs), 0) from tci.v_reinsurance_premium p where p.treaty_id = t.id)
           when 'excess_of_loss' then (select coalesce(sum(greatest(l.deposit_premium * tci.latest_uzs_rate(t.currency_code),
                                              l.rate_pct / 100 * coalesce(b.net_premium_uzs, 0))), 0)
                                         from tci.reinsurance_treaty_layers l where l.treaty_id = t.id and l.active)
         end, 2) as ceded_premium_uzs,
         round((select sum(p.commission * p.rate_uzs) from tci.v_reinsurance_premium p where p.treaty_id = t.id), 2) as commission_uzs,
         round(case t.kind
           when 'quota_share' then (select coalesce(sum(c.qs_incurred * c.rate_uzs), 0) from tci.v_reinsurance_claims c where c.qs_id = t.id)
           when 'excess_of_loss' then (select coalesce(sum(c.xl_incurred * c.rate_uzs), 0) from tci.v_reinsurance_claims c where c.xl_id = t.id)
           else least(greatest(coalesce(b.net_losses_uzs, 0) - t.sl_attachment_pct / 100 * coalesce(b.net_premium_uzs, 0), 0),
                      t.sl_limit_pct / 100 * coalesce(b.net_premium_uzs, 0))
         end, 2) as ceded_losses_uzs,
         round(b.net_premium_uzs, 2) as net_premium_uzs, round(b.net_losses_uzs, 2) as net_losses_uzs,
         ((select count(*) from tci.v_reinsurance_premium p where p.treaty_id = t.id and p.rate_uzs is null)
           + (select count(*) from tci.v_reinsurance_claims c where t.id in (c.qs_id, c.xl_id) and c.rate_uzs is null))::int as missing_rates
    from tci.reinsurance_treaties t
    left join book b on b.id = t.id;

create view tci.v_reinsurance_acceptances with (security_invoker = true) as
  select a.*, e.name as entity_name, t.treaty_number, t.name as treaty_name,
         case when a.valid_to < current_date then 'ended' when a.valid_from > current_date then 'upcoming' else 'active' end as state
    from tci.reinsurance_acceptances a
    join tci.legal_entities e on e.id = a.entity_id
    join tci.reinsurance_treaties t on t.id = a.treaty_id;

do $$
declare f regprocedure; v text;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'tci'::regnamespace and (p.proname like 'reinsurance\_%' or p.proname like '%\_reinsurance\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach v in array array['v_reinsurance_buyers', 'v_reinsurance_premium', 'v_reinsurance_claims',
                           'v_reinsurance_treaties', 'v_reinsurance_acceptances'] loop
    execute format('revoke all on tci.%I from public, anon, authenticated', v);
    execute format('grant select on tci.%I to authenticated, service_role', v);
  end loop;
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'tci' and table_name like 'reinsurance%' and grantee in ('anon', 'authenticated')
                and privilege_type <> 'SELECT') then
    raise exception '0109: an API role may write a reinsurance table';
  end if;
  if not exists (select 1 from tci.demo_links where tbl = 'reinsurance_acceptances' and parent = 'reinsurance_treaties') then
    raise exception '0109: the demo guard does not know the reinsurance tables';
  end if;
end $$;
