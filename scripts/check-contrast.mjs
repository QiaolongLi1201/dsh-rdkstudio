// WCAG contrast check for the client's derived --rdk-* palette (P0-07 / §3.1).
// Parses the actual values out of src/client/styles.js so a palette edit cannot silently regress contrast.
// Background constants are the measured DSH alias values: light --dsw-alias-bg-layer-1 is white,
// dark --dsw-alias-bg-layer-1 is #232324 (docs/design/v1.0-design.md §3.1).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const css = fs.readFileSync(path.join(root, 'src/client/styles.js'), 'utf8')

const BG = { light: '#ffffff', dark: '#232324' }

function parseVars(block) {
  const vars = {}
  for (const m of block.matchAll(/(--rdk-[a-z0-9-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim()
  return vars
}
function blockAfter(marker, source = css) {
  const at = source.indexOf(marker)
  if (at < 0) throw new Error('styles.js: selector block not found: ' + marker)
  const open = source.indexOf('{', at)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') { depth--; if (depth === 0) return source.slice(open + 1, i) }
  }
  throw new Error('unterminated block: ' + marker)
}

const bodyBlock = blockAfter('body[data-ds-dark-theme] .rdk-page')
const mediaAt = css.indexOf('@media (prefers-color-scheme: dark)')
const mediaBlock = mediaAt >= 0 ? blockAfter('html[data-ds-theme-source="system"] .rdk-page', css.slice(mediaAt)) : ''
const lightBlock = css.slice(css.indexOf('.rdk-page {'), css.indexOf('body[data-ds-dark-theme] .rdk-page {'))

const light = parseVars(lightBlock)
const dark = parseVars(bodyBlock)
const darkMedia = parseVars(mediaBlock)

function hex(v) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(String(v || '').trim())
  if (!m) return null
  return '#' + m[1]
}
function luminance(h) {
  const c = h.replace('#', '')
  const rgb = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)))
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}
function contrast(a, b) {
  const l1 = luminance(a), l2 = luminance(b)
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

const pairs = [
  ['on-accent / accent', '--rdk-on-accent', '--rdk-accent'],
  ['on-accent / accent-strong (hover)', '--rdk-on-accent', '--rdk-accent-strong'],
  ['accent / bg-layer-1', '--rdk-accent', null],
  ['accent-strong / bg-layer-1', '--rdk-accent-strong', null],
  ['success / bg-layer-1', '--rdk-success', null],
  ['warn / bg-layer-1', '--rdk-warn', null],
  ['danger / bg-layer-1', '--rdk-danger', null],
  ['on-danger / danger (solid)', '--rdk-on-danger', '--rdk-danger'],
]
const TEXT_MIN = 4.5
let failures = 0
for (const [name, themeName] of [['light', light], ['dark', dark]]) {
  console.log(`\n${name} theme (bg-layer-1 ${BG[name]})`)
  for (const [label, fgVar, bgVar] of pairs) {
    const fg = hex(themeName[fgVar])
    const bg = bgVar ? hex(themeName[bgVar]) : hex(BG[name])
    if (!fg || !bg) { console.log(`  ? ${label}: cannot resolve (${themeName[fgVar]} on ${bgVar ? themeName[bgVar] : BG[name]})`); failures++; continue }
    const ratio = contrast(fg, bg)
    const ok = ratio >= TEXT_MIN
    if (!ok) failures++
    console.log(`  ${ok ? '✓' : '✗'} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (min ${TEXT_MIN})`)
  }
}
// The @media prefers-color-scheme fallback must carry the same dark palette as body[data-ds-dark-theme].
const keys = ['--rdk-accent', '--rdk-accent-strong', '--rdk-on-accent', '--rdk-success', '--rdk-warn', '--rdk-danger', '--rdk-on-danger']
for (const k of keys) {
  if (!darkMedia[k]) { console.log(`✗ prefers-color-scheme fallback missing ${k}`); failures++ }
  else if (hex(darkMedia[k]) !== hex(dark[k])) { console.log(`✗ prefers-color-scheme fallback ${k} differs from body[data-ds-dark-theme]: ${darkMedia[k]} vs ${dark[k]}`); failures++ }
}
if (failures) { console.error(`\ncontrast check failed: ${failures} problem(s)`); process.exit(1) }
console.log('\ncontrast check passed for light + dark --rdk-* palette')
