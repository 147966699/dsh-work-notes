/** Package contract checks: manifest, patch, exports, locales, icon, client statics. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, lstat, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PACKAGE_NAME = '@dsh-local/view-314337b8-46ad-4d71-9db9-8263ec213a60'

async function jsonFile(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'))
}

/** Recursively collect every entry below a directory. */
async function walk(directory) {
  const out = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const full = join(directory, entry.name)
    out.push(full)
    if (entry.isDirectory()) out.push(...await walk(full))
  }
  return out
}

test('manifest: exact reserved name, valid version, patch binding and runtime exports', async () => {
  const pkg = await jsonFile('package.json')
  assert.equal(pkg.name, PACKAGE_NAME)
  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  assert.equal(pkg.private, true)
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.deepEqual(pkg.dsh.client.inject, ['@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-layout'])
  assert.equal('external' in pkg.dsh.client, false, 'only baseline modules are required')
  assert.equal(pkg.dependencies, undefined, 'no runtime install step is needed')
  assert.match(pkg.engines.dsh, /^\^0\.3\.0-rc\.4$/)
  assert.equal(pkg.scripts.test, 'node --test \"test/*.test.mjs\"')

  // Every exported entry exists as an ordinary file inside the package.
  const exports = pkg.exports
  assert.deepEqual(Object.keys(exports).sort(), ['.', './client', './icon', './locale/*.json'])
  for (const target of [exports['.'], exports['./client'], exports['./icon']]) {
    assert.equal(typeof target, 'string')
    assert.ok(target.startsWith('./'), target)
    assert.ok((await stat(join(ROOT, target))).isFile(), target)
  }
  assert.equal(exports['./locale/*.json'], './locale/*.json')
  for (const name of ['en', 'zh']) {
    assert.ok((await stat(join(ROOT, 'locale', `${name}.json`))).isFile())
  }

  for (const required of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(required), `files includes ${required}`)
  }
})

test('the package contains no symlinks and every runtime file is real', async () => {
  const entries = await walk(ROOT)
  for (const entry of entries) {
    const info = await lstat(entry)
    assert.equal(info.isSymbolicLink(), false, `symlink: ${relative(ROOT, entry)}`)
  }
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'locale/en.json', 'locale/zh.json']) {
    assert.equal((await lstat(join(ROOT, file))).isFile(), true, file)
  }
})

test('cordis.patch.yml is a plain insert list with package-prefixed ids', async () => {
  const raw = await readFile(join(ROOT, 'cordis.patch.yml'), 'utf8')
  const lines = raw.split('\n')
  assert.equal(lines[0], '- insert:')
  assert.equal(raw.match(/^- insert:\s*$/gm)?.length, 1)
  assert.doesNotMatch(raw, /^\s*(---|\.\.\.)\s*$/m, 'no document markers')
  assert.doesNotMatch(raw, /(^|\s)(&[A-Za-z0-9_-]+|\*[A-Za-z0-9_-]+|!![A-Za-z0-9_-]+)/m, 'no anchors, aliases or custom tags')
  assert.doesNotMatch(raw, /(^|\s)(include|group|groups|merge)\s*:/m, 'no includes, groups or merges')
  assert.doesNotMatch(raw, /<<\s*:/, 'no merge keys')

  const rows = []
  let current = null
  for (const line of lines.slice(1)) {
    if (line.trim() === '') continue
    let match = /^ {4}- id: '([^']+)'$/.exec(line)
    if (match) {
      current = { id: match[1] }
      rows.push(current)
      continue
    }
    match = /^ {6}(name|config): (.*)$/.exec(line)
    assert.ok(match, `unexpected patch line: ${JSON.stringify(line)}`)
    assert.ok(current !== null)
    current[match[1]] = match[2]
  }
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.ok(row.id.startsWith(`${PACKAGE_NAME}:`), row.id)
  assert.equal(row.id, `${PACKAGE_NAME}:work-notes`)
  // The module name is the package itself, which is its "." export.
  assert.equal(row.name, `'${PACKAGE_NAME}'`)
  assert.equal(row.config, '{}')
  assert.deepEqual(Object.keys(row).sort(), ['config', 'id', 'name'])
})

test('locale metadata: localized title and description, no missing or leftover template copy', async () => {
  const en = await jsonFile('locale/en.json')
  const zh = await jsonFile('locale/zh.json')
  assert.equal(en.meta.title, 'Work notes')
  assert.equal(zh.meta.title, '工作笔记')
  assert.equal(typeof en.meta.description, 'string')
  assert.equal(typeof zh.meta.description, 'string')
  assert.ok(en.meta.description.length > 80)
  assert.ok(zh.meta.description.includes('工作笔记'))
  for (const [locale, meta] of [['en', en.meta], ['zh', zh.meta]]) {
    assert.equal('detail' in meta, false, `${locale} has no unbacked detail document`)
    assert.doesNotMatch(meta.description, /lorem|template|my-decoration|placeholder/i)
  }
  assert.ok(zh.meta.description.includes('本机 DSH 数据'))
  assert.ok(zh.meta.description.includes('不导入旧有道笔记'))
  assert.ok(en.meta.description.includes('Youdao'))
})

test('icon.svg is a valid small self-contained 36x36 SVG with local artwork only', async () => {
  const icon = await readFile(join(ROOT, 'icon.svg'), 'utf8')
  assert.ok(Buffer.byteLength(icon) < 256 * 1024)
  assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36"/)
  assert.match(icon, /<\/svg>\s*$/)
  for (const forbidden of [/<script/i, /<style/i, /<image/i, /<foreignObject/i, /<text/i, /\son[a-z]+\s*=/i, /\shref\s*=/i, /<animate/i]) {
    assert.doesNotMatch(icon, forbidden)
  }
  const ids = [...icon.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.ok(ids.length >= 1, 'the cover gradient is declared locally')
  assert.equal(new Set(ids).size, ids.length, 'ids are unique')
  const refs = [...icon.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1])
  for (const ref of refs) assert.ok(ids.includes(ref), `reference resolves: ${ref}`)
  assert.ok(refs.length >= 1, 'the icon actually uses its local gradient')
  assert.doesNotMatch(icon, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, 'no remote resources')
})

test('README documents usage, data location, limitations and lifecycle', async () => {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8')
  for (const needle of ['工作笔记', 'sidebar.panellist', 'notes.json', '$DSH_HOME/data/view-314337b8-46ad-4d71-9db9-8263ec213a60', 'does not import', '删除', 'Unloading']) {
    assert.ok(readme.includes(needle), `README mentions ${needle}`)
  }
})

test('client.js statics: module id, baseline-only requires, no HTML injection, flat locale keys', async () => {
  const client = await readFile(join(ROOT, 'client.js'), 'utf8')
  const idMatch = /window\.__ModuleLoader__\.load\(\{\s*id:\s*'([^']+)'/.exec(client)
  assert.ok(idMatch, 'module loader registration')
  assert.equal(idMatch[1], PACKAGE_NAME)

  const panelId = /const PANEL_ID = '([^']+)'/.exec(client)?.[1]
  assert.ok(panelId !== undefined && panelId.startsWith(`${PACKAGE_NAME}:`), 'the panel id is package-prefixed')

  const requires = [...client.matchAll(/\brequire\((['"])([^'"]+)\1\)/g)].map(match => match[2])
  assert.deepEqual(requires, ['react'], 'only React comes from the module table')
  for (const forbidden of ['dangerouslySetInnerHTML', 'innerHTML', 'outerHTML', 'eval(', 'document.write', 'document.createElement', 'appendChild(']) {
    assert.equal(client.includes(forbidden), false, `client must not use ${forbidden}`)
  }
  assert.equal(client.includes('@deepseek-ai/dsh-client-ui-primitives'), false)
  assert.equal(/from ['"]@deepseek-ai/.test(client), false)

  // Pull the two dictionary literals out of the module source.
  const extract = name => {
    const marker = `const ${name} = {`
    const start = client.indexOf(marker)
    assert.ok(start >= 0, `${name} dictionary exists`)
    const end = client.indexOf('\n    }\n', start)
    assert.ok(end > start)
    return new Function(`return (${client.slice(start + `const ${name} = `.length, end + '\n    }'.length)})`)()
  }
  const zh = extract('zh')
  const en = extract('en')
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'both baseline locales carry the same keys')
  assert.equal(Object.keys(zh).length, 95)

  // Every literal key passed to t() exists and no dictionary key is dead.
  const used = new Set([...client.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)].map(match => match[1]))
  assert.deepEqual([...used].sort(), Object.keys(zh).sort())

  // Placeholders agree across languages and every used placeholder is supplied at least once.
  const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
  for (const key of Object.keys(zh)) {
    assert.equal(typeof zh[key], 'string')
    assert.equal(typeof en[key], 'string')
    assert.deepEqual(placeholders(zh[key]), placeholders(en[key]), `placeholders for ${key}`)
    assert.ok(zh[key].length > 0 && en[key].length > 0)
  }
  assert.deepEqual(placeholders(zh['list.noMatch.desc']), ['query'])
  assert.deepEqual(placeholders(zh['save.failed']), ['message'])
  assert.deepEqual(placeholders(zh['list.count']), ['count'])
})

test('client.css statics: scoped classes, theme tokens only, no literal colours, container query present', async () => {
  const client = await readFile(join(ROOT, 'client.js'), 'utf8')
  const start = client.indexOf('const CSS_TEXT = `')
  assert.ok(start >= 0)
  const end = client.indexOf('`\n\n    // ---', start)
  assert.ok(end > start)
  const css = client.slice(start + 'const CSS_TEXT = `'.length, end)

  assert.doesNotMatch(css, /rgba?\(|hsla?\(|#[0-9a-fA-F]{3,8}\b/, 'no literal colour values')
  assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/i)

  // Every custom property used must be a DSH theme / host variable.
  const vars = new Set([...css.matchAll(/var\((--[a-zA-Z0-9-]+)/g)].map(match => match[1]))
  assert.ok(vars.size > 20)
  for (const name of vars) {
    assert.ok(name.startsWith('--dsw-') || name.startsWith('--dsh-'), `unexpected custom property: ${name}`)
  }
  // All colours come from the documented alias tokens.
  for (const name of vars) {
    if (name.startsWith('--dsw-') && /color|bg|border|label|brand|state|markdown|interactive|scrollbar|elevation|focus/.test(name)) {
      assert.ok(!name.includes('boot'), `boot-only token referenced: ${name}`)
    }
  }

  // Every class selector stays inside the plugin prefix.
  const classes = [...css.matchAll(/(?<![\w-])\.([a-zA-Z_-][\w-]*)/g)].map(match => match[1])
  assert.ok(classes.length > 40)
  for (const name of classes) assert.ok(name.startsWith('dwn-'), `unscoped class selector: .${name}`)

  assert.match(css, /container-type: inline-size/)
  assert.match(css, /@container dwn-body \(max-width: 620px\)/)
  assert.match(css, /html\[data-platform='darwin'\] \.dwn-header/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /--dsh-frame-top-clearance/)
})
