import {
  AlarmClock,
  BriefcaseBusiness,
  Building2,
  ChartColumnBig,
  CircleHelp,
  ClipboardList,
  DatabaseZap,
  FileText,
  FileWarning,
  Gauge,
  Handshake,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Umbrella,
  PiggyBank,
  WalletCards,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/** One icon per navigation key — the sidebar, the header and the palette. */
export const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  agenda: ListChecks,
  entities: Building2,
  requests: Inbox,
  ratings: Gauge,
  limits: ShieldCheck,
  sectors: ChartColumnBig,
  sanctions: ShieldAlert,
  policies: FileText,
  declarations: ClipboardList,
  overdues: AlarmClock,
  claims: FileWarning,
  reinsurance: Umbrella,
  premium: WalletCards,
  reserves: PiggyBank,
  data: DatabaseZap,
  admin: Settings,
  help: CircleHelp,
}

export function navIcon(key: string): LucideIcon {
  return NAV_ICONS[key] ?? LayoutDashboard
}

/** One icon per role workspace — the switcher at the top of the sidebar. */
export const WORKSPACE_ICONS: Record<string, LucideIcon> = {
  commercial: BriefcaseBusiness,
  creditDesk: ShieldCheck,
  underwriting: BriefcaseBusiness,
  analysis: Gauge,
  credit: ShieldCheck,
  sales: Handshake,
  claims: FileWarning,
  data: DatabaseZap,
  admin: Settings,
}

export function workspaceIcon(key: string): LucideIcon {
  return WORKSPACE_ICONS[key] ?? LayoutDashboard
}
