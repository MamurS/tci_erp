/** Portal account: what this person is written to about, and in which language.
 * Not shown while the insurer sends no letters. A choice is saved at once. */

import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { ChoiceCards, Field, Panel, Segmented, useFlash } from '../../components/ui'
import { useMyEmailSettings, useSaveMyEmailSettings } from './api'
import { EMAIL_LANGUAGES, EMAIL_LEVELS } from './model'
import type { EmailLanguage } from './model'

/** Each language by its own name: the person looks for theirs. */
const NAMES: Record<EmailLanguage, string> = { ru: 'Русский', uz: 'O‘zbekcha', en: 'English' }

export function MyEmailSettings() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const { data } = useMyEmailSettings()
  const save = useSaveMyEmailSettings(session?.user.id)
  const [saved, flashSaved] = useFlash()
  if (!data?.enabled) return null
  const current = save.isPending ? save.variables : { level: data.level, language: data.language }
  const change = (patch: Partial<typeof current>) => save.mutate({ ...current, ...patch }, { onSuccess: flashSaved })
  return (
    <Panel title={t('clientEmails.portal.title')} hint={t('clientEmails.portal.hint')}>
      <div className="flex flex-col gap-4" data-email-settings>
        <ChoiceCards
          label={t('clientEmails.portal.level')}
          columns={1}
          value={current.level}
          onChange={(level) => change({ level })}
          options={EMAIL_LEVELS.map((level) => ({
            key: level,
            title: t(`clientEmails.portal.levels.${level}`),
            description: t(`clientEmails.portal.levelHints.${level}`),
          }))}
        />
        <p className="text-small text-slate-600">{t('clientEmails.portal.always')}</p>
        <Field label={t('clientEmails.portal.language')}>
          <div>
            <Segmented
              ariaLabel={t('clientEmails.portal.language')}
              value={current.language}
              options={EMAIL_LANGUAGES.map((l) => ({ key: l, label: NAMES[l] }))}
              onChange={(language) => change({ language: language as EmailLanguage })}
            />
          </div>
        </Field>
        <p className="min-h-6 text-small" role="status">
          {save.isError ? (
            <span className="text-neg-500">{t('common.saveFailed')}</span>
          ) : (
            saved && <span className="text-pos-500">{t('clientEmails.portal.saved')}</span>
          )}
        </p>
      </div>
    </Panel>
  )
}
