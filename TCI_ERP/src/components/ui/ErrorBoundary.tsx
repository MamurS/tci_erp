/**
 * One broken panel never blanks the page (audit 2026-12). React unmounts the
 * whole tree on a render error nobody catches; this catches it, says so in
 * the reader's language and offers to try again. `page` wraps a route, the
 * default a panel. A new `resetKey` (another page, another tab) starts clean.
 * A file that did not load is fetched again: showing the screen once more
 * would only repeat the failure.
 */

import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isLoadFailure, refetchAndReload } from '../../lib/pageFiles'
import { Button, Card } from './primitives'

interface Props {
  children: ReactNode
  resetKey?: string
  page?: boolean
  /** Decoration: what fails is simply not there. */
  silent?: boolean
}

export class ErrorBoundary extends Component<Props, { failed: boolean; error: unknown }> {
  state = { failed: false, error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('A screen failed to render', error, info.componentStack)
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.silent) return null
    const { error } = this.state
    const refetch = isLoadFailure(error) ? () => void refetchAndReload(error) : null
    return (
      <Failure
        page={this.props.page}
        onRetry={refetch ?? (() => this.setState({ failed: false }))}
        onReload={refetch ?? (() => window.location.reload())}
      />
    )
  }
}

function Failure({ page, onRetry, onReload }: { page?: boolean; onRetry: () => void; onReload: () => void }) {
  const { t } = useTranslation()
  return (
    <Card role="alert" data-render-error className={page ? 'mx-auto mt-10 max-w-xl p-8' : 'p-5'}>
      <div className="flex items-start gap-3">
        <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-warn-500" />
        <div className="min-w-0">
          <p className="text-body font-semibold text-slate-800">
            {t(page ? 'errors.render.page' : 'errors.render.panel')}
          </p>
          <p className="mt-1 text-small text-slate-600">{t('errors.render.hint')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={onRetry}>{t('errors.render.retry')}</Button>
            {page && (
              <Button size="sm" variant="secondary" onClick={onReload}>
                {t('errors.render.reload')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
