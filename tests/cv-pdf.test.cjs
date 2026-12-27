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

const { buildCvData, renderCvPdf, toWinAnsi, textWidth, wrapText } = load('src/lib/cv-pdf.ts')
const { mergeExperienceData } = load('src/lib/experience-data.ts')
const { educationEntries } = load('src/lib/education.ts')

const SITE = 'https://example.vercel.app'

function sources(overrides = {}) {
  return {
    profile: {
      name: 'Emmanuel Inambao',
      email: 'me@example.com',
      phone: '+260 000',
      location: 'Lusaka, Zambia',
      socialLinks: { linkedin: 'https://www.linkedin.com/in/someone', github: 'https://github.com/someone' },
    },
    experiences: mergeExperienceData(null),
    projects: [
      { id: 'a', title: 'Shown (Project)', purpose: 'Purpose A', cvInclude: true, cvSummary: 'CV text – with “quotes”', techStack: ['ESP32'], liveUrl: 'https://a.example.com/', image: '', problemSolved: '', systemLogic: '', outcome: '', featured: false },
      { id: 'b', title: 'Hidden', purpose: 'Purpose B', cvInclude: false, techStack: [], image: '', problemSolved: '', systemLogic: '', outcome: '', featured: false },
      { id: 'c', title: 'No summary yet', purpose: 'Falls back to purpose', cvInclude: true, techStack: [], githubUrl: 'javascript:alert(1)', image: '', problemSolved: '', systemLogic: '', outcome: '', featured: false },
    ],
    skills: [{ title: 'Embedded', skills: [{ name: 'ESP32' }, { name: 'C++' }] }, { title: 'Empty', skills: [] }],
    certifications: [{ name: 'Hackathon Award', issuer: 'BongoHive' }, { name: 'Basic Electronics and Programming', issuer: 'TME' }],
    education: educationEntries,
    siteUrl: SITE,
    ...overrides,
  }
}

test('CV data includes only projects marked for the CV, using the CV description or purpose', () => {
  const data = buildCvData(sources())
  assert.deepEqual(data.projects.map(p => p.title), ['Shown (Project)', 'No summary yet'])
  assert.equal(data.projects[0].summary, 'CV text – with “quotes”')
  assert.equal(data.projects[1].summary, 'Falls back to purpose')
  assert.equal(data.projects[0].url, 'https://a.example.com/')
  assert.equal(data.projects[1].url, undefined, 'non-https links are dropped')
  assert.deepEqual(data.skills, [{ label: 'Embedded', items: 'ESP32, C++' }])
  assert.deepEqual(data.recognition.map(r => r.title), ['Hackathon Award'], 'a certificate already listed under education is not repeated')
})

test('jobs are listed newest first', () => {
  const data = buildCvData(sources())
  const dates = data.experience.map(job => job.dates)
  assert.equal(dates[0], '2025 – Present')
  assert.ok(dates.indexOf('2024 – Feb 2025') < dates.indexOf('2022 – 2024'))
})

test('renders a valid PDF with selectable text, links and page numbers', () => {
  const pdf = renderCvPdf(buildCvData(sources())).toString('latin1')
  assert.ok(pdf.startsWith('%PDF-1.4'))
  assert.ok(pdf.trimEnd().endsWith('%%EOF'))
  assert.match(pdf, /\/Encoding \/WinAnsiEncoding/)
  assert.match(pdf, /\(Shown \\\(Project\\\)\) Tj/, 'parentheses are escaped')
  assert.match(pdf, /\/URI \(https:\/\/a\.example\.com\/\)/)
  assert.match(pdf, /\/URI \(mailto:me@example\.com\)/)
  assert.doesNotMatch(pdf, /javascript:/)
  assert.match(pdf, /page 1 of \d/)

  // The xref table points at each object.
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1])
  assert.ok(pdf.slice(xref).startsWith('xref'))
  const offsets = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => Number(m[1]))
  offsets.forEach((offset, index) => assert.ok(pdf.slice(offset).startsWith(`${index + 1} 0 obj`)))
})

test('a long CV flows onto more pages instead of running off the page', () => {
  const many = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i}`, title: `Project ${i}`, purpose: 'x', cvInclude: true, cvSummary: 'Long description. '.repeat(90), techStack: ['A'], image: '', problemSolved: '', systemLogic: '', outcome: '', featured: false,
  }))
  const pdf = renderCvPdf(buildCvData(sources({ projects: many }))).toString('latin1')
  const pages = Number(pdf.match(/\/Type \/Pages \/Count (\d+)/)[1])
  assert.ok(pages >= 3)
  for (const match of pdf.matchAll(/1 0 0 1 [\d.]+ (-?[\d.]+) Tm/g)) {
    assert.ok(Number(match[1]) >= 25, `text at y=${match[1]} is inside the page`)
  }
})

test('text encoding and wrapping', () => {
  assert.deepEqual(toWinAnsi('a–b•c'), [97, 0x96, 98, 0x95, 99])
  assert.deepEqual(toWinAnsi('é🙂'), [101], 'accents fall back to the base letter; emoji is dropped')
  assert.ok(textWidth('WWW', 10, true) > textWidth('iii', 10))
  const lines = wrapText('one two three four five six seven eight nine ten', 10, 60)
  assert.ok(lines.length > 1)
  lines.forEach(line => assert.ok(textWidth(line, 10) <= 60 || !line.includes(' ')))
})
