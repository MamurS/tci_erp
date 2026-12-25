/** One treaty (/reinsurance/:id): its figures, its terms, the reinsurers and
 * the special acceptances, the accounts sent; a draft is edited and activated here. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CircleCheck } from 'lucide-react'

import { useAuth } from '../../auth/AuthContext'
import {
  Badge,
  Button,
  Callout,
  Card,
  COL,
  DescriptionList,
  DetailHeader,
  EmptyState,
  Field,
  Input,
  KeyFigures,
  Modal,
  Panel,
  PanelGrid,
  SectionTitle,
  Spinner,
  Table,
  Truncate,
} from '../../components/ui'
import type { Fact } from '../../components/ui'
import {
  EM_DASH,
  formatAmount,
  formatCompact,
  formatDate,
  formatPercent,
  formatPeriod,
} from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useCountryName } from '../portfolio/useCountryName'
import { AcceptanceModal } from './AcceptanceModal'
import { EndModal } from './EndModal'
import { useAcceptances, useAccounts, useActivateTreaty, useTreaties } from './api'
import { activationGaps, mayWriteReinsurance, treatyCost } from './model'
import type { Acceptance, Treaty } from './model'
import { AccountsTable } from './AccountsView'
import { IssueAccountModal } from './IssueAccountModal'
import { LayerTower, TreatyStateBadge } from './parts'
import { TreatyForm } from './TreatyForm'

export function TreatyPage() {
  const { treatyId } = useParams<{ treatyId: string }>()
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { actingRole } = useAuth()
  const { data, isLoading } = useTreaties()
  const { data: acceptances } = useAcceptances()
  const [open, setOpen] = useState<'edit' | 'activate' | 'end' | 'accept' | null>(null)
  const [ending, setEnding] = useState<Acceptance | null>(null)
  const { data: accounts } = useAccounts()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // ?account=new — an Agenda reminder leads straight to the account.
  const issuing = params.get('account') === 'new'
  const setIssuing = (on: boolean) => setParams(on ? { account: 'new' } : {}, { replace: true })
  if (isLoading) return <Spinner label={t('common.loading')} />
  const treaty = data?.find((r) => r.id === treatyId)
  if (!treaty)
    return (
      <Card className="p-6">
        <EmptyState
          pictogram="search"
          title={t('reinsurance.page.notFound')}
          action={
            <Link to="/reinsurance" className="font-medium text-accent-600 hover:underline">
              {t('reinsurance.page.back')}
            </Link>
          }
        />
      </Card>
    )

  const writer = mayWriteReinsurance(actingRole)
  const draft = treaty.status === 'draft'
  const running = treaty.status === 'active' && treaty.state !== 'expired'
  const gaps = activationGaps(treaty)
  const own = (acceptances ?? []).filter((a) => a.treaty_id === treaty.id)
  const sent = (accounts ?? []).filter((a) => a.treaty_id === treaty.id)
  const uzs = (v: number | null) => (v === null ? EM_DASH : `${formatCompact(v, locale)} UZS`)
  const cost = treatyCost(treaty)

  return (
    <div>
      <DetailHeader
        eyebrow={`${t(`reinsurance.kinds.${treaty.kind}`)} · ${treaty.treaty_number}`}
        title={treaty.name}
        status={<TreatyStateBadge state={treaty.state} />}
        meta={[
          formatPeriod(treaty.period_from, treaty.period_to, locale),
          treaty.currency_code,
          treaty.reference,
        ]}
        actions={
          writer && (draft || running) ? (
            <>
              {draft && (
                <Button onClick={() => setOpen('activate')} disabled={gaps.length > 0}>
                  {t('reinsurance.actions.activate')}
                </Button>
              )}
              {draft && (
                <Button variant="secondary" onClick={() => setOpen('edit')}>
                  {t('reinsurance.actions.edit')}
                </Button>
              )}
              {running && treaty.state === 'active' && treaty.kind !== 'stop_loss' && (
                <Button variant="secondary" onClick={() => setOpen('accept')}>
                  {t('reinsurance.actions.accept')}
                </Button>
              )}
              <Button variant="danger" onClick={() => setOpen('end')}>
                {t(draft ? 'reinsurance.actions.discard' : 'reinsurance.actions.terminate')}
              </Button>
            </>
          ) : undefined
        }
      />

      {draft && gaps.length > 0 && (
        <Callout tone="warn" className="mb-4" title={t('reinsurance.form.beforeActive')}>
          {gaps.map((g) => t(`reinsurance.gaps.${g}`)).join(' · ')}
        </Callout>
      )}
      {treaty.termination_reason && (
        <Callout
          tone={treaty.status === 'terminated' ? 'neg' : 'info'}
          className="mb-4"
          title={t(
            `reinsurance.page.ended.${treaty.status === 'terminated' ? 'terminated' : 'discarded'}`,
            { date: formatDate(treaty.terminated_on, locale) },
          )}
        >
          {treaty.termination_reason}
        </Callout>
      )}
      {treaty.missing_rates > 0 && (
        <Callout
          tone="warn"
          className="mb-4"
          title={t('groups.preflight.missingRates', { count: treaty.missing_rates })}
        />
      )}

      <KeyFigures
        items={[
          {
            label: t('reinsurance.columns.cededPremium'),
            value: uzs(treaty.ceded_premium_uzs),
            meta: draft ? t('reinsurance.page.onceActive') : undefined,
          },
          ...(treaty.kind === 'quota_share'
            ? [{ label: t('reinsurance.page.commission'), value: uzs(treaty.commission_uzs) }]
            : []),
          ...(treaty.kind === 'stop_loss' && !draft && treaty.net_premium_uzs
            ? [
                {
                  label: t('reinsurance.page.netLossRatio'),
                  value: formatPercent(
                    (treaty.net_losses_uzs ?? 0) / treaty.net_premium_uzs,
                    locale,
                  ),
                },
              ]
            : []),
          {
            label: t('reinsurance.columns.cededLosses'),
            value: draft ? EM_DASH : uzs(treaty.ceded_losses_uzs),
          },
          {
            label: t('reinsurance.page.cost'),
            value: uzs(cost),
            meta: t('reinsurance.page.costHint'),
          },
        ]}
      />

      <PanelGrid>
        <Panel title={t('reinsurance.form.terms')}>
          <Terms treaty={treaty} />
        </Panel>
        <Panel
          title={t('reinsurance.form.panel')}
          hint={treaty.participants.length ? undefined : t('reinsurance.gaps.panel')}
        >
          <DescriptionList
            items={treaty.participants.map((p) => ({
              label: (
                <span className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/entities/${p.entity_id}`}
                    className="font-medium text-accent-700 hover:underline"
                  >
                    {p.name}
                  </Link>
                  {p.is_lead && <Badge tone="accent">{t('reinsurance.fields.lead')}</Badge>}
                </span>
              ),
              value: formatPercent(p.share_pct / 100, locale),
            }))}
          />
        </Panel>
      </PanelGrid>

      {treaty.kind !== 'stop_loss' && !draft && (
        <section className="mt-6">
          <h2 className="mb-3 text-title font-semibold text-slate-800">
            {t('reinsurance.acceptance.list')}
          </h2>
          {own.length === 0 ? (
            <Card className="px-5 py-4 text-small text-slate-600">
              {t('reinsurance.acceptance.none')}
            </Card>
          ) : (
            <Table
              columns={[COL.fill, COL.money, COL.period, COL.fill, ...(writer ? [COL.person] : [])]}
            >
              <thead>
                <tr>
                  <th>{t('reinsurance.columns.buyer')}</th>
                  <th className="num">{t('reinsurance.acceptance.amount')}</th>
                  <th>{t('reinsurance.columns.period')}</th>
                  <th>{t('reinsurance.acceptance.reference')}</th>
                  {writer && <th aria-label={t('reinsurance.actions.endAcceptance')} />}
                </tr>
              </thead>
              <tbody>
                {own.map((a) => (
                  <tr key={a.id} className={a.state === 'ended' ? 'text-slate-500' : ''}>
                    <td>
                      <Link
                        to={`/entities/${a.entity_id}`}
                        className="block min-w-0 text-accent-700 hover:underline"
                      >
                        <Truncate text={a.entity_name} className="max-w-none" />
                      </Link>
                    </td>
                    <td className="num">
                      {formatAmount(a.max_liability, locale)} {a.currency_code}
                    </td>
                    <td>{formatPeriod(a.valid_from, a.valid_to, locale)}</td>
                    <td>
                      <Truncate
                        text={[a.reference, a.note].filter(Boolean).join(' · ')}
                        className="max-w-none"
                      />
                    </td>
                    {writer && (
                      <td data-actions>
                        {a.state !== 'ended' && (
                          <Button size="sm" variant="secondary" onClick={() => setEnding(a)}>
                            {t('reinsurance.actions.endAcceptance')}
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
      )}

      {(treaty.status === 'active' || treaty.status === 'terminated') && (
        <section className="mt-6">
          <SectionTitle
            className="mb-3"
            actions={
              writer && (
                <Button variant="secondary" onClick={() => setIssuing(true)}>
                  {t('reinsurance.actions.prepareAccount')}
                </Button>
              )
            }
          >
            {t('reinsurance.accounts.list')}
          </SectionTitle>
          {sent.length === 0 ? (
            <Card className="px-5 py-4 text-small text-slate-600">
              {t('reinsurance.accounts.noneOnTreaty')}
            </Card>
          ) : (
            <AccountsTable id="reinsurance-treaty-accounts" rows={sent} />
          )}
        </section>
      )}

      {issuing && writer && (
        <IssueAccountModal
          treatyId={treaty.id}
          onClose={() => setIssuing(false)}
          onIssued={(id) => void navigate(`/reinsurance/accounts/${id}`)}
        />
      )}
      {open === 'edit' && <TreatyForm treaty={treaty} onClose={() => setOpen(null)} />}
      {open === 'activate' && <ActivateModal treaty={treaty} onClose={() => setOpen(null)} />}
      {open === 'accept' && <AcceptanceModal treatyId={treaty.id} onClose={() => setOpen(null)} />}
      {open === 'end' && (
        <EndModal
          target={{ kind: draft ? 'discard' : 'terminate', treaty }}
          onClose={() => setOpen(null)}
        />
      )}
      {ending && (
        <EndModal
          target={{ kind: 'acceptance', acceptance: ending }}
          onClose={() => setEnding(null)}
        />
      )}
    </div>
  )
}

function Terms({ treaty }: { treaty: Treaty }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const country = useCountryName()
  const pct = (v: number | null) => (v === null ? EM_DASH : formatPercent(v / 100, locale))
  const items: Fact[] =
    treaty.kind === 'quota_share'
      ? [
          { label: t('reinsurance.fields.cession_pct'), value: pct(treaty.cession_pct) },
          {
            label: t('reinsurance.fields.max_buyer_liability'),
            value:
              treaty.max_buyer_liability === null
                ? EM_DASH
                : `${formatAmount(treaty.max_buyer_liability, locale, 0)} ${treaty.currency_code}`,
          },
          { label: t('reinsurance.fields.commission_pct'), value: pct(treaty.commission_pct) },
        ]
      : treaty.kind === 'stop_loss'
        ? [
            {
              label: t('reinsurance.fields.sl_attachment_pct'),
              value: pct(treaty.sl_attachment_pct),
            },
            { label: t('reinsurance.fields.sl_limit_pct'), value: pct(treaty.sl_limit_pct) },
          ]
        : treaty.layers.map((l) => ({
            label: t('reinsurance.layers.name', { number: l.layer_no }),
            value: t('reinsurance.layers.price', {
              rate: formatPercent(l.rate_pct / 100, locale),
              deposit: `${formatAmount(l.deposit_premium, locale, 0)} ${treaty.currency_code}`,
            }),
            hint:
              l.reinstatements === null
                ? t('reinsurance.layers.unlimited')
                : t('reinsurance.layers.restored', { count: l.reinstatements }),
          }))
  return (
    <div className="flex flex-col gap-5">
      {treaty.kind === 'excess_of_loss' && (
        <LayerTower layers={treaty.layers} currency={treaty.currency_code} />
      )}
      <DescriptionList
        items={[
          ...items,
          { label: t('reinsurance.fields.basis'), value: t(`reinsurance.bases.${treaty.basis}`) },
          ...(treaty.kind !== 'stop_loss'
            ? [
                {
                  label: t('reinsurance.fields.excluded_countries'),
                  value: treaty.excluded_countries.map(country).join(', ') || EM_DASH,
                },
                {
                  label: t('reinsurance.fields.max_payment_terms_days'),
                  value:
                    treaty.max_payment_terms_days === null
                      ? EM_DASH
                      : `${treaty.max_payment_terms_days} ${t('policies.terms.daysSuffix')}`,
                },
              ]
            : []),
          ...(treaty.notes ? [{ label: t('reinsurance.fields.notes'), value: treaty.notes }] : []),
        ]}
      />
    </div>
  )
}

function ActivateModal({ treaty, onClose }: { treaty: Treaty; onClose: () => void }) {
  const { t } = useTranslation()
  const activate = useActivateTreaty()
  const [reference, setReference] = useState(treaty.reference ?? '')
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    try {
      await activate.mutateAsync({ id: treaty.id, reference: reference.trim() })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      open
      icon={<CircleCheck />}
      title={t('reinsurance.activate.title')}
      description={treaty.name}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void send()}
            loading={activate.isPending}
            disabled={!reference.trim()}
          >
            {t('reinsurance.actions.activate')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <p className="text-small text-slate-600">{t('reinsurance.activate.hint')}</p>
      <Field label={t('reinsurance.activate.reference')}>
        <Input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          maxLength={200}
          autoFocus
        />
      </Field>
    </Modal>
  )
}
