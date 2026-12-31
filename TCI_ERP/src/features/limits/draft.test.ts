import { describe, expect, it } from 'vitest'

import { limitDraft } from './draft'
import type { LimitDraftFacts } from './draft'

const base: LimitDraftFacts = { requested: 80_000, recommended: 100_000, outdated: false, blocked: false, openOverdues: 0, openClaims: 0 }

describe('the drafted limit decision', () => {
  it('approves within the recommended limit, equal included, and cuts above it', () => {
    expect(limitDraft(base)).toEqual({ outcome: 'approved', amount: 80_000, why: 'within' })
    expect(limitDraft({ ...base, requested: 100_000 }).outcome).toBe('approved')
    expect(limitDraft({ ...base, requested: 100_001 })).toEqual({ outcome: 'partial', amount: 100_000, why: 'above' })
  })

  it('proposes the recommended limit when nobody asked', () => {
    expect(limitDraft({ ...base, requested: null })).toEqual({ outcome: 'approved', amount: 100_000, why: 'recommended' })
  })

  it('never proposes cover for a sanctioned party or a buyer in arrears', () => {
    for (const patch of [{ blocked: true }, { openOverdues: 1 }, { openClaims: 1 }, { recommended: 0 }]) {
      expect(limitDraft({ ...base, ...patch })).toMatchObject({ outcome: 'declined', amount: null })
    }
  })

  it('proposes nothing without a recommended limit it can lean on', () => {
    expect(limitDraft({ ...base, recommended: null }).outcome).toBeNull()
    expect(limitDraft({ ...base, outdated: true }).outcome).toBeNull()
  })
})
