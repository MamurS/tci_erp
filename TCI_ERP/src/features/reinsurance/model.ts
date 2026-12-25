/**
 * Outward reinsurance (migration 0109): what the company cedes and what it
 * keeps. The figures are the database's; this module names the shapes, says
 * what a draft still lacks before activate_reinsurance_treaty accepts it, and
 * picks the buyers that need a decision.
 */

import { parseAmount } from '../../components/ui/amount'
import { actsAs } from '../../lib/roleGrouping'
import type { Acting } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'

export const TREATY_KINDS = ['quota_share', 'excess_of_loss', 'stop_loss'] as const
export type TreatyKind = (typeof TREATY_KINDS)[number]
export const TREATY_BASES = ['losses_occurring', 'risks_attaching'] as const
export type TreatyBasis = (typeof TREATY_BASES)[number]
/** v_reinsurance_treaties.state: the status, with the period read into it. */
export type TreatyState = 'draft' | 'upcoming' | 'active' | 'expired' | 'terminated' | 'discarded'

export interface Participant {
  entity_id: string
  name: string
  country_code: string | null
  share_pct: number
  is_lead: boolean
}

export interface Layer {
  layer_no: number
  retention: number
  layer_limit: number
  reinstatements: number | null
  deposit_premium: number
  rate_pct: number
}

export interface Treaty {
  id: string
  treaty_number: string
  name: string
  kind: TreatyKind
  basis: TreatyBasis
  status: 'draft' | 'active' | 'terminated' | 'discarded'
  state: TreatyState
  period_from: string
  period_to: string
  currency_code: string
  cession_pct: number | null
  max_buyer_liability: number | null
  commission_pct: number | null
  sl_attachment_pct: number | null
  sl_limit_pct: number | null
  max_payment_terms_days: number | null
  excluded_countries: string[]
  reference: string | null
  notes: string | null
  terminated_on: string | null
  termination_reason: string | null
  participants: Participant[]
  layers: Layer[]
  ceded_premium_uzs: number | null
  commission_uzs: number | null
  ceded_losses_uzs: number | null
  net_premium_uzs: number | null
  net_losses_uzs: number | null
  missing_rates: number
}

export interface BuyerRetention {
  entity_id: string
  entity_name: string
  country_code: string | null
  limits_count: number
  policies_count: number
  gross_uzs: number
  quota_share_uzs: number
  excess_uzs: number
  net_uzs: number
  over_capacity_uzs: number
  excluded_uzs: number
  exclusion: 'country' | 'payment_terms' | null
  unattached_uzs: number
  missing_rates: number
  needs_acceptance: boolean
}

export interface Acceptance {
  id: string
  treaty_id: string
  treaty_number: string
  entity_id: string
  entity_name: string
  max_liability: number
  currency_code: string
  valid_from: string
  valid_to: string
  reference: string
  note: string | null
  state: 'active' | 'upcoming' | 'ended'
}

export interface ClaimShare {
  claim_id: string
  claim_number: string
  policy_number: string
  entity_id: string
  entity_name: string
  status: string
  currency_code: string
  loss_date: string
  incurred: number
  qs_incurred: number
  xl_incurred: number
  net_incurred: number
  rate_uzs: number | null
}

export interface Preflight {
  has_treaties: boolean
  net_before_uzs: number
  gross_uzs: number
  ceded_uzs: number
  net_uzs: number
  over_capacity_uzs: number
  excluded_uzs: number
  exclusion: 'country' | 'payment_terms' | null
  unattached_uzs: number
  missing_rates: number
}

/** The desks of the 0109 read policy; commercial underwriting alone writes. */
export const REINSURANCE_READERS: readonly UserRole[] = [
  'commercial_underwriter',
  'credit_underwriter',
  'claims',
  'admin',
]
export function mayWriteReinsurance(acting: Acting): boolean {
  return actsAs(acting, 'commercial_underwriter')
}

export const REINSURANCE_VIEWS = ['treaties', 'buyers', 'claims', 'accounts'] as const
export type ReinsuranceView = (typeof REINSURANCE_VIEWS)[number]
export function parseReinsuranceView(value: string | null): ReinsuranceView {
  return REINSURANCE_VIEWS.find((v) => v === value) ?? 'treaties'
}

// ---------------------------------------------------------------------------
// The book
// ---------------------------------------------------------------------------

export interface BookTotals {
  gross: number
  ceded: number
  net: number
  /** ceded / gross; null with nothing at risk. */
  cededShare: number | null
  largest: BuyerRetention | null
  attention: number
  missingRates: number
}

export function bookTotals(rows: readonly BuyerRetention[]): BookTotals {
  const sum = (pick: (r: BuyerRetention) => number) => rows.reduce((a, r) => a + pick(r), 0)
  const gross = sum((r) => r.gross_uzs)
  const net = sum((r) => r.net_uzs)
  return {
    gross,
    net,
    ceded: gross - net,
    cededShare: gross > 0 ? (gross - net) / gross : null,
    largest: rows.reduce<BuyerRetention | null>(
      (a, r) => (r.net_uzs > (a?.net_uzs ?? 0) ? r : a),
      null,
    ),
    attention: rows.filter((r) => attentionReason(r) !== null).length,
    missingRates: sum((r) => r.missing_rates),
  }
}

export type AttentionReason = 'overCapacity' | 'excludedCountry' | 'excludedTerms' | 'unattached'

/** Why a buyer's risk stays with the company against the programme's intent.
 * The capacity first: it is the one a special acceptance usually solves. */
export function attentionReason(r: BuyerRetention): AttentionReason | null {
  if (r.over_capacity_uzs > 0) return 'overCapacity'
  if (r.excluded_uzs > 0)
    return r.exclusion === 'payment_terms' ? 'excludedTerms' : 'excludedCountry'
  return r.unattached_uzs > 0 ? 'unattached' : null
}

/** What needs a decision first, then the largest retention. */
export function byAttention(rows: readonly BuyerRetention[]): BuyerRetention[] {
  const rank = (r: BuyerRetention) => (attentionReason(r) === null ? 1 : 0)
  return [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) || b.net_uzs - a.net_uzs || a.entity_name.localeCompare(b.entity_name),
  )
}

const STATE_ORDER: readonly TreatyState[] = [
  'active',
  'upcoming',
  'draft',
  'expired',
  'terminated',
  'discarded',
]
export function sortTreaties(rows: readonly Treaty[]): Treaty[] {
  return [...rows].sort(
    (a, b) =>
      STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) ||
      TREATY_KINDS.indexOf(a.kind) - TREATY_KINDS.indexOf(b.kind) ||
      b.period_from.localeCompare(a.period_from),
  )
}

/** Ceded premium less the commission kept and the losses the reinsurers bear:
 * what the treaty has cost so far (negative — it has paid off). */
export function treatyCost(t: Treaty): number | null {
  if (t.ceded_premium_uzs === null) return null
  return t.ceded_premium_uzs - (t.commission_uzs ?? 0) - (t.ceded_losses_uzs ?? 0)
}

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

export interface LayerDraft {
  retention: string
  layer_limit: string
  reinstatements: string
  deposit_premium: string
  rate_pct: string
}
export interface ParticipantDraft {
  entity_id: string | null
  share_pct: string
  is_lead: boolean
}
export interface TreatyDraft {
  name: string
  kind: TreatyKind
  basis: TreatyBasis
  period_from: string
  period_to: string
  currency_code: string
  cession_pct: string
  max_buyer_liability: string
  commission_pct: string
  sl_attachment_pct: string
  sl_limit_pct: string
  max_payment_terms_days: string
  excluded_countries: string[]
  notes: string
  participants: ParticipantDraft[]
  layers: LayerDraft[]
}

export const EMPTY_LAYER: LayerDraft = {
  retention: '',
  layer_limit: '',
  reinstatements: '',
  deposit_premium: '',
  rate_pct: '',
}

/** A new treaty: next calendar year when this one is mostly over. */
export function emptyTreaty(today: string): TreatyDraft {
  const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 10 ? 1 : 0)
  return {
    name: '',
    kind: 'quota_share',
    basis: 'losses_occurring',
    period_from: `${year}-01-01`,
    period_to: `${year}-12-31`,
    currency_code: 'USD',
    cession_pct: '',
    max_buyer_liability: '',
    commission_pct: '',
    sl_attachment_pct: '',
    sl_limit_pct: '',
    max_payment_terms_days: '',
    excluded_countries: [],
    notes: '',
    participants: [{ entity_id: null, share_pct: '100', is_lead: true }],
    layers: [EMPTY_LAYER],
  }
}

const text = (v: number | null) => (v === null ? '' : String(v))

export function draftOf(t: Treaty): TreatyDraft {
  return {
    name: t.name,
    kind: t.kind,
    basis: t.basis,
    period_from: t.period_from,
    period_to: t.period_to,
    currency_code: t.currency_code,
    cession_pct: text(t.cession_pct),
    max_buyer_liability: text(t.max_buyer_liability),
    commission_pct: text(t.commission_pct),
    sl_attachment_pct: text(t.sl_attachment_pct),
    sl_limit_pct: text(t.sl_limit_pct),
    max_payment_terms_days: text(t.max_payment_terms_days),
    excluded_countries: t.excluded_countries,
    notes: t.notes ?? '',
    participants: t.participants.length
      ? t.participants.map((p) => ({
          entity_id: p.entity_id,
          share_pct: text(p.share_pct),
          is_lead: p.is_lead,
        }))
      : [{ entity_id: null, share_pct: '100', is_lead: true }],
    layers: t.layers.length
      ? t.layers.map((l) => ({
          retention: text(l.retention),
          layer_limit: text(l.layer_limit),
          reinstatements: text(l.reinstatements),
          deposit_premium: text(l.deposit_premium),
          rate_pct: text(l.rate_pct),
        }))
      : [EMPTY_LAYER],
  }
}

/** The arguments of save_reinsurance_treaty: a draft may be incomplete, so
 * what is not filled in yet is left out rather than sent as zero. */
export function savePayload(d: TreatyDraft): {
  terms: Record<string, unknown>
  participants: unknown[]
  layers: unknown[]
} {
  const n = (v: string) => parseAmount(v)
  return {
    terms: {
      name: d.name.trim(),
      kind: d.kind,
      basis: d.kind === 'quota_share' ? 'risks_attaching' : d.basis,
      period_from: d.period_from,
      period_to: d.period_to,
      currency_code: d.currency_code,
      cession_pct: n(d.cession_pct),
      max_buyer_liability: n(d.max_buyer_liability),
      commission_pct: n(d.commission_pct),
      sl_attachment_pct: n(d.sl_attachment_pct),
      sl_limit_pct: n(d.sl_limit_pct),
      max_payment_terms_days: n(d.max_payment_terms_days),
      excluded_countries: d.excluded_countries,
      notes: d.notes,
    },
    participants: d.participants
      .filter((p) => p.entity_id && (n(p.share_pct) ?? 0) > 0)
      .map((p) => ({ entity_id: p.entity_id, share_pct: n(p.share_pct), is_lead: p.is_lead })),
    layers:
      d.kind === 'excess_of_loss'
        ? d.layers
            .filter((l) => (n(l.retention) ?? 0) > 0 && (n(l.layer_limit) ?? 0) > 0)
            .map((l) => ({
              retention: n(l.retention),
              layer_limit: n(l.layer_limit),
              reinstatements: n(l.reinstatements),
              deposit_premium: n(l.deposit_premium),
              rate_pct: n(l.rate_pct),
            }))
        : [],
  }
}

/** Without these save_reinsurance_treaty refuses even a draft. */
export function maySave(d: TreatyDraft): boolean {
  return (
    d.name.trim() !== '' &&
    d.currency_code !== '' &&
    d.period_from !== '' &&
    d.period_to > d.period_from
  )
}

export type Gap = 'terms' | 'layers' | 'layersGap' | 'panel' | 'share' | 'lead'

/** What activate_reinsurance_treaty would refuse, named before it is asked. */
export function activationGaps(
  t: Pick<
    Treaty,
    | 'kind'
    | 'cession_pct'
    | 'max_buyer_liability'
    | 'commission_pct'
    | 'sl_attachment_pct'
    | 'sl_limit_pct'
  > & {
    participants: readonly Pick<Participant, 'share_pct' | 'is_lead'>[]
    layers: readonly Pick<Layer, 'retention' | 'layer_limit'>[]
  },
): Gap[] {
  const gaps: Gap[] = []
  const filled = (...v: (number | null)[]) => v.every((x) => x !== null)
  if (t.kind === 'quota_share' && !filled(t.cession_pct, t.max_buyer_liability, t.commission_pct))
    gaps.push('terms')
  if (t.kind === 'stop_loss' && !filled(t.sl_attachment_pct, t.sl_limit_pct)) gaps.push('terms')
  if (t.kind === 'excess_of_loss') {
    if (!t.layers.length) gaps.push('layers')
    else if (
      t.layers.some(
        (l, i) => i > 0 && l.retention !== t.layers[i - 1].retention + t.layers[i - 1].layer_limit,
      )
    )
      gaps.push('layersGap')
  }
  if (!t.participants.length) gaps.push('panel')
  else {
    if (Math.abs(t.participants.reduce((a, p) => a + p.share_pct, 0) - 100) > 1e-9)
      gaps.push('share')
    if (t.participants.filter((p) => p.is_lead).length !== 1) gaps.push('lead')
  }
  return gaps
}

export function shareTotal(participants: readonly ParticipantDraft[]): number {
  return participants.reduce((a, p) => a + (parseAmount(p.share_pct) ?? 0), 0)
}

// ---------------------------------------------------------------------------
// What the terms mean on one buyer (an aid beside the form)
// ---------------------------------------------------------------------------

export interface TreatyExample {
  /** One buyer's liability the example is worked on, in the treaty currency. */
  liability: number
  ceded: number
  kept: number
}

/** One buyer at twice the treaty's reach, so that both its share and what
 * stays above it are seen. Null while the terms do not say. */
export function treatyExample(d: TreatyDraft): TreatyExample | null {
  if (d.kind === 'quota_share') {
    const cession = parseAmount(d.cession_pct)
    const capacity = parseAmount(d.max_buyer_liability)
    if (!cession || !capacity) return null
    const liability = capacity * 1.5
    const ceded = (capacity * cession) / 100
    return { liability, ceded, kept: liability - ceded }
  }
  if (d.kind === 'excess_of_loss') {
    const layers = d.layers
      .map((l) => ({
        retention: parseAmount(l.retention) ?? 0,
        limit: parseAmount(l.layer_limit) ?? 0,
      }))
      .filter((l) => l.retention > 0 && l.limit > 0)
    if (!layers.length) return null
    const liability = Math.max(...layers.map((l) => l.retention + l.limit))
    const ceded = layers.reduce(
      (a, l) => a + Math.min(l.limit, Math.max(liability - l.retention, 0)),
      0,
    )
    return { liability, ceded, kept: liability - ceded }
  }
  return null
}
