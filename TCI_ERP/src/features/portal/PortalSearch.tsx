/**
 * The portal's page search (owner, 2026-10-28). The portal has no top bar
 * search, so each list page carries the same field as the top bar
 * (FilterField) under its header, with the same rules as the
 * staff screens' one search (lib/pageSearch.ts): terms separated by commas
 * narrow the list in order, an exact value selects exactly, and what was
 * typed lives in the URL (`?q=`).
 */

import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { FilterField } from '../../components/layout/FilterField'
import { SavedViewsMenu } from '../../components/layout/SavedViewsMenu'
import { Button, EmptyState } from '../../components/ui'
import { commitRest } from '../../lib/pageSearch'

export function PortalSearch({
  query,
  onChange,
  placeholder,
}: {
  query: string
  onChange: (next: string) => void
  placeholder: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div data-portal-search className="max-w-3xl">
      <FilterField
        query={query}
        onQuery={onChange}
        chips
        inputRef={ref}
        placeholder={placeholder}
        aria-label={placeholder}
        onKeyDown={(e, now) => {
          if (e.key === 'Enter') onChange(commitRest(now))
          else if (e.key === 'Escape' && now) {
            e.stopPropagation()
            onChange('')
          }
        }}
        end={<SavedViewsMenu />}
      />
    </div>
  )
}

/** A list the search emptied: says so, and offers to clear it. */
export function PortalNoMatches({ onClear }: { onClear: () => void }) {
  const { t } = useTranslation()
  return (
    <EmptyState
      pictogram="search"
      title={t('common.noMatches')}
      hint={t('common.noMatchesHint')}
      action={
        <Button variant="secondary" size="sm" onClick={onClear}>
          {t('search.clear')}
        </Button>
      }
    />
  )
}
