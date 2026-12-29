import { describe, expect, it } from 'vitest'

import M26 from '../../supabase/migrations/0026_declarations.sql?raw'
import M27 from '../../supabase/migrations/0027_premium.sql?raw'
import M28 from '../../supabase/migrations/0028_overdue_notifications.sql?raw'
import M29 from '../../supabase/migrations/0029_phase4_agenda_portal.sql?raw'
import M54 from '../../supabase/migrations/0054_data_management.sql?raw'
import M55 from '../../supabase/migrations/0055_agenda_redesign.sql?raw'
import M56 from '../../supabase/migrations/0056_premium_payments.sql?raw'
import M58 from '../../supabase/migrations/0058_commercial_offers.sql?raw'
import M13 from '../../supabase/migrations/0013_credit_limit_workflow.sql?raw'
import M60 from '../../supabase/migrations/0060_limit_validation.sql?raw'
import M61 from '../../supabase/migrations/0061_auto_decisions.sql?raw'
import M62 from '../../supabase/migrations/0062_sign_in_notice.sql?raw'
import M63 from '../../supabase/migrations/0063_acting_role.sql?raw'
import M65 from '../../supabase/migrations/0065_admin_technical_only.sql?raw'
import M67 from '../../supabase/migrations/0067_information_gathering.sql?raw'
import M69 from '../../supabase/migrations/0069_credit_analysis.sql?raw'
import M71 from '../../supabase/migrations/0071_authority_levels.sql?raw'
import M73 from '../../supabase/migrations/0073_rating_proposals.sql?raw'
import M74 from '../../supabase/migrations/0074_group_ratings.sql?raw'
import M75 from '../../supabase/migrations/0075_client_limit_request_changes.sql?raw'
import M78 from '../../supabase/migrations/0078_rating_self_approval.sql?raw'
import M79 from '../../supabase/migrations/0079_rating_scorecard.sql?raw'
import M85 from '../../supabase/migrations/0085_sector_country_risk.sql?raw'
import M88 from '../../supabase/migrations/0088_external_ratings.sql?raw'
import M91 from '../../supabase/migrations/0091_sanctions_screening.sql?raw'
import M92 from '../../supabase/migrations/0092_task_transfers.sql?raw'
import M94 from '../../supabase/migrations/0094_policyholder_tiers.sql?raw'
import M96 from '../../supabase/migrations/0096_demo_worlds.sql?raw'
import M102 from '../../supabase/migrations/0102_policy_endorsements.sql?raw'
import M103 from '../../supabase/migrations/0103_policy_renewal.sql?raw'
import M105 from '../../supabase/migrations/0105_limit_decision_deadline.sql?raw'
import M107 from '../../supabase/migrations/0107_identify_buyers.sql?raw'
import M109 from '../../supabase/migrations/0109_reinsurance.sql?raw'
import M113 from '../../supabase/migrations/0113_reinsurance_accounts.sql?raw'
import M117 from '../../supabase/migrations/0117_reserves.sql?raw'
import M120 from '../../supabase/migrations/0120_tariff.sql?raw'
import M122 from '../../supabase/migrations/0122_role_grouping.sql?raw'
import M127 from '../../supabase/migrations/0127_cbu_rates.sql?raw'
import M129 from '../../supabase/migrations/0129_bank_and_accounting.sql?raw'
import M142 from '../../supabase/migrations/0142_collections.sql?raw'
import M146 from '../../supabase/migrations/0146_access_ends_at_once.sql?raw'
import M148 from '../../supabase/migrations/0148_payment_permits.sql?raw'
import M150 from '../../supabase/migrations/0150_idle_logout.sql?raw'
import M151 from '../../supabase/migrations/0151_workflow_tables_guarded.sql?raw'
import M132 from '../../supabase/migrations/0132_early_warning.sql?raw'
import M124 from '../../supabase/migrations/0124_receivables.sql?raw'
import M134 from '../../supabase/migrations/0134_own_initiative_limits.sql?raw'
import M135 from '../../supabase/migrations/0135_buyer_debt.sql?raw'
import M138 from '../../supabase/migrations/0138_payees_and_brokers.sql?raw'
import { OPERATIONS_REFUSALS, refusalKey } from './refusals'

const ALL = [M13, M26, M27, M28, M29, M54, M55, M56, M58, M60, M61, M62, M63, M65, M67, M69, M71, M73, M74, M75, M78, M79, M85, M88, M91, M92, M94, M96, M102, M103, M105, M107, M109, M113, M117, M120, M122, M124, M127, M129, M132, M134, M135, M138, M142, M146, M148, M150, M151].join('\n')

describe('operations refusal mapping — contract with 0026-0029', () => {
  it('maps only refusals the database actually raises', () => {
    for (const { fragment } of OPERATIONS_REFUSALS) {
      // 0063: the four-eyes texts are RETURNED by tci.limit_four_eyes_refusal
      // and raised as '%' — or as 'validator_%' for a named validator.
      const fourEyes = /^(validator_)?(four_eyes_\w+)$/.exec(fragment)
      // 0085 raises its own four-eyes refusals directly (a sector review, an
      // internal country category).
      if (fourEyes && ALL.includes(`raise exception '${fragment}: `)) continue
      if (fourEyes) {
        // 0069 adds four_eyes_own_rating to the same function
        expect(M63 + M69, fragment).toContain(`'${fourEyes[2]}: `)
        if (fourEyes[1]) expect(M63).toContain("raise exception 'validator_%', v_refusal")
        else expect(M63).toContain("raise exception '%', v_refusal using errcode = '42501';")
        continue
      }
      // The fragment is inside a raise literal; it may follow a placeholder
      // ('task % not found or not yours'), and in a function rebuilt from its
      // own text the literal's quote is doubled (0078's open_rating_step).
      const escaped = fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      expect(ALL, `no exception in the migrations says "${fragment}"`).toMatch(
        new RegExp(`raise exception '?'[^']*${escaped}`),
      )
    }
  })

  it('finds the key for a real refusal', () => {
    expect(refusalKey({ message: 'a declaration cannot go from accepted to submitted', code: 'P0001' })).toBe(
      'declarations.errors.invalidTransition',
    )
    expect(refusalKey({ message: 'this notification is already resolved_paid', code: 'P0001' })).toBe(
      'overdues.errors.alreadyResolved',
    )
    expect(refusalKey({ message: 'offer_version_conflict: version 3 was saved since you opened version 2', code: 'P0001' })).toBe(
      'offers.errors.versionConflict',
    )
    // 0060: every refusal of the validation chain is named
    expect(
      refusalKey({ message: 'validator_lacks_authority: the validator\'s authority does not cover this amount in rating band B', code: 'P0001' }),
    ).toBe('limits.validation.errors.lacksAuthority')
    expect(refusalKey({ message: 'validation_comment_required: say why', code: 'P0001' })).toBe(
      'limits.validation.errors.commentRequired',
    )
    expect(refusalKey({ message: 'limit_validation_pending: this request is on validation', code: 'P0001' })).toBe(
      'limits.validation.errors.pending',
    )
    expect(refusalKey({ message: 'manager_is_self: a person cannot be their own manager', code: 'P0001' })).toBe(
      'admin.manager.errors.self',
    )
    // 0069: one's own rating — confirming it, and deciding on it
    expect(
      refusalKey({ message: 'four_eyes_own_rating: you calculated this rating and cannot confirm it', code: '42501' }),
    ).toBe('rating.confirmation.errors.ownRating')
    expect(
      refusalKey({ message: 'four_eyes_own_rating: you rated this buyer and cannot decide its limit', code: '42501' }),
    ).toBe('limits.errors.fourEyesOwnRating')
    expect(
      refusalKey({ message: 'validator_four_eyes_own_rating: you rated this buyer and cannot decide its limit', code: 'P0001' }),
    ).toBe('limits.validation.errors.fourEyes')
    // 0063: four eyes — the caller, and a named validator, each by name
    expect(
      refusalKey({ message: 'four_eyes_own_request: you raised this limit request and cannot decide or change it', code: '42501' }),
    ).toBe('limits.errors.fourEyesOwnRequest')
    expect(
      refusalKey({ message: 'validator_four_eyes_own_request: you raised this limit request and cannot decide or change it', code: 'P0001' }),
    ).toBe('limits.validation.errors.fourEyesOwnRequest')
    expect(
      refusalKey({ message: 'validator_four_eyes_own_credit_decision: you made the credit decision on this request and cannot adjust it commercially', code: 'P0001' }),
    ).toBe('limits.validation.errors.fourEyesOwnCredit')
    expect(refusalKey({ message: 'validator_four_eyes: the validator proposed or validated an earlier step', code: 'P0001' })).toBe(
      'limits.validation.errors.fourEyes',
    )
    expect(refusalKey({ message: 'acting_role_not_held: you do not hold the role admin', code: '42501' })).toBe(
      'roles.errors.notHeld',
    )
  })

  it('falls back by SQLSTATE, and never to the raw text', () => {
    expect(refusalKey({ message: 'permission denied for table declarations', code: '42501' })).toBe(
      'common.notPermitted',
    )
    expect(refusalKey({ message: 'declaration not found', code: 'P0002' })).toBe('common.recordNotFound')
    expect(refusalKey({ message: 'socket hang up' })).toBe('common.somethingWentWrong')
    expect(refusalKey(null)).toBe('common.somethingWentWrong')
  })
})
