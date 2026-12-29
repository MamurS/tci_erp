import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0146_access_ends_at_once.sql?raw'
import type { Task } from '../agenda/types'
import { handOverGroups } from './handOver'
import type { HandOverPerson } from './handOver'

const task = (id: string, target_role: Task['target_role']) => ({ id, target_role }) as Task
const person = (user_id: string, roles: HandOverPerson['roles']): HandOverPerson => ({ user_id, full_name: user_id, email: `${user_id}@t`, roles })

describe('handOverGroups', () => {
  it('one group per department, each with its own people; personal notices last, open to anybody', () => {
    const groups = handOverGroups({
      own: 0,
      staying: 0,
      tasks: [task('1', 'sales'), task('2', null), task('3', 'claims'), task('4', 'sales')],
      people: [person('a', ['sales', 'claims']), person('b', ['sales'])],
    })
    expect(groups.map((g) => [g.role, g.tasks.map((x) => x.id), g.people.map((p) => p.user_id)])).toEqual([
      ['claims', ['3'], ['a']],
      ['sales', ['1', '4'], ['a', 'b']],
      [null, ['2'], ['a', 'b']],
    ])
  })
})

describe('0146', () => {
  it('puts the end of access where every gate looks, and takes at most as many tasks as the dialog sends', () => {
    expect(MIGRATION).toMatch(/function tci\.acting_role\(\)[\s\S]*?where not tci\.access_ended\(\)/)
    expect(MIGRATION).toContain('cardinality(p_tasks) > 200')
  })
})
