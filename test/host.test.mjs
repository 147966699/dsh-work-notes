/** Host half: durable notes file, route contracts, validation and ordering. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, stat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { inject } from '../index.js'
import {
  API_PREFIX, DATA_FOLDER, createHostHarness, makeTempHome, removeTempHome,
} from './helpers.mjs'

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

test('plugin injects only the connection service and registers exactly nine routes', async () => {
  assert.deepEqual(inject, ['connection'])
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    assert.deepEqual([...host.routes.keys()].sort(), [
      `GET ${API_PREFIX}/list`,
      `POST ${API_PREFIX}/attachment-add`,
      `POST ${API_PREFIX}/attachment-get`,
      `POST ${API_PREFIX}/create`,
      `POST ${API_PREFIX}/delete`,
      `POST ${API_PREFIX}/folder-create`,
      `POST ${API_PREFIX}/folder-delete`,
      `POST ${API_PREFIX}/pdf-export`,
      `POST ${API_PREFIX}/update`,
    ])
    for (const route of host.routes.values()) {
      assert.equal(route.requestBody, 'buffered')
      assert.equal(typeof route.fetch, 'function')
    }
    await host.dispose()
    assert.equal(host.routes.size, 0, 'disposal removes every route')
    assert.equal(host.warnings.length, 0)
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('a fresh notebook is empty and the data file is created only on first change', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  const file = join(home, 'data', DATA_FOLDER, 'notes.json')
  try {
    const first = await host.call('GET', 'list')
    assert.equal(first.status, 200)
    assert.deepEqual(first.body, { ok: true, notes: [], folders: [] })
    assert.equal(first.headers.get('cache-control'), 'no-store')
    assert.match(first.headers.get('content-type'), /application\/json/)
    await assert.rejects(stat(file), { code: 'ENOENT' }, 'list must not create the data file')

    const created = await host.call('POST', 'create', { body: { title: '', body: '' } })
    assert.equal(created.status, 200)
    assert.equal(created.body.ok, true)
    const note = created.body.note
    assert.equal(typeof note.id, 'string')
    assert.ok(note.id.length >= 16)
    assert.equal(note.title, '')
    assert.equal(note.body, '')
    assert.equal(typeof note.createdAt, 'number')
    assert.equal(note.updatedAt, note.createdAt)

    const raw = await readFile(file, 'utf8')
    const document = JSON.parse(raw)
    assert.equal(document.version, 1)
    assert.deepEqual(document.notes, [note])
    assert.ok(raw.endsWith('\n'))

    const info = await stat(file)
    assert.equal(info.mode & 0o777, 0o600)
    assert.equal((await stat(join(home, 'data', DATA_FOLDER))).mode & 0o777, 0o700)

    const leftovers = (await readdir(join(home, 'data', DATA_FOLDER))).filter(name => name !== 'notes.json')
    assert.deepEqual(leftovers, [], 'no temporary files are left behind')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('create, update, newest-first listing, persistence and delete', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const a = (await host.call('POST', 'create', { body: { title: 'A', body: 'first' } })).body.note
    await delay(4)
    const b = (await host.call('POST', 'create', { body: { title: 'B', body: 'second' } })).body.note
    await delay(4)
    const c = (await host.call('POST', 'create', { body: { title: 'C', body: 'third' } })).body.note

    let list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [c.id, b.id, a.id], 'created notes list newest first')

    // Editing an older note moves it to the top and returns the stored record.
    const updatedA = await host.call('POST', 'update', {
      body: { id: a.id, title: 'A edited', body: '```js\nconsole.log("a")\n```' },
    })
    assert.equal(updatedA.status, 200)
    assert.equal(updatedA.body.note.id, a.id)
    assert.equal(updatedA.body.note.title, 'A edited')
    assert.equal(updatedA.body.note.body, '```js\nconsole.log("a")\n```')
    assert.equal(updatedA.body.note.createdAt, a.createdAt)
    assert.ok(updatedA.body.note.updatedAt > a.updatedAt)
    list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [a.id, c.id, b.id])

    // A second editing round keeps moving forward in time.
    await delay(4)
    const again = await host.call('POST', 'update', { body: { id: a.id, title: 'A again', body: '' } })
    assert.ok(again.body.note.updatedAt > updatedA.body.note.updatedAt)

    // The notes survive a fresh plugin instance reading the same DSH_HOME.
    const second = createHostHarness(home)
    try {
      const reloaded = (await second.call('GET', 'list')).body.notes
      assert.deepEqual(reloaded.map(note => note.id), [a.id, c.id, b.id])
      assert.equal(reloaded[0].title, 'A again')
      assert.equal(reloaded[0].body, '')
      assert.equal((await second.call('POST', 'update', { body: { id: 'missing', title: 'x', body: 'y' } })).status, 404)
      assert.equal((await second.call('POST', 'delete', { body: { id: 'missing' } })).status, 404)
    } finally {
      await second.dispose()
    }

    const removed = await host.call('POST', 'delete', { body: { id: b.id } })
    assert.deepEqual(removed.body, { ok: true, id: b.id })
    assert.equal((await host.call('POST', 'delete', { body: { id: b.id } })).status, 404)
    list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [a.id, c.id])

    const document = JSON.parse(await readFile(join(home, 'data', DATA_FOLDER, 'notes.json'), 'utf8'))
    assert.deepEqual(document.notes.map(note => note.id), [a.id, c.id])
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('same-millisecond operations still have one deterministic newest-first order', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  const realNow = Date.now
  Date.now = () => 1_700_000_000_000
  try {
    const a = (await host.call('POST', 'create', { body: { title: 'A', body: '' } })).body.note
    const b = (await host.call('POST', 'create', { body: { title: 'B', body: '' } })).body.note
    assert.ok(b.updatedAt > a.updatedAt, 'a newer create gets a strictly newer stamp')
    let list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [b.id, a.id])

    const updatedA = (await host.call('POST', 'update', { body: { id: a.id, title: 'A2', body: '' } })).body.note
    assert.ok(updatedA.updatedAt > b.updatedAt, 'an edit gets a strictly newer stamp')
    list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [a.id, b.id])

    const c = (await host.call('POST', 'create', { body: { title: 'C', body: '' } })).body.note
    assert.ok(c.updatedAt > updatedA.updatedAt)
    list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [c.id, a.id, b.id])
  } finally {
    Date.now = realNow
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('bad requests get stable JSON error envelopes and never touch the data file', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  const file = join(home, 'data', DATA_FOLDER, 'notes.json')
  try {
    const created = (await host.call('POST', 'create', { body: { title: 'keep', body: 'me' } })).body.note
    const before = await readFile(file, 'utf8')

    const cases = [
      ['POST', 'create', { body: { title: 1, body: '' } }, 400, 'bad-request'],
      ['POST', 'create', { body: { title: '', body: null } }, 400, 'bad-request'],
      ['POST', 'create', { rawBody: '{' }, 400, 'bad-request'],
      ['POST', 'create', { rawBody: '[]' }, 400, 'bad-request'],
      ['POST', 'create', { rawBody: '"text"' }, 400, 'bad-request'],
      ['POST', 'update', { body: { id: '', title: 'x', body: 'y' } }, 400, 'bad-request'],
      ['POST', 'update', { body: { id: created.id, title: 'x', body: 5 } }, 400, 'bad-request'],
      ['POST', 'create', { body: { title: '', body: '', pinned: 'yes' } }, 400, 'bad-request'],
      ['POST', 'create', { body: { title: '', body: '', tags: 'x' } }, 400, 'bad-request'],
      ['POST', 'create', { body: { title: '', body: '', tags: ['ok', 2] } }, 400, 'bad-request'],
      ['POST', 'update', { body: { id: created.id, title: 'x', body: 'y', pinned: 1 } }, 400, 'bad-request'],
      ['POST', 'update', { body: { id: created.id, title: 'x', body: 'y', tags: [2] } }, 400, 'bad-request'],
      ['POST', 'folder-delete', { body: { path: '' } }, 400, 'bad-request'],
      ['POST', 'folder-delete', { body: { path: '不存在' } }, 404, 'not-found'],
      ['POST', 'update', { body: { id: 'no-such-id', title: 'x', body: 'y' } }, 404, 'not-found'],
      ['POST', 'delete', { body: {} }, 400, 'bad-request'],
      ['POST', 'delete', { body: { id: 'no-such-id' } }, 404, 'not-found'],
    ]
    for (const [method, suffix, options, status, code] of cases) {
      const response = await host.call(method, suffix, options)
      assert.equal(response.status, status, `${method} ${suffix} ${JSON.stringify(options)}`)
      assert.equal(response.body.ok, false)
      assert.equal(response.body.error, code)
      assert.equal(typeof response.body.message, 'string')
    }

    assert.equal(await readFile(file, 'utf8'), before, 'rejected requests leave the stored notes untouched')
    assert.deepEqual((await host.call('GET', 'list')).body.notes, [created])
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('a corrupt or unexpected data document is reported, never silently discarded', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  const directory = join(home, 'data', DATA_FOLDER)
  const file = join(directory, 'notes.json')
  try {
    // Trigger directory creation with one valid note, then corrupt the file.
    await host.call('POST', 'create', { body: { title: 'valid', body: 'content' } })

    for (const corrupt of ['not json at all', '{"version":1}', '{"version":1,"notes":{}}', '{"version":2,"notes":[]}', '{"version":1,"notes":[{"id":"a"}]}']) {
      await writeFile(file, corrupt, 'utf8')
      const list = await host.call('GET', 'list')
      assert.equal(list.status, 500, corrupt)
      assert.equal(list.body.ok, false)
      assert.equal(list.body.error, 'storage-error')
      assert.equal(await readFile(file, 'utf8'), corrupt, 'a failed read never rewrites the file')

      const create = await host.call('POST', 'create', { body: { title: '', body: '' } })
      assert.equal(create.status, 500)
      assert.equal(await readFile(file, 'utf8'), corrupt, 'a failed write never replaces the file')
    }
    assert.equal(host.warnings.length, 0, 'expected storage errors are not logged as app failures')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('concurrent creates and updates are serialized without lost records', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const created = await Promise.all(Array.from({ length: 12 }, (_, index) =>
      host.call('POST', 'create', { body: { title: `note ${index}`, body: `body ${index}` } })))
    for (const response of created) assert.equal(response.status, 200)
    const ids = created.map(response => response.body.note.id)
    assert.equal(new Set(ids).size, 12, 'every concurrent create minted its own id')

    let list = (await host.call('GET', 'list')).body.notes
    assert.equal(list.length, 12)

    // Concurrent updates to different notes must all survive.
    const updates = await Promise.all(ids.slice(0, 6).map((id, index) =>
      host.call('POST', 'update', { body: { id, title: `updated ${index}`, body: `new body ${index}` } })))
    for (const response of updates) assert.equal(response.status, 200)
    list = (await host.call('GET', 'list')).body.notes
    assert.equal(list.length, 12)
    for (let index = 0; index < 6; index += 1) {
      assert.equal(list.find(note => note.id === ids[index]).title, `updated ${index}`)
    }
    const seen = new Set()
    for (const note of list) {
      assert.ok(!seen.has(note.id))
      seen.add(note.id)
    }
    const leftovers = (await readdir(join(home, 'data', DATA_FOLDER))).filter(name => name !== 'notes.json')
    assert.deepEqual(leftovers, [], 'atomic writes leave no temporary files behind')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('folders: create, assign on create/update, keep on plain update, validate and persist', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const createdFolder = await host.call('POST', 'folder-create', { body: { path: ' 示例目录 / 子目录 ' } })
    assert.equal(createdFolder.status, 200)
    assert.equal(createdFolder.body.folder, '示例目录/子目录')
    assert.deepEqual(createdFolder.body.folders, ['示例目录/子目录'])

    const again = await host.call('POST', 'folder-create', { body: { path: '示例目录/子目录' } })
    assert.deepEqual(again.body.folders, ['示例目录/子目录'], 'creating an existing folder is idempotent')

    const created = await host.call('POST', 'create', {
      body: { title: 'folder note', body: 'content', folder: '示例目录/子目录' },
    })
    assert.equal(created.body.note.folder, '示例目录/子目录')

    let list = (await host.call('GET', 'list')).body
    assert.deepEqual(list.folders, ['示例目录/子目录'])
    assert.equal(list.notes[0].folder, '示例目录/子目录')

    const moved = await host.call('POST', 'update', {
      body: { id: created.body.note.id, title: 'folder note', body: 'content', folder: '示例目录/子目录/inner' },
    })
    assert.equal(moved.body.note.folder, '示例目录/子目录/inner')
    list = (await host.call('GET', 'list')).body
    assert.ok(list.folders.includes('示例目录/子目录/inner'), 'an update can introduce a deeper folder')

    const kept = await host.call('POST', 'update', {
      body: { id: created.body.note.id, title: 'renamed', body: 'content' },
    })
    assert.equal(kept.body.note.folder, '示例目录/子目录/inner', 'a plain update keeps the existing folder')

    for (const [suffix, body] of [
      ['create', { title: '', body: '', folder: 5 }],
      ['update', { id: created.body.note.id, title: '', body: '', folder: null }],
      ['folder-create', { path: '   ' }],
      ['folder-create', { path: 7 }],
    ]) {
      const response = await host.call('POST', suffix, { body })
      assert.equal(response.status, 400, `${suffix} ${JSON.stringify(body)}`)
      assert.equal(response.body.error, 'bad-request')
    }

    const second = createHostHarness(home)
    try {
      const reloaded = (await second.call('GET', 'list')).body
      assert.deepEqual(reloaded.folders, ['示例目录/子目录', '示例目录/子目录/inner'])
      assert.equal(reloaded.notes[0].folder, '示例目录/子目录/inner')
    } finally {
      await second.dispose()
    }
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('pinned notes sort first; pinned and tags round-trip, validate and persist', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const a = (await host.call('POST', 'create', {
      body: { title: 'A', body: 'a', pinned: true, tags: ['示例', ' SQL ', '#示例 ', ''] },
    })).body.note
    assert.equal(a.pinned, true)
    assert.deepEqual(a.tags, ['示例', 'SQL'])
    await delay(4)
    const b = (await host.call('POST', 'create', {
      body: { title: 'B', body: 'b' },
    })).body.note
    assert.equal(b.pinned, false)
    assert.deepEqual(b.tags, [])

    let list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [a.id, b.id], 'a pinned note sorts before newer unpinned notes')

    const tagged = (await host.call('POST', 'update', {
      body: { id: b.id, title: 'B', body: 'b', tags: ['新标签'] },
    })).body.note
    assert.equal(tagged.pinned, false)
    assert.deepEqual(tagged.tags, ['新标签'])

    const pinned = (await host.call('POST', 'update', {
      body: { id: b.id, title: 'B', body: 'b', pinned: true },
    })).body.note
    assert.equal(pinned.pinned, true)
    assert.deepEqual(pinned.tags, ['新标签'], 'a plain update keeps existing tags')

    list = (await host.call('GET', 'list')).body.notes
    assert.deepEqual(list.map(note => note.id), [b.id, a.id])

    const second = createHostHarness(home)
    try {
      const reloaded = (await second.call('GET', 'list')).body.notes
      assert.equal(reloaded.find(note => note.id === a.id).pinned, true)
      assert.deepEqual(reloaded.find(note => note.id === a.id).tags, ['示例', 'SQL'])
      assert.equal(reloaded.find(note => note.id === b.id).pinned, true)
      assert.deepEqual(reloaded.find(note => note.id === b.id).tags, ['新标签'])
    } finally {
      await second.dispose()
    }
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('folder-delete removes a subtree but keeps its notes by moving them to the parent', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    for (const path of ['A', 'A/B', 'A/B/C']) {
      assert.equal((await host.call('POST', 'folder-create', { body: { path } })).status, 200)
    }
    const n1 = (await host.call('POST', 'create', { body: { title: 'n1', body: 'one', folder: 'A' } })).body.note
    const n2 = (await host.call('POST', 'create', { body: { title: 'n2', body: 'two', folder: 'A/B' } })).body.note
    const n3 = (await host.call('POST', 'create', { body: { title: 'n3', body: 'three', folder: 'A/B/C' } })).body.note
    const n4 = (await host.call('POST', 'create', { body: { title: 'n4', body: 'four' } })).body.note
    const before = (await host.call('GET', 'list')).body.notes

    const deleted = await host.call('POST', 'folder-delete', { body: { path: 'A/B' } })
    assert.equal(deleted.status, 200)
    assert.equal(deleted.body.parent, 'A')
    assert.equal(deleted.body.moved, 2)
    assert.deepEqual(deleted.body.folders, ['A'])

    let list = (await host.call('GET', 'list')).body
    assert.deepEqual(list.folders, ['A'])
    assert.equal(list.notes.find(note => note.id === n1.id).folder, 'A')
    assert.equal(list.notes.find(note => note.id === n2.id).folder, 'A')
    assert.equal(list.notes.find(note => note.id === n3.id).folder, 'A')
    assert.equal(list.notes.find(note => note.id === n4.id).folder, '')
    for (const id of [n1.id, n2.id, n3.id, n4.id]) {
      assert.equal(list.notes.find(note => note.id === id).body, before.find(note => note.id === id).body)
      assert.equal(list.notes.find(note => note.id === id).updatedAt, before.find(note => note.id === id).updatedAt)
    }

    const deletedRoot = await host.call('POST', 'folder-delete', { body: { path: 'A' } })
    assert.equal(deletedRoot.status, 200)
    assert.equal(deletedRoot.body.parent, '')
    assert.equal(deletedRoot.body.moved, 3)
    list = (await host.call('GET', 'list')).body
    assert.deepEqual(list.folders, [])
    assert.ok(list.notes.every(note => note.folder === ''))

    assert.equal((await host.call('POST', 'folder-delete', { body: { path: 'A' } })).status, 404)
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('attachments: add and get round-trip through data URLs, with validation', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const added = await host.call('POST', 'attachment-add', {
      body: { noteId: 'note-1', name: '截图 1.png', mime: 'image/png', dataBase64: bytes.toString('base64') },
    })
    assert.equal(added.status, 200)
    assert.equal(added.body.ok, true)
    const meta = added.body.attachment
    assert.equal(meta.name, '截图 1.png')
    assert.equal(meta.mime, 'image/png')
    assert.equal(meta.size, bytes.length)
    assert.match(meta.id, /^[0-9a-f-]{36}$/)

    const got = await host.call('POST', 'attachment-get', { body: { id: meta.id } })
    assert.equal(got.status, 200)
    assert.equal(got.body.attachment.dataUrl, `data:image/png;base64,${bytes.toString('base64')}`)
    assert.equal(got.body.attachment.name, '截图 1.png')

    assert.equal((await host.call('POST', 'attachment-get', { body: { id: '00000000-0000-4000-8000-000000000000' } })).status, 404)
    assert.equal((await host.call('POST', 'attachment-get', { body: { id: '../notes.json' } })).status, 400)
    assert.equal((await host.call('POST', 'attachment-add', { body: { name: 'empty', mime: 'text/plain', dataBase64: '' } })).status, 400)
    assert.equal((await host.call('POST', 'attachment-add', { body: { dataBase64: 'aGVsbG8=' } })).status, 200, 'name and mime are optional')
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})

test('pdf-export rejects an empty or non-string html before trying a browser', async () => {
  const home = await makeTempHome()
  const host = createHostHarness(home)
  try {
    assert.equal((await host.call('POST', 'pdf-export', { body: { html: '' } })).status, 400)
    assert.equal((await host.call('POST', 'pdf-export', { body: { html: 42 } })).status, 400)
    assert.equal((await host.call('POST', 'pdf-export', { body: {} })).status, 400)
  } finally {
    await host.dispose()
    host.restoreEnv()
    await removeTempHome(home)
  }
})
