/** The tasks a person left behind (tci.tasks_left_by, 0146): grouped by the
 * department that works them, because one colleague takes one department's
 * work. The database decides what was left and who may take it. */

import type { UserRole } from '../../lib/roles'
import type { Task } from '../agenda/types'

export interface HandOverPerson {
  user_id: string
  full_name: string | null
  email: string
  roles: UserRole[]
}

export interface LeftBehind {
  /** Open tasks of a person who still works: theirs to hand over. */
  own: number
  /** Steps the rules address; another eligible person answers them. */
  staying: number
  tasks: Task[]
  people: HandOverPerson[]
}

export interface HandOverGroup {
  /** Null: notices for the person alone — any colleague may take them. */
  role: UserRole | null
  tasks: Task[]
  people: HandOverPerson[]
}

export function handOverGroups(left: LeftBehind): HandOverGroup[] {
  const roles = [...new Set(left.tasks.map((task) => task.target_role))].sort((a, b) =>
    a === null ? 1 : b === null ? -1 : a.localeCompare(b),
  )
  return roles.map((role) => ({
    role,
    tasks: left.tasks.filter((task) => task.target_role === role),
    people: left.people.filter((p) => role === null || p.roles.includes(role)),
  }))
}
