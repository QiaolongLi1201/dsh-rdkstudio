// Release hygiene: fail when the published tree contains credentials or private-environment identifiers.
// Scans tracked text files (git ls-files when available, otherwise a directory walk) excluding node_modules/.git.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let files
try { files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean) }
catch { files = [] }
if (!files.length) {
  const walk = (d) => { for (const n of fs.readdirSync(d)) { if (['node_modules', '.git'].includes(n)) continue; const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else files.push(path.relative(root, f)) } }
  walk(root)
}
// [name, regex, allowFixtureWords?] — only the generic credential patterns may be excused on lines that hold
// obvious fake test fixtures inside test/; environment-identifier patterns are never whitelisted.
const patterns = [
  ['private key', /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, true],
  ['npm token', /\b(npm_[A-Za-z0-9]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/, true],
  ['api key assignment', /\b(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/, true],
  ['private sandbox host', /rdk-sandbox\.d-robotics\.cc|d-robotics\.cc:(?:40026)/, false],
  ['private sandbox board identifiers', /rdk-s600-sandbox|a143109ea9ea|172\.18\.0\.2/, false],
  ['developer host path', /\/Users\/(?!me\/|you\/|alice\/|bob\/|example\/)[a-z][a-z0-9._-]*\/(?:Desktop|Documents|Downloads)\//i, false],
  ['sandbox ssh port default', /RDK_SANDBOX_PORT\s*\|\|\s*40026|\bport\b[:= ]+40026\b/i, false],
]
const fakeFixtureWords = /secret55|wrongpw|rdk-pass|vncpw77|WRONG-secret-zzz|pw-should-not-leak|first-secret|rotated-secret/ // obvious fake test fixtures
let hits = 0
for (const f of files) {
  if (!/\.(js|mjs|cjs|json|md|txt|yml|yaml|sh|svg|html)$/.test(f)) continue
  const full = path.join(root, f)
  let text; try { text = fs.readFileSync(full, 'utf8') } catch { continue }
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    for (const [name, re, allowFixture] of patterns) {
      if (f === 'scripts/check-secrets.mjs') continue
      const line = lines[i]
      if (!re.test(line)) continue
      if (allowFixture && f.startsWith('test/') && fakeFixtureWords.test(line)) continue
      if (name === 'developer host path' && f.startsWith('test/')) continue // test fixtures legitimately use user-looking home paths
      hits++; console.error(`${f}:${i + 1}: ${name}: ${line.trim().slice(0, 140)}`)
    }
  }
}
console.log(`scanned ${files.length} files, ${hits} potential secret/environment findings`)
process.exit(hits ? 1 : 0)
