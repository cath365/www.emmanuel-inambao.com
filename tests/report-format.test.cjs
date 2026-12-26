const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(relative) {
  const file = path.resolve(__dirname, '..', relative)
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', output)(require, module, module.exports)
  return module.exports
}
const { parseReport, parseInline } = load('src/lib/report-format.ts')

const SAMPLE = `
## 1. Introduction
First line
continues here.

### 1.1 Scope
![Unit photo](/images/research/unit.jpg)

Table: Parts
| Part | Role |
|---|---|
| ESP32 | **Controller** |

> **Note:** check this.

$$ V = A ÷ P $$

- one
- two

1. first
2. second

## 2. Results
![Second](https://example.com/x.png)
`

test('parses headings, numbered figures and tables, and the contents list', () => {
  const r = parseReport(SAMPLE)
  assert.deepEqual(r.toc.map((t) => t.text), ['1. Introduction', '2. Results'])
  assert.equal(r.figures, 2)
  assert.equal(r.tables, 1)
  const types = r.blocks.map((b) => b.type)
  assert.deepEqual(types, ['h2', 'p', 'h3', 'figure', 'table', 'callout', 'formula', 'ul', 'ol', 'h2', 'figure'])
  const p = r.blocks[1]
  assert.equal(p.content[0].v, 'First line continues here.')
  const table = r.blocks.find((b) => b.type === 'table')
  assert.equal(table.caption, 'Parts')
  assert.equal(table.rows.length, 1)
  assert.equal(table.rows[0][1][0].t, 'b')
  assert.deepEqual(r.blocks.filter((b) => b.type === 'figure').map((f) => f.number), [1, 2])
})

test('rejects unsafe image sources and link targets', () => {
  const r = parseReport('![x](javascript:alert(1))\n\n![y](//evil.example/a.png)\n\n![z](http://plain.example/a.png)')
  assert.equal(r.figures, 0)
  const links = parseInline('[a](javascript:alert(1)) [b](https://ok.example) [c](/research)')
  assert.equal(links[0].t, 'text')
  assert.equal(links[2].t, 'link')
  assert.equal(links[2].href, 'https://ok.example')
  assert.equal(links[4].href, '/research')
})

test('never passes raw HTML through', () => {
  const r = parseReport('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')
  for (const b of r.blocks) {
    assert.equal(b.type, 'p')
    assert.equal(b.content.length, 1)
    assert.equal(b.content[0].t, 'text')
  }
})

test('gives repeated headings unique anchors and handles subscripts', () => {
  const r = parseReport('## Results\n\n## Results')
  assert.deepEqual(r.toc.map((t) => t.id), ['results', 'results-2'])
  const n = parseInline('NRW_{DMA} = *x*')
  assert.deepEqual(n.map((x) => x.t), ['text', 'sub', 'text', 'i'])
})

test('report diagrams are plain SVG with no scripts or event handlers', () => {
  const dir = path.resolve(__dirname, '..', 'public/images/research')
  const images = fs.readdirSync(dir)
  assert.ok(images.length >= 12)
  for (const f of images.filter((x) => x.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(dir, f), 'utf8')
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/, f)
    assert.doesNotMatch(svg, /<script|\son\w+=/i, f)
  }
})
