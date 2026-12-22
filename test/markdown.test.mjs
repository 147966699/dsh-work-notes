/** Markdown preview parser: split the pure block out of client.js and exercise it. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

function loadPureMarkdown() {
  const start = source.indexOf('/* @pure-markdown:start */')
  const end = source.indexOf('/* @pure-markdown:end */')
  assert.ok(start >= 0 && end > start, 'pure markdown markers must exist in client.js')
  const code = source.slice(start, end)
  // Same realm as the test, so deepStrictEqual compares plain objects and arrays.
  const load = new Function(`${code}\nreturn { parseMarkdown, parseInline }`)
  return load()
}

const { parseMarkdown, parseInline } = loadPureMarkdown()

function plain(tokens) {
  return tokens.map(token => {
    if (token.type === 'text') return token.value
    if (token.type === 'br') return '<br>'
    if (token.type === 'code') return `\`${token.value}\``
    return `[${token.type}:${plain(token.children || [])}]`
  }).join('')
}

test('block parsing: headings, paragraphs, lists, quotes, fenced code, rules', () => {
  const blocks = parseMarkdown([
    '# Title',
    '',
    'Hello **world**',
    'second line',
    '',
    '- one',
    '- two',
    '',
    '1. first',
    '2. second',
    '',
    '> quoted line',
    '> another',
    '',
    '```js',
    'const a = 1',
    '',
    'console.log(a)',
    '```',
    '',
    '---',
    '',
    'End',
  ].join('\n'))

  assert.deepEqual(blocks.map(block => block.type), [
    'heading', 'paragraph', 'list', 'list', 'quote', 'code', 'hr', 'paragraph',
  ])
  assert.deepEqual(blocks[0], { type: 'heading', level: 1, text: 'Title' })
  assert.equal(blocks[1].text, 'Hello **world**\nsecond line')
  assert.deepEqual(blocks[2], { type: 'list', ordered: false, items: ['one', 'two'] })
  assert.deepEqual(blocks[3], { type: 'list', ordered: true, items: ['first', 'second'] })
  assert.deepEqual(blocks[4].blocks, [{ type: 'paragraph', text: 'quoted line\nanother' }])
  assert.deepEqual(blocks[5], { type: 'code', lang: 'js', text: 'const a = 1\n\nconsole.log(a)' })
  assert.deepEqual(blocks[6], { type: 'hr' })
  assert.deepEqual(blocks[7], { type: 'paragraph', text: 'End' })
})

test('fenced code blocks keep their content verbatim, including unclosed fences and tildes', () => {
  assert.deepEqual(parseMarkdown('```\n**not bold**\n# not a heading\n```'), [
    { type: 'code', lang: '', text: '**not bold**\n# not a heading' },
  ])
  assert.deepEqual(parseMarkdown('```py\nprint(1)'), [
    { type: 'code', lang: 'py', text: 'print(1)' },
  ])
  assert.deepEqual(parseMarkdown('~~~\ncode\n~~~'), [
    { type: 'code', lang: '', text: 'code' },
  ])
  assert.deepEqual(parseMarkdown('```javascript extra info\nlet x = 1\n```'), [
    { type: 'code', lang: 'javascript', text: 'let x = 1' },
  ])
  // A closing fence shorter than the opening fence does not close the block.
  assert.deepEqual(parseMarkdown('````\n```\ninner\n````'), [
    { type: 'code', lang: '', text: '```\ninner' },
  ])
})

test('headings only accept a hash run followed by whitespace or the line end', () => {
  assert.deepEqual(parseMarkdown('## Hi ##'), [{ type: 'heading', level: 2, text: 'Hi' }])
  assert.deepEqual(parseMarkdown('###'), [{ type: 'heading', level: 3, text: '' }])
  assert.deepEqual(parseMarkdown('#hashtag is text'), [{ type: 'paragraph', text: '#hashtag is text' }])
  assert.deepEqual(parseMarkdown('####### seven'), [{ type: 'paragraph', text: '####### seven' }])
})

test('horizontal rules accept the three Markdown spellings', () => {
  for (const rule of ['---', '***', '___', '- - -', '* * *']) {
    assert.deepEqual(parseMarkdown(rule), [{ type: 'hr' }], rule)
  }
  assert.equal(parseMarkdown('***bold***')[0].type, 'paragraph')
})

test('lists handle continuation lines, loose spacing and ordered/unordered separation', () => {
  assert.deepEqual(parseMarkdown('- first line\n  continued\n- second'), [
    { type: 'list', ordered: false, items: ['first line\ncontinued', 'second'] },
  ])
  assert.deepEqual(parseMarkdown('- one\n\n- two'), [
    { type: 'list', ordered: false, items: ['one', 'two'] },
  ])
  assert.deepEqual(parseMarkdown('1) alpha\n2) beta'), [
    { type: 'list', ordered: true, items: ['alpha', 'beta'] },
  ])
  const mixed = parseMarkdown('- a\n1. b')
  assert.deepEqual(mixed.map(block => block.type), ['list', 'list'])
  assert.equal(mixed[0].ordered, false)
  assert.equal(mixed[1].ordered, true)
})

test('blockquotes parse nested Markdown and drop the quote prefix', () => {
  assert.deepEqual(parseMarkdown('> # Title\n> body'), [{
    type: 'quote',
    blocks: [
      { type: 'heading', level: 1, text: 'Title' },
      { type: 'paragraph', text: 'body' },
    ],
  }])
})

test('empty input and whitespace produce no blocks', () => {
  assert.deepEqual(parseMarkdown(''), [])
  assert.deepEqual(parseMarkdown('  \n\n\t\n'), [])
  assert.deepEqual(parseMarkdown(undefined), [])
})

test('inline parsing: code, strong, emphasis, strikethrough, links and breaks', () => {
  const tokens = parseInline('plain **bold** and *italic* and ~~gone~~ and `code`')
  assert.equal(plain(tokens), 'plain [strong:bold] and [em:italic] and [del:gone] and `code`')

  assert.equal(plain(parseInline('line one\nline two')), 'line one<br>line two')
  assert.equal(plain(parseInline('``a ` b``')), '`a ` b`')
  assert.equal(plain(parseInline('[docs](https://example.com/a)')), '[link:docs]')
  assert.equal(parseInline('[docs](https://example.com/a)')[0].href, 'https://example.com/a')
  assert.equal(plain(parseInline('**bold**, plain')), '[strong:bold], plain')
  assert.equal(plain(parseInline('_italic_')), '[em:italic]')
  assert.equal(plain(parseInline('***both***')), '[strong:[em:both]]')
})

test('inline parsing leaves snake_case, unmatched marks and escapes as text', () => {
  assert.equal(plain(parseInline('snake_case_name')), 'snake_case_name')
  assert.equal(plain(parseInline('*not closed')), '*not closed')
  assert.equal(plain(parseInline('**not closed')), '**not closed')
  assert.equal(plain(parseInline('2 * 3 * 4')), '2 * 3 * 4')
  assert.equal(plain(parseInline('\\*literal\\*')), '*literal*')
  assert.equal(plain(parseInline('`unclosed')), '`unclosed')
  assert.equal(plain(parseInline('a [no link] b')), 'a [no link] b')
})

test('raw HTML is parsed as text tokens; nothing is emitted as markup', () => {
  const sourceText = '<img src=x onerror=alert(1)> <script>alert(1)</script>'
  const blocks = parseMarkdown(sourceText)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'paragraph')
  const tokens = parseInline(blocks[0].text)
  assert.deepEqual(tokens, [{ type: 'text', value: sourceText }])
})

test('CRLF source is normalized before parsing', () => {
  assert.deepEqual(parseMarkdown('a\r\nb\r\n\r\nc'), [
    { type: 'paragraph', text: 'a\nb' },
    { type: 'paragraph', text: 'c' },
  ])
})

test('images: inline image syntax produces an image token with alt and local attachment href', () => {
  const id = '12345678-1234-4234-8234-123456789abc'
  const tokens = parseInline(`before ![截图 1.png](attachment:${id}) after`)
  assert.deepEqual(tokens.map(token => token.type), ['text', 'image', 'text'])
  assert.equal(tokens[1].alt, '截图 1.png')
  assert.equal(tokens[1].src, `attachment:${id}`)
  assert.ok(parseInline('not an image ! [x](y)').every(token => token.type !== 'image'))
})
