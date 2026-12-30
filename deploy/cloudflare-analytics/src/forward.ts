/**
 * Pure helpers for the Worker → container hop. No Workers-only API in here, so
 * the same module is exercised by `node --test` (test/forward.test.ts).
 *
 * Two jobs:
 *
 *  1. The CLIENT IP. services/analytics/app/hardening.py `client_ip()` buckets
 *     its rate limits on `CF-Connecting-IP` when TRUST_PROXY_HEADERS is set,
 *     else on the RIGHT-most `X-Forwarded-For` hop. Cloudflare's edge sets
 *     `CF-Connecting-IP` on the request that reaches the Worker; the Worker
 *     re-states it on the request to the container and OVERWRITES every
 *     client-IP header the caller might have sent, so nobody can mint a fresh
 *     rate-limit bucket by sending one. Values from the client are never
 *     appended to — they are dropped.
 *
 *  2. The CONTAINER ENVIRONMENT. Only the variables the service actually
 *     reads are passed, and an unset/empty one is left out entirely so the
 *     service's own defaults (and "not configured" states) apply.
 */

/** Every header a client could use to claim an address. All are dropped. */
export const CLIENT_IP_HEADERS = [
  'cf-connecting-ip',
  'cf-connecting-ipv6',
  'x-forwarded-for',
  'x-real-ip',
  'true-client-ip',
  'forwarded',
] as const

/**
 * Headers that steer the @cloudflare/containers proxy itself. The Container
 * class reads `cf-container-target-port` from the forwarded request to pick
 * the container port, so a client sending it could reach a port other than
 * the service's. Never let one through from outside.
 */
export const CONTAINER_CONTROL_HEADERS = ['cf-container-target-port'] as const

/**
 * The headers for the request to the container.
 *
 * @param incoming the original request's headers
 * @param clientIp the original request's `CF-Connecting-IP` (set by
 *   Cloudflare's edge, not by the client). Null/empty in `wrangler dev`; then
 *   no IP header is sent and the service falls back to the socket address.
 */
export function forwardHeaders(incoming: Headers, clientIp: string | null): Headers {
  const out = new Headers(incoming)
  for (const name of [...CLIENT_IP_HEADERS, ...CONTAINER_CONTROL_HEADERS]) out.delete(name)
  const ip = (clientIp ?? '').trim()
  if (ip) {
    out.set('cf-connecting-ip', ip)
    // A single hop, so the service's right-most-XFF fallback agrees too.
    out.set('x-forwarded-for', ip)
  }
  return out
}

/**
 * Every environment variable services/analytics reads (app/settings.py,
 * app/supabase_admin.py, app/registry.py, app/mail.py, app/main.py). Locked to the Python
 * source by test/forward.test.ts: a new variable there fails the test until it
 * is listed here.
 */
export const SERVICE_ENV_VARS = [
  // secrets (Worker secrets, never in wrangler.jsonc)
  'SUPABASE_SERVICE_ROLE_KEY',
  'COMPANIES_HOUSE_API_KEY',
  'ORGINFO_API_KEY',
  'DADATA_API_KEY',
  'SMTP_PASSWORD',
  // plain configuration (wrangler.jsonc `vars`)
  'SUPABASE_URL',
  'CORS_ALLOW_ORIGINS',
  'CORS_PREVIEW_REGEX',
  'TRUST_PROXY_HEADERS',
  'LOG_LEVEL',
  'MAX_BODY_BYTES',
  'REQUEST_TIMEOUT_SECONDS',
  'PROVISIONING_PER_IP_PER_HOUR',
  'PROVISIONING_PER_CALLER_PER_HOUR',
  'COMPUTE_PER_IP_PER_HOUR',
  // letters to clients: set in the dashboard with the mailbox (keep_vars)
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USERNAME',
  'MAIL_FROM',
  'MAIL_FROM_NAME',
  'MAIL_REPLY_TO',
  'PORTAL_URL',
] as const

export type ServiceEnvName = (typeof SERVICE_ENV_VARS)[number]

/** The port the Dockerfile's uvicorn listens on (`${PORT:-8000}`). */
export const CONTAINER_PORT = 8000

/**
 * The container's environment, built from the Worker's vars and secrets.
 * Anything not in SERVICE_ENV_VARS (bindings, unrelated vars) is not passed.
 */
export function containerEnvVars(
  env: Partial<Record<ServiceEnvName, unknown>>,
): Record<string, string> {
  const out: Record<string, string> = { PORT: String(CONTAINER_PORT) }
  for (const name of SERVICE_ENV_VARS) {
    const value = env[name]
    if (typeof value === 'string' && value.trim() !== '') out[name] = value.trim()
  }
  return out
}

/**
 * True when the response is the Container class's own proxy failure rather
 * than an answer from the service. The service's errors are always JSON
 * (opaque `{"detail": …, "request_id": …}`); the class answers a failed proxy
 * with a text/plain 500 that names the internal error, which must not reach a
 * browser.
 */
export function isProxyFailure(status: number, contentType: string | null): boolean {
  return status >= 500 && !(contentType ?? '').toLowerCase().includes('application/json')
}

/** The schedules of the letters and of the sanctions lists in wrangler.jsonc;
 * the other crons are the rates. */
export const LETTERS_CRON = '*/5 * * * *'
export const SANCTIONS_CRON = '43 2 * * *'

export type JobPath = '/fx/refresh' | '/mail/run' | '/sanctions/run'

/** A scheduled request to the service, or null while the service key is not
 * set. The host is a placeholder: the request goes to the container binding,
 * never to the network. */
export function scheduledRequest(
  path: JobPath,
  serviceKey: string | undefined,
  method: 'POST' | 'GET' = 'POST',
): Request | null {
  const key = (serviceKey ?? '').trim()
  if (!key) return null
  return new Request(`http://container${path}`, {
    method,
    headers: { authorization: `Bearer ${key}` },
  })
}

/**
 * How many letters wait (tci.client_emails_due, migration 0130), or null while
 * no mailbox is connected. The database is asked directly, so the container is
 * woken only when there is something to send. A current secret key goes into
 * `apikey` alone; the legacy one is a JWT and is sent as both.
 */
export function lettersDueRequest(env: Partial<Record<ServiceEnvName, string>>): Request | null {
  const [url, key] = [env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY].map((v) => (v ?? '').trim())
  if (!url || !key || !env.SMTP_HOST?.trim() || !env.SMTP_PASSWORD?.trim() || !env.MAIL_FROM?.trim()) return null
  const headers = new Headers({ apikey: key, 'content-type': 'application/json', 'content-profile': 'tci', 'accept-profile': 'tci' })
  if (!key.startsWith('sb_secret_')) headers.set('authorization', `Bearer ${key}`)
  return new Request(`${url.replace(/\/+$/, '')}/rest/v1/rpc/client_emails_due`, { method: 'POST', headers, body: '{}' })
}

/** What a run of the sanctions feed answers (services/analytics app/sanctions.py). */
export interface SanctionsRun {
  running: boolean
  lists: Record<string, string>
}

/** A container replaced in mid-run (a deploy, a crash) forgets the run. */
const RUN_RESTARTS = 5

/**
 * Starts the sanctions feed and asks how it goes until it has finished: the
 * work takes minutes, longer than one request may, and the asking keeps the
 * container awake. A run that was lost is started again: the lists already in
 * answer «unchanged» at once. `ask` performs one request; `wait` pauses.
 */
export async function followSanctionsRun(
  ask: (method: 'POST' | 'GET') => Promise<SanctionsRun>,
  wait: () => Promise<void>,
  maxPolls = 80,
): Promise<SanctionsRun> {
  const lost = (s: SanctionsRun) => !s.running && Object.keys(s.lists).length === 0
  let state = await ask('POST')
  let restarts = 0
  for (let i = 0; (state.running || lost(state)) && i < maxPolls; i++) {
    await wait()
    try {
      if (lost(state)) {
        if (restarts === RUN_RESTARTS) break
        restarts++
        state = await ask('POST')
      } else state = await ask('GET')
    } catch (error) {
      // No answer while the container is being replaced: a run to start again.
      if (restarts === RUN_RESTARTS) throw error
      state = { running: false, lists: {} }
    }
  }
  if (state.running) throw new Error('sanctions feed: still running')
  const failed = Object.entries(state.lists).filter(([, outcome]) => outcome === 'failed').map(([list]) => list)
  if (failed.length || Object.keys(state.lists).length === 0) {
    throw new Error(`sanctions feed: ${failed.length ? `failed: ${failed.join(', ')}` : 'the run was lost'}`)
  }
  return state
}
