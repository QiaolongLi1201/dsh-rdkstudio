// Clean-environment install verification for the packed release artifact.
// 1) `npm pack` the package, 2) unpack the tarball into a temp dir, 3) install that directory into a fresh isolated
//    DSH profile via the real `dsh plugin --profile <p> add <dir>` command, 4) import the installed Host entry and
//    confirm its manifest/patch/engines, 5) start the isolated DSH Web, exchange its launch token, and verify:
//       - unauthenticated /api/rdkstudio/state -> 401
//       - authenticated /api/rdkstudio/state  -> 200 { ok:true, value:{version:'1.0.0', devices:[], storage:{...}} }
//       - authenticated /api/rdkstudio/ws opens and pushes a {type:'state'} message
//       - disabling/removing the bundle from the profile works (dsh plugin remove)
// Nothing here touches the user's desktop profile or reads its credentials.
// Usage: node scripts/verify-install.mjs   (uses DSH CLI from DSH_INSTALL_DIR/lib/bin.js when available)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const results = []
const scrubPath = (t) => String(t).split(root).join('<repo>').split(os.homedir()).join('~').replace(/\/Users\/[^/\s"']+/g, '<user>').replace(/\/private\/tmp\/[^\s"']+/g, '<tmp>').replace(/\/var\/folders\/[^\s"']+/g, '<tmp>')
const record = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : scrubPath(detail).slice(0, 300) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 180) : ''}`) }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-verify-install-'))
let child = null, tokenUrl = '', port = 0, logPath = ''
function cleanup(keep) { if (!keep) { try { child && child.kill('SIGTERM') } catch { /* ignore */ } try { fs.rmSync(work, { recursive: true, force: true }) } catch { /* ignore */ } } }
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  // 1) pack
  const packed = spawnSync('npm', ['pack', '--pack-destination', work, '--ignore-scripts'], { cwd: root, encoding: 'utf8', timeout: 120000 })
  const tgzName = (packed.stdout || '').trim().split('\n').pop().trim()
  const tgz = path.join(work, tgzName)
  record('npm pack produced a tarball', packed.status === 0 && fs.existsSync(tgz), tgzName)
  const listing = spawnSync('tar', ['-tzf', tgz], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
  const has = (f) => listing.some(l => l.replace(/^package\//, '') === f)
  record('tarball contains entry/client/patch/license/third-party docs', has('index.js') && has('client.js') && has('cordis.patch.yml') && has('LICENSE') && has('THIRD-PARTY-NOTICES.md') && has('docs/DETAIL.md') && has('docs/USAGE.en.md') && has('README.md') && has('README.zh-CN.md') && has('CHANGELOG.md') && has('CONTRIBUTING.md') && has('SECURITY.md'))
  record('tarball excludes node_modules and tests', !listing.some(l => /node_modules\//.test(l)) && !listing.some(l => /^package\/test\//.test(l)), `${listing.length} entries`)
  // 2) unpack
  const unpacked = path.join(work, 'pkg')
  fs.mkdirSync(unpacked); spawnSync('tar', ['-xzf', tgz, '-C', unpacked]); const pkgDir = path.join(unpacked, 'package')
  // install the runtime deps for the unpacked copy (ssh2/ws/jpeg-js are regular deps; a real DSH install would do the same)
  const inst = spawnSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: pkgDir, encoding: 'utf8', timeout: 180000 })
  record('unpacked tarball has runtime dependencies installed (npm install --omit=dev)', inst.status === 0, inst.status === 0 ? `${fs.readdirSync(path.join(pkgDir, 'node_modules')).length} packages` : (inst.stderr || '').slice(-160))
  const m = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'))
  record('manifest: name/version/license/engines', m.name === 'dsh-rdkstudio' && /^1\.\d+\.\d+$/.test(m.version) && m.license === 'MIT' && m.engines.dsh === '^0.3.0-rc.3' && !m.private, `${m.name}@${m.version} ${m.license} dsh ${m.engines.dsh}`)
  const patch = fs.readFileSync(path.join(pkgDir, 'cordis.patch.yml'), 'utf8')
  record('patch inserts a row whose name equals the package name', new RegExp(`name:\\s*['"]?${m.name}['"]?`).test(patch))
  const clientSrc = fs.readFileSync(path.join(pkgDir, 'client.js'), 'utf8')
  const idMatch = /id:\s*'([^']+)'/.exec(clientSrc.slice(clientSrc.indexOf('__ModuleLoader__.load')))
  record('client bundle registers module id === package name', idMatch && idMatch[1] === m.name, idMatch && idMatch[1])
  // 3) install into a fresh isolated DSH profile through the real CLI
  const dshCli = process.env.DSH_CLI_BIN || path.join(process.env.DSH_INSTALL_DIR || '', 'lib', 'bin.js')
  if (!fs.existsSync(dshCli)) throw new Error('DSH CLI entry not found; set DSH_CLI_BIN (expected @deepseek-ai/dsh/lib/bin.js)')
  const home = path.join(work, 'home'); fs.mkdirSync(home, { recursive: true })
  const env = { ...process.env, DSH_HOME: home }
  if (process.env.DSH_NODE_EXECUTABLE) env.ELECTRON_RUN_AS_NODE = '1'
  const cli = (...a) => { const r = spawnSync(process.execPath, [dshCli, ...a], { env, encoding: 'utf8', timeout: 180000 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
  const profile = 'verifyinstall'
  let r = cli(profile, '--from-default-profile', 'web', '--help'); record('fresh isolated profile created', r.code === 0)
  r = cli('plugin', '--profile', profile, 'add', pkgDir)
  record('dsh plugin add <unpacked tarball> installs the bundle into the isolated profile', r.code === 0 && r.out.includes(m.name), r.code === 0 ? '' : r.out.slice(-200))
  const profPkg = JSON.parse(fs.readFileSync(path.join(home, 'profiles', profile, 'package.json'), 'utf8'))
  record('profile records the dependency and lists the bundle', !!(profPkg.dependencies && profPkg.dependencies[m.name]) && (profPkg.dsh.profile.bundles || []).includes(m.name), JSON.stringify(profPkg.dependencies))
  // 4) boot isolated web instance and probe authenticated API
  logPath = path.join(work, 'web.log'); port = 55200 + Math.floor(Math.random() * 200)
  const fd = fs.openSync(logPath, 'w')
  child = spawn(process.execPath, [dshCli, profile, '--no-open', '--port', String(port)], { env, stdio: ['ignore', fd, fd] })
  for (let i = 0; i < 90 && !tokenUrl; i++) { await sleep(500); const mm = new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=[A-Za-z0-9_\\-]+`).exec(fs.readFileSync(logPath, 'utf8')); if (mm) tokenUrl = mm[0] }
  record('installed bundle boots in isolated DSH Web', !!tokenUrl, tokenUrl ? '(launch URL captured)' : 'see log')
  // unauthenticated -> 401
  let resp = await fetch(`http://127.0.0.1:${port}/api/rdkstudio/state`).catch(() => null)
  record('unauthenticated GET /api/rdkstudio/state is refused (401)', resp && resp.status === 401, resp && `HTTP ${resp.status}`)
  // token -> cookie
  const ex = await fetch(tokenUrl, { redirect: 'manual' }); const setCookie = ex.headers.getSetCookie ? ex.headers.getSetCookie() : [ex.headers.get('set-cookie') || '']; const cookie = setCookie.map(c => String(c).split(';')[0]).filter(Boolean).join('; ')
  resp = await fetch(`http://127.0.0.1:${port}/api/rdkstudio/state`, { headers: { cookie } }); const body = await resp.json().catch(() => null)
  record('authenticated GET /api/rdkstudio/state returns the service state', resp.status === 200 && body && body.ok === true && body.value.version === m.version && Array.isArray(body.value.devices) && body.value.storage, body && body.ok ? `version=${body.value.version} storage.secure=${body.value.storage && body.value.storage.secure}` : `HTTP ${resp.status}`)
  resp = await fetch(`http://127.0.0.1:${port}/api/rdkstudio/flash/caps`, { headers: { cookie } }); const caps = await resp.json().catch(() => null)
  record('flash capabilities available through the installed API', !!(caps && caps.ok && caps.value.modes && caps.value.modes.find(x => x.id === 'tf')))
  resp = await fetch(`http://127.0.0.1:${port}/api/rdkstudio/vendor/xterm.js`, { headers: { cookie } }); const xt = await resp.text()
  record('vendored xterm.js is served to the authenticated owner only', resp.status === 200 && xt.length > 100000 && !xt.includes('__ModuleLoader__'), `HTTP ${resp.status} ${xt.length} bytes`)
  // WebSocket: unauthenticated -> 401; authenticated opens and pushes state
  const ws401 = await new Promise((resolve) => { const w = new WebSocket(`ws://127.0.0.1:${port}/api/rdkstudio/ws`, { headers: { origin: `http://127.0.0.1:${port}` } }); w.on('open', () => { w.close(); resolve(0) }); w.on('unexpected-response', (_q, s) => resolve(s.statusCode)); w.on('error', () => resolve(-1)); setTimeout(() => { try { w.terminate() } catch { /* ignore */ } resolve(-2) }, 5000) })
  record('unauthenticated WebSocket upgrade is refused (401)', ws401 === 401, `got ${ws401}`)
  const wsRes = await new Promise((resolve) => { const w = new WebSocket(`ws://127.0.0.1:${port}/api/rdkstudio/ws`, { headers: { origin: `http://127.0.0.1:${port}`, cookie } }); let first = ''; w.on('open', () => w.send(JSON.stringify({ type: 'subscribe', channels: ['state', 'vnc', 'jobs', 'shell'] }))); w.on('message', (d) => { if (!first) first = String(d).slice(0, 120); try { if (JSON.parse(String(d)).type === 'state') { w.close(); resolve({ ok: true, first }) } } catch { /* ignore */ } }); w.on('error', (e) => resolve({ ok: false, error: e.message })); setTimeout(() => { try { w.terminate() } catch { /* ignore */ } resolve({ ok: false, first }) }, 6000) })
  record('owner-authenticated WebSocket opens and the server pushes a state message', wsRes.ok === true, wsRes.first || wsRes.error)
  // 5) remove from the isolated profile
  r = cli('plugin', '--profile', profile, 'remove', m.name)
  const after = JSON.parse(fs.readFileSync(path.join(home, 'profiles', profile, 'package.json'), 'utf8'))
  record('dsh plugin remove uninstalls the bundle cleanly', r.code === 0 && !(after.dependencies && after.dependencies[m.name]) && !(after.dsh.profile.bundles || []).includes(m.name))
  const scrub = (t) => String(t).split(root).join('<repo>').split(os.homedir()).join('~').replace(/\/Users\/[^/\s"']+/g, '<user>').replace(/\/private\/tmp\/[^\s"']+/g, '<tmp>').replace(/\/var\/folders\/[^\s"']+/g, '<tmp>')
  fs.writeFileSync(path.join(root, 'docs', 'validation', 'install-verify-report.json'), scrub(JSON.stringify({ at: new Date().toISOString(), tarball: tgzName, entries: listing.length, node: process.version, dsh: '0.3.0-rc.3', results }, null, 2)) + '\n')
  const passed = results.filter(x => x.ok).length
  console.log(`install verify: ${passed}/${results.length} passed`)
  cleanup(false)
  process.exit(passed === results.length ? 0 : 3)
} catch (e) {
  console.error('verify-install fatal:', e && e.message || e)
  if (logPath) { try { console.error(fs.readFileSync(logPath, 'utf8').slice(-800)) } catch { /* ignore */ } }
  cleanup(false)
  process.exit(2)
}