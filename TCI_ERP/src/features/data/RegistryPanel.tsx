/**
 * «Найти в официальном реестре» — searches the registers the analytics
 * service offers for the country (by name, or by tax number) and offers each record as the starting point of the
 * company form. While the service is not running, the panel says so and the
 * company is entered by hand.
 */

import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Input, Panel, Select, Spinner } from '../../components/ui'
import type { RegistryRecord, RegistrySource } from '../../lib/analytics'
import { formatDate } from '../../lib/format'
import { useRegistrySearch, useRegistrySources } from './api'

/** Asked by tax number; the others by name. */
const BY_NUMBER: readonly RegistrySource[] = ['vies', 'orginfo', 'dadata']

export function RegistryPanel({
  initialQuery,
  country,
  onUse,
}: {
  initialQuery: string
  country: string | null
  onUse: (record: RegistryRecord) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const sources = useRegistrySources()
  // A register is offered for the countries it covers.
  const available = (sources.data ?? []).filter(
    (s) => s.available && (!country || !s.countries || s.countries.includes(country)),
  )
  const [chosen, setSource] = useState<RegistrySource>('gleif')
  const source = available.some((s) => s.source === chosen) ? chosen : 'gleif'
  const byNumber = BY_NUMBER.includes(source)
  const [draft, setDraft] = useState(initialQuery)
  const [query, setQuery] = useState(initialQuery)
  // GLEIF narrows by country; the UK register is the UK.
  const search = useRegistrySearch(source, query, source === 'companies_house' ? null : country)
  const label = t(byNumber ? `data.registry.numbers.${source}` : 'data.registry.query')

  return (
    <Panel
      title={t('data.registry.title')}
      hint={t('data.registry.hint')}
    >
      {sources.isLoading ? (
        <Spinner />
      ) : sources.isError ? (
        <Callout tone="info" title={t('data.registry.unavailable')}>
          {t('data.registry.unavailableHint')}
        </Callout>
      ) : (
        <>
          {available.length > 1 && (
            <Select
              className="mb-2 w-full"
              aria-label={t('data.registry.source')}
              value={source}
              onChange={(e) => {
              const next = e.target.value as RegistrySource
              if (byNumber || BY_NUMBER.includes(next)) {
                const text = BY_NUMBER.includes(next) ? '' : initialQuery
                setDraft(text)
                setQuery(text)
              }
              setSource(next)
              }}
            >
              {available.map((s) => (
                <option key={s.source} value={s.source}>
                  {t(`data.registry.sources.${s.source}`)}
                </option>
              ))}
            </Select>
          )}
          <form
            className="mb-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              setQuery(draft)
            }}
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={label}
              placeholder={label}
            />
            <Button type="submit" variant="secondary" disabled={draft.trim().length < 3}>
              {t('data.registry.search')}
            </Button>
          </form>

          {search.isFetching ? (
            <Spinner />
          ) : search.isError ? (
            <Callout tone="warn" title={t(byNumber ? 'data.registry.failedNumber' : 'data.registry.failed')} />
          ) : search.data && !search.data.length ? (
            <p className="text-small text-slate-500">{t(byNumber ? 'data.registry.noneNumber' : 'data.registry.none')}</p>
          ) : (
            <ul>
              {(search.data ?? []).map((record) => (
                <li
                  key={`${record.source}:${record.source_id}`}
                  className="flex items-start justify-between gap-4 border-b border-slate-100 py-3 text-small first:pt-0 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">{record.name}</p>
                    <p className="mt-0.5 text-slate-500">
                      {[
                        record.country_code,
                        record.source === 'vies' ? `VAT ${record.source_id}` : record.registration_number,
                        record.status,
                        record.founded_date && formatDate(record.founded_date, locale),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {record.address && <p className="mt-0.5 text-slate-500">{record.address}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {record.url && (
                      <a
                        href={record.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-500 hover:text-accent-600"
                        title={t('data.registry.openSource')}
                        aria-label={t('data.registry.openSource')}
                      >
                        <ExternalLink className="size-4" />
                      </a>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => onUse(record)}>
                      {t('data.registry.use')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}
