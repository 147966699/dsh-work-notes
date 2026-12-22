/** Shared test support: a throwaway DSH_HOME and a Host plugin harness. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

export const PACKAGE_NAME = '@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60'
export const DATA_FOLDER = 'view-314337b8-46ad-4d71-9db9-8263ec213a60'
export const API_PREFIX = '/api/dsh-work-notes'

/** Create and return a fresh temporary DSH_HOME. */
export async function makeTempHome(label = 'work-notes') {
  return mkdtemp(join(tmpdir(), `dsh-${label}-`))
}

/** Remove a test directory, tolerating cleanup of an already-removed path. */
export async function removeTempHome(home) {
  await rm(home, { recursive: true, force: true })
}

/**
 * Apply the real Host plugin to a fake Cordis context, exposing its routes as
 * plain fetch handlers. Sets DSH_HOME for the duration and restores it on close.
 */
export function createHostHarness(home, { applyPlugin = apply } = {}) {
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const routes = new Map()
  const effects = []
  const warnings = []
  const ctx = {
    logger: { warn: (...args) => warnings.push(args.join(' ')) },
    effect(callback, label) {
      const cleanup = callback()
      effects.push({ label, cleanup })
      return cleanup
    },
    connection: {
      fetch: {
        register(route) {
          const key = `${route.methods.join(',')} ${route.path}`
          if (routes.has(key)) throw new Error(`duplicate route ${key}`)
          routes.set(key, route)
          return async () => { routes.delete(key) }
        },
      },
    },
  }
  applyPlugin(ctx)

  /**
   * Invoke one registered route with a real Request and decode its JSON.
   * @param {'GET'|'POST'} method - HTTP method.
   * @param {string} suffix - Route suffix after /api/dsh-work-notes/.
   * @param {{body?: unknown, rawBody?: string}} [options] - JSON or raw request body.
   */
  async function call(method, suffix, options = {}) {
    const key = `${method} ${API_PREFIX}/${suffix}`
    const route = routes.get(key)
    if (route === undefined) throw new Error(`no route registered for ${key}`)
    const init = { method, headers: {} }
    if (options.rawBody !== undefined) {
      init.body = options.rawBody
      init.headers['content-type'] = 'application/json'
    } else if (options.body !== undefined) {
      init.body = JSON.stringify(options.body)
      init.headers['content-type'] = 'application/json'
    }
    const response = await route.fetch(new Request(`http://127.0.0.1${API_PREFIX}/${suffix}`, init))
    return { status: response.status, headers: response.headers, body: await response.json() }
  }

  return {
    ctx,
    routes,
    effects,
    warnings,
    call,
    async dispose() {
      for (const effect of effects.splice(0).reverse()) {
        try { await effect.cleanup?.() } catch { /* disposers are idempotent */ }
      }
    },
    restoreEnv() {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
    },
  }
}
