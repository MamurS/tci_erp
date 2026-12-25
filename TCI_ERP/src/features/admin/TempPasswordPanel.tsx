/** The one-time credentials card.
 *
 * Shown after a user is created or their password is reset. This is the
 * ONLY moment the temporary password exists outside the auth system — it is
 * not stored in our tables and cannot be retrieved again, so the card says
 * so plainly and copies each value, or both, rather than inviting a retype.
 * Every value wraps inside its own row, however long it is.
 */

import { useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '../../components/ui'
import type { ProvisionedUser } from '../../lib/provisioning'

export function TempPasswordPanel({
  user,
  onDismiss,
}: {
  user: ProvisionedUser
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState<'email' | 'password' | 'both' | 'failed' | null>(null)

  const copy = async (what: 'email' | 'password' | 'both', text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      // Clipboard access can be denied; the value is on screen either way.
      setCopied('failed')
    }
  }

  const rows = [
    { key: 'email', label: t('provisioning.fields.email'), value: user.email, mono: false },
    { key: 'password', label: t('provisioning.fields.tempPassword'), value: user.temporary_password, mono: true },
  ] as const

  return (
    <section
      aria-label={t('provisioning.credentials')}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      data-testid="credentials"
    >
      <header className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-50 text-success-700">
          <KeyRound className="size-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-body font-semibold text-slate-800">{t('provisioning.credentials')}</h3>
          <p className="text-small text-slate-600">{t('provisioning.shownOnce')}</p>
        </div>
      </header>

      <dl className="flex min-w-0 flex-col divide-y divide-slate-200 rounded-lg bg-slate-50">
        {rows.map((row) => (
          <div key={row.key} className="flex min-w-0 items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <dt className="text-caption text-slate-500">{row.label}</dt>
              <dd
                className={`wrap-anywhere text-slate-800 select-all ${row.mono ? 'font-mono text-lead font-semibold' : 'text-body font-medium'}`}
              >
                {row.value}
              </dd>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="w-8 px-0!"
              aria-label={t('provisioning.copyValue', { label: row.label })}
              title={t('provisioning.copyValue', { label: row.label })}
              onClick={() => void copy(row.key, row.value)}
            >
              {copied === row.key || copied === 'both' ? <Check /> : <Copy />}
            </Button>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void copy('both', `${user.email}\n${user.temporary_password}`)}>
          <Copy />
          {t('provisioning.copyBoth')}
        </Button>
        <Button variant="secondary" onClick={onDismiss}>
          {t('provisioning.done')}
        </Button>
        <span className="text-small" role="status">
          {copied === 'failed' ? (
            <span className="text-danger-700">{t('provisioning.copyFailed')}</span>
          ) : copied ? (
            <span className="text-success-700">{t('provisioning.copied')}</span>
          ) : null}
        </span>
      </div>
    </section>
  )
}
