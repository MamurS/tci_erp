/** The frame of a short write: what is asked, one outcome, one refusal said in
 * words inside the dialog. */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { refusalOr } from '../../lib/optimistic'
import { Button, Callout, Modal } from '.'

export function WriteDialog({
  icon,
  title,
  description,
  submit,
  danger = false,
  ready,
  unsaved,
  write,
  onClose,
  children,
}: {
  icon: ReactNode
  title: string
  description?: string
  submit: string
  danger?: boolean
  ready: boolean
  unsaved: boolean
  write: () => Promise<unknown>
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    setBusy(true)
    try {
      await write()
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="form"
      beside
      tone={danger ? 'danger' : undefined}
      icon={icon}
      title={title}
      description={description}
      unsaved={unsaved}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => void send()}
            loading={busy}
            disabled={!ready}
          >
            {submit}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      {children}
    </Modal>
  )
}
