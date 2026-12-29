/** Department roles (tci.user_role, migration 0016). A user may hold
 * SEVERAL roles - tci.user_roles has one row per (user, role). Database
 * enum values stay in English; labels are translated in the UI. */
export const USER_ROLES = [
  'admin',
  'sales',
  'commercial_underwriter',
  'credit_underwriter',
  // 0068: rates buyers and confirms ratings (credit analysis, 0069)
  'credit_analyst',
  'claims',
  'information_manager',
  // 0147: together they allow a payment to a policyholder under sanctions
  'general_director',
  'finance_director',
  'client',
] as const

export type UserRole = (typeof USER_ROLES)[number]

/** Everything except the portal role. Mirrors tci.is_staff(). */
export const STAFF_ROLES: readonly UserRole[] = USER_ROLES.filter((r) => r !== 'client')

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value)
}

/** Mirrors tci.has_role(...): true when the user holds ANY of the roles. */
export function hasRole(roles: readonly UserRole[], ...wanted: readonly UserRole[]): boolean {
  return roles.some((r) => wanted.includes(r))
}

/** Mirrors tci.is_staff(). */
export function isStaff(roles: readonly UserRole[]): boolean {
  return roles.some((r) => r !== 'client')
}

/** A portal client holds no other role — tci.user_roles refuses it
 * (`client_role_exclusive`, migration 0062). True when ticking `role` next to
 * `selected` would break that rule, so the role editor greys it out. */
export function clientRoleBlocked(selected: readonly UserRole[], role: UserRole): boolean {
  if (selected.includes(role)) return false
  if (role === 'client') return selected.some((r) => r !== 'client')
  return selected.includes('client')
}

/** Grade bands of the authority matrix (tci.grade_band). The band NAMES are
 * fixed; which engine grade maps to which family comes from the analytics
 * service (/grade-scale returns each band's `family`). */
export const GRADE_BANDS = ['A', 'B', 'C', 'D', 'unrated'] as const
export type GradeBand = (typeof GRADE_BANDS)[number]

/** Mirrors tci.grade_band_for_assessment: the family of a grade code. */
export function bandForGrade(grade: string | null | undefined): GradeBand {
  const family = (grade ?? '').trim().charAt(0).toUpperCase()
  return family === 'A' || family === 'B' || family === 'C' || family === 'D' ? family : 'unrated'
}

export const AUTHORITY_SCOPES = ['credit', 'commercial'] as const
export type AuthorityScope = (typeof AUTHORITY_SCOPES)[number]
