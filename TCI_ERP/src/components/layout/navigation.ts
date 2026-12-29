import type { UserRole } from '../../lib/roles'

export interface NavItem {
  /** i18n key under "nav." */
  key: string
  path: string
  /** Roles allowed to see this item (ANY match grants access). */
  roles: readonly UserRole[]
}

const STAFF: readonly UserRole[] = [
  'admin',
  'sales',
  'commercial_underwriter',
  'credit_underwriter',
  'credit_analyst',
  'claims',
  'information_manager',
  'general_director',
  'finance_director',
]

/**
 * Sidebar navigation and route guards, by department role (Phase 3b).
 * A user may hold several roles - ANY matching role grants the item.
 *
 * Every staff role also gets the Agenda; the client does not (it is the
 * INTERNAL queue, and tci.refresh_agenda() refuses a non-staff caller).
 *
 *   admin                   everything
 *   credit_underwriter      dashboard, agenda, companies, submissions, limits, limit portfolio,
 *                           sectors (read), declarations, overdues, claims
 *   commercial_underwriter  dashboard, agenda, companies, submissions, limits, policies,
 *                           policy portfolio, declarations, overdues, claims
 *   sales                   dashboard, agenda, companies, submissions, limits, policies,
 *                           declarations, overdues
 *   credit_analyst          dashboard, agenda, companies, limits (the analysis views: ratings,
 *                           monitoring, register, groups — never the decision queue), sectors
 *   information_manager     dashboard, agenda, companies, data management
 *   claims                  dashboard, agenda, companies, overdues, claims
 *   general_director,       dashboard, agenda, companies, payment permits, claims, overdues,
 *   finance_director        policies — all read-only but their answer to a permit
 *   client                  the portal only
 *
 * Policies is a section with three views (?view=): the registry, contracts
 * (draft contracts generated from the wording templates) and the templates
 * themselves; /contracts and /wording redirect there.
 *
 * How these are grouped on screen — the role workspaces — is workspaces.ts;
 * this map alone decides what may be opened.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', path: '/', roles: STAFF },
  // The Agenda is staff-only: tci.refresh_agenda() refuses a client outright.
  { key: 'agenda', path: '/agenda', roles: STAFF },
  { key: 'entities', path: '/entities', roles: STAFF },
  {
    key: 'requests',
    path: '/requests',
    roles: ['admin', 'sales', 'commercial_underwriter', 'credit_underwriter', 'client'],
  },
  // «Кредитные рейтинги» (0122): the credit analyst's tool — ratings, ADTs.
  { key: 'ratings', path: '/ratings', roles: ['admin', 'credit_analyst'] },
  {
    key: 'limits',
    path: '/limits',
    roles: ['admin', 'sales', 'commercial_underwriter', 'credit_underwriter', 'credit_analyst', 'client'],
  },
  // «Сектора» (0085): sector grades and country risk — credit analysts work
  // them, credit underwriting and admin read them.
  { key: 'sectors', path: '/sectors', roles: ['admin', 'credit_analyst', 'credit_underwriter'] },
  // «Санкции» (0091): every staff role checks names and reads the matches;
  // credit analysts review them and keep the flags, analysts and admin
  // import the lists.
  { key: 'sanctions', path: '/sanctions', roles: STAFF },
  {
    key: 'policies',
    path: '/policies',
    roles: ['admin', 'sales', 'commercial_underwriter', 'general_director', 'finance_director', 'client'],
  },
  // «Расчёты по премии» (0124): commercial underwriting bills and settles;
  // sales talks to the policyholder; admin reads.
  { key: 'premium', path: '/premium', roles: ['admin', 'sales', 'commercial_underwriter'] },
  {
    key: 'declarations',
    path: '/declarations',
    // sales too: the declaration-due tasks are addressed to them.
    roles: ['admin', 'sales', 'commercial_underwriter', 'credit_underwriter', 'client'],
  },
  {
    key: 'overdues',
    path: '/overdues',
    roles: ['admin', 'sales', 'commercial_underwriter', 'credit_underwriter', 'claims', 'general_director', 'finance_director'],
  },
  {
    key: 'claims',
    path: '/claims',
    roles: ['admin', 'claims', 'commercial_underwriter', 'credit_underwriter', 'general_director', 'finance_director'],
  },
  // «Разрешения на выплату» (0148): the two directors answer; claims and
  // commercial underwriting ask; admin reads.
  {
    key: 'permits',
    path: '/permits',
    roles: ['admin', 'claims', 'commercial_underwriter', 'general_director', 'finance_director'],
  },
  // «Перестрахование» (0109): commercial underwriting keeps the treaties; the
  // desks whose risk and losses they carry read them.
  {
    key: 'reinsurance',
    path: '/reinsurance',
    roles: ['admin', 'commercial_underwriter', 'credit_underwriter', 'claims'],
  },
  // «Резервы» (0117): commercial underwriting keeps the calculations, the
  // claims desk estimates its claims, credit underwriting and admin read.
  {
    key: 'reserves',
    path: '/reserves',
    roles: ['admin', 'commercial_underwriter', 'credit_underwriter', 'claims'],
  },
  // «Управление данными» (0054): the information manager's desk — requests
  // for companies and statements, data freshness, clients' proposed buyers.
  // Anyone on staff FILES a request (from a search or a company card); only
  // information managers and admins work them.
  { key: 'data', path: '/data', roles: ['admin', 'information_manager'] },
  // «Брошюра TCI» (0058) is no longer a section: the brochure is the fixed,
  // approved offer template (src/features/offers/kp); /brochure redirects to
  // the submissions.
  { key: 'admin', path: '/admin', roles: ['admin'] },
  // The user guide (docs/guide): every staff role, like the Agenda. The
  // portal has its own, client-only face at /portal/help.
  { key: 'help', path: '/help', roles: STAFF },
]

export function navItemsForRoles(roles: readonly UserRole[]): readonly NavItem[] {
  if (!roles.length) return []
  return NAV_ITEMS.filter((item) => item.roles.some((r) => roles.includes(r)))
}

/** Route guard: may these roles open this path? Sub-paths inherit their
 * section's rule (/entities/:id follows /entities). */
export function canAccessPath(roles: readonly UserRole[], pathname: string): boolean {
  if (!roles.length) return false
  const item = matchNavItem(pathname)
  if (!item) return true // not a guarded section (404 etc.)
  return item.roles.some((r) => roles.includes(r))
}

/** The nav item owning a path: longest matching path wins ('/' only exact). */
export function matchNavItem(pathname: string): NavItem | null {
  if (pathname === '/') return NAV_ITEMS.find((i) => i.path === '/') ?? null
  return (
    [...NAV_ITEMS]
      .filter((i) => i.path !== '/')
      .sort((a, b) => b.path.length - a.path.length)
      .find((i) => pathname === i.path || pathname.startsWith(i.path + '/')) ?? null
  )
}
