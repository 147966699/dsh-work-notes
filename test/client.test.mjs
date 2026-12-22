/**
 * Client half: module loading, slot registration, locale wiring, store
 * autosave against the real Host routes, and clean disposal.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import {
  API_PREFIX, PACKAGE_NAME, createHostHarness, makeTempHome, removeTempHome,
} from './helpers.mjs'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const NS = 'dshWorkNotes'
const PANEL_ID = '@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60:work-notes'

/** Minimal React surface used by the module's registration code (no components are rendered). */
function createFakeReact() {
  const React = {
    Fragment: Symbol('react.fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children }
    },
    useState() { throw new Error('hooks are not used by these tests') },
    useEffect() {},
    useMemo(factory) { return factory() },
    useRef(value) { return { current: value } },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }
  return React
}

/** Load client.js in a browser-shaped VM context and run its module factory. */
function loadClientModule({ host } = {}) {
  let registration = null
  const sandbox = {
    console,
    URL,
    Request,
    setTimeout,
    clearTimeout,
    document: { baseURI: 'http://127.0.0.1:54478/' },
    window: {
      __ModuleLoader__: { load(descriptor) { registration = descriptor } },
      addEventListener() {},
      removeEventListener() {},
    },
  }
  sandbox.__DSH_TRANSPORT__ = {
    async fetch(url, init = {}) {
      const parsed = new URL(String(url))
      const method = init.method || 'GET'
      const route = [...host.routes.values()].find(candidate =>
        candidate.path === parsed.pathname && candidate.methods.includes(method))
      if (route === undefined) {
        return new Response(JSON.stringify({ ok: false, error: 'bad-request', message: 'no such route' }), {
          status: 404, headers: { 'content-type': 'application/json' },
        })
      }
      const request = new Request(String(url), {
        method,
        headers: init.headers,
        body: init.body,
      })
      return route.fetch(request)
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox, { filename: 'client.js' })
  assert.ok(registration !== null, 'client.js registered with the module loader')
  assert.equal(registration.id, PACKAGE_NAME)

  const requested = []
  const react = createFakeReact()
  const exports = registration.factory(specifier => {
    requested.push(specifier)
    if (specifier === 'react') return react
    throw new Error(`unexpected module request: ${specifier}`)
  })
  return { sandbox, exports, requested, react }
}

/** A fake Client Cordis context that records registrations and supports disposal. */
function createClientContext() {
  const state = {
    language: 'zh',
    localeRegistrations: [],
    slotRegistrations: [],
    injectCalls: [],
    effects: [],
    selectedPanels: [],
    activePanelId: null,
  }

  function translate(ns, key, params) {
    const registration = state.localeRegistrations.find(item => item.ns === ns)
    const dict = registration === undefined
      ? {}
      : (registration.dicts[state.language] || registration.dicts.en || {})
    let template = dict[key]
    if (template === undefined) template = key
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
  }

  const ctx = {
    effect(callback, label) {
      const cleanup = callback()
      state.effects.push({ label, cleanup })
      return cleanup
    },
    locale: {
      register(ns, dicts) {
        state.localeRegistrations.push({ ns, dicts })
        return () => {}
      },
      bind(ns) { return (key, params) => translate(ns, key, params) },
    },
    slots: {
      inject(slotName, callback) {
        state.injectCalls.push(slotName)
        const dispose = callback()
        return () => { if (typeof dispose === 'function') dispose() }
      },
      register(options, component) {
        const entry = { options, component, disposed: false }
        state.slotRegistrations.push(entry)
        return () => { entry.disposed = true }
      },
    },
    layout: {
      selectPanel(panelId) {
        state.selectedPanels.push(panelId)
        state.activePanelId = panelId
      },
      panelInfo: { getSnapshot: () => ({ activePanelId: state.activePanelId }) },
    },
  }
  return { ctx, state }
}

/** Apply the loaded Client plugin and expose everything a test needs. */
function applyClient(host) {
  const loaded = loadClientModule({ host })
  const { ctx, state } = createClientContext()
  loaded.exports.apply(ctx)
  return { ...loaded, ctx, state }
}

/** Wait until a predicate holds, polling briefly (used for the debounce timer). */
async function waitFor(predicate, { timeout = 3000, interval = 20 } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, interval))
  }
  throw new Error('waitFor timed out')
}

test('factory exports the plugin shape and requests only react', () => {
  const loaded = loadClientModule({ host: { routes: new Map() } })
  assert.deepEqual(loaded.requested, ['react'])
  assert.deepEqual(Array.from(loaded.exports.inject), ['slots', 'locale', 'layout'])
  assert.equal(typeof loaded.exports.apply, 'function')
})

test('registration: one sidebar entry, one matching main page, locale dictionaries, no other slots', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const client = applyClient(host)
    const { state } = client

    assert.deepEqual(state.injectCalls, ['sidebar.panellist', 'main'])
    assert.equal(state.slotRegistrations.length, 2)
    assert.equal(state.localeRegistrations.length, 1)
    assert.equal(state.localeRegistrations[0].ns, NS)

    const zh = state.localeRegistrations[0].dicts.zh
    const en = state.localeRegistrations[0].dicts.en
    assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'zh and en carry the same keys')

    const sidebar = state.slotRegistrations.find(entry => entry.options.name === 'sidebar.panellist')
    const main = state.slotRegistrations.find(entry => entry.options.name === 'main')
    assert.ok(sidebar && main)
    assert.equal(sidebar.options.id, PANEL_ID)
    assert.equal(sidebar.options.order, 40)
    assert.equal(typeof sidebar.options.label, 'function')
    assert.equal(sidebar.options.label(), '工作笔记')
    state.language = 'en'
    assert.equal(sidebar.options.label(), 'Work notes')
    state.language = 'zh'

    assert.equal(main.options.key, PANEL_ID, 'sidebar entry id addresses its main page')
    assert.equal(main.options.locale, NS)
    assert.equal(typeof main.component, 'function')
    const injected = main.options.inject()
    assert.equal(typeof injected.t, 'function')
    assert.equal(typeof injected.openConversation, 'function')
    assert.equal(typeof injected.store, 'object')
    for (const method of ['getSnapshot', 'subscribe', 'ensureLoaded', 'edit', 'flush', 'retrySave', 'create', 'remove', 'dispose']) {
      assert.equal(typeof injected.store[method], 'function', `store.${method}`)
    }
    assert.equal(state.slotRegistrations.length, 2, 'nothing else is registered')

    // The sidebar icon is a currentColor glyph and carries the panel id marker.
    const icon = sidebar.component({ size: 16, active: false })
    assert.equal(icon.type, 'svg')
    assert.equal(icon.props['data-dsh-panel-entry'], PANEL_ID)
    assert.equal(icon.props.width, 16)
    assert.equal(icon.props.height, 16)
    assert.equal(icon.props.stroke, 'currentColor')
    assert.equal(icon.props['aria-hidden'], true)
    const activeIcon = sidebar.component({ size: 18, active: true })
    assert.equal(activeIcon.props.width, 18)

    // Returning to the conversation uses the layout service.
    injected.openConversation()
    assert.deepEqual(state.selectedPanels, [null])
    assert.equal(state.activePanelId, null)

    // Cleanup all effects. No panel was selected, so nothing else is touched.
    for (const effect of state.effects.splice(0).reverse()) {
      if (typeof effect.cleanup === 'function') await effect.cleanup()
    }
    assert.equal(sidebar.disposed, true)
    assert.equal(main.disposed, true)
    assert.deepEqual(state.selectedPanels, [null], 'cleanup must not reset an unrelated selection')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('store: empty load, create, debounced autosave, flush, retry after failure, delete, persistence', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const client = applyClient(host)
    const main = client.state.slotRegistrations.find(entry => entry.options.name === 'main')
    const { store, t } = main.options.inject()

    // Empty notebook loads from the Host.
    await store.ensureLoaded()
    assert.equal(store.getSnapshot().status, 'ready')
    assert.deepEqual(Array.from(store.getSnapshot().notes), [])
    assert.equal(store.getSnapshot().saving, false)
    assert.equal(store.getSnapshot().saveError, null)

    // Create two notes with the same defaults the UI sends.
    const first = await store.create({ title: '', body: '' })
    assert.deepEqual(first, store.getSnapshot().notes[0])
    await new Promise(resolve => setTimeout(resolve, 5))
    const second = await store.create({ title: '', body: '' })
    assert.notEqual(first.id, second.id)
    assert.equal(store.getSnapshot().notes.length, 2)

    // Editing is immediate locally and debounced against the Host.
    store.edit(first.id, { title: '第一篇', body: '正文 **加粗**' })
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [first.id])
    assert.equal(store.getSnapshot().notes[0].title, '第一篇')
    await waitFor(() => store.getSnapshot().pendingIds.length === 0)
    assert.equal(store.getSnapshot().saving, false)
    assert.equal(store.getSnapshot().saveError, null)
    let hostNotes = (await host.call('GET', 'list')).body.notes
    assert.equal(hostNotes.find(note => note.id === first.id).title, '第一篇')
    assert.equal(hostNotes.find(note => note.id === first.id).body, '正文 **加粗**')
    assert.equal(hostNotes[0].id, first.id, 'the edited note is now the newest on the Host')

    // Explicit flush after a body-only edit with a code block.
    store.edit(first.id, { body: '```js\nconsole.log("hi")\n```' })
    await store.flush()
    hostNotes = (await host.call('GET', 'list')).body.notes
    assert.equal(hostNotes.find(note => note.id === first.id).body, '```js\nconsole.log("hi")\n```')
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [])

    // Failure path: a transport error is surfaced, edits stay pending, Retry saves them.
    const bridge = client.sandbox.__DSH_TRANSPORT__
    const originalFetch = bridge.fetch
    bridge.fetch = async () => { throw new Error('offline') }
    store.edit(first.id, { title: '故障后重试' })
    await store.flush()
    assert.equal(store.getSnapshot().saveError.code, 'network')
    assert.equal(store.getSnapshot().saving, false)
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [first.id])
    assert.equal(t('error.network'), '无法连接到 DSH 本机服务，请确认 DSH 仍在运行后重试。')
    assert.equal(store.getSnapshot().notes.find(note => note.id === first.id).title, '故障后重试')

    bridge.fetch = originalFetch
    await store.retrySave()
    assert.equal(store.getSnapshot().saveError, null)
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [])
    hostNotes = (await host.call('GET', 'list')).body.notes
    assert.equal(hostNotes.find(note => note.id === first.id).title, '故障后重试')

    // Delete removes the selected note on both sides.
    await store.remove(first.id)
    assert.deepEqual(Array.from(store.getSnapshot().notes, note => note.id), [second.id])
    assert.deepEqual((await host.call('GET', 'list')).body.notes.map(note => note.id), [second.id])

    // A second Client instance over the same Host reads the persisted notebook.
    const secondClient = applyClient(host)
    const secondMain = secondClient.state.slotRegistrations.find(entry => entry.options.name === 'main')
    const secondStore = secondMain.options.inject().store
    await secondStore.ensureLoaded()
    assert.deepEqual(Array.from(secondStore.getSnapshot().notes, note => note.id), [second.id])
    for (const effect of secondClient.state.effects.splice(0).reverse()) {
      if (typeof effect.cleanup === 'function') await effect.cleanup()
    }

    // Dispose the first store: further edits are ignored.
    for (const effect of client.state.effects.splice(0).reverse()) {
      if (typeof effect.cleanup === 'function') await effect.cleanup()
    }
    const before = store.getSnapshot()
    store.edit(second.id, { title: 'after dispose' })
    assert.equal(store.getSnapshot(), before, 'a disposed store ignores edits')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('edits made while a save is in flight are not lost, and delete flushes pending edits', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const client = applyClient(host)
    const main = client.state.slotRegistrations.find(entry => entry.options.name === 'main')
    const { store } = main.options.inject()
    await store.ensureLoaded()
    const note = await store.create()

    // Slow the update route down so the second edit lands while the first
    // request is still in flight.
    const bridge = client.sandbox.__DSH_TRANSPORT__
    const fastFetch = bridge.fetch
    bridge.fetch = async (url, init = {}) => {
      if (new URL(String(url)).pathname.endsWith('/update')) {
        await new Promise(resolve => setTimeout(resolve, 40))
      }
      return fastFetch(url, init)
    }

    store.edit(note.id, { body: 'first version' })
    const firstFlush = store.flush()
    await new Promise(resolve => setTimeout(resolve, 10))
    store.edit(note.id, { body: 'second version' })
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [note.id])
    await firstFlush
    await waitFor(() => {
      const snapshot = store.getSnapshot()
      return snapshot.saving === false && snapshot.pendingIds.length === 0
    })
    let hostNotes = (await host.call('GET', 'list')).body.notes
    assert.equal(hostNotes.find(item => item.id === note.id).body, 'second version', 'the edit made during the save is persisted')
    assert.equal(store.getSnapshot().saveError, null)

    // Delete with an unsaved edit: the store flushes the edit first, then deletes.
    store.edit(note.id, { title: 'about to be deleted' })
    assert.equal(store.getSnapshot().pendingIds.length, 1)
    await store.remove(note.id)
    hostNotes = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(hostNotes, [])
    assert.deepEqual(Array.from(store.getSnapshot().notes), [])
    assert.deepEqual(Array.from(store.getSnapshot().pendingIds), [])
    assert.equal(store.getSnapshot().saveError, null)

    for (const effect of client.state.effects.splice(0).reverse()) {
      if (typeof effect.cleanup === 'function') await effect.cleanup()
    }
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('disposing while this panel is selected returns the layout to the conversation', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const client = applyClient(host)
    client.state.activePanelId = PANEL_ID
    const main = client.state.slotRegistrations.find(entry => entry.options.name === 'main')
    const sidebar = client.state.slotRegistrations.find(entry => entry.options.name === 'sidebar.panellist')

    const effects = client.state.effects.splice(0)
    for (const effect of effects.reverse()) {
      if (typeof effect.cleanup === 'function') await effect.cleanup()
    }
    assert.deepEqual(client.state.selectedPanels, [null], 'own panel is closed on disposal')
    assert.equal(client.state.activePanelId, null)
    assert.equal(main.disposed, true)
    assert.equal(sidebar.disposed, true)
    assert.equal(client.state.localeRegistrations.length, 1, 'only the plugin locale namespace was added')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})
