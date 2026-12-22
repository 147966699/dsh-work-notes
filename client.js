/**
 * Client half of the "工作笔记" (Work notes) plugin.
 *
 * Registers a persistent left-sidebar entry and a matching main-area page.
 * The page lists notes newest-first, searches titles and bodies, edits a
 * Markdown body with a small safe preview, creates and deletes notes, and
 * autosaves every change to the Host half through `/api/dsh-work-notes/*`.
 *
 * Loaded by DSH as a browser module factory: only `react` is required from
 * the shared module table. No Harness Client package is imported.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    // Unique to this package: the sidebar entry id and the main slot key use
    // the same value, so the sidebar's own selected state always matches the
    // panel the layout really selected.
    const PANEL_ID = '@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60:work-notes'
    const PANEL_ORDER = 40
    const NS = 'dshWorkNotes'
    const API_PREFIX = '/api/dsh-work-notes'
    const SAVE_DELAY_MS = 450
    const ATTACHMENT_PREFIX = 'attachment:'
    const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024

    // -----------------------------------------------------------------------
    // Locale dictionaries (flat keys, `{name}` placeholders)
    // -----------------------------------------------------------------------

    const zh = {
      'entry.label': '工作笔记',
      'page.title': '工作笔记',
      'page.subtitle': '保存在本机 DSH 数据中 · 切换会话后仍保留',
      'back': '返回对话',
      'search.placeholder': '搜索标题和正文',
      'search.label': '搜索笔记',
      'search.clear': '清除搜索',
      'new.action': '新建笔记',
      'new.creating': '正在新建…',
      'list.label': '笔记列表',
      'list.empty.title': '还没有笔记',
      'list.empty.desc': '新建一篇笔记，开始记录你的工作。',
      'list.noMatch.title': '没有匹配的笔记',
      'list.noMatch.desc': '没有找到标题或正文包含“{query}”的笔记。',
      'list.untitled': '未命名笔记',
      'list.bodyEmpty': '暂无正文',
      'list.count': '共 {count} 篇笔记',
      'list.searchCount': '找到 {count} 篇笔记',
      'folder.label': '文件夹',
      'folder.all': '全部笔记',
      'folder.create': '新建文件夹',
      'folder.createPlaceholder': '新文件夹名称',
      'folder.createConfirm': '创建',
      'folder.cancel': '取消',
      'folder.creating': '创建中…',
      'folder.createFailed': '新建文件夹失败：{message}',
      'folder.empty.title': '这个文件夹里还没有笔记',
      'folder.empty.desc': '新建一篇笔记，或者把其他笔记移到这里。',
      'folder.select': '所属文件夹',
      'folder.root': '未分类',
      'folder.delete.action': '删除文件夹',
      'folder.delete.title': '删除文件夹「{name}」？',
      'folder.delete.desc': '文件夹及其子文件夹会从目录树移除；里面的 {count} 篇笔记会移到「{target}」，笔记不会被删除。',
      'folder.delete.cancel': '取消',
      'folder.delete.confirmAction': '确认删除',
      'folder.delete.deleting': '删除中…',
      'folder.delete.failed': '删除文件夹失败：{message}',
      'pin.action': '置顶',
      'pin.unpin': '取消置顶',
      'pin.pinned': '已置顶',
      'tags.label': '标签',
      'tags.placeholder': '用逗号分隔，例如：待办, 重要',
      'tags.all': '全部标签',
      'tags.empty.title': '这个筛选下还没有笔记',
      'tags.empty.desc': '换个文件夹或标签试试。',
      'tags.clear': '清除标签筛选',
      'editor.title.placeholder': '输入笔记标题',
      'editor.title.label': '笔记标题',
      'editor.body.placeholder': '在这里用 Markdown 写正文…\n\n支持标题、列表、引用、强调，以及用三个反引号包裹的代码块：\n\n```js\nconsole.log("hello")\n```',
      'editor.body.label': 'Markdown 正文',
      'editor.view.label': '正文视图',
      'editor.view.edit': '编辑',
      'editor.view.preview': '预览',
      'editor.preview.label': 'Markdown 预览',
      'editor.preview.empty': '正文还是空的。切换到“编辑”开始写作。',
      'editor.empty.title': '还没有笔记',
      'editor.empty.desc': '点击“新建笔记”，写下第一篇内容。',
      'editor.select.title': '从左侧选择一篇笔记',
      'editor.select.desc': '选择笔记开始编辑，或新建一篇。',
      'editor.noMatch.title': '没有匹配的笔记',
      'editor.noMatch.desc': '可以清除搜索，查看全部笔记。',
      'editor.updatedAt': '更新于 {time}',
      'editor.hint': '支持 Markdown 语法（包括代码块）。可粘贴截图或选择图片/文件，修改会自动保存。',
      'attach.action': '图片/文件',
      'attach.uploading': '上传中…',
      'attach.tooLarge': '单个文件不能超过 8 MB：{name}',
      'attach.failed': '添加附件失败：{message}',
      'share.action': '分享 HTML',
      'share.working': '正在生成…',
      'share.failed': '生成分享文件失败：{message}',
      'pdf.action': '导出 PDF',
      'pdf.working': '正在准备…',
      'pdf.failed': '导出 PDF 失败：{message}',
      'save.pending': '正在保存…',
      'save.done': '已保存',
      'save.failed': '保存失败：{message}',
      'save.retry': '重试',
      'delete.action': '删除',
      'delete.confirmTitle': '删除这篇笔记？',
      'delete.confirmDesc': '删除后无法恢复。',
      'delete.cancel': '取消',
      'delete.confirm': '确认删除',
      'delete.deleting': '正在删除…',
      'delete.failed': '删除失败：{message}',
      'create.failed': '新建失败：{message}',
      'load.title': '无法加载笔记',
      'load.desc': '读取本机 DSH 数据时出错：{message}',
      'load.retry': '重试',
      'loading': '正在加载笔记…',
      'error.network': '无法连接到 DSH 本机服务，请确认 DSH 仍在运行后重试。',
      'error.badResponse': 'DSH 返回了无法识别的响应，请稍后重试。',
      'error.notFound': '这篇笔记已不存在，可能已被删除。',
      'error.badRequest': '请求格式不正确。',
      'error.storage': '读取或写入本机 DSH 数据失败，请稍后重试。',
      'error.pdfUnavailable': '没有找到可用的 Chrome/Chromium，无法直接生成 PDF。',
      'error.generic': '出现未知错误，请稍后重试。',
    }

    const en = {
      'entry.label': 'Work notes',
      'page.title': 'Work notes',
      'page.subtitle': 'Saved in local DSH data · kept across sessions',
      'back': 'Back to conversation',
      'search.placeholder': 'Search titles and body',
      'search.label': 'Search notes',
      'search.clear': 'Clear search',
      'new.action': 'New note',
      'new.creating': 'Creating…',
      'list.label': 'Notes',
      'list.empty.title': 'No notes yet',
      'list.empty.desc': 'Create a note to start recording your work.',
      'list.noMatch.title': 'No matching notes',
      'list.noMatch.desc': 'No title or body contains “{query}”.',
      'list.untitled': 'Untitled note',
      'list.bodyEmpty': 'No body yet',
      'list.count': '{count} notes',
      'list.searchCount': '{count} found',
      'folder.label': 'Folders',
      'folder.all': 'All notes',
      'folder.create': 'New folder',
      'folder.createPlaceholder': 'New folder name',
      'folder.createConfirm': 'Create',
      'folder.cancel': 'Cancel',
      'folder.creating': 'Creating…',
      'folder.createFailed': 'Could not create the folder: {message}',
      'folder.empty.title': 'No notes in this folder',
      'folder.empty.desc': 'Create a note here, or move another note into this folder.',
      'folder.select': 'Folder',
      'folder.root': 'Uncategorized',
      'folder.delete.action': 'Delete folder',
      'folder.delete.title': 'Delete folder “{name}”?',
      'folder.delete.desc': 'The folder and its subfolders are removed from the tree; {count} note(s) inside move to “{target}” and are not deleted.',
      'folder.delete.cancel': 'Cancel',
      'folder.delete.confirmAction': 'Delete folder',
      'folder.delete.deleting': 'Deleting…',
      'folder.delete.failed': 'Could not delete the folder: {message}',
      'pin.action': 'Pin',
      'pin.unpin': 'Unpin',
      'pin.pinned': 'Pinned',
      'tags.label': 'Tags',
      'tags.placeholder': 'Comma-separated, e.g. todo, important',
      'tags.all': 'All tags',
      'tags.empty.title': 'No notes in this filter',
      'tags.empty.desc': 'Try another folder or tag.',
      'tags.clear': 'Clear tag filter',
      'editor.title.placeholder': 'Note title',
      'editor.title.label': 'Note title',
      'editor.body.placeholder': 'Write the body in Markdown…\n\nSupports headings, lists, quotes, emphasis, and fenced code blocks:\n\n```js\nconsole.log("hello")\n```',
      'editor.body.label': 'Markdown body',
      'editor.view.label': 'Body view',
      'editor.view.edit': 'Edit',
      'editor.view.preview': 'Preview',
      'editor.preview.label': 'Markdown preview',
      'editor.preview.empty': 'The body is empty. Switch to Edit to start writing.',
      'editor.empty.title': 'No notes yet',
      'editor.empty.desc': 'Click “New note” to write your first note.',
      'editor.select.title': 'Select a note on the left',
      'editor.select.desc': 'Choose a note to start editing, or create a new one.',
      'editor.noMatch.title': 'No matching notes',
      'editor.noMatch.desc': 'Clear the search to see all notes.',
      'editor.updatedAt': 'Updated {time}',
      'editor.hint': 'Markdown is supported, including code blocks. Paste screenshots or pick images/files; changes save automatically.',
      'attach.action': 'Image / file',
      'attach.uploading': 'Uploading…',
      'attach.tooLarge': 'Each file must be 8 MB or smaller: {name}',
      'attach.failed': 'Could not add the attachment: {message}',
      'share.action': 'Share HTML',
      'share.working': 'Generating…',
      'share.failed': 'Could not build the share file: {message}',
      'pdf.action': 'Export PDF',
      'pdf.working': 'Preparing…',
      'pdf.failed': 'Could not export the PDF: {message}',
      'save.pending': 'Saving…',
      'save.done': 'Saved',
      'save.failed': 'Save failed: {message}',
      'save.retry': 'Retry',
      'delete.action': 'Delete',
      'delete.confirmTitle': 'Delete this note?',
      'delete.confirmDesc': 'This cannot be undone.',
      'delete.cancel': 'Cancel',
      'delete.confirm': 'Delete note',
      'delete.deleting': 'Deleting…',
      'delete.failed': 'Delete failed: {message}',
      'create.failed': 'Could not create the note: {message}',
      'load.title': 'Could not load notes',
      'load.desc': 'Reading local DSH data failed: {message}',
      'load.retry': 'Retry',
      'loading': 'Loading notes…',
      'error.network': 'Could not reach the local DSH service. Make sure DSH is still running and try again.',
      'error.badResponse': 'DSH returned an unrecognized response. Try again shortly.',
      'error.notFound': 'This note no longer exists — it may have been deleted.',
      'error.badRequest': 'The request was not valid.',
      'error.storage': 'Reading or writing local DSH data failed. Try again shortly.',
      'error.pdfUnavailable': 'No Chrome or Chromium was found, so a PDF could not be generated directly.',
      'error.generic': 'Something went wrong. Try again shortly.',
    }

    // -----------------------------------------------------------------------
    // Small icons (inline SVG, currentColor so the theme decides the ink)
    // -----------------------------------------------------------------------

    const GLYPHS = {
      notebook: ['M4.2 2.6h6.4c.8 0 1.4.6 1.4 1.4v8c0 .8-.6 1.4-1.4 1.4H4.2c-.8 0-1.4-.6-1.4-1.4V4c0-.8.6-1.4 1.4-1.4Z', 'M5.4 5.6h4.4M5.4 8h4.4M5.4 10.4h2.8'],
      search: ['M7.1 11.4a4.3 4.3 0 1 0 0-8.6 4.3 4.3 0 0 0 0 8.6Z', 'M10.3 10.3l3.2 3.2'],
      plus: ['M8 3.4v9.2M3.4 8h9.2'],
      close: ['M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2'],
      trash: ['M3.2 4.6h9.6', 'M6 4.6V3.2c0-.4.4-.8.8-.8h2.4c.4 0 .8.4.8.8v1.4', 'M4.8 4.8l.5 7.2c.1.7.7 1.2 1.4 1.2h2.6c.7 0 1.3-.5 1.4-1.2l.5-7.2', 'M6.7 7.2v3.6M9.3 7.2v3.6'],
      back: ['M9.4 3.4 4.8 8l4.6 4.6'],
      check: ['M3.4 8.4 6.5 11.3 12.6 4.9'],
      retry: ['M12.6 6.4A4.9 4.9 0 1 0 12.9 9.5', 'M12.8 2.9v3.7H9.1'],
      alert: ['M8 2.6 14 13H2L8 2.6Z', 'M8 6.3v3.2', 'M8 11.3v.2'],
      clock: ['M8 2.8a5.2 5.2 0 1 0 0 10.4A5.2 5.2 0 0 0 8 2.8Z', 'M8 5.2V8l2 1.4'],
      folder: ['M2.4 4.2c0-.7.6-1.3 1.3-1.3h2.9l1.5 1.5h5.5c.7 0 1.3.6 1.3 1.3v6.1c0 .7-.6 1.3-1.3 1.3H3.7c-.7 0-1.3-.6-1.3-1.3V4.2Z'],
      pin: ['M9.3 2.5l4.2 4.2-1.4 1.4-1.1-.4-2.6 2.6.3 2.2-1 1-2.5-2.5-2.8 2.8-1-1 2.8-2.8L4.1 7.5l1-1 2.2.3 2.6-2.6-.4-1.1 1.4-1.4Z'],
      attach: ['M10.6 4.3 5.8 9.1a2.2 2.2 0 0 0 3.1 3.1l4.7-4.7a3.6 3.6 0 0 0-5.1-5.1L3.7 7.3a5 5 0 0 0 7.1 7.1l4.2-4.2'],
      share: ['M6.3 9.4l3.4-2M6.3 6.6l3.4 2', 'M6.6 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM14.1 4.7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM14.1 11.3a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z'],
      printer: ['M4.4 5.1V2.7h7.2v2.4', 'M4.4 4.8H3.2c-.6 0-1 .4-1 1v4.4c0 .6.4 1 1 1h1.2', 'M11.6 4.8h1.2c.6 0 1 .4 1 1v4.4c0 .6-.4 1-1 1h-1.2', 'M4.4 9.2h7.2v4H4.4z'],
    }

    /** Render one line glyph at the requested edge size. */
    function Glyph({ name, size = 14, strokeWidth = 1.35 }) {
      const paths = GLYPHS[name] || []
      return h('svg', {
        viewBox: '0 0 16 16', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      }, paths.map((d, index) => h('path', { key: index, d })))
    }

    // -----------------------------------------------------------------------
    // Error mapping
    // -----------------------------------------------------------------------

    class ApiFailure extends Error {
      constructor(code, message) {
        super(message || code)
        this.name = 'ApiFailure'
        this.code = code
      }
    }

    const KNOWN_CODES = new Set(['bad-request', 'not-found', 'storage-error', 'pdf-unavailable'])

    /** Convert any thrown value to the plain info object kept in the store. */
    function failureInfo(error) {
      if (error instanceof ApiFailure) return { code: error.code, message: error.message }
      return { code: 'unknown', message: error instanceof Error ? error.message : String(error) }
    }

    /** Localize a failure info object; the host sends codes, not display copy. */
    function errorText(t, info) {
      if (!info || typeof info !== 'object') return t('error.generic')
      switch (info.code) {
        case 'network': return t('error.network')
        case 'bad-response': return t('error.badResponse')
        case 'not-found': return t('error.notFound')
        case 'bad-request': return t('error.badRequest')
        case 'storage-error': return t('error.storage')
        case 'pdf-unavailable': return t('error.pdfUnavailable')
        default: return t('error.generic')
      }
    }

    // -----------------------------------------------------------------------
    // Host transport
    // -----------------------------------------------------------------------

    function carrier() {
      const transport = globalThis.__DSH_TRANSPORT__
      if (transport && typeof transport.fetch === 'function') return transport.fetch
      return typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined
    }

    /** Call one notes route and return its `{ ok: true, ... }` JSON payload. */
    async function requestJson(operation, options) {
      const send = carrier()
      if (send === undefined) throw new ApiFailure('network', 'Fetch is unavailable.')
      let url
      try {
        url = new URL(`${API_PREFIX}/${operation}`, document.baseURI)
      } catch {
        throw new ApiFailure('network', 'The local DSH service URL could not be resolved.')
      }
      let response
      try {
        response = await send(url, Object.assign({ cache: 'no-store' }, options || {}))
      } catch {
        throw new ApiFailure('network', 'The local DSH service could not be reached.')
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
        const rawCode = payload !== null && typeof payload === 'object' && typeof payload.error === 'string'
          ? payload.error
          : ''
        const code = KNOWN_CODES.has(rawCode) ? rawCode : (rawCode === 'network' ? 'network' : 'bad-response')
        const message = payload !== null && typeof payload === 'object' && typeof payload.message === 'string'
          ? payload.message
          : ''
        throw new ApiFailure(code, message)
      }
      return payload
    }

    /** Validate one note coming from the Host; malformed payloads become bad-response. */
    function readNote(value) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)
        || typeof value.id !== 'string' || value.id === ''
        || typeof value.title !== 'string' || typeof value.body !== 'string'
        || (value.folder !== undefined && typeof value.folder !== 'string')
        || (value.pinned !== undefined && typeof value.pinned !== 'boolean')
        || (value.tags !== undefined
          && (!Array.isArray(value.tags) || value.tags.some(tag => typeof tag !== 'string')))
        || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)
        || typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt)) {
        throw new ApiFailure('bad-response', 'A note in the response is malformed.')
      }
      return {
        id: value.id, title: value.title, body: value.body,
        folder: typeof value.folder === 'string' ? value.folder : '',
        pinned: value.pinned === true,
        tags: Array.isArray(value.tags) ? value.tags.filter(tag => typeof tag === 'string') : [],
        createdAt: value.createdAt, updatedAt: value.updatedAt,
      }
    }

    /** @returns All notes and folder paths stored on the Host. */
    async function apiList() {
      const payload = await requestJson('list', { method: 'GET', headers: { accept: 'application/json' } })
      if (!Array.isArray(payload.notes)) throw new ApiFailure('bad-response', 'The notes list is malformed.')
      return {
        notes: payload.notes.map(readNote),
        folders: Array.isArray(payload.folders)
          ? payload.folders.filter(folder => typeof folder === 'string' && folder !== '')
          : [],
      }
    }

    /** @returns The created note. */
    async function apiCreate(fields) {
      const payload = await requestJson('create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          title: fields.title,
          body: fields.body,
          folder: typeof fields.folder === 'string' ? fields.folder : '',
          pinned: fields.pinned === true,
          tags: Array.isArray(fields.tags) ? fields.tags : [],
        }),
      })
      return readNote(payload.note)
    }

    /** @returns The updated note as stored by the Host. */
    async function apiUpdate(note, options) {
      const init = {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          id: note.id, title: note.title, body: note.body,
          folder: typeof note.folder === 'string' ? note.folder : '',
          pinned: note.pinned === true,
          tags: Array.isArray(note.tags) ? note.tags : [],
        }),
      }
      // `keepalive` lets the last save outlive a page being closed or reloaded.
      if (options && options.keepalive === true) init.keepalive = true
      const payload = await requestJson('update', init)
      return readNote(payload.note)
    }

    /** Ensure a folder path exists; @returns the full folder list. */
    async function apiCreateFolder(path) {
      const payload = await requestJson('folder-create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ path }),
      })
      if (!Array.isArray(payload.folders)) throw new ApiFailure('bad-response', 'The folder list is malformed.')
      return payload.folders.filter(folder => typeof folder === 'string' && folder !== '')
    }

    /** Delete a folder (notes move to its parent); @returns `{folders, parent, moved}`. */
    async function apiDeleteFolder(path) {
      const payload = await requestJson('folder-delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ path }),
      })
      if (!Array.isArray(payload.folders) || typeof payload.parent !== 'string') {
        throw new ApiFailure('bad-response', 'The folder list is malformed.')
      }
      return {
        folders: payload.folders.filter(folder => typeof folder === 'string' && folder !== ''),
        parent: payload.parent,
        moved: typeof payload.moved === 'number' ? payload.moved : 0,
      }
    }

    /** Delete one note; a missing note counts as already deleted. */
    async function apiDelete(id) {
      try {
        await requestJson('delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ id }),
        })
      } catch (error) {
        if (error instanceof ApiFailure && error.code === 'not-found') return
        throw error
      }
    }

    // -----------------------------------------------------------------------
    // Attachments (pasted screenshots and picked files)
    // -----------------------------------------------------------------------

    /** Encode an ArrayBuffer as base64 without blowing the argument stack. */
    function bytesToBase64(bytes) {
      let binary = ''
      const chunk = 0x8000
      for (let index = 0; index < bytes.length; index += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
      }
      return btoa(binary)
    }

    /** Upload one File and return its attachment metadata. */
    async function apiAddAttachment(noteId, file) {
      const buffer = await file.arrayBuffer()
      const payload = await requestJson('attachment-add', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          noteId,
          name: file.name || 'attachment',
          mime: file.type || 'application/octet-stream',
          dataBase64: bytesToBase64(new Uint8Array(buffer)),
        }),
      })
      if (!payload.attachment || typeof payload.attachment.id !== 'string') {
        throw new ApiFailure('bad-response', 'The attachment response is malformed.')
      }
      return payload.attachment
    }

    /** Fetch one attachment as a data URL. */
    async function apiGetAttachment(id) {
      const payload = await requestJson('attachment-get', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ id }),
      })
      if (!payload.attachment || typeof payload.attachment.dataUrl !== 'string') {
        throw new ApiFailure('bad-response', 'The attachment response is malformed.')
      }
      return payload.attachment
    }

    const attachmentCache = new Map()

    /** Cache attachment promises so a note's images are fetched once per page view. */
    function loadAttachment(id) {
      let pending = attachmentCache.get(id)
      if (pending === undefined) {
        pending = apiGetAttachment(id).catch(error => {
          attachmentCache.delete(id)
          throw error
        })
        attachmentCache.set(id, pending)
      }
      return pending
    }

    /** Decode a base64 payload from the Host into bytes for a download Blob. */
    function base64ToBytes(value) {
      const binary = atob(value)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
    }

    /** Ask the Host to render the standalone note HTML into a PDF file. */
    async function apiExportPdf(html) {
      const payload = await requestJson('pdf-export', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ html }),
      })
      if (typeof payload.pdfBase64 !== 'string' || payload.pdfBase64 === '') {
        throw new ApiFailure('bad-response', 'The PDF response is malformed.')
      }
      return payload
    }

    // -----------------------------------------------------------------------
    // Markdown preview helpers (pure; no React in this block)
    // -----------------------------------------------------------------------

    /* @pure-markdown:start */

    function fenceStart(line) {
      const match = /^ {0,3}(`{3,}|~{3,})[ \t]*(.*)$/.exec(line)
      if (!match) return null
      const fence = match[1]
      const info = match[2]
      if (fence[0] === '`' && info.includes('`')) return null
      return { char: fence[0], size: fence.length, info }
    }

    function headingStart(line) {
      return /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line)
    }

    function ruleStart(line) {
      return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)
    }

    function quoteStart(line) {
      return /^ {0,3}>/.test(line)
    }

    function listItemStart(line) {
      return /^( {0,3})([-+*]|\d{1,9}[.)])([ \t]+)(.*)$/.exec(line)
    }

    /**
     * Parse Markdown source into a small block list.
     * Supported blocks: headings, paragraphs, fenced code blocks, blockquotes,
     * ordered/unordered lists and horizontal rules. Raw HTML stays plain text.
     */
    function parseMarkdown(source) {
      const text = String(source === null || source === undefined ? '' : source).replace(/\r\n?/g, '\n')
      const lines = text.split('\n')
      const blocks = []
      let i = 0

      while (i < lines.length) {
        const line = lines[i]
        if (line.trim() === '') { i += 1; continue }

        const fence = fenceStart(line)
        if (fence !== null) {
          const body = []
          i += 1
          while (i < lines.length) {
            const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[i])
            if (closing !== null && closing[1][0] === fence.char && closing[1].length >= fence.size) {
              i += 1
              break
            }
            body.push(lines[i])
            i += 1
          }
          blocks.push({ type: 'code', lang: fence.info.trim().split(/\s+/)[0] || '', text: body.join('\n') })
          continue
        }

        const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line)
        if (heading !== null) {
          let content = (heading[2] || '').trim()
          content = content.replace(/[ \t]+#+[ \t]*$/, '')
          blocks.push({ type: 'heading', level: heading[1].length, text: content })
          i += 1
          continue
        }

        if (ruleStart(line)) {
          blocks.push({ type: 'hr' })
          i += 1
          continue
        }

        if (quoteStart(line)) {
          const inner = []
          while (i < lines.length && quoteStart(lines[i])) {
            inner.push(lines[i].replace(/^ {0,3}>[ \t]?/, ''))
            i += 1
          }
          blocks.push({ type: 'quote', blocks: parseMarkdown(inner.join('\n')) })
          continue
        }

        const firstItem = listItemStart(line)
        if (firstItem !== null) {
          const ordered = /\d/.test(firstItem[2])
          const items = []
          while (i < lines.length) {
            const item = listItemStart(lines[i])
            if (item === null || /\d/.test(item[2]) !== ordered) break
            let content = item[4]
            i += 1
            while (i < lines.length) {
              const next = lines[i]
              if (next.trim() === '') {
                let look = i + 1
                while (look < lines.length && lines[look].trim() === '') look += 1
                if (look < lines.length && /^ {2,}\S/.test(lines[look])) { i += 1; continue }
                break
              }
              if (listItemStart(next) !== null) break
              if (/^ {2,}\S/.test(next)) {
                content += '\n' + next.replace(/^ {1,2}/, '')
                i += 1
                continue
              }
              break
            }
            items.push(content)
            let look = i
            while (look < lines.length && lines[look].trim() === '') look += 1
            if (look < lines.length) {
              const nextItem = listItemStart(lines[look])
              if (nextItem !== null && /\d/.test(nextItem[2]) === ordered) { i = look; continue }
            }
            break
          }
          blocks.push({ type: 'list', ordered, items })
          continue
        }

        const paragraph = [line]
        i += 1
        while (i < lines.length) {
          const next = lines[i]
          if (next.trim() === '') break
          if (fenceStart(next) !== null || headingStart(next) || ruleStart(next) || quoteStart(next) || listItemStart(next) !== null) break
          paragraph.push(next)
          i += 1
        }
        blocks.push({ type: 'paragraph', text: paragraph.join('\n') })
      }

      return blocks
    }

    /** Find the closing emphasis marker, skipping escaped or whitespace-adjacent candidates. */
    function closingEmphasis(text, from, marker, char) {
      let search = from
      while (search < text.length) {
        const at = text.indexOf(marker, search)
        if (at === -1) return -1
        search = at + 1
        if (at === from) continue
        let slashes = 0
        let back = at - 1
        while (back >= 0 && text[back] === '\\') { slashes += 1; back -= 1 }
        if (slashes % 2 === 1) continue
        const before = text[at - 1] || ''
        const after = text[at + marker.length] || ''
        if (before === '' || /\s/.test(before)) continue
        if (char === '_' && /\w/.test(after)) continue
        return at
      }
      return -1
    }

    /** Parse `[label](href)` starting at `start`; returns null when it is not a link. */
    function linkAt(text, start) {
      const close = text.indexOf(']', start + 1)
      if (close === -1) return null
      if (text[close + 1] !== '(') return null
      const end = text.indexOf(')', close + 2)
      if (end === -1) return null
      const href = text.slice(close + 2, end).trim()
      if (href === '' || /\s/.test(href)) return null
      return { label: text.slice(start + 1, close), href, end: end + 1 }
    }

    /**
     * Parse inline Markdown into tokens. Supported: backtick code, strong,
     * emphasis, strikethrough, links (shown as text), hard line breaks, escapes.
     */
    function parseInline(source) {
      const text = String(source === null || source === undefined ? '' : source).replace(/\r\n?/g, '\n')
      const out = []
      let buffer = ''
      const flush = () => {
        if (buffer !== '') { out.push({ type: 'text', value: buffer }); buffer = '' }
      }
      let i = 0
      while (i < text.length) {
        const ch = text[i]

        if (ch === '\\' && i + 1 < text.length && /[\\`*_{}\[\]()#+\-.!>~|]/.test(text[i + 1])) {
          buffer += text[i + 1]
          i += 2
          continue
        }

        if (ch === '\n') {
          flush()
          out.push({ type: 'br' })
          i += 1
          continue
        }

        if (ch === '`') {
          let run = 0
          while (i + run < text.length && text[i + run] === '`') run += 1
          const ticks = '`'.repeat(run)
          let close = text.indexOf(ticks, i + run)
          while (close !== -1 && (text[close - 1] === '`' || text[close + run] === '`')) {
            close = text.indexOf(ticks, close + 1)
          }
          if (close !== -1) {
            flush()
            let code = text.slice(i + run, close).replace(/\n/g, ' ')
            if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
              code = code.slice(1, -1)
            }
            out.push({ type: 'code', value: code })
            i = close + run
            continue
          }
        }

        if ((ch === '*' || ch === '_') && text[i + 1] === ch && text[i + 2] === ch) {
          const triple = ch + ch + ch
          const end = text.indexOf(triple, i + 3)
          if (end > i + 2 && !/\s/.test(text[i + 3] || '')) {
            flush()
            out.push({ type: 'strong', children: [{ type: 'em', children: parseInline(text.slice(i + 3, end)) }] })
            i = end + 3
            continue
          }
        }

        if ((ch === '*' || ch === '_') && text[i + 1] === ch) {
          const marker = ch + ch
          if (!/\s/.test(text[i + 2] || '')) {
            const end = closingEmphasis(text, i + 2, marker, ch)
            if (end !== -1) {
              flush()
              out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) })
              i = end + 2
              continue
            }
          }
        }

        if (ch === '~' && text[i + 1] === '~' && !/\s/.test(text[i + 2] || '')) {
          const end = closingEmphasis(text, i + 2, '~~', '~')
          if (end !== -1) {
            flush()
            out.push({ type: 'del', children: parseInline(text.slice(i + 2, end)) })
            i = end + 2
            continue
          }
        }

        if (ch === '*' || ch === '_') {
          const intraword = ch === '_' && /\w/.test(text[i - 1] || '')
          if (!intraword && !/\s/.test(text[i + 1] || '')) {
            const end = closingEmphasis(text, i + 1, ch, ch)
            if (end !== -1) {
              flush()
              out.push({ type: 'em', children: parseInline(text.slice(i + 1, end)) })
              i = end + 1
              continue
            }
          }
        }

        if (ch === '!' && text[i + 1] === '[') {
          const image = linkAt(text, i + 1)
          if (image !== null) {
            flush()
            out.push({ type: 'image', alt: image.label, src: image.href })
            i = image.end
            continue
          }
        }

        if (ch === '[') {
          const link = linkAt(text, i)
          if (link !== null) {
            flush()
            out.push({ type: 'link', href: link.href, children: parseInline(link.label) })
            i = link.end
            continue
          }
        }

        buffer += ch
        i += 1
      }
      flush()
      return out
    }

    /* @pure-markdown:end */

    /** Markdown image backed by a local attachment; resolves to a data URL on demand. */
    function NoteImage({ src, alt }) {
      const id = typeof src === 'string' && src.startsWith(ATTACHMENT_PREFIX)
        ? src.slice(ATTACHMENT_PREFIX.length)
        : ''
      const inlineData = typeof src === 'string' && src.startsWith('data:image/') ? src : ''
      const [state, setState] = useState(() => (inlineData !== '' ? { src: inlineData } : { loading: true }))
      useEffect(() => {
        if (inlineData !== '') { setState({ src: inlineData }); return undefined }
        if (id === '') { setState({ error: true }); return undefined }
        let alive = true
        setState({ loading: true })
        loadAttachment(id).then(attachment => {
          if (alive) setState({ src: attachment.dataUrl })
        }).catch(() => {
          if (alive) setState({ error: true })
        })
        return () => { alive = false }
      }, [id, inlineData])
      if (state.src) {
        return h('img', { className: 'dwn-md-img', src: state.src, alt: alt || '图片', loading: 'lazy' })
      }
      if (state.error) {
        return h('span', { className: 'dwn-md-img-error' }, alt ? `[图片无法显示：${alt}]` : '[图片无法显示]')
      }
      return h('span', { className: 'dwn-md-img-loading' }, '正在加载图片…')
    }

    /** Preview link to a local attachment; clicking downloads the data URL. */
    function AttachmentLink({ src, tokens, prefix }) {
      const id = src.slice(ATTACHMENT_PREFIX.length)
      const [attachment, setAttachment] = useState(null)
      useEffect(() => {
        let alive = true
        loadAttachment(id).then(value => { if (alive) setAttachment(value) }).catch(() => {})
        return () => { alive = false }
      }, [id])
      const label = renderInline(tokens, prefix)
      if (attachment === null) {
        return h('span', { className: 'dwn-md-link dwn-md-attach' }, label)
      }
      return h('a', {
        className: 'dwn-md-link dwn-md-attach', href: attachment.dataUrl,
        download: attachment.name, title: attachment.name,
      }, label)
    }

    /** Render inline tokens to React nodes. Everything becomes elements/strings, never HTML. */
    function renderInline(tokens, keyPrefix) {
      return tokens.map((token, index) => {
        const key = `${keyPrefix}-${index}`
        switch (token.type) {
          case 'text': return token.value
          case 'br': return h('br', { key })
          case 'code': return h('code', { key, className: 'dwn-md-code' }, token.value)
          case 'strong': return h('strong', { key }, renderInline(token.children, key))
          case 'em': return h('em', { key }, renderInline(token.children, key))
          case 'del': return h('del', { key }, renderInline(token.children, key))
          case 'image': return h(NoteImage, { key, src: token.src, alt: token.alt })
          case 'link':
            if (typeof token.href === 'string' && token.href.startsWith(ATTACHMENT_PREFIX)) {
              return h(AttachmentLink, { key, src: token.href, tokens: token.children, prefix: key })
            }
            // Links are shown as styled text with the URL in the tooltip: the
            // preview never navigates the DSH window away from the app.
            return h('span', { key, className: 'dwn-md-link', title: token.href }, renderInline(token.children, key))
          default: return null
        }
      })
    }

    /** Render the parsed Markdown blocks to React nodes. */
    function renderMarkdownBlocks(blocks, keyPrefix) {
      return blocks.map((block, index) => {
        const key = `${keyPrefix}-${index}`
        switch (block.type) {
          case 'heading': {
            const children = renderInline(parseInline(block.text), key)
            const className = `dwn-md-h dwn-md-h${block.level}`
            return h(`h${block.level}`, { key, className }, children)
          }
          case 'code':
            return h('div', { key, className: 'dwn-md-codeblock' },
              block.lang === '' ? null : h('div', { className: 'dwn-md-codelang' }, block.lang),
              h('pre', { className: 'dwn-md-pre' }, h('code', null, block.text)))
          case 'list': {
            const children = block.items.map((item, itemIndex) => h('li', { key: `${key}-${itemIndex}` },
              renderInline(parseInline(item), `${key}-${itemIndex}`)))
            return h(block.ordered ? 'ol' : 'ul', { key, className: 'dwn-md-list' }, children)
          }
          case 'quote':
            return h('blockquote', { key, className: 'dwn-md-quote' }, renderMarkdownBlocks(block.blocks, key))
          case 'hr':
            return h('hr', { key, className: 'dwn-md-hr' })
          default:
            return h('p', { key, className: 'dwn-md-p' }, renderInline(parseInline(block.text), key))
        }
      })
    }

    // -----------------------------------------------------------------------
    // Self-contained HTML export for sharing a note as a file
    // -----------------------------------------------------------------------

    function escapeHtml(value) {
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    }

    function attachmentIdsInBody(body) {
      const ids = []
      const seen = new Set()
      const pattern = /attachment:([0-9a-f-]{36})/gi
      let match
      while ((match = pattern.exec(String(body || ''))) !== null) {
        const id = match[1]
        if (!seen.has(id)) { seen.add(id); ids.push(id) }
      }
      return ids
    }

    function attachmentFromSrc(src, attachments) {
      if (typeof src !== 'string' || !src.startsWith(ATTACHMENT_PREFIX)) return undefined
      return attachments[src.slice(ATTACHMENT_PREFIX.length)]
    }

    function inlineTokensToHtml(tokens, attachments) {
      return tokens.map(token => {
        switch (token.type) {
          case 'text': return escapeHtml(token.value)
          case 'br': return '<br>'
          case 'code': return `<code>${escapeHtml(token.value)}</code>`
          case 'strong': return `<strong>${inlineTokensToHtml(token.children, attachments)}</strong>`
          case 'em': return `<em>${inlineTokensToHtml(token.children, attachments)}</em>`
          case 'del': return `<del>${inlineTokensToHtml(token.children, attachments)}</del>`
          case 'image': {
            if (typeof token.src === 'string' && token.src.startsWith('data:image/')) {
              return `<img src="${escapeHtml(token.src)}" alt="${escapeHtml(token.alt)}">`
            }
            const attachment = attachmentFromSrc(token.src, attachments)
            if (attachment && typeof attachment.dataUrl === 'string' && (attachment.mime || '').startsWith('image/')) {
              return `<img src="${escapeHtml(attachment.dataUrl)}" alt="${escapeHtml(token.alt || attachment.name)}">`
            }
            return `<span class="missing">[图片：${escapeHtml(token.alt || '无法显示')}]</span>`
          }
          case 'link': {
            const label = inlineTokensToHtml(token.children, attachments)
            const attachment = attachmentFromSrc(token.href, attachments)
            if (attachment && typeof attachment.dataUrl === 'string') {
              return `<a download="${escapeHtml(attachment.name)}" href="${escapeHtml(attachment.dataUrl)}">${label}</a>`
            }
            if (/^(https?:|mailto:)/i.test(token.href)) {
              return `<a href="${escapeHtml(token.href)}" rel="noopener noreferrer">${label}</a>`
            }
            return `<span class="link">${label}</span>`
          }
          default: return ''
        }
      }).join('')
    }

    function blocksToShareHtml(blocks, attachments) {
      return blocks.map(block => {
        switch (block.type) {
          case 'heading':
            return `<h${block.level}>${inlineTokensToHtml(parseInline(block.text), attachments)}</h${block.level}>`
          case 'code':
            return `<pre><code${block.lang ? ` class="language-${escapeHtml(block.lang)}"` : ''}>${escapeHtml(block.text)}</code></pre>`
          case 'list': {
            const tag = block.ordered ? 'ol' : 'ul'
            const items = block.items.map(item => `<li>${inlineTokensToHtml(parseInline(item), attachments)}</li>`).join('')
            return `<${tag}>${items}</${tag}>`
          }
          case 'quote':
            return `<blockquote>${blocksToShareHtml(block.blocks, attachments)}</blockquote>`
          case 'hr':
            return '<hr>'
          default:
            return `<p>${inlineTokensToHtml(parseInline(block.text), attachments)}</p>`
        }
      }).join('\n')
    }

    /** Build a standalone HTML document: no DSH, no network, images embedded as data URLs. */
    async function buildShareHtml(note, t) {
      const ids = attachmentIdsInBody(note.body)
      const pairs = await Promise.all(ids.map(async id => {
        try { return [id, await loadAttachment(id)] } catch { return [id, null] }
      }))
      const attachments = Object.fromEntries(pairs)
      const bodyHtml = blocksToShareHtml(parseMarkdown(note.body), attachments)
      const title = note.title.trim() === '' ? t('list.untitled') : note.title.trim()
      const exportedAt = new Date().toLocaleString()
      const style = `
* { box-sizing: border-box; }
@page { size: A4; margin: 14mm; }
html { color-scheme: light; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: #f4f5f7; color: #202327; font: 16px/1.75 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif; }
.page { max-width: 860px; margin: 32px auto; padding: 40px 48px 36px; background: #fff; border: 1px solid #e3e6ea; border-radius: 12px; }
h1 { margin: 0 0 6px; font-size: 30px; line-height: 1.3; overflow-wrap: anywhere; }
.meta { margin: 0 0 26px; color: #6e7781; font-size: 13px; }
article h1, article h2, article h3, article h4 { margin: 1.3em 0 0.5em; line-height: 1.35; }
article h1 { font-size: 26px; } article h2 { font-size: 22px; } article h3 { font-size: 18px; } article h4 { font-size: 16px; }
article p { margin: 0 0 0.9em; white-space: pre-wrap; overflow-wrap: anywhere; }
article ul, article ol { margin: 0 0 0.9em; padding-left: 1.7em; }
article li { margin: 0.2em 0; white-space: pre-wrap; }
article blockquote { margin: 0.8em 0; padding: 0.1em 1em; border-left: 4px solid #d0d7de; color: #57606a; }
article pre { margin: 0.8em 0; padding: 12px 14px; overflow-x: auto; background: #f6f8fa; border: 1px solid #e3e6ea; border-radius: 8px; font-size: 13.5px; line-height: 1.6; }
article code { padding: 0.12em 0.35em; background: #f0f2f4; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
article pre code { padding: 0; background: transparent; font-size: 1em; }
article img { display: block; max-width: 100%; height: auto; margin: 10px 0; border-radius: 6px; }
article a { color: #0969da; text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
article hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.4em 0; }
.missing { color: #8c959f; }
.link { color: #57606a; text-decoration: underline dotted; }
@media (max-width: 720px) { body { background: #fff; } .page { margin: 0; padding: 22px 18px 30px; border: 0; border-radius: 0; } h1 { font-size: 25px; } }
@media print { body { background: #fff; } .page { margin: 0; padding: 0; border: 0; max-width: none; } article pre { white-space: pre-wrap; } }`
      return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${style}</style>
</head>
<body>
<main class="page">
<h1>${escapeHtml(title)}</h1>
<div class="meta">导出自「${escapeHtml(t('page.title'))}」 · ${escapeHtml(exportedAt)}</div>
<article>
${bodyHtml}
</article>
</main>
</body>
</html>
`
    }

    function shareFileName(title, extension = 'html') {
      const base = String(title || '').replace(/[\\/:*?"<>|\n\r\t]/g, '_').trim().slice(0, 60) || '未命名笔记'
      const date = new Date()
      const pad = value => String(value).padStart(2, '0')
      return `${base}-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.${extension}`
    }

    // -----------------------------------------------------------------------
    // Notes store (module-level per plugin instance, survives panel switches)
    // -----------------------------------------------------------------------

    /**
     * Owns the in-memory notes plus the debounced autosave queue. Created once
     * in `apply` so leaving the page (main slot switch) keeps pending edits
     * alive, and disposed only when the plugin itself unloads.
     */
    function createNotesStore() {
      let state = {
        status: 'idle', // idle | loading | ready | error
        notes: [],
        folders: [],
        loadError: null,
        pendingIds: [],
        saving: false,
        saveError: null,
      }
      const listeners = new Set()
      const pending = new Set()
      let timer = null
      let loadTask = null
      let flushTask = null
      let disposed = false

      function getSnapshot() { return state }

      function subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }

      function patch(next) {
        state = Object.assign({}, state, next)
        for (const listener of Array.from(listeners)) {
          try { listener() } catch { /* a broken subscriber must not break saving */ }
        }
      }

      function ensureLoaded() {
        if (disposed) return Promise.resolve()
        if (state.status === 'ready') return Promise.resolve()
        if (loadTask !== null) return loadTask
        patch({ status: 'loading', loadError: null })
        loadTask = (async () => {
          try {
            const { notes, folders } = await apiList()
            pending.clear()
            patch({ status: 'ready', notes, folders, loadError: null, pendingIds: [], saveError: null })
          } catch (error) {
            patch({ status: 'error', loadError: failureInfo(error) })
          } finally {
            loadTask = null
          }
        })()
        return loadTask
      }

      function scheduleSave(delay) {
        if (disposed) return
        if (timer !== null) clearTimeout(timer)
        timer = setTimeout(() => { timer = null; void flush() }, delay === undefined ? SAVE_DELAY_MS : delay)
      }

      function edit(id, fields) {
        if (disposed) return
        const index = state.notes.findIndex(note => note.id === id)
        if (index === -1) return
        const current = state.notes[index]
        const title = fields.title === undefined ? current.title : fields.title
        const body = fields.body === undefined ? current.body : fields.body
        const folder = fields.folder === undefined ? (current.folder || '') : fields.folder
        const pinned = fields.pinned === undefined ? current.pinned === true : fields.pinned === true
        const tags = fields.tags === undefined ? (Array.isArray(current.tags) ? current.tags : []) : fields.tags
        if (title === current.title && body === current.body && folder === (current.folder || '')
          && pinned === (current.pinned === true) && sameTags(tags, current.tags)) return
        // Mirror the Host: an edit is always the newest stamp, even when the
        // wall clock ties with another note, so the list moves it to the top now.
        const newest = state.notes.reduce((max, item) => Math.max(max, item.updatedAt), 0)
        const next = {
          id: current.id,
          title,
          body,
          folder,
          pinned,
          tags,
          createdAt: current.createdAt,
          updatedAt: Math.max(Date.now(), current.updatedAt + 1, newest + 1),
        }
        const notes = state.notes.slice()
        notes[index] = next
        pending.add(id)
        patch({ notes, pendingIds: Array.from(pending), saveError: null })
        scheduleSave()
      }

      async function runFlush(options) {
        patch({ saving: true, saveError: null })
        try {
          const ids = Array.from(pending)
          for (const id of ids) {
            if (!pending.has(id)) continue
            const note = state.notes.find(item => item.id === id)
            if (note === undefined) { pending.delete(id); continue }
            const title = note.title
            const body = note.body
            const folder = note.folder || ''
            const pinned = note.pinned === true
            const tags = Array.isArray(note.tags) ? note.tags : []
            let saved
            try {
              saved = await apiUpdate({ id, title, body, folder, pinned, tags }, options)
            } catch (error) {
              patch({ saving: false, pendingIds: Array.from(pending), saveError: failureInfo(error) })
              return
            }
            const current = state.notes.find(item => item.id === id)
            if (current !== undefined && current.title === title && current.body === body
              && (current.folder || '') === folder && (current.pinned === true) === pinned
              && sameTags(current.tags, tags)) {
              // Only acknowledge the snapshot we actually sent; edits made
              // while the request was in flight stay pending for the next pass.
              pending.delete(id)
              const nextNotes = state.notes.map(item => item.id === id
                ? {
                  id: current.id, title: current.title, body: current.body, folder: current.folder || '',
                  pinned: saved.pinned === true,
                  tags: Array.isArray(saved.tags) ? saved.tags : [],
                  createdAt: saved.createdAt, updatedAt: saved.updatedAt,
                }
                : item)
              const nextFolders = saved.folder && !state.folders.includes(saved.folder)
                ? state.folders.concat(saved.folder)
                : state.folders
              patch({ notes: nextNotes, folders: nextFolders, pendingIds: Array.from(pending) })
            }
          }
          patch({ saving: false, pendingIds: Array.from(pending) })
          if (pending.size > 0) scheduleSave(0)
        } catch (error) {
          patch({ saving: false, pendingIds: Array.from(pending), saveError: failureInfo(error) })
        }
      }

      function flush(options) {
        if (timer !== null) { clearTimeout(timer); timer = null }
        if (flushTask !== null) return flushTask
        if (pending.size === 0) return Promise.resolve()
        flushTask = runFlush(options).finally(() => { flushTask = null })
        return flushTask
      }

      async function create(fields) {
        const note = await apiCreate({
          title: fields && typeof fields.title === 'string' ? fields.title : '',
          body: fields && typeof fields.body === 'string' ? fields.body : '',
          folder: fields && typeof fields.folder === 'string' ? fields.folder : '',
          pinned: fields && fields.pinned === true,
          tags: fields && Array.isArray(fields.tags) ? fields.tags : [],
        })
        const folders = note.folder !== '' && !state.folders.includes(note.folder)
          ? state.folders.concat(note.folder)
          : state.folders
        patch({ notes: state.notes.concat([note]), folders, pendingIds: Array.from(pending) })
        return note
      }

      async function createFolder(path) {
        const folders = await apiCreateFolder(path)
        patch({ folders })
        return folders
      }

      async function deleteFolder(path) {
        if (pending.size > 0 || flushTask !== null) await flush()
        const result = await apiDeleteFolder(path)
        const notes = state.notes.map(note => {
          const folder = note.folder || ''
          if (folder === path || folder.startsWith(path + '/')) {
            return Object.assign({}, note, { folder: result.parent })
          }
          return note
        })
        patch({ notes, folders: result.folders })
        return result
      }

      async function remove(id) {
        // Let an in-flight or debounced save of this note finish first; the
        // Host serializes operations, so the delete then lands after it.
        if (pending.has(id) || flushTask !== null) await flush()
        await apiDelete(id)
        pending.delete(id)
        patch({
          notes: state.notes.filter(note => note.id !== id),
          pendingIds: Array.from(pending),
          // A failed save for the note that was just deleted is no longer
          // actionable; keep the error only while other edits are still pending.
          saveError: pending.size === 0 ? null : state.saveError,
        })
      }

      function retrySave() {
        if (disposed) return Promise.resolve()
        patch({ saveError: null })
        return flush()
      }

      function dispose() {
        if (timer !== null) { clearTimeout(timer); timer = null }
        // Best effort: the Host route may still be registered for a moment.
        if (!disposed && pending.size > 0) void flush({ keepalive: true })
        disposed = true
        listeners.clear()
      }

      return { getSnapshot, subscribe, ensureLoaded, edit, flush, retrySave, create, createFolder, deleteFolder, remove, dispose }
    }

    // -----------------------------------------------------------------------
    // Presentation helpers
    // -----------------------------------------------------------------------

    function noteMatches(note, needle) {
      return note.title.toLowerCase().includes(needle)
        || note.body.toLowerCase().includes(needle)
        || (Array.isArray(note.tags) && note.tags.some(tag => tag.toLowerCase().includes(needle)))
    }

    function sameTags(a, b) {
      const left = Array.isArray(a) ? a : []
      const right = Array.isArray(b) ? b : []
      return left.length === right.length && left.every((tag, index) => tag === right[index])
    }

    /** A folder contains its own notes and every descendant folder's notes. */
    function noteInFolder(note, folder) {
      const value = typeof note.folder === 'string' ? note.folder : ''
      return value === folder || value.startsWith(folder + '/')
    }

    /** Build ordered folder rows (parents included) from stored folders and note fields. */
    function buildFolderRows(folders, notes) {
      const rows = []
      const seen = new Set()
      function add(path) {
        if (typeof path !== 'string') return
        const parts = path.split('/').map(part => part.trim()).filter(Boolean)
        let prefix = ''
        for (let depth = 0; depth < parts.length; depth += 1) {
          const part = parts[depth]
          prefix = prefix === '' ? part : prefix + '/' + part
          if (seen.has(prefix)) continue
          seen.add(prefix)
          rows.push({ path: prefix, name: part, depth })
        }
      }
      for (const folder of folders || []) add(folder)
      for (const note of notes || []) add(note.folder || '')
      return rows
    }

    function sortNotes(notes) {
      return notes.slice().sort((a, b) =>
        (Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
        || (b.updatedAt - a.updatedAt) || (b.createdAt - a.createdAt))
    }

    /** Plain-text list preview: drop code fences, Markdown marks and extra whitespace. */
    function previewOf(body) {
      const source = String(body || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_~>#|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      return source.length > 140 ? `${source.slice(0, 140).trimEnd()}…` : source
    }

    /** Plain-text preview centred on the first search hit (falls back to the top). */
    function searchPreviewOf(body, needle) {
      if (needle === '') return previewOf(body)
      const plain = String(body || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_~>#|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const at = plain.toLowerCase().indexOf(needle)
      if (at === -1) return previewOf(body)
      const start = Math.max(0, at - 28)
      const end = Math.min(plain.length, at + needle.length + 92)
      return `${start > 0 ? '…' : ''}${plain.slice(start, end).trim()}${end < plain.length ? '…' : ''}`
    }

    /** Split text at case-insensitive needle occurrences into React text/mark nodes. */
    function highlightNodes(text, needle) {
      if (needle === '' || text === '') return text
      const lower = text.toLowerCase()
      const parts = []
      let from = 0
      while (from < text.length) {
        const at = lower.indexOf(needle, from)
        if (at === -1) break
        if (at > from) parts.push(text.slice(from, at))
        parts.push(h('mark', { key: `${at}-${parts.length}`, className: 'dwn-mark' }, text.slice(at, at + needle.length)))
        from = at + needle.length
      }
      if (from < text.length) parts.push(text.slice(from))
      return parts.length === 0 ? text : parts
    }

    function pad2(value) { return String(value).padStart(2, '0') }

    /** Compact local time for the list: today -> HH:mm, same year -> MM-DD HH:mm, else YYYY-MM-DD. */
    function formatShortTime(timestamp) {
      const date = new Date(timestamp)
      if (!Number.isFinite(date.getTime())) return ''
      const now = new Date()
      const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
      if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) return time
      if (date.getFullYear() === now.getFullYear()) return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${time}`
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    function fullTime(timestamp) {
      const date = new Date(timestamp)
      return Number.isFinite(date.getTime()) ? date.toLocaleString() : ''
    }

    /** ISO value for a <time> element; undefined when a hand-edited stamp is not a valid date. */
    function isoTime(timestamp) {
      const date = new Date(timestamp)
      return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
    }

    // -----------------------------------------------------------------------
    // Components
    // -----------------------------------------------------------------------

    /** The sidebar icon. The sidebar owns the button, label, tooltip and selected state. */
    function NotesPanelIcon({ size, active }) {
      return h('svg', {
        'data-dsh-panel-entry': PANEL_ID,
        viewBox: '0 0 16 16', width: size || 16, height: size || 16, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      },
      h('rect', {
        x: 3, y: 2, width: 10, height: 12, rx: 1.9,
        fill: active ? 'currentColor' : 'none', fillOpacity: active ? 0.14 : undefined,
      }),
      h('path', { d: 'M5.4 5.6h5.2M5.4 8.2h5.2M5.4 10.8h3.2' }))
    }

    function PageHeader({ t, onBack }) {
      return h('header', { className: 'dwn-header', 'data-window-drag': '' },
        h('div', { className: 'dwn-heading' },
          h('span', { className: 'dwn-heading-icon', 'aria-hidden': true }, h(Glyph, { name: 'notebook', size: 18 })),
          h('div', { className: 'dwn-heading-text' },
            h('h1', { id: 'dwn-page-title', className: 'dwn-title' }, t('page.title')),
            h('p', { className: 'dwn-subtitle' }, t('page.subtitle')))),
        h('div', { className: 'dwn-header-actions' },
          h('button', { type: 'button', className: 'dwn-btn dwn-btn-outline', onClick: onBack },
            h(Glyph, { name: 'back', size: 14 }),
            h('span', null, t('back')))))
    }

    function SaveStatus({ t, saving, pendingCount, error, onRetry }) {
      if (error) {
        return h('span', { className: 'dwn-save dwn-save-error', role: 'status' },
          h(Glyph, { name: 'alert', size: 13 }),
          h('span', null, t('save.failed', { message: errorText(t, error) })),
          h('button', { type: 'button', className: 'dwn-save-retry', onClick: onRetry }, t('save.retry')))
      }
      if (saving || pendingCount > 0) {
        return h('span', { className: 'dwn-save dwn-save-pending', role: 'status' },
          h(Glyph, { name: 'clock', size: 13 }),
          h('span', null, t('save.pending')))
      }
      return h('span', { className: 'dwn-save dwn-save-done', role: 'status' },
        h(Glyph, { name: 'check', size: 13 }),
        h('span', null, t('save.done')))
    }

    function EmptyState({ glyph, title, desc, action }) {
      return h('div', { className: 'dwn-empty' },
        h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: glyph, size: 24, strokeWidth: 1.25 })),
        h('h2', null, title),
        h('p', null, desc),
        action || null)
    }

    /**
     * Comma-separated tag input. Commits on blur / Enter so typing a comma does
     * not get rewritten while the user is still entering tags.
     */
    function TagsEditor({ t, note, onEdit, disabled }) {
      const [draft, setDraft] = useState(Array.isArray(note.tags) ? note.tags.join(', ') : '')

      function commit() {
        const tags = draft.split(/[,，]/).map(tag => tag.trim().replace(/^#+/, '').trim()).filter(Boolean)
        const unique = []
        const seen = new Set()
        for (const tag of tags) {
          const key = tag.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          unique.push(tag)
        }
        if (!sameTags(unique, Array.isArray(note.tags) ? note.tags : [])) onEdit({ tags: unique })
      }

      return h('div', { className: 'dwn-tags-row' },
        h('label', { className: 'dwn-tags-pick' },
          h('span', { className: 'dwn-tags-label' }, t('tags.label')),
          h('input', {
            className: 'dwn-tags-input', type: 'text', value: draft,
            placeholder: t('tags.placeholder'), 'aria-label': t('tags.label'),
            autoComplete: 'off', spellCheck: false, disabled,
            onChange: event => setDraft(event.currentTarget.value),
            onBlur: commit,
            onKeyDown: event => {
              if (event.key === 'Enter' && !event.nativeEvent?.isComposing) {
                event.preventDefault()
                event.currentTarget.blur()
              }
            },
          })))
    }

    function EditorPane(props) {
      const {
        t, note, mode, setMode, saving, pendingCount, saveError, onRetrySave,
        confirmingDelete, deleting, deleteError, onRequestDelete, onCancelDelete, onConfirmDelete,
        onEdit, onTitleKeyDown, titleRef, bodyRef, deleteBtnRef, cancelDeleteRef, folders,
        onShare, sharing, shareError, onExportPdf, exportingPdf, pdfError,
      } = props
      const preview = useMemo(() => (mode === 'preview' ? renderMarkdownBlocks(parseMarkdown(note.body), 'md') : null), [mode, note.body])
      const modeName = mode === 'preview' ? 'preview' : 'edit'
      const folderOptions = folders.includes(note.folder) ? folders : folders.concat(note.folder || '')
      const [attachBusy, setAttachBusy] = useState(false)
      const [attachError, setAttachError] = useState(null)
      const fileInputRef = useRef(null)

      function insertSnippet(snippet) {
        const area = bodyRef.current
        const source = note.body || ''
        const start = area !== null && typeof area.selectionStart === 'number' ? area.selectionStart : source.length
        const end = area !== null && typeof area.selectionEnd === 'number' ? area.selectionEnd : start
        const before = source.slice(0, start)
        const after = source.slice(end)
        const lead = before !== '' && !before.endsWith('\n') ? '\n' : ''
        const trail = after !== '' && !after.startsWith('\n') ? '\n' : ''
        onEdit({ body: before + lead + snippet + trail + after })
        const cursor = before.length + lead.length + snippet.length
        window.setTimeout(() => {
          const target = bodyRef.current
          if (target === null) return
          target.focus()
          try { target.setSelectionRange(cursor, cursor) } catch { /* optional */ }
        }, 0)
      }

      async function addFiles(files) {
        if (!Array.isArray(files) || files.length === 0) return
        setAttachError(null)
        setAttachBusy(true)
        try {
          const snippets = []
          for (const file of files) {
            if (file.size > MAX_ATTACHMENT_BYTES) {
              setAttachError({ code: 'too-large', name: file.name || '附件' })
              continue
            }
            const attachment = await apiAddAttachment(note.id, file)
            const label = String(file.name || '附件').replace(/[\[\]\n\r]/g, ' ').trim() || '附件'
            if ((attachment.mime || file.type || '').startsWith('image/')) {
              snippets.push(`![${label}](${ATTACHMENT_PREFIX}${attachment.id})`)
            } else {
              snippets.push(`[📎 ${label}](${ATTACHMENT_PREFIX}${attachment.id})`)
            }
          }
          if (snippets.length > 0) {
            insertSnippet(snippets.join('\n'))
            if (snippets.some(snippet => snippet.startsWith('!['))) {
              // Show the pasted image right away instead of leaving the raw
              // Markdown image reference in the editor.
              window.setTimeout(() => setMode('preview'), 80)
            }
          }
        } catch (error) {
          setAttachError(failureInfo(error))
        } finally {
          setAttachBusy(false)
        }
      }

      function pasteAttachments(event) {
        const clipboard = event.clipboardData
        if (clipboard === null || clipboard === undefined) return
        const files = []
        if (clipboard.files !== null && clipboard.files !== undefined) files.push(...Array.from(clipboard.files))
        if (files.length === 0 && clipboard.items !== null && clipboard.items !== undefined) {
          for (const item of Array.from(clipboard.items)) {
            if (item.kind !== 'file') continue
            const file = item.getAsFile()
            if (file !== null) files.push(file)
          }
        }
        if (files.length === 0) return
        event.preventDefault()
        void addFiles(files)
      }

      return h('div', { className: 'dwn-editor' },
        h('input', {
          ref: fileInputRef, type: 'file', multiple: true, className: 'dwn-file-input',
          tabIndex: -1, 'aria-hidden': true,
          onChange: event => {
            const files = Array.from(event.currentTarget.files || [])
            event.currentTarget.value = ''
            void addFiles(files)
          },
        }),
        h('div', { className: 'dwn-editor-head' },
          h('input', {
            ref: titleRef,
            className: 'dwn-title-input',
            type: 'text',
            value: note.title,
            placeholder: t('editor.title.placeholder'),
            'aria-label': t('editor.title.label'),
            autoComplete: 'off',
            disabled: deleting,
            onChange: event => onEdit({ title: event.currentTarget.value }),
            onKeyDown: onTitleKeyDown,
          }),
          h('div', { className: 'dwn-editor-tools' },
            h('div', { className: 'dwn-tabs', role: 'group', 'aria-label': t('editor.view.label') },
              h('button', {
                type: 'button', className: 'dwn-tab', 'aria-pressed': mode === 'edit',
                onClick: () => setMode('edit'), disabled: deleting,
              }, t('editor.view.edit')),
              h('button', {
                type: 'button', className: 'dwn-tab', 'aria-pressed': mode === 'preview',
                onClick: () => setMode('preview'), disabled: deleting,
              }, t('editor.view.preview'))),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-ghost dwn-attach-btn',
              onClick: () => { if (fileInputRef.current !== null) fileInputRef.current.click() },
              disabled: deleting || attachBusy,
              title: t('attach.action'), 'aria-label': t('attach.action'),
            }, h(Glyph, { name: 'attach', size: 14 }),
              h('span', null, attachBusy ? t('attach.uploading') : t('attach.action'))),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-ghost dwn-share-btn',
              onClick: onShare, disabled: deleting || sharing,
              title: t('share.action'), 'aria-label': t('share.action'),
            }, h(Glyph, { name: 'share', size: 14 }),
              h('span', null, sharing ? t('share.working') : t('share.action'))),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-ghost dwn-pdf-btn',
              onClick: onExportPdf, disabled: deleting || exportingPdf,
              title: t('pdf.action'), 'aria-label': t('pdf.action'),
            }, h(Glyph, { name: 'printer', size: 14 }),
              h('span', null, exportingPdf ? t('pdf.working') : t('pdf.action'))),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-ghost dwn-pin-btn',
              'aria-pressed': note.pinned === true,
              'aria-label': note.pinned ? t('pin.unpin') : t('pin.action'),
              title: note.pinned ? t('pin.unpin') : t('pin.action'),
              onClick: () => onEdit({ pinned: note.pinned !== true }),
              disabled: deleting,
            }, h(Glyph, { name: 'pin', size: 14 }),
              h('span', null, note.pinned ? t('pin.unpin') : t('pin.action'))),
            h('button', {
              ref: deleteBtnRef, type: 'button', className: 'dwn-btn dwn-btn-ghost dwn-delete-btn',
              onClick: onRequestDelete, disabled: deleting, 'aria-label': t('delete.action'), title: t('delete.action'),
            }, h(Glyph, { name: 'trash', size: 14 }), h('span', null, t('delete.action')))),
          h('div', { className: 'dwn-editor-meta' },
            h(SaveStatus, { t, saving, pendingCount, error: saveError, onRetry: onRetrySave }),
            h('label', { className: 'dwn-folder-pick' },
              h('span', { className: 'dwn-folder-pick-label' }, t('folder.select')),
              h('select', {
                className: 'dwn-folder-select',
                value: note.folder || '',
                disabled: deleting,
                'aria-label': t('folder.select'),
                onChange: event => onEdit({ folder: event.currentTarget.value }),
              },
                h('option', { value: '' }, t('folder.root')),
                folderOptions.filter(Boolean).map(folder =>
                  h('option', { key: folder, value: folder }, folder.split('/').join(' / '))))),
            h('span', { className: 'dwn-editor-updated', title: fullTime(note.updatedAt) },
              t('editor.updatedAt', { time: formatShortTime(note.updatedAt) })))),
        h(TagsEditor, { key: note.id, t, note, onEdit, disabled: deleting }),
        attachError === null ? null : h('div', { className: 'dwn-alert dwn-alert-inline', role: 'alert' },
          h('span', null, attachError.code === 'too-large'
            ? t('attach.tooLarge', { name: attachError.name || '' })
            : t('attach.failed', { message: errorText(t, attachError) }))),
        shareError === null ? null : h('div', { className: 'dwn-alert dwn-alert-inline', role: 'alert' },
          h('span', null, t('share.failed', { message: errorText(t, shareError) }))),
        pdfError === null ? null : h('div', { className: 'dwn-alert dwn-alert-inline', role: 'alert' },
          h('span', null, t('pdf.failed', { message: errorText(t, pdfError) }))),
        confirmingDelete ? h('div', {
          className: 'dwn-confirm', role: 'alertdialog',
          'aria-labelledby': 'dwn-confirm-title', 'aria-describedby': 'dwn-confirm-desc',
        },
        h('div', { className: 'dwn-confirm-text' },
          h('p', { id: 'dwn-confirm-title', className: 'dwn-confirm-title' }, t('delete.confirmTitle')),
          h('p', { id: 'dwn-confirm-desc', className: 'dwn-confirm-desc' }, t('delete.confirmDesc'))),
        h('div', { className: 'dwn-confirm-actions' },
          h('button', { ref: cancelDeleteRef, type: 'button', className: 'dwn-btn dwn-btn-outline', onClick: onCancelDelete, disabled: deleting }, t('delete.cancel')),
          h('button', { type: 'button', className: 'dwn-btn dwn-btn-danger-fill', onClick: onConfirmDelete, disabled: deleting },
            deleting ? t('delete.deleting') : t('delete.confirm')))) : null,
        deleteError ? h('div', { className: 'dwn-alert', role: 'alert' },
          h(Glyph, { name: 'alert', size: 14 }),
          h('span', null, t('delete.failed', { message: errorText(t, deleteError) }))) : null,
        h('div', { className: 'dwn-editor-body' },
          modeName === 'edit'
            ? h('textarea', {
              key: note.id + '-edit',
              ref: bodyRef,
              className: 'dwn-textarea',
              value: note.body,
              placeholder: t('editor.body.placeholder'),
              'aria-label': t('editor.body.label'),
              spellCheck: false,
              autoComplete: 'off',
              disabled: deleting,
              onChange: event => onEdit({ body: event.currentTarget.value }),
              onPaste: pasteAttachments,
            })
            : (note.body.trim() === ''
              ? h('div', { className: 'dwn-preview-empty' }, t('editor.preview.empty'))
              : h('div', { key: note.id + '-preview', className: 'dwn-preview-scroll' },
                h('article', { className: 'dwn-md', 'aria-label': t('editor.preview.label') }, preview)))),
        h('div', { className: 'dwn-editor-foot' }, h('span', null, t('editor.hint'))))
    }

    /**
     * The full main-area page. Global (root-scoped), not bound to any Session:
     * switching sessions never changes what the notes page shows.
     */
    function NotesPage(props) {
      const { t, store, openConversation } = props
      const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)

      const [selectedId, setSelectedId] = useState(null)
      const [query, setQuery] = useState('')
      const [folderFilter, setFolderFilter] = useState(null)
      const [newFolderOpen, setNewFolderOpen] = useState(false)
      const [newFolderDraft, setNewFolderDraft] = useState('')
      const [folderBusy, setFolderBusy] = useState(false)
      const [folderError, setFolderError] = useState(null)
      const [tagFilter, setTagFilter] = useState(null)
      const [confirmFolderDelete, setConfirmFolderDelete] = useState(null)
      const [folderDeleteBusy, setFolderDeleteBusy] = useState(false)
      const [folderDeleteError, setFolderDeleteError] = useState(null)
      const [mode, setMode] = useState('edit')
      const [creating, setCreating] = useState(false)
      const [createError, setCreateError] = useState(null)
      const [confirmingDelete, setConfirmingDelete] = useState(false)
      const [deleting, setDeleting] = useState(false)
      const [deleteError, setDeleteError] = useState(null)
      const [sharing, setSharing] = useState(false)
      const [shareError, setShareError] = useState(null)
      const [exportingPdf, setExportingPdf] = useState(false)
      const [pdfError, setPdfError] = useState(null)

      const creatingRef = useRef(false)
      const focusTitleRef = useRef(null)
      const focusDeleteAfterCancelRef = useRef(false)
      const searchRef = useRef(null)
      const titleRef = useRef(null)
      const bodyRef = useRef(null)
      const deleteBtnRef = useRef(null)
      const cancelDeleteRef = useRef(null)
      const newFolderRef = useRef(null)
      const downloadRef = useRef(null)

      const sorted = useMemo(() => sortNotes(snap.notes), [snap.notes])
      const folderRows = useMemo(() => buildFolderRows(snap.folders, sorted), [snap.folders, sorted])
      const folderCounts = useMemo(() => {
        const counts = new Map()
        for (const note of sorted) {
          const folder = typeof note.folder === 'string' ? note.folder : ''
          if (folder === '') continue
          let prefix = ''
          for (const part of folder.split('/')) {
            prefix = prefix === '' ? part : prefix + '/' + part
            counts.set(prefix, (counts.get(prefix) || 0) + 1)
          }
        }
        return counts
      }, [sorted])
      const allTags = useMemo(() => {
        const counts = new Map()
        for (const note of sorted) {
          for (const tag of (Array.isArray(note.tags) ? note.tags : [])) {
            counts.set(tag, (counts.get(tag) || 0) + 1)
          }
        }
        return Array.from(counts.entries()).sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
      }, [sorted])
      const needle = query.trim().toLowerCase()
      const folderNotes = useMemo(
        () => (folderFilter === null ? sorted : sorted.filter(note => noteInFolder(note, folderFilter))),
        [sorted, folderFilter])
      const scopeNotes = useMemo(
        () => (tagFilter === null
          ? folderNotes
          : folderNotes.filter(note => Array.isArray(note.tags) && note.tags.includes(tagFilter))),
        [folderNotes, tagFilter])
      const filtered = useMemo(
        () => (needle === '' ? scopeNotes : scopeNotes.filter(note => noteMatches(note, needle))),
        [scopeNotes, needle])
      const selected = selectedId === null ? undefined : snap.notes.find(note => note.id === selectedId)

      // Load once when the page first appears; reopening the page reuses the
      // store's notes, so pending saves and selection are not disturbed.
      useEffect(() => { void store.ensureLoaded() }, [store])

      // Do not leave the last keystrokes sitting in the debounce timer when
      // the page is hidden or closed, or when the user leaves the page.
      useEffect(() => {
        const flushNow = () => { void store.flush({ keepalive: true }) }
        const onVisibilityChange = () => {
          if (document.visibilityState === 'hidden') flushNow()
        }
        window.addEventListener('pagehide', flushNow)
        document.addEventListener('visibilitychange', onVisibilityChange)
        return () => {
          window.removeEventListener('pagehide', flushNow)
          document.removeEventListener('visibilitychange', onVisibilityChange)
          flushNow()
        }
      }, [store])

      // Keep a valid selection: when the selected note disappeared (deleted,
      // or filtered out by search / a folder switch) select the first visible note.
      useEffect(() => {
        if (snap.status !== 'ready') return
        if (selectedId !== null && filtered.some(note => note.id === selectedId)) return
        const next = filtered.length > 0 ? filtered[0].id : null
        setSelectedId(previous => (previous === next ? previous : next))
      }, [snap.status, selectedId, filtered])

      // A tag filter disappears when its last note no longer carries that tag.
      useEffect(() => {
        if (tagFilter !== null && !sorted.some(note => Array.isArray(note.tags) && note.tags.includes(tagFilter))) {
          setTagFilter(null)
        }
      }, [sorted, tagFilter])

      // Move focus into the title right after "New note" selects the new note.
      useEffect(() => {
        if (focusTitleRef.current === null || focusTitleRef.current !== selectedId) return
        focusTitleRef.current = null
        const input = titleRef.current
        if (input !== null) {
          input.focus()
          try { input.select() } catch { /* select is optional */ }
        }
      }, [selectedId])

      // Focus the inline folder-name field as soon as it is opened.
      useEffect(() => {
        if (newFolderOpen && newFolderRef.current !== null) newFolderRef.current.focus()
      }, [newFolderOpen])

      // Reset per-note delete UI whenever selection changes.
      useEffect(() => {
        setConfirmingDelete(false)
        setDeleteError(null)
        setShareError(null)
        setPdfError(null)
      }, [selectedId])

      // Move focus to the cancel button while the delete confirmation is open,
      // and back to Delete when it closes via Cancel / Escape.
      useEffect(() => {
        if (confirmingDelete) {
          const target = cancelDeleteRef.current
          if (target !== null) target.focus()
        } else if (focusDeleteAfterCancelRef.current) {
          focusDeleteAfterCancelRef.current = false
          const target = deleteBtnRef.current
          if (target !== null) target.focus()
        }
      }, [confirmingDelete])

      // Escape cancels the inline delete confirmation before any global shortcut sees it.
      useEffect(() => {
        if (!confirmingDelete) return undefined
        const onKeyDown = event => {
          if (event.key !== 'Escape' || deleting) return
          event.preventDefault()
          event.stopPropagation()
          focusDeleteAfterCancelRef.current = true
          setConfirmingDelete(false)
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [confirmingDelete, deleting])

      function handleQueryChange(event) {
        const value = event.currentTarget.value
        setQuery(value)
        const nextNeedle = value.trim().toLowerCase()
        if (selectedId === null) return
        const current = snap.notes.find(note => note.id === selectedId)
        if (current !== undefined && (nextNeedle === '' || noteMatches(current, nextNeedle))) return
        const next = nextNeedle === '' ? scopeNotes[0] : scopeNotes.find(note => noteMatches(note, nextNeedle))
        setSelectedId(next === undefined ? null : next.id)
      }

      function clearSearch() {
        setQuery('')
        const current = selectedId === null ? undefined : scopeNotes.find(note => note.id === selectedId)
        if (current === undefined) setSelectedId(scopeNotes.length > 0 ? scopeNotes[0].id : null)
        const input = searchRef.current
        if (input !== null) input.focus()
      }

      async function handleCreate() {
        if (creatingRef.current || snap.status !== 'ready') return
        creatingRef.current = true
        setCreating(true)
        setCreateError(null)
        try {
          const note = await store.create({
            folder: folderFilter === null ? '' : folderFilter,
            tags: tagFilter === null ? [] : [tagFilter],
          })
          setQuery('')
          setTagFilter(null)
          setMode('edit')
          focusTitleRef.current = note.id
          setSelectedId(note.id)
        } catch (error) {
          setCreateError(failureInfo(error))
        } finally {
          creatingRef.current = false
          setCreating(false)
        }
      }

      async function handleCreateFolder(event) {
        event.preventDefault()
        if (folderBusy) return
        const name = newFolderDraft.trim()
        if (name === '') return
        const path = folderFilter === null ? name : folderFilter + '/' + name
        setFolderBusy(true)
        setFolderError(null)
        try {
          await store.createFolder(path)
          setFolderFilter(path)
          setNewFolderOpen(false)
          setNewFolderDraft('')
        } catch (error) {
          setFolderError(failureInfo(error))
        } finally {
          setFolderBusy(false)
        }
      }

      function toggleNewFolder() {
        setFolderError(null)
        setNewFolderDraft('')
        setNewFolderOpen(open => !open)
        setConfirmFolderDelete(null)
        setFolderDeleteError(null)
      }

      function requestDeleteFolder(path) {
        setConfirmFolderDelete(path)
        setFolderDeleteError(null)
        setNewFolderOpen(false)
      }

      function cancelDeleteFolder() {
        if (folderDeleteBusy) return
        setConfirmFolderDelete(null)
        setFolderDeleteError(null)
      }

      async function handleDeleteFolder() {
        if (confirmFolderDelete === null || folderDeleteBusy) return
        const path = confirmFolderDelete
        setFolderDeleteBusy(true)
        setFolderDeleteError(null)
        try {
          const result = await store.deleteFolder(path)
          if (folderFilter !== null && (folderFilter === path || folderFilter.startsWith(path + '/'))) {
            setFolderFilter(result.parent)
          }
          setConfirmFolderDelete(null)
        } catch (error) {
          setFolderDeleteError(failureInfo(error))
        } finally {
          setFolderDeleteBusy(false)
        }
      }

      async function handleConfirmDelete() {
        if (deleting || selected === undefined) return
        setDeleting(true)
        setDeleteError(null)
        const deletingId = selected.id
        try {
          await store.remove(deletingId)
          setConfirmingDelete(false)
          const pool = filtered.filter(note => note.id !== deletingId)
          setSelectedId(pool.length > 0 ? pool[0].id : null)
        } catch (error) {
          setDeleteError(failureInfo(error))
        } finally {
          setDeleting(false)
        }
      }

      function requestDelete() {
        if (deleting) return
        setDeleteError(null)
        setConfirmingDelete(true)
      }

      function cancelDelete() {
        if (deleting) return
        focusDeleteAfterCancelRef.current = true
        setConfirmingDelete(false)
      }

      function handleTitleKeyDown(event) {
        if (event.key !== 'Enter' || event.shiftKey) return
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        event.preventDefault()
        const target = bodyRef.current
        if (target !== null) target.focus()
      }

      function handleEdit(fields) {
        if (selectedId === null) return
        store.edit(selectedId, fields)
      }

      async function handleShare() {
        if (selected === undefined || sharing) return
        setSharing(true)
        setShareError(null)
        try {
          const html = await buildShareHtml(selected, t)
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const anchor = downloadRef.current
          if (anchor !== null) {
            anchor.href = url
            anchor.download = shareFileName(selected.title)
            anchor.click()
          }
          window.setTimeout(() => URL.revokeObjectURL(url), 5000)
        } catch (error) {
          setShareError(failureInfo(error))
        } finally {
          setSharing(false)
        }
      }

      async function handleExportPdf() {
        if (selected === undefined || exportingPdf) return
        setExportingPdf(true)
        setPdfError(null)
        try {
          const html = await buildShareHtml(selected, t)
          const payload = await apiExportPdf(html)
          const blob = new Blob([base64ToBytes(payload.pdfBase64)], { type: 'application/pdf' })
          const url = URL.createObjectURL(blob)
          const anchor = downloadRef.current
          if (anchor !== null) {
            anchor.href = url
            anchor.download = shareFileName(selected.title, 'pdf')
            anchor.click()
          }
          window.setTimeout(() => URL.revokeObjectURL(url), 5000)
        } catch (error) {
          setPdfError(failureInfo(error))
        } finally {
          setExportingPdf(false)
        }
      }

      // --- sidebar ---------------------------------------------------------

      let sideContent
      if (filtered.length > 0) {
        sideContent = h('ul', { className: 'dwn-list' },
          filtered.map(note => {
            const isSelected = note.id === selectedId
            const preview = searchPreviewOf(note.body, needle)
            const titleText = note.title.trim() === '' ? t('list.untitled') : note.title
            const tags = Array.isArray(note.tags) ? note.tags : []
            return h('li', { key: note.id },
              h('button', {
                type: 'button', className: 'dwn-item', 'aria-current': isSelected ? 'true' : undefined,
                onClick: () => { setSelectedId(note.id) },
              },
              h('span', { className: 'dwn-item-head' },
                h('span', {
                  className: 'dwn-item-title',
                  title: note.title.trim() === '' ? undefined : note.title,
                },
                note.pinned
                  ? h('span', {
                    className: 'dwn-pin-mark', title: t('pin.pinned'), 'aria-label': t('pin.pinned'),
                  }, h(Glyph, { name: 'pin', size: 12 }))
                  : null,
                highlightNodes(titleText, needle)),
                h('time', {
                  className: 'dwn-item-time', dateTime: isoTime(note.updatedAt), title: fullTime(note.updatedAt),
                }, formatShortTime(note.updatedAt))),
              h('span', {
                className: preview === '' ? 'dwn-item-preview dwn-item-preview-empty' : 'dwn-item-preview',
              }, preview === '' ? t('list.bodyEmpty') : highlightNodes(preview, needle)),
              tags.length === 0
                ? null
                : h('span', { className: 'dwn-item-tags' },
                  tags.map(tag => h('span', { key: tag, className: 'dwn-tag-chip' }, `#${tag}`)))))
          }))
      } else if (sorted.length === 0) {
        sideContent = h('div', { className: 'dwn-side-empty' },
          h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'notebook', size: 24, strokeWidth: 1.25 })),
          h('strong', null, t('list.empty.title')),
          h('p', null, t('list.empty.desc')))
      } else if (needle === '' && folderFilter !== null && folderNotes.length === 0) {
        sideContent = h('div', { className: 'dwn-side-empty' },
          h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'folder', size: 24, strokeWidth: 1.25 })),
          h('strong', null, t('folder.empty.title')),
          h('p', null, t('folder.empty.desc')))
      } else if (needle === '' && tagFilter !== null) {
        sideContent = h('div', { className: 'dwn-side-empty' },
          h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'search', size: 24, strokeWidth: 1.25 })),
          h('strong', null, t('tags.empty.title')),
          h('p', null, t('tags.empty.desc')),
          h('button', { type: 'button', className: 'dwn-link-btn', onClick: () => setTagFilter(null) }, t('tags.clear')))
      } else {
        sideContent = h('div', { className: 'dwn-side-empty' },
          h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'search', size: 24, strokeWidth: 1.25 })),
          h('strong', null, t('list.noMatch.title')),
          h('p', null, t('list.noMatch.desc', { query: query.trim() })),
          h('button', { type: 'button', className: 'dwn-link-btn', onClick: clearSearch }, t('search.clear')))
      }

      const confirmFolderCount = confirmFolderDelete === null
        ? 0
        : sorted.filter(note => noteInFolder(note, confirmFolderDelete)).length
      const confirmFolderParent = confirmFolderDelete === null
        ? ''
        : confirmFolderDelete.split('/').slice(0, -1).join('/')
      const confirmFolderTarget = confirmFolderParent === ''
        ? t('folder.root')
        : confirmFolderParent.split('/').join(' / ')

      const folderNavigation = h('div', { className: 'dwn-folders' },
        h('div', { className: 'dwn-folders-head' },
          h('span', { className: 'dwn-folders-title' }, t('folder.label')),
          h('button', {
            type: 'button', className: 'dwn-folder-add',
            onClick: toggleNewFolder, disabled: folderBusy, 'aria-expanded': newFolderOpen,
          }, h(Glyph, { name: 'plus', size: 12 }), h('span', null, t('folder.create')))),
        h('div', { className: 'dwn-folder-list', role: 'group', 'aria-label': t('folder.label') },
          h('button', {
            type: 'button', className: 'dwn-folder-row',
            'aria-current': folderFilter === null ? 'true' : undefined,
            onClick: () => { setFolderFilter(null); setConfirmFolderDelete(null); setFolderDeleteError(null) },
          },
            h(Glyph, { name: 'notebook', size: 13 }),
            h('span', { className: 'dwn-folder-name' }, t('folder.all')),
            h('span', { className: 'dwn-folder-count' }, String(sorted.length))),
          folderRows.map(row => h('div', { key: row.path, className: 'dwn-folder-item' },
            h('button', {
              type: 'button', className: 'dwn-folder-row',
              'aria-current': folderFilter === row.path ? 'true' : undefined,
              onClick: () => {
                setFolderFilter(row.path)
                setConfirmFolderDelete(null)
                setFolderDeleteError(null)
              },
              style: { paddingLeft: `${8 + row.depth * 14}px` },
            },
              h(Glyph, { name: 'folder', size: 13 }),
              h('span', { className: 'dwn-folder-name', title: row.path.split('/').join(' / ') }, row.name),
              h('span', { className: 'dwn-folder-count' }, String(folderCounts.get(row.path) || 0))),
            h('button', {
              type: 'button', className: 'dwn-folder-delete',
              'aria-label': `${t('folder.delete.action')} ${row.name}`,
              title: t('folder.delete.action'),
              onClick: event => { event.stopPropagation(); requestDeleteFolder(row.path) },
            }, h(Glyph, { name: 'trash', size: 12 }))))),
        newFolderOpen
          ? h('form', { className: 'dwn-folder-form', onSubmit: handleCreateFolder },
            h('input', {
              ref: newFolderRef, className: 'dwn-folder-input', type: 'text', value: newFolderDraft,
              placeholder: t('folder.createPlaceholder'), 'aria-label': t('folder.createPlaceholder'),
              autoComplete: 'off', spellCheck: false, disabled: folderBusy,
              onChange: event => setNewFolderDraft(event.currentTarget.value),
            }),
            h('button', {
              type: 'submit', className: 'dwn-btn dwn-btn-primary',
              disabled: folderBusy || newFolderDraft.trim() === '',
            }, folderBusy ? t('folder.creating') : t('folder.createConfirm')),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-outline',
              onClick: toggleNewFolder, disabled: folderBusy,
            }, t('folder.cancel')))
          : null,
        confirmFolderDelete === null
          ? null
          : h('div', {
            className: 'dwn-folder-confirm', role: 'alertdialog', 'aria-label': t('folder.delete.action'),
          },
          h('p', { className: 'dwn-folder-confirm-title' },
            t('folder.delete.title', { name: confirmFolderDelete.split('/').join(' / ') })),
          h('p', { className: 'dwn-folder-confirm-desc' },
            t('folder.delete.desc', { count: confirmFolderCount, target: confirmFolderTarget })),
          h('div', { className: 'dwn-folder-confirm-actions' },
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-outline',
              onClick: cancelDeleteFolder, disabled: folderDeleteBusy,
            }, t('folder.delete.cancel')),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-danger-fill',
              onClick: handleDeleteFolder, disabled: folderDeleteBusy,
            }, folderDeleteBusy ? t('folder.delete.deleting') : t('folder.delete.confirmAction')))),
        folderError === null ? null : h('div', { className: 'dwn-alert', role: 'alert' },
          h('span', null, t('folder.createFailed', { message: errorText(t, folderError) }))),
        folderDeleteError === null ? null : h('div', { className: 'dwn-alert', role: 'alert' },
          h('span', null, t('folder.delete.failed', { message: errorText(t, folderDeleteError) }))))

      const tagNavigation = allTags.length === 0
        ? null
        : h('div', { className: 'dwn-tag-filter' },
          h('div', { className: 'dwn-tag-filter-head' },
            h('span', { className: 'dwn-tag-filter-title' }, t('tags.label')),
            tagFilter === null
              ? null
              : h('button', {
                type: 'button', className: 'dwn-link-btn dwn-tag-filter-clear',
                onClick: () => setTagFilter(null),
              }, t('tags.clear'))),
          h('div', { className: 'dwn-tag-filter-list', role: 'group', 'aria-label': t('tags.label') },
            h('button', {
              type: 'button', className: 'dwn-tag-filter-chip',
              'aria-current': tagFilter === null ? 'true' : undefined,
              onClick: () => setTagFilter(null),
            }, t('tags.all')),
            allTags.map(([tag, count]) => h('button', {
              key: tag, type: 'button', className: 'dwn-tag-filter-chip',
              'aria-current': tagFilter === tag ? 'true' : undefined,
              onClick: () => setTagFilter(tag),
            }, `#${tag} ${count}`))))

      const side = h('aside', { className: 'dwn-side', 'aria-label': t('list.label') },
        h('div', { className: 'dwn-side-top' },
          h('label', { className: 'dwn-search' },
            h('span', { className: 'dwn-search-leading', 'aria-hidden': true }, h(Glyph, { name: 'search', size: 14 })),
            h('input', {
              ref: searchRef, className: 'dwn-search-input', type: 'text', value: query,
              placeholder: t('search.placeholder'), 'aria-label': t('search.label'),
              autoComplete: 'off', spellCheck: false, enterKeyHint: 'search',
              onChange: handleQueryChange,
            }),
            query === '' ? null : h('button', {
              type: 'button', className: 'dwn-search-clear', 'aria-label': t('search.clear'), title: t('search.clear'),
              onClick: event => { event.preventDefault(); clearSearch() },
            }, h(Glyph, { name: 'close', size: 12 }))),
          h('button', {
            type: 'button', className: 'dwn-btn dwn-btn-primary dwn-new-btn',
            onClick: handleCreate, disabled: creating,
          }, h(Glyph, { name: 'plus', size: 14 }), h('span', null, creating ? t('new.creating') : t('new.action'))),
          createError === null ? null : h('div', { className: 'dwn-alert dwn-alert-inline', role: 'alert' },
            h('span', null, t('create.failed', { message: errorText(t, createError) })))),
        folderNavigation,
        tagNavigation,
        sideContent,
        h('div', { className: 'dwn-side-foot' },
          h('span', null, needle === '' ? t('list.count', { count: filtered.length }) : t('list.searchCount', { count: filtered.length }))))

      // --- editor / right column ------------------------------------------

      let editorContent
      if (selected !== undefined) {
        editorContent = h(EditorPane, {
          t, note: selected, mode, setMode,
          saving: snap.saving, pendingCount: snap.pendingIds.length, saveError: snap.saveError,
          onRetrySave: () => { void store.retrySave() },
          confirmingDelete, deleting, deleteError,
          onRequestDelete: requestDelete, onCancelDelete: cancelDelete, onConfirmDelete: handleConfirmDelete,
          onEdit: handleEdit, onTitleKeyDown: handleTitleKeyDown,
          titleRef, bodyRef, deleteBtnRef, cancelDeleteRef, folders: folderRows.map(row => row.path),
          onShare: handleShare, sharing, shareError,
          onExportPdf: handleExportPdf, exportingPdf, pdfError,
        })
      } else if (sorted.length === 0) {
        editorContent = h(EmptyState, {
          glyph: 'notebook', title: t('editor.empty.title'), desc: t('editor.empty.desc'),
          action: h('button', {
            type: 'button', className: 'dwn-btn dwn-btn-primary', onClick: handleCreate, disabled: creating,
          }, h(Glyph, { name: 'plus', size: 14 }), h('span', null, creating ? t('new.creating') : t('new.action'))),
        })
      } else if (needle === '' && folderFilter !== null && folderNotes.length === 0) {
        editorContent = h(EmptyState, {
          glyph: 'folder', title: t('folder.empty.title'), desc: t('folder.empty.desc'),
          action: h('button', {
            type: 'button', className: 'dwn-btn dwn-btn-primary', onClick: handleCreate, disabled: creating,
          }, h(Glyph, { name: 'plus', size: 14 }), h('span', null, creating ? t('new.creating') : t('new.action'))),
        })
      } else if (needle === '' && tagFilter !== null) {
        editorContent = h(EmptyState, {
          glyph: 'search', title: t('tags.empty.title'), desc: t('tags.empty.desc'),
          action: h('button', {
            type: 'button', className: 'dwn-btn dwn-btn-outline', onClick: () => setTagFilter(null),
          }, t('tags.clear')),
        })
      } else if (filtered.length === 0) {
        editorContent = h(EmptyState, {
          glyph: 'search', title: t('editor.noMatch.title'), desc: t('editor.noMatch.desc'),
          action: h('button', { type: 'button', className: 'dwn-btn dwn-btn-outline', onClick: clearSearch }, t('search.clear')),
        })
      } else {
        editorContent = h(EmptyState, {
          glyph: 'notebook', title: t('editor.select.title'), desc: t('editor.select.desc'),
        })
      }

      let body
      if (snap.status === 'ready') {
        body = h('div', { className: 'dwn-body' },
          h('div', { className: 'dwn-columns' }, side, editorContent))
      } else if (snap.status === 'error') {
        body = h('div', { className: 'dwn-body' },
          h('div', { className: 'dwn-state', role: 'alert' },
            h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'alert', size: 24, strokeWidth: 1.25 })),
            h('h2', null, t('load.title')),
            h('p', null, t('load.desc', { message: errorText(t, snap.loadError) })),
            h('button', {
              type: 'button', className: 'dwn-btn dwn-btn-primary',
              onClick: () => { void store.ensureLoaded() },
            }, h(Glyph, { name: 'retry', size: 14 }), h('span', null, t('load.retry')))))
      } else {
        body = h('div', { className: 'dwn-body' },
          h('div', { className: 'dwn-state', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'dwn-empty-glyph', 'aria-hidden': true }, h(Glyph, { name: 'notebook', size: 24, strokeWidth: 1.25 })),
            h('p', null, t('loading'))))
      }

      return h(React.Fragment, null,
        h('style', { key: 'dwn-style' }, CSS_TEXT),
        h('section', { className: 'dwn-page', 'data-dsh-work-notes': '', 'aria-labelledby': 'dwn-page-title' },
          h(PageHeader, { t, onBack: openConversation }),
          h('a', { ref: downloadRef, 'aria-hidden': true, tabIndex: -1, style: { display: 'none' } }),
          body))
    }

    // -----------------------------------------------------------------------
    // Styles: only --dsw-alias-* theme tokens plus theme radius/focus/elevation
    // variables the shipped pages use; every selector is scoped under .dwn-*
    // -----------------------------------------------------------------------

    const CSS_TEXT = `
.dwn-page {
  display: flex; flex-direction: column;
  flex: 1 1 auto; height: 100%; min-height: 0; min-width: 0;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 20px;
}
.dwn-page *, .dwn-page *::before, .dwn-page *::after { box-sizing: border-box; }
.dwn-header {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 16px;
  padding: 14px clamp(16px, 3vw, 32px) 12px;
}
html[data-platform='darwin'] .dwn-header { padding-top: calc(14px + var(--dsh-frame-top-clearance, 0px)); }
.dwn-heading { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dwn-heading-icon {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border-radius: 9px;
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-brand-primary);
}
.dwn-heading-text { min-width: 0; }
.dwn-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: 0.01em; }
.dwn-subtitle {
  margin: 1px 0 0; font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dwn-header-actions { flex: none; display: flex; align-items: center; gap: 8px; }

.dwn-btn {
  box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  height: 32px; padding: 0 12px;
  border: 0; border-radius: var(--dsw-radius-md, 8px);
  font: inherit; font-size: 13px; line-height: 20px; font-weight: 500;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  cursor: pointer; white-space: nowrap;
  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;
}
.dwn-btn:disabled { cursor: default; opacity: 0.45; }
.dwn-btn-outline {
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-1);
}
.dwn-btn-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.dwn-btn-ghost { color: var(--dsw-alias-label-secondary); }
.dwn-btn-danger-fill { background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-on-color); }
@media (hover: hover) {
  .dwn-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
  .dwn-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
  .dwn-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
  .dwn-btn-danger-fill:hover:not(:disabled) { filter: brightness(1.06); }
}
.dwn-btn:focus-visible, .dwn-page a:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}

.dwn-body {
  flex: 1; min-height: 0; min-width: 0;
  display: flex;
  padding: 0 clamp(16px, 3vw, 32px) clamp(14px, 2.4vw, 24px);
  container-type: inline-size;
  container-name: dwn-body;
}
.dwn-columns {
  flex: 1; min-width: 0; min-height: 0;
  display: flex; overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xl, 14px);
  background: var(--dsw-alias-bg-layer-1);
}

.dwn-side {
  flex: none; width: clamp(232px, 31%, 304px);
  min-width: 0; min-height: 0;
  display: flex; flex-direction: column;
  border-right: 0.5px solid var(--dsw-alias-border-l2);
}
.dwn-side-top { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 12px 12px 8px; }
.dwn-search {
  display: flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 6px 0 9px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
  transition: border-color 120ms ease;
}
.dwn-search:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.dwn-search-leading { flex: none; display: inline-flex; align-items: center; justify-content: center; }
.dwn-search-input {
  flex: 1; min-width: 0; width: 0;
  margin: 0; padding: 0; border: 0; outline: none; background: transparent;
  font: inherit; font-size: 13px; line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dwn-search-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dwn-search-input:focus-visible { outline: none; }
.dwn-search-clear {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; margin: 0; padding: 0;
  border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
@media (hover: hover) {
  .dwn-search-clear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dwn-search-clear:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 0;
}
.dwn-new-btn { width: 100%; height: 32px; }

.dwn-folders {
  flex: none; max-height: 38%; overflow-y: auto;
  display: flex; flex-direction: column; gap: 2px;
  padding: 4px 8px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
  overscroll-behavior: contain;
}
.dwn-folders-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 2px 4px 4px;
}
.dwn-folders-title {
  font-size: 11px; line-height: 16px; font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.dwn-folder-add {
  display: inline-flex; align-items: center; gap: 3px;
  margin: 0; padding: 2px 4px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11.5px; line-height: 18px; cursor: pointer;
}
@media (hover: hover) {
  .dwn-folder-add:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dwn-folder-add:disabled { cursor: default; opacity: 0.45; }
.dwn-folder-add:focus-visible, .dwn-folder-row:focus-visible, .dwn-folder-select:focus-visible,
.dwn-folder-input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.dwn-folder-list { display: flex; flex-direction: column; gap: 1px; }
.dwn-folder-row {
  display: flex; align-items: center; gap: 6px;
  width: 100%; margin: 0; padding: 5px 8px;
  border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12.5px; line-height: 18px; text-align: left; cursor: pointer;
}
@media (hover: hover) {
  .dwn-folder-row:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dwn-folder-row[aria-current='true'] {
  background: var(--dsw-alias-interactive-bg-active);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-selected);
}
.dwn-folder-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dwn-folder-count {
  flex: none; font-size: 11px; line-height: 16px;
  color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums;
}
.dwn-folder-form { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 4px 2px; }
.dwn-folder-input {
  flex: 1 1 100px; min-width: 0; height: 28px; margin: 0; padding: 0 7px;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; line-height: 18px; outline: none;
}
.dwn-folder-input:focus { border-color: var(--dsw-alias-state-business-primary); }
.dwn-folder-form .dwn-btn { height: 28px; padding: 0 8px; font-size: 11.5px; }
.dwn-folders .dwn-alert { margin: 2px 0 0; padding: 4px 6px; font-size: 11px; }

.dwn-list {
  flex: 1; min-height: 0; overflow-y: auto;
  margin: 0; padding: 4px 8px 10px; list-style: none;
  display: flex; flex-direction: column; gap: 2px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
  overscroll-behavior: contain;
}
.dwn-item {
  display: flex; flex-direction: column; gap: 2px;
  width: 100%; margin: 0; padding: 8px 10px 9px;
  border: 0; border-radius: var(--dsw-radius-md, 8px);
  background: transparent; color: inherit;
  font: inherit; text-align: left; cursor: pointer;
  transition: background-color 120ms ease;
}
@media (hover: hover) { .dwn-item:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.dwn-item[aria-current='true'] {
  background: var(--dsw-alias-interactive-bg-active);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-selected);
}
.dwn-item:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
.dwn-item-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.dwn-item-title {
  flex: 1; min-width: 0; font-size: 13.5px; line-height: 20px; font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dwn-item-time {
  flex: none; font-size: 11px; line-height: 18px;
  color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums;
}
.dwn-item-preview {
  font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
}
.dwn-item-preview-empty { color: var(--dsw-alias-label-tertiary); }

.dwn-side-empty {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; padding: 24px 18px; text-align: center;
  color: var(--dsw-alias-label-secondary);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dwn-side-empty .dwn-empty-glyph { margin-bottom: 4px; }
.dwn-side-empty strong { font-size: 13.5px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dwn-side-empty p { margin: 0; max-width: 210px; font-size: 12px; line-height: 18px; text-wrap: pretty; overflow-wrap: anywhere; }
.dwn-empty-glyph {
  display: inline-flex; align-items: center; justify-content: center;
  width: 52px; height: 52px; border-radius: 16px;
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-tertiary);
}
.dwn-link-btn {
  margin-top: 4px; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-brand-primary);
  font: inherit; font-size: 12px; line-height: 18px; cursor: pointer;
  text-decoration: underline; text-underline-offset: 2px;
}
@media (hover: hover) { .dwn-link-btn:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.dwn-link-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dwn-side-foot {
  flex: none; padding: 6px 14px 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.dwn-editor { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.dwn-editor-head {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px;
  padding: 12px 14px 8px 20px;
}
.dwn-title-input {
  flex: 1 1 200px; min-width: 120px; height: 36px;
  margin: 0; padding: 2px 8px;
  border: 0; border-bottom: 1.5px solid transparent;
  border-radius: var(--dsw-radius-sm, 6px) var(--dsw-radius-sm, 6px) 0 0;
  background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 20px; line-height: 28px; font-weight: 600;
  outline: none;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.dwn-title-input::placeholder { color: var(--dsw-alias-label-tertiary); font-weight: 500; }
.dwn-title-input:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dwn-title-input:focus { border-bottom-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-hover); }
.dwn-editor-tools { flex: none; display: flex; align-items: center; gap: 6px; margin-left: auto; }
.dwn-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover);
}
.dwn-tab {
  height: 26px; padding: 0 10px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 18px; font-weight: 500;
  cursor: pointer; white-space: nowrap;
  transition: background-color 120ms ease, color 120ms ease;
}
.dwn-tab[aria-pressed='true'] {
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft, 0 1px 2px var(--dsw-alias-border-l2));
}
@media (hover: hover) { .dwn-tab:hover:not([aria-pressed='true']):not(:disabled) { color: var(--dsw-alias-label-primary); } }
.dwn-tab:disabled { cursor: default; opacity: 0.45; }
.dwn-tab:focus-visible, .dwn-delete-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dwn-delete-btn { height: 30px; padding: 0 8px; font-size: 12px; }
.dwn-editor-meta {
  flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 2px 12px; min-height: 20px; padding: 0 6px 2px 8px;
  font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
}
.dwn-save { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.dwn-save-done { color: var(--dsw-alias-label-tertiary); }
.dwn-save-pending { color: var(--dsw-alias-label-secondary); }
.dwn-save-error { color: var(--dsw-alias-state-error-primary); flex-wrap: wrap; row-gap: 2px; }
.dwn-save-retry {
  margin: 0; padding: 0 2px; border: 0; border-radius: 4px; background: transparent;
  color: var(--dsw-alias-brand-primary); font: inherit; cursor: pointer;
  text-decoration: underline; text-underline-offset: 2px;
}
.dwn-save-retry:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dwn-editor-updated { white-space: nowrap; font-variant-numeric: tabular-nums; }
.dwn-folder-pick { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.dwn-folder-pick-label { white-space: nowrap; }
.dwn-folder-select {
  max-width: 170px; height: 22px; margin: 0; padding: 0 2px;
  border: 0; border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11.5px; line-height: 18px; cursor: pointer;
}

.dwn-confirm {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 12px;
  margin: 2px 16px 8px 20px; padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-state-error-secondary, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-bg-layer-2));
}
.dwn-confirm-text { min-width: 0; }
.dwn-confirm-title { margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dwn-confirm-desc { margin: 1px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dwn-confirm-actions { display: flex; flex: none; align-items: center; gap: 6px; }
.dwn-confirm .dwn-btn { height: 30px; padding: 0 10px; font-size: 12px; }

.dwn-alert {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  margin: 0 16px 8px 20px; padding: 8px 10px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px; line-height: 18px; overflow-wrap: anywhere;
}
.dwn-alert-inline {
  margin: 2px 0 0; padding: 6px 8px;
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-bg-layer-2));
}

.dwn-editor-body {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  margin: 2px 10px 0 14px; overflow: hidden;
}
.dwn-textarea {
  flex: 1; width: 100%; min-height: 0;
  margin: 0; padding: 10px 10px 16px;
  border: 0; border-radius: var(--dsw-radius-md, 8px);
  background: transparent; color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 13px; line-height: 1.7; letter-spacing: 0.005em;
  resize: none; outline: none; tab-size: 2;
  overflow-y: auto; overscroll-behavior: contain;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dwn-textarea::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.dwn-textarea:focus-visible { outline: 2px solid var(--dsw-alias-border-selected); outline-offset: -2px; }
.dwn-preview-scroll {
  flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
  padding: 10px 14px 24px 12px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dwn-preview-empty { padding: 20px 14px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }
.dwn-editor-foot {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 18px 8px 22px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
}

.dwn-empty, .dwn-state {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 8px;
  padding: 32px 24px; text-align: center; overflow-y: auto;
  color: var(--dsw-alias-label-secondary);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dwn-empty .dwn-empty-glyph, .dwn-state .dwn-empty-glyph { margin-bottom: 4px; }
.dwn-empty h2, .dwn-state h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dwn-empty p, .dwn-state p { margin: 0; max-width: 320px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); text-wrap: pretty; overflow-wrap: anywhere; }
.dwn-empty .dwn-btn, .dwn-state .dwn-btn { margin-top: 6px; }

.dwn-md { color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.72; overflow-wrap: anywhere; }
.dwn-md > :first-child { margin-top: 0; }
.dwn-md > :last-child { margin-bottom: 0; }
.dwn-md-p { margin: 0 0 12px; white-space: pre-wrap; }
.dwn-md-h { margin: 20px 0 8px; font-weight: 600; line-height: 1.35; color: var(--dsw-alias-label-primary); }
.dwn-md-h1 { font-size: 22px; }
.dwn-md-h2 { font-size: 19px; }
.dwn-md-h3 { font-size: 16.5px; }
.dwn-md-h4 { font-size: 15px; }
.dwn-md-h5, .dwn-md-h6 { font-size: 14px; }
.dwn-md-list { margin: 0 0 12px; padding-left: 22px; }
.dwn-md-list li { margin: 3px 0; white-space: pre-wrap; }
.dwn-md-list li::marker { color: var(--dsw-alias-label-tertiary); }
.dwn-md-quote {
  margin: 0 0 12px; padding: 2px 0 2px 12px;
  border-left: 3px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-secondary);
}
.dwn-md-quote > :last-child { margin-bottom: 0; }
.dwn-md-hr { margin: 16px 0; border: 0; border-top: 0.5px solid var(--dsw-alias-border-l2); }
.dwn-md-code {
  padding: 1px 5px; border-radius: 4px;
  background: var(--dsw-alias-markdown-inline-code);
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 0.9em;
}
.dwn-md-codeblock {
  margin: 0 0 14px; overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-markdown-code-block);
}
.dwn-md-codelang {
  padding: 5px 12px;
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 11px; line-height: 16px; letter-spacing: 0.04em; text-transform: uppercase;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-markdown-code-block-banner, var(--dsw-alias-markdown-code-block));
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.dwn-md-pre {
  margin: 0; padding: 12px 14px; overflow-x: auto; tab-size: 2;
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-primary);
}
.dwn-md-pre code { font-family: inherit; font-size: inherit; background: transparent; padding: 0; }
.dwn-md strong { font-weight: 600; }
.dwn-md em { font-style: italic; }
.dwn-md del { text-decoration: line-through; color: var(--dsw-alias-label-secondary); }
.dwn-md-link {
  color: var(--dsw-alias-link);
  text-decoration: underline; text-decoration-style: dotted; text-underline-offset: 2px;
  cursor: help;
}
.dwn-md-attach { cursor: pointer; }
.dwn-md-img {
  display: block; max-width: 100%; height: auto; margin: 10px 0;
  border-radius: var(--dsw-radius-md, 8px);
}
.dwn-md-img-loading, .dwn-md-img-error {
  display: inline-block; padding: 4px 8px; border-radius: 4px;
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-tertiary);
  font-size: 12.5px;
}
.dwn-file-input { display: none; }
.dwn-attach-btn, .dwn-share-btn, .dwn-pdf-btn { height: 30px; padding: 0 8px; font-size: 12px; }

.dwn-folder-item { display: flex; align-items: center; gap: 1px; min-width: 0; }
.dwn-folder-item .dwn-folder-row { flex: 1; width: auto; min-width: 0; }
.dwn-folder-delete {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; margin: 0; padding: 0;
  border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-tertiary);
  cursor: pointer; opacity: 0.55;
}
@media (hover: hover) {
  .dwn-folder-item:hover .dwn-folder-delete, .dwn-folder-delete:hover { opacity: 1; }
  .dwn-folder-delete:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-state-error-primary); }
}
.dwn-folder-delete:focus-visible { opacity: 1; }
.dwn-folder-confirm {
  margin: 4px 2px 2px; padding: 8px;
  border: 0.5px solid var(--dsw-alias-state-error-secondary, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-bg-layer-2));
}
.dwn-folder-confirm-title {
  margin: 0 0 2px; font-size: 12px; line-height: 18px; font-weight: 600;
  color: var(--dsw-alias-label-primary); overflow-wrap: anywhere;
}
.dwn-folder-confirm-desc {
  margin: 0 0 6px; font-size: 11.5px; line-height: 17px;
  color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere;
}
.dwn-folder-confirm-actions { display: flex; justify-content: flex-end; gap: 4px; }
.dwn-folder-confirm-actions .dwn-btn { height: 26px; padding: 0 8px; font-size: 11.5px; }

.dwn-tag-filter {
  flex: none; max-height: 26%; overflow-y: auto;
  padding: 6px 8px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
  overscroll-behavior: contain;
}
.dwn-tag-filter-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 4px 3px; }
.dwn-tag-filter-title { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-tertiary); }
.dwn-tag-filter-clear { margin: 0; padding: 0 2px; font-size: 11px; line-height: 16px; }
.dwn-tag-filter-list { display: flex; flex-wrap: wrap; gap: 4px; }
.dwn-tag-filter-chip {
  display: inline-flex; align-items: center; max-width: 100%;
  padding: 2px 7px; border: 0; border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11.5px; line-height: 17px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; cursor: pointer;
}
@media (hover: hover) { .dwn-tag-filter-chip:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-active); } }
.dwn-tag-filter-chip[aria-current='true'] {
  background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-selected);
}

.dwn-pin-mark {
  display: inline-flex; align-items: center; justify-content: center;
  margin-right: 4px; vertical-align: -2px; color: var(--dsw-alias-brand-primary);
}
.dwn-item-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 1px; }
.dwn-tag-chip {
  max-width: 100%; padding: 0 4px; border-radius: 4px;
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px; line-height: 16px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
.dwn-pin-btn { height: 30px; padding: 0 8px; font-size: 12px; }
.dwn-pin-btn[aria-pressed='true'] {
  color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-active);
}
.dwn-tags-row { flex: none; display: flex; padding: 0 16px 4px 20px; }
.dwn-tags-pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; }
.dwn-tags-label { flex: none; font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dwn-tags-input {
  flex: 1; min-width: 0; height: 26px; margin: 0; padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; line-height: 18px; outline: none;
}
.dwn-tags-input:focus { border-color: var(--dsw-alias-state-business-primary); }
.dwn-tags-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dwn-mark { padding: 0 1px; border-radius: 3px; background: var(--dsw-alias-interactive-bg-active); color: inherit; }

.dwn-folder-delete:focus-visible, .dwn-tag-filter-chip:focus-visible, .dwn-tags-input:focus-visible, .dwn-pin-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  .dwn-page *, .dwn-page *::before, .dwn-page *::after { transition: none !important; }
}

@container dwn-body (max-width: 620px) {
  .dwn-columns { flex-direction: column; }
  .dwn-side {
    width: 100%; max-width: none; max-height: 44%;
    border-right: 0; border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  }
  .dwn-editor { flex: 1 1 0; }
}
`

    // -----------------------------------------------------------------------
    // Plugin registration
    // -----------------------------------------------------------------------

    /**
     * @param ctx - Client root context with `slots`, `locale` and `layout`.
     */
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      const store = createNotesStore()

      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-work-notes: locale')
      ctx.effect(() => () => store.dispose(), 'dsh-work-notes: notes store')

      const disposeLauncher = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: PANEL_ORDER,
        label: () => t('entry.label'),
      }, NotesPanelIcon))

      const disposePage = ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({
          t,
          store,
          openConversation: () => { ctx.layout.selectPanel(null) },
        }),
      }, NotesPage))

      // Own lifetime: release both registrations ourselves (the injections are
      // also effect-owned), then leave this plugin's panel only when it is the
      // panel actually selected; never reset another plugin's selected page.
      ctx.effect(() => () => {
        disposeLauncher()
        disposePage()
        try {
          if (ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) {
            ctx.layout.selectPanel(null)
          }
        } catch {
          // The layout may already be tearing down with the whole app.
        }
      }, 'dsh-work-notes: panel lifetime')
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply,
    }
  },
})
