# Work notes · 工作笔记

An unofficial DSH local work-notes plugin: folders, tags, pinning, Markdown preview, pasted images/files and single-file HTML sharing.

仓库 / Repository: <https://github.com/147966699/dsh-work-notes> · License: MIT

A local work-notes page pinned to the DSH left sidebar. The sidebar entry opens a full main-area page with a note list on the left and a Markdown editor on the right.

常驻在 DSH 左侧边栏的本地工作笔记页。点击侧栏的“工作笔记”入口，会打开一个占满主内容区的页面：左栏是笔记列表，右栏是 Markdown 编辑区。

## 安装 / Installation

This repository contains plugin source only. Notes and attachments live in your own `$DSH_HOME/data/view-...` folder and are never committed here.

1. Clone this repository to a local directory:

   ```bash
   git clone git@github.com:147966699/dsh-work-notes.git
   ```

2. In DSH's **插件 / Plugins** page, use **添加插件 / Add plugin** and choose the cloned directory. DSH links it into the current profile.
3. Enable **工作笔记 / Work notes**. Its entry appears in the left sidebar.

Tested with DSH `0.3.0-rc.4`. There are no runtime dependencies and no build step.

## Where it lives

- Sidebar entry: **工作笔记** (English: **Work notes**), placed after the shipped panel entries.
- Main page: two columns. The left column has a search box, folder tree and tag filter, then lists notes (pinned first, then newest update). The right column edits the selected note.
- Use **返回对话** / **Back to conversation** in the page header to return to the conversation. Clicking a session or creating a new session in the sidebar also returns to the conversation.

## What you can do

- **新建笔记 / New note**: creates an empty note immediately and focuses its title.
- **编辑 / Edit**: edit the title and the Markdown body. Code blocks are ordinary fenced blocks, for example:

  ````markdown
  ```js
  console.log("hello")
  ```
  ````
- **预览 / Preview**: renders the Markdown body. Headings, paragraphs, lists, blockquotes, fenced code blocks, inline code, emphasis, strikethrough and links (shown as non-clickable text with the URL in the tooltip) are supported. Raw HTML is not rendered as HTML.
- **搜索 / Search**: filters by title, body text and tags, case-insensitively. Matching title/preview text is highlighted; the preview is centred on the first body hit. Clearing the search returns to the full list.
- **置顶 / Pin**: the pin button in the editor header pins a note; pinned notes sort before newer unpinned notes. Pinned notes show a pin mark in the list.
- **标签 / Tags**: edit tags in the comma-separated field above the editor (blur or Enter commits). Tags are shown as chips in the note list and a tag filter appears above the list; selecting a tag scope applies together with the current folder and search. New notes created while a tag filter is active receive that tag.
- **图片 / 文件 / Images & files**: paste a screenshot into the Markdown editor or use **图片/文件** to pick one or more images/files. Images are stored under `$DSH_HOME/data/view-.../attachments/` (8 MB per file), inserted as `![name](attachment:<uuid>)`, and rendered in the preview; other files become downloadable `[📎 name](attachment:<uuid>)` links. Attachments are local only and are not uploaded anywhere.
- **分享 HTML / Share HTML**: builds a standalone `.html` file and downloads it (default Downloads folder). The HTML has inline styles and embeds every referenced image and file as a data URL, so it opens offline in a browser without DSH or network access. It is a snapshot: later edits in the page do not change an already-shared file.
- **导出 PDF / Export PDF**: renders the same standalone HTML with local Chrome/Chromium in headless mode and downloads a real `.pdf` file directly — no print dialog and no new window. The browser runs with a throwaway profile; set `DSH_WORK_NOTES_CHROME` (or `CHROME_PATH`) to override the executable path. Images are embedded in the PDF. Links to non-image attachments are not guaranteed to work in the PDF — use **分享 HTML** when recipients need to download attachments. A PDF is also a snapshot.
- **文件夹 / Folders**: the sidebar shows a folder tree (with counts) above the note list. Click a folder to filter (search scopes to the selected folder); the folder selector above the editor moves the current note. **新建文件夹 / New folder** creates a folder under the selected folder (or at top level when All notes is selected); a new note is created in the currently selected folder. Each folder row has a delete button: deleting a folder removes it and its subfolders, but **does not delete notes** — notes inside move to the deleted folder's parent (the root for a top-level folder). A confirmation shows the count and destination first.
- **删除 / Delete**: asks for an inline confirmation, then removes the note. Deletion cannot be undone.
- **自动保存 / Autosave**: edits are saved automatically about half a second after typing pauses, and immediately when the page is hidden, closed, or left. The editor shows 正在保存… / 已保存, and a 重试 button when a save fails. Unsaved edits are retried on the next edit or on Retry.

The list is ordered by last update time, newest first. Each row shows the title, a short body preview and the last update time.

## Data

Notes are stored on this machine in the DSH data category of `$DSH_HOME` (by default `~/.dsh`):

```
$DSH_HOME/data/view-314337b8-46ad-4d71-9db9-8263ec213a60/notes.json
```

The file is written with atomic replace and mode `0600`; the directory is created with mode `0700`. The notes belong to this plugin only, are shared by every session, and are not sent anywhere or synced. Each note carries an optional `folder` string (path segments separated by `/`, empty for the root), `pinned` boolean and `tags` string array; the document keeps an ordered `folders` array. Pasted/picked files live next to it in `attachments/<uuid>` with a `<uuid>.json` metadata sidecar. The page does not import notes from Youdao by itself; the current profile can be seeded manually from imported old notes.

The page has no session binding: switching sessions does not change the notes, and reopening the page shows what was stored on the Host. Removing or disabling the plugin removes only its sidebar entry and page; the notes file is left in place so reinstalling the plugin restores the notes. Delete that file (or folder) manually to erase the data.

## Limits and notes

- Designed for the installed DSH version `0.3.0-rc.4` (`engines.dsh` is `^0.3.0-rc.4`).
- Notes are Markdown text (title + body + folder + tags + pinned); images and file attachments are supported locally. Deleting a note does not currently delete its attachment files (they remain in `attachments/`). Folders are flat paths, not movable objects: they are created by `新建文件夹` and removed with the folder delete button; deleting a folder moves its notes to the parent instead of deleting them.
- The Markdown preview is a small built-in renderer, not a complete CommonMark implementation. Nested lists and tables are shown as plain Markdown text.
- The UI is available in Chinese and English; other DSH locales fall back to English.
- No runtime dependencies, no build step, and no network requests beyond the local DSH Host routes under `/api/dsh-work-notes/*`.

## Layout and lifecycle

- Registers one entry in `sidebar.panellist` (id `@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60:work-notes`) and the matching `main` key, so the sidebar's own selected state follows the real active panel.
- Unloading the plugin releases both slot registrations, its locale dictionaries and its in-memory store; if its own panel is selected at that moment it returns the layout to the conversation, leaving any other selected panel alone.
- The client module only imports `react` from the DSH browser module table and uses `--dsw-alias-*` theme tokens; all markup and controls are its own.

## Checks

`npm test` runs Node's built-in test runner with no install step. It covers the Host notes store and route contracts (persistence, ordering, validation, concurrent writes), the Markdown parser, client module registration and autosave against the real Host routes, and package checks for the manifest, patch, locales, icon and CSS tokens.
