/** Where a decision leaves things: the decider's authority and the group's
 * limit, as meters (Prompt 30) — the same numbers the database refuses on. */

import { useTranslation } from 'react-i18next'

import { Meter, meterState } from '../../components/ui'
import { formatAmount } from '../../lib/format'
import type { AuthorityPreflight } from './authority'
import { GroupPreflightNotice, preflightState } from '../groups'
import type { GroupPreflight } from '../groups'
/** The decider's authority for the band, against this decision in UZS — the
 * conversion rule of decide_limit_request (authority.ts mirrors it). */
export function AuthorityMeter({ check, currency }: { check: AuthorityPreflight; currency: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const band = t(`limits.bands.${check.band}`)
  return (
    <Meter
      label={t('limits.meters.authority', { band })}
      value={check.amountUzs}
      cap={check.authorityUzs}
      tone={
        check.withinAuthority === null
          ? 'unknown'
          : check.withinAuthority
            ? meterState(check.amountUzs, check.authorityUzs).tone
            : 'over'
      }
      figure={
        check.amountUzs === null || check.authorityUzs === null
          ? undefined
          : t('limits.meters.ofUzs', {
              value: formatAmount(check.amountUzs, locale, 0),
              cap: formatAmount(check.authorityUzs, locale, 0),
            })
      }
      note={
        check.withinAuthority === null
          ? t('limits.preflight.missingRate', { currency })
          : check.withinAuthority
            ? t('limits.meters.withinNote')
            : t('limits.meters.exceedsNote')
      }
    />
  )
}

/** The group's exposure after this decision against its limit (the SAME
 * tci.group_exposure_preflight the decision runs). Without a group limit the
 * words alone say where the group stands. */
export function GroupMeter({ preflight }: { preflight: GroupPreflight | null | undefined }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  if (!preflight || !preflight.has_group_limit || preflight.group_limit_uzs === null) {
    return <GroupPreflightNotice preflight={preflight} />
  }
  const after = Number(preflight.exposure_after_uzs)
  const cap = Number(preflight.group_limit_uzs)
  const state = preflightState(preflight)
  return (
    <Meter
      label={t('limits.meters.group', { members: preflight.group_size })}
      value={after}
      cap={cap}
      base={Number(preflight.exposure_uzs)}
      tone={state.kind === 'over' ? 'over' : state.kind === 'warn' ? 'near' : 'ok'}
      figure={t('limits.meters.ofUzs', {
        value: formatAmount(after, locale, 0),
        cap: formatAmount(cap, locale, 0),
      })}
      note={
        <>
          {state.kind === 'over'
            ? t('limits.meters.groupOverNote')
            : state.kind === 'warn'
              ? t('limits.meters.groupNearNote', {
                  pct: Number(preflight.utilisation_pct ?? 0).toFixed(1),
                })
              : t('limits.meters.groupWithinNote')}
          {preflight.missing_rates > 0 && (
            <> {t('groups.preflight.missingRates', { count: preflight.missing_rates })}</>
          )}
        </>
      }
    />
  )
}

