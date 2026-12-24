/** The build swaps the CSP's Supabase host for the environment's own
 * (vite.config.ts cspHost); that works only while both name the same host. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')

it('the CSP names exactly the host the build replaces', () => {
  const host = /const CSP_HOST = '([^']+)'/.exec(readFileSync(join(ROOT, 'vite.config.ts'), 'utf8'))?.[1]
  expect(host).toBeTruthy()
  const csp = readFileSync(join(ROOT, 'public/_headers'), 'utf8').match(/^\s+Content-Security-Policy:.*$/m)?.[0] ?? ''
  const hosts = [...csp.matchAll(/([a-z0-9]+\.supabase\.co)/g)].map((m) => m[1])
  expect(hosts.length).toBeGreaterThan(0)
  expect(new Set(hosts)).toEqual(new Set([host]))
})

it('the CSP has the one connect-src the build appends the analytics service to', () => {
  const csp = readFileSync(join(ROOT, 'public/_headers'), 'utf8').match(/^\s+Content-Security-Policy:.*$/m)?.[0] ?? ''
  expect(csp.match(/; connect-src [^;]+/g)).toHaveLength(1)
  // Its address comes from the environment, never from the repository.
  expect(csp).not.toContain('workers.dev')
})
