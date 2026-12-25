/**
 * The role-workspace switcher at the top of the sidebar. With one workspace
 * it is a label; with several (a person holding several roles, an admin) it
 * opens a list, and choosing one lands on that workspace's first tool.
 */

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronsUpDown } from 'lucide-react'

import { Portal } from '../ui/Overlay'
import { anchoredStyle, useAnchoredPlacement, useDismiss, useLayerZ } from '../ui/overlayHooks'
import { workspaceIcon } from './navIcons'
import type { Workspace, WorkspaceKey } from './workspaces'

interface WorkspaceSwitcherProps {
  workspaces: readonly Workspace[]
  current: WorkspaceKey
  onSwitch: (key: WorkspaceKey) => void
}

export function WorkspaceSwitcher({ workspaces, current, onSwitch }: WorkspaceSwitcherProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const Icon = workspaceIcon(current)
  const several = workspaces.length > 1

  const listRef = useRef<HTMLDivElement>(null)
  const zIndex = useLayerZ('dropdown')
  // Portalled to <body> (Overlay.tsx), as wide as the switcher; above the
  // sidebar whether it is docked or peeking over the page (LayerScope).
  const place = useAnchoredPlacement(ref, open, { align: 'stretch', gap: 4 })
  useDismiss(open, [ref, listRef], () => setOpen(false))

  const label = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent-600 text-white">
        <Icon className="size-[1.125rem]" strokeWidth={1.8} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start text-left leading-tight">
        <span className="text-caption text-slate-600">
          {t('nav.workspace')}
        </span>
        <span className="mt-0.5 line-clamp-2 w-full text-small font-semibold text-slate-800">
          {t(`nav.workspaces.${current}.name`)}
        </span>
      </span>
    </>
  )

  if (!several) {
    return <div className="flex items-center gap-3 rounded-lg bg-white/55 px-2 py-2 ring-1 ring-slate-200">{label}</div>
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-lg bg-white/55 px-2 py-2 ring-1 ring-slate-200 transition-colors hover:bg-white/70"
      >
        {label}
        <ChevronsUpDown className="size-4 shrink-0 text-slate-600" />
      </button>
      {open && place && (
        <Portal layer="dropdown">
          <div
            ref={listRef}
            role="listbox"
            aria-label={t('nav.workspace')}
            data-overlay="listbox"
            style={anchoredStyle(place, zIndex)}
            className="animate-fade-in scrollbar-thin overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-pop"
          >
            {workspaces.map((w) => {
              const ItemIcon = workspaceIcon(w.key)
              const selected = w.key === current
              return (
                <button
                  key={w.key}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setOpen(false)
                    if (!selected) onSwitch(w.key)
                  }}
                  className={`flex w-full items-start gap-3 px-3 py-2 text-left transition-colors hover:bg-slate-100 ${
                    selected ? 'bg-accent-50' : ''
                  }`}
                >
                  <ItemIcon className="mt-0.5 size-4 shrink-0 text-slate-600" strokeWidth={1.8} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-small font-semibold text-slate-800">
                      {t(`nav.workspaces.${w.key}.name`)}
                    </span>
                    <span className="text-caption leading-snug text-slate-600">
                      {t(`nav.workspaces.${w.key}.hint`)}
                    </span>
                  </span>
                  {selected && <Check className="mt-0.5 size-4 shrink-0 text-accent-600" />}
                </button>
              )
            })}
          </div>
        </Portal>
      )}
    </div>
  )
}
