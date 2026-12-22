/**
 * Host half of the "工作笔记" (Work notes) plugin.
 *
 * The Client page owns all rendering; this half owns the durable notes file
 * and the four owner-only routes the page calls through the DSH connection:
 *
 *   GET  /api/dsh-work-notes/list     -> { ok, notes, folders }
 *   POST /api/dsh-work-notes/create   -> { ok, note }
 *   POST /api/dsh-work-notes/update   -> { ok, note }
 *   POST /api/dsh-work-notes/delete   -> { ok, id }
 *   POST /api/dsh-work-notes/folder-create -> { ok, folder, folders }
 *   POST /api/dsh-work-notes/folder-delete -> { ok, path, parent, folders, moved }
 *   POST /api/dsh-work-notes/attachment-add -> { ok, attachment }
 *   POST /api/dsh-work-notes/attachment-get -> { ok, attachment }
 *   POST /api/dsh-work-notes/pdf-export -> { ok, pdfBase64, byteLength }
 *
 * Notes live in the DSH data category of `$DSH_HOME`
 * (`<home>/data/view-314337b8-46ad-4d71-9db9-8263ec213a60/notes.json`),
 * never in a workspace and never in a session log. The file is read and
 * written through one serialized queue and replaced atomically, so two
 * quick saves cannot interleave and a crash cannot truncate the notes.
 *
 * The plugin inserts one row in `cordis.patch.yml`; this module is that
 * row's root export. Unloading it unregisters the routes through `ctx.effect`.
 */
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Prefix of the four exact fetch routes consumed by the Client page. */
const API_PREFIX = '/api/dsh-work-notes'
/** Unique folder under the DSH `data` category; never shared with another plugin. */
const DATA_FOLDER = 'view-314337b8-46ad-4d71-9db9-8263ec213a60'
/** Version of the JSON document written to disk. */
const DATA_VERSION = 1
/** Subdirectory of the plugin's data folder that holds pasted images/files. */
const ATTACHMENTS_FOLDER = 'attachments'
/** Single-file upload cap; the client checks the same number before uploading. */
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024
const ATTACHMENT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The connection service supplies the authenticated `/api` fence for the routes. */
export const inject = ['connection']

/**
 * Register the notes routes. Every registration is owned by `ctx.effect`, so
 * disabling or unloading the plugin removes exactly these handlers.
 * @param ctx - Host plugin context with the `connection` service.
 */
export function apply(ctx) {
  const store = createNoteStore(notesFilePath())

  registerRoute(ctx, 'list', ['GET'], guarded(ctx, 'list', () => handleList(store)))
  registerRoute(ctx, 'create', ['POST'], guarded(ctx, 'create', request => handleCreate(store, request)))
  registerRoute(ctx, 'update', ['POST'], guarded(ctx, 'update', request => handleUpdate(store, request)))
  registerRoute(ctx, 'delete', ['POST'], guarded(ctx, 'delete', request => handleDelete(store, request)))
  registerRoute(ctx, 'folder-create', ['POST'], guarded(ctx, 'folder-create', request => handleCreateFolder(store, request)))
  registerRoute(ctx, 'folder-delete', ['POST'], guarded(ctx, 'folder-delete', request => handleDeleteFolder(store, request)))
  registerRoute(ctx, 'attachment-add', ['POST'], guarded(ctx, 'attachment-add', request => handleAttachmentAdd(store, request)))
  registerRoute(ctx, 'attachment-get', ['POST'], guarded(ctx, 'attachment-get', request => handleAttachmentGet(store, request)))
  registerRoute(ctx, 'pdf-export', ['POST'], guarded(ctx, 'pdf-export', request => handlePdfExport(store, request)))
}

/** @param ctx - Host context. @param suffix - Route suffix. @param methods - HTTP methods. @param handler - Fetch handler. */
function registerRoute(ctx, suffix, methods, handler) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: `${API_PREFIX}/${suffix}`,
    methods,
    requestBody: 'buffered',
    fetch: handler,
  }), `dsh-work-notes: ${suffix} route`)
}

// ---------------------------------------------------------------------------
// Request handling
// ---------------------------------------------------------------------------

/**
 * Turn thrown errors into the JSON envelope the Client understands. Unexpected
 * failures are logged with their details and answered with a stable code.
 * @param ctx - Host context used for logging.
 * @param label - Operation name for the log line.
 * @param handler - Actual operation.
 * @returns A fetch handler that never rejects.
 */
function guarded(ctx, label, handler) {
  return async request => {
    try {
      return await handler(request)
    } catch (error) {
      if (error instanceof RequestError) {
        return failure(error.status, error.code, error.message)
      }
      const detail = error instanceof Error ? (error.stack ?? error.message) : String(error)
      ctx.logger?.warn?.(`dsh-work-notes: ${label} failed: ${detail}`)
      return failure(500, 'storage-error', 'The local notes data could not be read or written.')
    }
  }
}

/** @param store - Notes store. @returns The list response. */
async function handleList(store) {
  const { notes, folders } = await store.list()
  return json(200, { ok: true, notes, folders })
}

/** @param store - Notes store. @param request - Incoming request. @returns The created note. */
async function handleCreate(store, request) {
  const body = await readJsonObject(request)
  const title = body.title === undefined ? '' : body.title
  const noteBody = body.body === undefined ? '' : body.body
  const folder = body.folder === undefined ? '' : body.folder
  const pinned = body.pinned === undefined ? false : body.pinned
  const tags = body.tags === undefined ? [] : body.tags
  if (typeof title !== 'string' || typeof noteBody !== 'string' || typeof folder !== 'string'
    || typeof pinned !== 'boolean' || !Array.isArray(tags) || tags.some(tag => typeof tag !== 'string')) {
    throw new RequestError(400, 'bad-request', 'title/body/folder must be strings, pinned a boolean, tags a string array.')
  }
  const note = await store.create(title, noteBody, folder, pinned, tags)
  return json(200, { ok: true, note })
}

/** @param store - Notes store. @param request - Incoming request. @returns The updated note. */
async function handleUpdate(store, request) {
  const body = await readJsonObject(request)
  const id = requireId(body.id)
  if (typeof body.title !== 'string' || typeof body.body !== 'string') {
    throw new RequestError(400, 'bad-request', 'title and body must be strings.')
  }
  if (body.folder !== undefined && typeof body.folder !== 'string') {
    throw new RequestError(400, 'bad-request', 'folder must be a string.')
  }
  if (body.pinned !== undefined && typeof body.pinned !== 'boolean') {
    throw new RequestError(400, 'bad-request', 'pinned must be a boolean.')
  }
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some(tag => typeof tag !== 'string'))) {
    throw new RequestError(400, 'bad-request', 'tags must be an array of strings.')
  }
  const note = await store.update(id, body.title, body.body, body.folder, body.pinned, body.tags)
  if (note === undefined) {
    throw new RequestError(404, 'not-found', 'The note was not found.')
  }
  return json(200, { ok: true, note })
}

/** @param store - Notes store. @param request - Incoming request. @returns The removed id. */
async function handleDelete(store, request) {
  const body = await readJsonObject(request)
  const id = requireId(body.id)
  const removed = await store.remove(id)
  if (!removed) {
    throw new RequestError(404, 'not-found', 'The note was not found.')
  }
  return json(200, { ok: true, id })
}

/** @param {object} store - Notes store. @param {Request} request - Incoming request. @returns The created folder and the full list. */
async function handleCreateFolder(store, request) {
  const body = await readJsonObject(request)
  if (typeof body.path !== 'string') {
    throw new RequestError(400, 'bad-request', 'path must be a string.')
  }
  const folder = normalizeFolder(body.path)
  if (folder === '') {
    throw new RequestError(400, 'bad-request', 'The folder name must not be empty.')
  }
  const folders = await store.addFolder(folder)
  return json(200, { ok: true, folder, folders })
}

/**
 * Delete a folder and its descendants. Notes are not deleted: they move to the
 * deleted folder's parent ('' for the root). The response carries the new
 * folder list, the destination parent and how many notes moved.
 */
async function handleDeleteFolder(store, request) {
  const body = await readJsonObject(request)
  if (typeof body.path !== 'string') {
    throw new RequestError(400, 'bad-request', 'path must be a string.')
  }
  const path = normalizeFolder(body.path)
  if (path === '') {
    throw new RequestError(400, 'bad-request', 'The folder name must not be empty.')
  }
  const result = await store.removeFolder(path)
  if (result === undefined) {
    throw new RequestError(404, 'not-found', 'The folder was not found.')
  }
  return json(200, { ok: true, path, parent: result.parent, folders: result.folders, moved: result.moved })
}

/**
 * Store an uploaded image/file beside the notes file. The bytes live under
 * <data>/attachments/<uuid> with a small JSON sidecar carrying the original
 * name, MIME type, size and owning note id. The request is JSON with base64
 * data so the existing buffered fetch route handles it.
 */
async function handleAttachmentAdd(_store, request) {
  const body = await readJsonObject(request)
  if (typeof body.dataBase64 !== 'string' || body.dataBase64 === '') {
    throw new RequestError(400, 'bad-request', 'dataBase64 must be a non-empty string.')
  }
  const name = (typeof body.name === 'string' ? body.name.trim().slice(0, 200) : '') || 'attachment'
  const mime = typeof body.mime === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(body.mime)
    ? body.mime
    : 'application/octet-stream'
  const noteId = typeof body.noteId === 'string' ? body.noteId.slice(0, 120) : ''
  let bytes
  try {
    bytes = Buffer.from(body.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64')
  } catch {
    throw new RequestError(400, 'bad-request', 'dataBase64 is not valid base64.')
  }
  if (bytes.length === 0) {
    throw new RequestError(400, 'bad-request', 'The attachment is empty.')
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new RequestError(413, 'too-large', 'The attachment is larger than 8 MB.')
  }
  const id = randomUUID()
  const directory = attachmentsDirectory()
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const meta = { id, name, mime, size: bytes.length, noteId, createdAt: Date.now() }
  try {
    await writeFile(join(directory, `${id}.json`), JSON.stringify(meta), { encoding: 'utf8', mode: 0o600 })
    await writeFile(join(directory, id), bytes, { mode: 0o600 })
  } catch {
    throw new RequestError(500, 'storage-error', 'The attachment could not be written.')
  }
  return json(200, { ok: true, attachment: meta })
}

/** Return one attachment's metadata plus a data URL for the client. */
async function handleAttachmentGet(_store, request) {
  const body = await readJsonObject(request)
  const id = typeof body.id === 'string' ? body.id : ''
  if (!ATTACHMENT_ID_RE.test(id)) {
    throw new RequestError(400, 'bad-request', 'id must be an attachment id.')
  }
  const directory = attachmentsDirectory()
  let meta
  let bytes
  try {
    meta = JSON.parse(await readFile(join(directory, `${id}.json`), 'utf8'))
    bytes = await readFile(join(directory, id))
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
      throw new RequestError(404, 'not-found', 'The attachment was not found.')
    }
    throw new RequestError(500, 'storage-error', 'The attachment could not be read.')
  }
  const dataUrl = `data:${meta.mime || 'application/octet-stream'};base64,${bytes.toString('base64')}`
  return json(200, { ok: true, attachment: { ...meta, dataUrl } })
}

/** Locate a local Chromium-family browser for headless PDF rendering. */
function pdfBrowserExecutable() {
  const candidates = []
  for (const name of ['DSH_WORK_NOTES_CHROME', 'CHROME_PATH']) {
    const configured = process.env[name]
    if (typeof configured === 'string' && configured !== '') candidates.push(configured)
  }
  if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    )
  } else if (process.platform === 'win32') {
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
    for (const root of roots) {
      candidates.push(join(root, 'Google/Chrome/Application/chrome.exe'))
      candidates.push(join(root, 'Microsoft/Edge/Application/msedge.exe'))
      candidates.push(join(root, 'Chromium/Application/chrome.exe'))
    }
  } else {
    candidates.push(
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    )
  }
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return candidate
    } catch {
      // Ignore an unreadable candidate and try the next path.
    }
  }
  return null
}

/**
 * Render the standalone note HTML to a PDF file with local Chrome in headless
 * mode and return it as base64. The browser runs with a throwaway profile, so
 * it neither needs the user's Chrome window nor opens a print dialog.
 */
async function handlePdfExport(_store, request) {
  const body = await readJsonObject(request)
  if (typeof body.html !== 'string' || body.html === '') {
    throw new RequestError(400, 'bad-request', 'html must be a non-empty string.')
  }
  if (body.html.length > 60 * 1024 * 1024) {
    throw new RequestError(413, 'too-large', 'The note is too large to render as a PDF.')
  }
  const browser = pdfBrowserExecutable()
  if (browser === null) {
    throw new RequestError(503, 'pdf-unavailable', 'No local Chrome or Chromium was found for direct PDF export.')
  }
  const workDirectory = await mkdtemp(join(tmpdir(), 'dsh-work-notes-pdf-'))
  try {
    const htmlPath = join(workDirectory, 'note.html')
    const pdfPath = join(workDirectory, 'note.pdf')
    await writeFile(htmlPath, body.html, { encoding: 'utf8', mode: 0o600 })
    await execFileAsync(browser, [
      '--headless=new',
      '--disable-gpu',
      '--disable-crash-reporter',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-pdf-header-footer',
      `--user-data-dir=${join(workDirectory, 'chrome-profile')}`,
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ], { timeout: 45000, maxBuffer: 4 * 1024 * 1024 })
    const pdf = await readFile(pdfPath)
    if (pdf.length === 0 || pdf.subarray(0, 5).toString() !== '%PDF-') {
      throw new RequestError(500, 'storage-error', 'Chrome did not produce a valid PDF.')
    }
    return json(200, { ok: true, pdfBase64: pdf.toString('base64'), byteLength: pdf.length })
  } catch (error) {
    if (error instanceof RequestError) throw error
    const code = error !== null && typeof error === 'object' && typeof error.code === 'string' ? error.code : ''
    if (code === 'ENOENT') {
      throw new RequestError(503, 'pdf-unavailable', 'Chrome could not be started for PDF export.')
    }
    throw new RequestError(500, 'storage-error', 'The PDF could not be generated.')
  } finally {
    await rm(workDirectory, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Folders are display paths like "项目A" or "项目A/子目录". Trim each
 * segment and discard empty ones; the root is the empty string.
 * @param {unknown} value - Raw folder value.
 * @returns {string} Normalized folder path.
 */
function normalizeFolder(value) {
  if (typeof value !== 'string') return ''
  return value.split('/').map(part => part.trim()).filter(Boolean).join('/')
}

/** Absolute folder that holds uploaded images/files. */
function attachmentsDirectory() {
  return join(dirname(notesFilePath()), ATTACHMENTS_FOLDER)
}

/**
 * Normalize a list of tags: trim, drop empties, trim a leading '#', and dedupe
 * while keeping the user's order. Invalid values are rejected in the handlers.
 * @param {unknown} value - Raw tags value.
 * @returns {string[]} Normalized tags.
 */
function normalizeTags(value) {
  if (!Array.isArray(value)) return []
  const tags = []
  const seen = new Set()
  for (const raw of value) {
    if (typeof raw !== 'string') continue
    const tag = raw.trim().replace(/^#+/, '').trim()
    if (tag === '') continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

/** @param value - Raw id field. @returns The non-empty id or throws a 400. */
function requireId(value) {
  if (typeof value !== 'string' || value === '') {
    throw new RequestError(400, 'bad-request', 'id must be a non-empty string.')
  }
  return value
}

/** @param request - Incoming request. @returns The parsed JSON object or throws a 400. */
async function readJsonObject(request) {
  let value
  try {
    value = await request.json()
  } catch {
    throw new RequestError(400, 'bad-request', 'The request body is not valid JSON.')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'bad-request', 'The request body must be a JSON object.')
  }
  return value
}

/** @param status - HTTP status. @param payload - JSON body. @returns A no-store JSON response. */
function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/** @param status - HTTP status. @param code - Stable error code. @param message - Human-readable detail. @returns A failure response. */
function failure(status, code, message) {
  return json(status, { ok: false, error: code, message })
}

/** A controlled failure with an HTTP status and a stable code. */
class RequestError extends Error {
  /**
   * @param status - HTTP status.
   * @param code - Stable code the Client maps to localized copy.
   * @param message - Detail kept in the Host log and response.
   */
  constructor(status, code, message) {
    super(message)
    this.name = 'RequestError'
    this.status = status
    this.code = code
  }
}

// ---------------------------------------------------------------------------
// Durable notes store
// ---------------------------------------------------------------------------

/**
 * Create the serialized notes store over one JSON file.
 * @param file - Absolute path of the notes document.
 */
function createNoteStore(file) {
  // Every operation runs on this single tail promise, so read-modify-write
  // sequences never interleave and callers observe operations in call order.
  let tail = Promise.resolve()

  /**
   * @template T
   * @param operation - Work to run exclusively against the notes file.
   * @returns The operation's result.
   */
  function enqueue(operation) {
    const run = tail.then(operation, operation)
    tail = run.then(() => undefined, () => undefined)
    return run
  }

  /** @returns The validated on-disk document. Missing file means an empty notebook. */
  async function read() {
    let raw
    try {
      raw = await readFile(file, 'utf8')
    } catch (error) {
      if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
        return { version: DATA_VERSION, notes: [], folders: [] }
      }
      throw new RequestError(500, 'storage-error', 'The local notes data could not be read.')
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new RequestError(500, 'storage-error', 'The local notes data is not valid JSON.')
    }
    return normalizeDocument(parsed)
  }

  /** @param document - Validated notes document. */
  async function write(document) {
    const directory = dirname(file)
    const temporary = join(directory, `.notes-${process.pid}-${randomUUID()}.tmp`)
    const payload = `${JSON.stringify({ version: DATA_VERSION, notes: document.notes, folders: document.folders }, null, 2)}\n`
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 })
      await writeFile(temporary, payload, { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, file)
    } catch {
      try {
        await unlink(temporary)
      } catch {
        // The temporary file may never have been created.
      }
      throw new RequestError(500, 'storage-error', 'The local notes data could not be saved.')
    }
  }

  return {
    /** @returns All notes (newest update first) and the folder list. */
    list() {
      return enqueue(async () => {
        const document = await read()
        return { notes: sortNotes(document.notes), folders: document.folders.slice() }
      })
    },

    /**
     * @param title - Note title (may be empty).
     * @param body - Markdown body (may be empty).
     * @param folder - Folder path ('' for the root).
     * @param pinned - Whether the note is pinned.
     * @param tags - Tags for the note.
     * @returns The created note.
     */
    create(title, body, folder = '', pinned = false, tags = []) {
      return enqueue(async () => {
        const document = await read()
        const now = Date.now()
        // Stay strictly newer than every stored stamp: even two operations in
        // the same millisecond (or a clock step backwards) keep one total
        // edit order, so "newest first" always puts the just-created note on top.
        const newest = document.notes.reduce((max, item) => Math.max(max, item.updatedAt), 0)
        const note = {
          id: randomUUID(), title, body, folder: normalizeFolder(folder),
          pinned: pinned === true, tags: normalizeTags(tags),
          createdAt: now, updatedAt: Math.max(now, newest + 1),
        }
        if (note.folder !== '' && !document.folders.includes(note.folder)) document.folders.push(note.folder)
        document.notes.push(note)
        await write(document)
        return note
      })
    },

    /**
     * @param id - Note id.
     * @param title - Replacement title.
     * @param body - Replacement Markdown body.
     * @param folder - Replacement folder path, or undefined to keep the current folder.
     * @param pinned - Replacement pinned flag, or undefined to keep it.
     * @param tags - Replacement tag list, or undefined to keep the current tags.
     * @returns The updated note, or undefined when the id is absent.
     */
    update(id, title, body, folder, pinned, tags) {
      return enqueue(async () => {
        const document = await read()
        const index = document.notes.findIndex(note => note.id === id)
        if (index === -1) return undefined
        const previous = document.notes[index]
        // Stay strictly newer than every stored stamp (including the previous
        // one, in case the wall clock stepped backwards), so the edited note is
        // always the newest under "newest first" — even for same-millisecond edits.
        const newest = document.notes.reduce((max, item) => Math.max(max, item.updatedAt), 0)
        const updatedAt = Math.max(Date.now(), previous.updatedAt + 1, newest + 1)
        const next = {
          id: previous.id, title, body,
          folder: folder === undefined ? previous.folder : normalizeFolder(folder),
          pinned: pinned === undefined ? previous.pinned : pinned === true,
          tags: tags === undefined ? previous.tags : normalizeTags(tags),
          createdAt: previous.createdAt, updatedAt,
        }
        if (next.folder !== '' && !document.folders.includes(next.folder)) document.folders.push(next.folder)
        document.notes[index] = next
        await write(document)
        return next
      })
    },

    /**
     * @param id - Note id.
     * @returns Whether a note was removed.
     */
    remove(id) {
      return enqueue(async () => {
        const document = await read()
        const index = document.notes.findIndex(note => note.id === id)
        if (index === -1) return false
        document.notes.splice(index, 1)
        await write(document)
        return true
      })
    },

    /**
     * Ensure a folder path exists in the document. Adding an existing path is
     * a no-op, which makes the client's create-folder action retry-safe.
     * @param folder - Folder path to add.
     * @returns The complete folder list.
     */
    addFolder(folder) {
      return enqueue(async () => {
        const document = await read()
        const normalized = normalizeFolder(folder)
        if (normalized !== '' && !document.folders.includes(normalized)) {
          document.folders.push(normalized)
          await write(document)
        }
        return document.folders.slice()
      })
    },

    /**
     * Delete a folder and all folders below it. Any notes in that subtree are
     * kept and moved to the deleted folder's parent; their timestamps are not
     * changed. Returns undefined when the folder does not exist.
     * @param folder - Folder path to delete.
     * @returns `{parent, moved, folders}` or undefined.
     */
    removeFolder(folder) {
      return enqueue(async () => {
        const document = await read()
        const target = normalizeFolder(folder)
        if (target === '' || !document.folders.includes(target)) return undefined
        const parent = target.split('/').slice(0, -1).join('/')
        const inSubtree = path => path === target || path.startsWith(target + '/')
        document.folders = document.folders.filter(path => !inSubtree(path))
        let moved = 0
        for (const note of document.notes) {
          const current = note.folder || ''
          if (inSubtree(current)) {
            note.folder = parent
            moved += 1
          }
        }
        await write(document)
        return { parent, moved, folders: document.folders.slice() }
      })
    },
  }
}

/**
 * Validate the stored JSON document. A malformed file is reported rather than
 * silently replaced, so a decoding bug can never wipe the user's notes.
 * @param value - Parsed JSON value.
 * @returns The normalized document.
 */
function normalizeDocument(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidData()
  }
  if (value.version !== DATA_VERSION || !Array.isArray(value.notes)) {
    throw invalidData()
  }
  const folders = []
  const folderSet = new Set()
  if (value.folders !== undefined) {
    if (!Array.isArray(value.folders)) throw invalidData()
    for (const raw of value.folders) {
      if (typeof raw !== 'string') throw invalidData()
      const folder = normalizeFolder(raw)
      if (folder !== '' && !folderSet.has(folder)) {
        folderSet.add(folder)
        folders.push(folder)
      }
    }
  }
  const seen = new Set()
  const notes = []
  for (const candidate of value.notes) {
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw invalidData()
    }
    const { id, title, body, createdAt, updatedAt } = candidate
    if (typeof id !== 'string' || id === ''
      || typeof title !== 'string' || typeof body !== 'string'
      || (candidate.folder !== undefined && typeof candidate.folder !== 'string')
      || (candidate.pinned !== undefined && typeof candidate.pinned !== 'boolean')
      || (candidate.tags !== undefined
        && (!Array.isArray(candidate.tags) || candidate.tags.some(tag => typeof tag !== 'string')))
      || typeof createdAt !== 'number' || !Number.isFinite(createdAt)
      || typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)
      || seen.has(id)) {
      throw invalidData()
    }
    seen.add(id)
    const folder = candidate.folder === undefined ? '' : normalizeFolder(candidate.folder)
    if (folder !== '' && !folderSet.has(folder)) {
      folderSet.add(folder)
      folders.push(folder)
    }
    notes.push({
      id, title, body, folder,
      pinned: candidate.pinned === true,
      tags: candidate.tags === undefined ? [] : normalizeTags(candidate.tags),
      createdAt, updatedAt: Math.max(updatedAt, createdAt),
    })
  }
  return { version: DATA_VERSION, notes, folders }
}

/** @returns The error used for an unreadable notes document. */
function invalidData() {
  return new RequestError(500, 'storage-error', 'The local notes data is not in the expected format.')
}

/**
 * @param notes - Notes to order.
 * @returns A new array ordered by pinned first, then last update, newest first.
 */
function sortNotes(notes) {
  return notes.slice().sort((a, b) =>
    (Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
    || (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt))
}

// ---------------------------------------------------------------------------
// DSH home resolution (same rules as @deepseek-ai/dsh-home-paths)
// ---------------------------------------------------------------------------

/**
 * Resolve the DSH home: a non-blank `$DSH_HOME` wins (tilde-expanded, and
 * relative values resolve against the current directory); otherwise `~/.dsh`.
 * @param env - Environment to read.
 * @param home - Operating-system home.
 * @returns The absolute DSH home.
 */
function resolveDshHome(env = process.env, home = homedir()) {
  const raw = env.DSH_HOME
  if (typeof raw === 'string' && raw.trim() !== '') {
    const trimmed = raw.trim()
    const expanded = trimmed === '~'
      ? home
      : (trimmed.startsWith('~/') || trimmed.startsWith('~\\') ? join(home, trimmed.slice(2)) : trimmed)
    return isAbsolute(expanded) ? expanded : join(process.cwd(), expanded)
  }
  return join(home, '.dsh')
}

/** @returns The absolute notes file path in the DSH data category. */
function notesFilePath() {
  return join(resolveDshHome(), 'data', DATA_FOLDER, 'notes.json')
}
