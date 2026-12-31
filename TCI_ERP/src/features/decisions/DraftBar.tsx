/** Says that the form was filled in by the system, and lets the person start
 * from an empty one — or have the draft back. */

import { Wand2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function DraftBar({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div
      role="note"
      data-draft-bar
      className="flex min-w-0 items-start gap-3 rounded-xl bg-accent-50 px-4 py-2 text-small text-slate-700"
    >
      <Wand2 className="mt-0.5 size-4 shrink-0 text-accent-700" aria-hidden />
      <p className="min-w-0 flex-1">{on ? children : t('decisions.draft.cleared')}</p>
      <button type="button" onClick={onToggle} className="min-h-6 shrink-0 font-semibold text-accent-700 hover:underline">
        {t(on ? 'decisions.draft.clear' : 'decisions.draft.restore')}
      </button>
    </div>
  )
}
