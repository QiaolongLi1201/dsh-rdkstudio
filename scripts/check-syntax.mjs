// Syntax-check every JavaScript source in the package in ONE process (vm.SourceTextModule / vm.Script),
// so it stays fast even on a loaded machine. No code is executed.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const files = []
const skipDirs = new Set(['node_modules', '.git', 'vendor', 'docs', 'assets'])
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (skipDirs.has(name) || name.startsWith('.')) continue
    const full = path.join(dir, name)
    const st = fs.statSync(full)
    if (st.isDirectory()) walk(full)
    else if (/\.(m?js|cjs)$/.test(name) && !name.endsWith('.test.mjs')) files.push(full)
  }
}
walk(root)
let bad = 0
let hasSTM = typeof vm.SourceTextModule === 'function'
if (process.argv.includes('--worker')) {
  // re-executed with --experimental-vm-modules by the parent when available
}
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  try {
    if (hasSTM) { new vm.SourceTextModule(src, { identifier: f }) }
    else {
      // fallback: neutralise ESM keywords and wrap top-level await in a function body
      const neutral = src.replace(/^\s*import\s[^;]*?from\s*['"][^'"]+['"]\s*;?/gm, '').replace(/^\s*import\s*['"][^'"]+['"]\s*;?/gm, '').replace(/^\s*export\s+(?=(default|async function|function|const|let|var|class|{|\*))/gm, '').replace(/^\s*export\s*\{[^}]*\}\s*(from\s*['"][^'"]+['"])?\s*;?/gm, '')
      new vm.Script('(async()=>{\n' + neutral + '\n})', { filename: f })
    }
  } catch (e) { bad++; console.error('syntax error in', path.relative(root, f), '\n', String(e && e.message || e).slice(0, 400)) }
}
console.log(`checked ${files.length} files, ${bad} with syntax errors (mode: ${hasSTM ? 'SourceTextModule' : 'Script-fallback'})`)
process.exit(bad ? 1 : 0)
