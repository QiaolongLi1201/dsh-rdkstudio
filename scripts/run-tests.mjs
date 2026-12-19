// Cross-platform test entry: enumerate test/*.test.mjs ourselves (Node 20's --test does not expand globs),
// then run node's built-in test runner in a child process with exit forced after results are reported.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'test')
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('test', f))
const major = Number(process.versions.node.split('.')[0])
const extra = []
// Node 22+ adds --test-force-exit as a safety net for stray timers. On Node 20.20.2 the flag was observed to
// stop reporting/executing the remaining tests once the first files finished (9 of 12 in client-smoke, 66 of 71
// overall) while the suite exits on its own without it — so Node 20 runs plain `--test`.
if (major >= 22) extra.push('--test-force-exit')
const only = process.argv.slice(2).filter(a => !a.startsWith('--'))
const target = only.length ? only : files
const res = spawnSync(process.execPath, ['--test', ...extra, ...target], { cwd: root, stdio: 'inherit' })
process.exit(res.status === null ? 1 : res.status)
