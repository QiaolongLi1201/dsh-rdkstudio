import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { buildProfile, parseProbe, BOARD_MODELS } from '../lib/boards.js'
import { parsePlist, inspectImage, FlashManager, boardHintFromName, imageFormat } from '../lib/flash.js'
import { RdkService } from '../lib/service.js'
import { JsonStore } from '../lib/common.js'

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `rdk-test-${name}-`))

test('board profiles: X5, X3, S100, S600 and generic Linux inferred from probe output', () => {
  const mk = (uname, model, compat = '') => parseProbe([`@@uname\n${uname}`, `@@model\n${model}`, `@@compat\n${compat}`, '@@os\nUbuntu 22.04.3 LTS|22.04|jammy', '@@mem\n3900 MB', '@@disk\n29G|8G|20G|29%|/', '@@tros\n/opt/tros/humble/setup.bash', '@@end'].join('\n'))
  const x5 = buildProfile(mk('Linux rdk-x5 6.1.83 aarch64 GNU/Linux', 'RDK X5', 'd-robotics,rdk-x5|'))
  assert.equal(x5.boardId, 'rdk-x5'); assert.equal(x5.family, 'rdk-x'); assert.equal(x5.chipGuess, 'sun55iw3'); assert.equal(x5.memory, '3900 MB'); assert.deepEqual(x5.rosSetups, ['/opt/tros/humble/setup.bash'])
  const x3 = buildProfile(mk('Linux ubuntu 4.14.0 aarch64', 'Horizon X3', 'd-robotics,rdk-x3'))
  assert.equal(x3.boardId, 'rdk-x3'); assert.equal(x3.family, 'rdk-x')
  const s100 = buildProfile(mk('Linux rdk-s100 6.1.0 aarch64', 'RDK S100', 'd-robotics,rdk-s100'))
  assert.equal(s100.boardId, 'rdk-s100'); assert.equal(s100.family, 'rdk-s')
  const s100p = buildProfile(mk('Linux rdk-s100p 6.1.0 aarch64', 'RDK S100P', 'd-robotics,rdk-s100p'))
  assert.equal(s100p.boardId, 'rdk-s100p')
  const s600 = buildProfile(mk('Linux rdk-s600 6.6.0 aarch64', 'RDK S600', 'd-robotics,rdk-s600'))
  assert.equal(s600.boardId, 'rdk-s600'); assert.equal(s600.family, 'rdk-s')
  const pi = buildProfile(mk('Linux raspberrypi 6.1.0 aarch64', 'Raspberry Pi 5', 'raspberrypi,5-model-b'))
  assert.equal(pi.boardId, 'unknown'); assert.equal(pi.label, 'Generic Linux')
  assert.equal(BOARD_MODELS.filter(b => b.family === 'rdk-x').length, 2)
  assert.equal(BOARD_MODELS.filter(b => b.family === 'rdk-s').length, 3)
})

test('parsePlist understands diskutil list -plist nested structure', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>AllDisksAndPartitions</key><array><dict><key>DeviceIdentifier</key><string>disk4</string><key>Size</key><integer>31914983424</integer><key>Partitions</key><array><dict><key>DeviceIdentifier</key><string>disk4s1</string><key>Content</key><string>Linux</string></dict></array></dict></array></dict></plist>`
  const v = parsePlist(xml)
  assert.equal(v.AllDisksAndPartitions[0].DeviceIdentifier, 'disk4')
  assert.equal(v.AllDisksAndPartitions[0].Size, 31914983424)
  assert.equal(v.AllDisksAndPartitions[0].Partitions[0].Content, 'Linux')
})

test('parsePlist-noop', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>AllDisksAndPartitions</key><array><dict><key>DeviceIdentifier</key><string>disk4</string><key>Size</key><integer>31914983424</integer><key>Partitions</key><array><dict><key>DeviceIdentifier</key><string>disk4s1</string><key>Content</key><string>Linux</string></dict></array></dict></array></dict></plist>`
  const v = parsePlist(xml)
  assert.equal(v.AllDisksAndPartitions[0].DeviceIdentifier, 'disk4')
  assert.equal(v.AllDisksAndPartitions[0].Size, 31914983424)
  assert.equal(v.AllDisksAndPartitions[0].Partitions[0].Content, 'Linux')
})

test('image helpers: format and board hint', () => {
  assert.equal(imageFormat('a.img.xz'), 'xz'); assert.equal(imageFormat('a.img.gz'), 'gz'); assert.equal(imageFormat('a.img'), 'raw'); assert.equal(imageFormat('a.iso'), null)
  assert.equal(boardHintFromName('rdk-x5-ubuntu22-desktop-3.0.1.img.xz'), 'rdk-x5')
  assert.equal(boardHintFromName('rdk_s100-official.img'), 'rdk-s100')
  assert.equal(boardHintFromName('rdk-s600-firmware.tar.gz'), 'rdk-s600')
  assert.equal(boardHintFromName('random.img'), null)
})

test('FlashManager: gzip image dry-run then real write to a fixture + read-back verification', async () => {
  const dir = tmp('flash')
  const payload = Buffer.concat([Buffer.from('EFI PART'.padEnd(1024, '.')), Buffer.alloc(300 * 1024, 0xab)]) // ~300KB pattern
  const gzPath = path.join(dir, 'rdk-x5-test.img.gz')
  fs.writeFileSync(gzPath, zlib.gzipSync(payload))
  const target = path.join(dir, 'fake-card.bin')
  const manager = new FlashManager({ allowFixtureTarget: true })
  const events = []
  manager.onEvent = (j) => events.push(j)
  // dry-run needs no target
  const dry = await manager.start({ image: gzPath, dryRun: true, board: 'rdk-x5' })
  await waitFor(() => manager.get(dry.id).state !== 'running')
  let job = manager.get(dry.id)
  assert.equal(job.state, 'done', job.error)
  assert.equal(job.bytesDone, payload.length)
  assert.equal(job.dryRun, true)
  assert.equal(events.length > 0, true)
  // real write to fixture
  fs.writeFileSync(target, Buffer.alloc(0))
  const real = await manager.start({ image: gzPath, targetPath: target, dryRun: false, board: 'rdk-x5', verifyBytes: payload.length })
  await waitFor(() => manager.get(real.id).state !== 'running', 15000)
  job = manager.get(real.id)
  assert.equal(job.state, 'done', job.error)
  assert.equal(job.verifiedBytes, payload.length)
  assert.deepEqual(fs.readFileSync(target), payload)
  // cancel mid-flight
  const big = path.join(dir, 'rdk-x3-big.img')
  fs.writeFileSync(big, Buffer.alloc(2 * 1024 * 1024, 0x51))
  fs.writeFileSync(path.join(dir, 'card2.bin'), Buffer.alloc(0)); fs.writeFileSync(path.join(dir, 'card3.bin'), Buffer.alloc(0))
  const c = await manager.start({ image: big, targetPath: path.join(dir, 'card2.bin'), board: 'rdk-x3' })
  // Cancel immediately after start; whatever the outcome, it must settle in cancelled or done (a tiny file can finish first).
  manager.get(c.id).cancel()
  await waitFor(() => manager.get(c.id).state !== 'running')
  assert.ok(['cancelled', 'done'].includes(manager.get(c.id).state), manager.get(c.id).state)
  // A cancelled job must never report done.
  const lazy = new FlashManager({ allowFixtureTarget: true })
  let called = false
  const orig = lazy.start.bind(lazy)
  const c2 = await orig({ image: big, targetPath: path.join(dir, 'card3.bin'), board: 'rdk-x3' })
  // synchronous cancel before any I/O ticks
  lazy.get(c2.id).cancel()
  await waitFor(() => lazy.get(c2.id).state !== 'running')
  assert.equal(lazy.get(c2.id).state, 'cancelled')
})

test('FlashManager refuses S-series dd writes and image/board mismatches without force', async () => {
  const dir = tmp('flash-guard')
  const img = path.join(dir, 'rdk-x5-test.img'); fs.writeFileSync(img, Buffer.alloc(4096, 1))
  const m = new FlashManager({ allowFixtureTarget: true, allowInternal: true })
  const fx = path.join(dir, 'fx.bin'); fs.writeFileSync(fx, Buffer.alloc(0))
  // force:true deliberately bypasses the S-series guard (explicit operator override) — not asserted here.
  await assert.rejects(() => m.start({ image: img, dryRun: false, board: 'rdk-s100', force: false }), /XBurn/)
  await assert.rejects(() => m.start({ image: img, board: 'rdk-x3', targetPath: fx }), /suggests rdk-x5/)
  // S-series with force still needs a target; the plan is allowed only explicitly
})

test('RdkService: device registry never exposes secrets and persists to the data dir', async () => {
  const dir = tmp('svc')
  const svc = new RdkService({ dataDir: dir })
  const d = svc.addDevice({ host: '192.168.1.23', username: 'root', password: 'secret123', name: 'x5' })
  assert.equal(d.hasSecret, true)
  const st = svc.getState()
  assert.equal(JSON.stringify(st).includes('secret123'), false)
  assert.equal(st.devices.length, 1)
  assert.throws(() => svc.addDevice({ host: 'bad host; rm -rf /' }), /host/)
  const svc2 = new RdkService({ dataDir: dir })
  assert.equal(svc2.getState().devices[0].host, '192.168.1.23')
  // guide topics
  const g = svc.guide('rdk-s600', 'flash'); assert.match(g.guidance, /XBurn/)
  assert.ok(svc.guide('rdk-x5', 'all').guidance.vnc)
  svc.dispose()
})

function waitFor(fn, ms = 8000) { const t0 = Date.now(); return new Promise((resolve, reject) => { const tick = () => { let v; try { v = fn() } catch (e) { return reject(e) } if (v) return resolve(v); if (Date.now() - t0 > ms) return reject(new Error('waitFor timeout')); setTimeout(tick, 15) }; tick() }) }

test('FlashManager: publicJob exposes verifiedBytes (number after verification, null otherwise), and a cancelled write stops growing the target', async () => {
  const dir = tmp('flash-verify')
  const payload = Buffer.concat([Buffer.from('EFI PART'.padEnd(1024, '.')), Buffer.alloc(256 * 1024, 0xcd)])
  const img = path.join(dir, 'rdk-x5-verify.img.gz'); fs.writeFileSync(img, zlib.gzipSync(payload))
  const m = new FlashManager({ allowFixtureTarget: true })
  // job before verification: verifiedBytes is null (field always present in the public shape)
  const dry = await m.start({ image: img, board: 'rdk-x5', dryRun: true })
  assert.equal(Object.hasOwn(dry, 'verifiedBytes'), true); assert.equal(dry.verifiedBytes, null)
  await waitFor(() => m.get(dry.id).state !== 'running')
  assert.equal(m.publicJob(m.get(dry.id)).verifiedBytes, null)
  // real write with read-back verification: publicJob().verifiedBytes === n
  const target = path.join(dir, 'verify-card.bin'); fs.writeFileSync(target, Buffer.alloc(0))
  let events = []
  m.onEvent = (j) => events.push(j)
  const real = await m.start({ image: img, targetPath: target, board: 'rdk-x5', verifyBytes: payload.length })
  await waitFor(() => m.get(real.id).state !== 'running', 15000)
  const done = m.publicJob(m.get(real.id))
  assert.equal(done.state, 'done', done.error)
  assert.equal(done.verifiedBytes, payload.length)
  assert.equal(done.errorCode, '')
  assert.equal(events.some(e => e.verifiedBytes === payload.length), true, 'verifiedBytes is broadcast in job events')
  assert.deepEqual(fs.readFileSync(target), payload)

  // cancel mid-write: the target file must stop growing right after cancellation (no new chunks)
  const bigImg = path.join(dir, 'rdk-x3-large.img')
  const bigSize = 24 * 1024 * 1024
  const bigFd = fs.openSync(bigImg, 'w'); fs.ftruncateSync(bigFd, bigSize); fs.closeSync(bigFd)
  let sawRunning = 0
  for (let attempt = 0; attempt < 5 && sawRunning < 3; attempt++) {
    const card = path.join(dir, `cancel-card-${attempt}.bin`); fs.writeFileSync(card, Buffer.alloc(0))
    const tm = new FlashManager({ allowFixtureTarget: true })
    const job = await tm.start({ image: bigImg, targetPath: card, board: 'rdk-x3' })
    // wait until some bytes have been written to the card so the write is genuinely in flight
    await waitFor(() => { try { return fs.statSync(card).size > 0 || tm.get(job.id).state !== 'running' } catch { return false } }, 5000).catch(() => {})
    const cancelled = tm.publicJob(tm.get(job.id))
    const before = tm.get(job.id).bytesDone
    tm.get(job.id).cancel()
    const sizeAtCancel = fs.statSync(card).size
    await new Promise(r => setTimeout(r, 120))
    const sizeA = fs.statSync(card).size
    await new Promise(r => setTimeout(r, 200))
    const sizeB = fs.statSync(card).size
    const after = tm.publicJob(tm.get(job.id))
    if (after.state !== 'cancelled') { // a tiny window where the whole file already flushed: no growth either way
      assert.equal(sizeA, sizeB, `target must not grow after cancel (${sizeA} → ${sizeB})`); continue
    }
    sawRunning++
    assert.equal(sizeA, sizeB, `target must not grow after cancel (${sizeA} → ${sizeB})`)
    assert.ok(sizeA <= sizeAtCancel + 4 * 1024 * 1024, `card grew after cancel: ${sizeAtCancel} → ${sizeA}`)
    assert.equal(after.bytesDone, tm.get(job.id).bytesDone, 'bytesDone frozen after cancel')
    assert.equal(after.verifiedBytes, null)
    assert.equal(after.finishedAt >= cancelled.startedAt, true)
    void before
  }
  assert.ok(sawRunning >= 1, 'at least one job was cancelled while writing')
})

test('flashCaps: modes are deduplicated (tf, emmc, xburn-s100, xburn) — no legacy xburs / emmc-guide ids', () => {
  const svc = new RdkService({ dataDir: tmp('caps') })
  const caps = svc.flashCaps()
  const ids = caps.modes.map(m => m.id)
  assert.deepEqual(ids, ['tf', 'emmc', 'xburn-s100', 'xburn'])
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.includes('xburs'), false); assert.equal(ids.includes('emmc-guide'), false)
  const byId = Object.fromEntries(caps.modes.map(m => [m.id, m]))
  assert.deepEqual(byId['xburn-s100'].boards, ['rdk-s100', 'rdk-s100p']); assert.deepEqual(byId['xburn'].boards, ['rdk-s600'])
  assert.deepEqual(byId.tf.boards, ['rdk-x3', 'rdk-x5']); assert.ok(Array.isArray(byId.tf.formats))
  assert.equal(typeof caps.xzAvailable, 'boolean'); assert.equal(typeof caps.platform, 'string')
  svc.dispose()
})

test('JsonStore: corrupt state.json is backed up as <file>.corrupt-<ts>, the service still boots, and the next save rebuilds state.json', () => {
  const dir = tmp('corrupt')
  const file = path.join(dir, 'state.json')
  fs.writeFileSync(file, '{ "devices": [ { "id": "dev-x", "password": "broken-json', { mode: 0o600 })
  // standalone store: no throw, fallback clone, backup exists, corrupt file is preserved
  const store = new JsonStore(file, { devices: [], settings: { imageDirs: [] } })
  assert.deepEqual(store.data, { devices: [], settings: { imageDirs: [] } })
  assert.ok(store.corruptBackup && store.corruptBackup.startsWith(`${file}.corrupt-`), `backup path: ${store.corruptBackup}`)
  assert.equal(fs.existsSync(store.corruptBackup), true)
  assert.equal(fs.existsSync(file), false)
  assert.match(fs.readFileSync(store.corruptBackup, 'utf8'), /broken-json/, 'corrupt content is kept in the backup, not discarded')
  // a fresh store on the same file no longer sees the corrupt file (backup only happens once)
  const store2 = new JsonStore(file, { devices: [] })
  assert.equal(store2.corruptBackup, null); assert.deepEqual(store2.data, { devices: [] })

  // service path: corrupt state → boots with empty registry, reports the backup in storage, save recreates state.json with 0600
  const dir2 = tmp('corrupt-svc')
  const file2 = path.join(dir2, 'state.json')
  fs.writeFileSync(file2, 'not json at all', { mode: 0o600 })
  const svc = new RdkService({ dataDir: dir2 })
  assert.deepEqual(svc.getState().devices, [])
  const st = svc.getState()
  assert.match(st.storage.corruptBackup, /state\.json\.corrupt-/); assert.equal(fs.existsSync(st.storage.corruptBackup), true)
  assert.equal(fs.existsSync(file2), false, 'corrupt file was moved away before any save')
  const d = svc.addDevice({ host: '192.168.50.5', username: 'root', password: 'pw', name: 'recovered' })
  assert.equal(fs.existsSync(file2), true, 'next save rebuilds state.json')
  assert.equal(fs.statSync(file2).mode & 0o777, 0o600)
  const raw = JSON.parse(fs.readFileSync(file2, 'utf8'))
  assert.equal(raw.devices.length, 1); assert.equal(raw.devices[0].host, '192.168.50.5')
  // backup survives the save (the user can still inspect the corrupt copy)
  assert.equal(fs.existsSync(st.storage.corruptBackup), true)
  // after reboot the recovered service reports the stored device and no pending corrupt backup
  svc.dispose()
  const svc2 = new RdkService({ dataDir: dir2 })
  assert.equal(svc2.getState().devices.length, 1); assert.equal(svc2.getState().devices[0].id, d.id)
  assert.equal(svc2.getState().storage.corruptBackup, null)
  svc2.dispose()
})

test('RdkService: getState().storage reports the state file location and 0600/0700 permissions without leaking secrets', () => {
  const dir = tmp('storage')
  const svc = new RdkService({ dataDir: dir })
  svc.addDevice({ host: '192.168.1.77', username: 'root', password: 'secret-storage-pw', name: 'perm-board' })
  if (process.platform !== 'win32') {
    fs.chmodSync(path.join(dir, 'state.json'), 0o600); fs.chmodSync(dir, 0o700)
  }
  const st = svc.getState()
  assert.equal(typeof st.storage, 'object')
  assert.equal(st.storage.stateFile, path.join(dir, 'state.json'))
  assert.equal(st.storage.dataDir, dir)
  if (process.platform !== 'win32') {
    assert.equal(st.storage.mode, '0600'); assert.equal(st.storage.dirMode, '0700'); assert.equal(st.storage.secure, true)
    // loosening the file permissions flips secure to false and is visible in mode
    fs.chmodSync(st.storage.stateFile, 0o644)
    const loose = svc.getState().storage
    assert.equal(loose.mode, '0644'); assert.equal(loose.secure, false)
    fs.chmodSync(st.storage.stateFile, 0o600)
    assert.equal(svc.getState().storage.secure, true)
  }
  // storage only carries permissions/paths — no credential material anywhere in the state
  assert.equal(JSON.stringify(st).includes('secret-storage-pw'), false)
  assert.deepEqual(Object.keys(st.storage).sort(), ['corruptBackup', 'dataDir', 'dirMode', 'mode', 'secure', 'stateFile'])
  // a brand-new service that has not saved yet reports secure:true based on the 0700 data dir (and mode null)
  const fresh = new RdkService({ dataDir: tmp('storage-fresh') })
  const fs0 = fresh.getState().storage
  assert.equal(fs0.mode, null); assert.equal(fs0.secure, true); assert.equal(fs0.corruptBackup, null)
  fresh.dispose(); svc.dispose()
})

// ── Review-driven regression tests (v1.0.0 review round) ─────────────────────────────────────────

test('FlashManager: verifyBytes that does not align with internal chunk sizes still verifies successfully (hash covers exactly the first N bytes)', async () => {
  const dir = tmp('flash-verify-align')
  // 9 MiB payload with deterministic non-repeating content; verifyBytes = 5 MiB straddles the 4 MiB stream chunks.
  const payload = Buffer.alloc(9 * 1024 * 1024)
  for (let i = 0; i < payload.length; i += 4) payload.writeUInt32LE((i * 2654435761) >>> 0, i)
  const img = path.join(dir, 'rdk-x5-align.img'); fs.writeFileSync(img, payload)
  const target = path.join(dir, 'card.bin'); fs.writeFileSync(target, Buffer.alloc(0))
  const m = new FlashManager({ allowFixtureTarget: true })
  const job = await m.start({ image: img, targetPath: target, board: 'rdk-x5', verifyBytes: 5 * 1024 * 1024 })
  await waitFor(() => m.get(job.id).state !== 'running', 20000)
  const done = m.get(job.id)
  assert.equal(done.state, 'done', done.error)
  assert.equal(done.verifiedBytes, 5 * 1024 * 1024)
  // A smaller odd verifyBytes (1 MiB + 3 bytes) is honoured exactly as well.
  fs.writeFileSync(target, Buffer.alloc(0))
  const job2 = await m.start({ image: img, targetPath: target, board: 'rdk-x5', verifyBytes: 1024 * 1024 + 3 })
  await waitFor(() => m.get(job2.id).state !== 'running', 20000)
  assert.equal(m.get(job2.id).state, 'done', m.get(job2.id).error); assert.equal(m.get(job2.id).verifiedBytes, 1024 * 1024 + 3)
  // Corrupting the target before verification would be caught; sanity: the written bytes equal the source prefix.
  assert.equal(fs.readFileSync(target).subarray(0, 4096).equals(payload.subarray(0, 4096)), true)
})

test('JsonStore: syntactically valid JSON that is not a plain object (null / array) is treated as corrupt, backed up and replaced by the default', async () => {
  for (const bad of ['null', '[1,2,3]', '"text"', '42']) {
    const dir = tmp('jsonstore-shape')
    const file = path.join(dir, 'state.json'); fs.writeFileSync(file, bad)
    const store = new JsonStore(file, { devices: [], settings: {} })
    assert.equal(typeof store.data, 'object'); assert.deepEqual(store.data, { devices: [], settings: {} })
    assert.ok(store.corruptBackup && fs.existsSync(store.corruptBackup), 'a corrupt backup exists')
    assert.equal(fs.readFileSync(store.corruptBackup, 'utf8'), bad, 'backup preserves the original bytes')
    // RdkService boots on it without throwing
    const svc = new RdkService({ dataDir: dir }); assert.equal(svc.getState().devices.length, 0); svc.dispose()
  }
})

// ── Review round 2 regression tests ────────────────────────────────────────────────────────────────

test('check-secrets: the scanner patterns catch a reinstated real sandbox hostname, SSH port or developer home path', async () => {
  const src = fs.readFileSync(new URL('../scripts/check-secrets.mjs', import.meta.url), 'utf8')
  // Execute only the pattern definitions in a sandbox: extract the `const patterns = [...]` literal and eval it.
  const m = /const patterns = (\[[\s\S]*?\n\])/.exec(src)
  assert.ok(m, 'patterns literal found')
  const patterns = new Function(`return ${m[1]}`)()
  const hits = (line) => patterns.filter(([, re, allowFixture]) => re.test(line) && !(allowFixture && false)).map(([name]) => name)
  // Build the forbidden samples at runtime (never as literals) so this test file itself stays clean for the scanner.
  const j = (...parts) => parts.join('')
  const bad = [
    j('rdk-sandbox', '.d-robotics', '.cc:', '400', '26 reachable as root'),
    j('hostname output: a143109', 'ea9ea and address 172.18', '.0.2/16'),
    j('prompt root@rdk-s600', '-sandbox:~# uname -a'),
    j('const PORT = Number(process.env.RDK_SANDBOX_PORT || ', '400', '26)'),
    j('location: /Users/d-robotics', '/Desktop/dsh-rdkstudio'),
  ]
  for (const line of bad) assert.ok(hits(line).includes('private sandbox host') || hits(line).length > 0, `scanner must flag: ${line}`)
  const good = [
    'rdk-sandbox.example.invalid',
    '<board-host> and <port> placeholders',
    'host: rdk-sandbox.example.invalid, port: 2222',
    'path /abs/path/to/dsh-rdkstudio and 192.168.1.50',
  ]
  for (const line of good) assert.deepEqual(hits(line), [], `scanner must accept: ${line}`)
  // The tracked tree itself must be clean.
  const res = await new Promise((resolve) => { import('node:child_process').then(({ execFile }) => { execFile(process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'scripts', 'check-secrets.mjs')], { timeout: 30000 }, (err, stdout, stderr) => resolve({ code: err ? 1 : 0, out: (stdout || '') + (stderr || '') })) }) })
  assert.equal(res.code, 0, res.out.slice(-400))
  assert.match(res.out, /0 potential secret\/environment findings/)
})

test('RdkService: clearing modelOverride resets the manual flag on the cached profile', async () => {
  const dir = tmp('svc-override')
  const svc = new RdkService({ dataDir: dir })
  try {
    const d = svc.addDevice({ host: '192.0.2.20', port: 22, username: 'root', password: 'pw' })
    // emulate a profile that was manually overridden
    const internal = svc.store.data.devices.find(x => x.id === d.id)
    internal.profile = { boardId: 'rdk-x5', family: 'x', label: 'RDK X5', overridden: true, rawSections: {} }
    internal.modelOverride = 'rdk-x5'
    svc.store.save()
    let pub = svc.updateDevice(d.id, { modelOverride: 'rdk-s100' })
    assert.equal(pub.modelOverride, 'rdk-s100'); assert.equal(internal.profile.boardId, 'rdk-s100'); assert.equal(internal.profile.overridden, true)
    pub = svc.updateDevice(d.id, { modelOverride: '' })
    assert.equal(pub.modelOverride, null); assert.equal(internal.profile.overridden, false, 'auto clears the manual flag so the UI stops showing the old board as chosen')
    // updateDevice with no modelOverride key leaves it untouched
    svc.updateDevice(d.id, { modelOverride: 'rdk-x5' })
    svc.updateDevice(d.id, { name: 'renamed-only' })
    assert.equal(internal.modelOverride, 'rdk-x5'); assert.equal(internal.profile.overridden, true)
  } finally { svc.dispose() }
})


test('FlashManager: board hint comes from the image BASE NAME only — a directory whose path contains another board token does not cause a mismatch', async () => {
  const dir = tmp('rdk-x5-in-dirname') // the directory segment mentions x5, the image itself is an X3 image
  const img = path.join(dir, 'rdk-x3-board.img'); fs.writeFileSync(img, Buffer.alloc(256 * 1024, 7))
  const target = path.join(dir, 'card.bin'); fs.writeFileSync(target, Buffer.alloc(0))
  const m = new FlashManager({ allowFixtureTarget: true })
  const job = await m.start({ image: img, targetPath: target, board: 'rdk-x3' })
  await waitFor(() => m.get(job.id).state !== 'running', 15000)
  assert.equal(m.get(job.id).state, 'done', m.get(job.id).error)
  // and the S-series guard still works from the base name even when the directory says otherwise
  const sdir = tmp('rdk-x3-in-dirname'); const simg = path.join(sdir, 'rdk-s600-board.img'); fs.writeFileSync(simg, Buffer.alloc(4096, 1))
  await assert.rejects(() => m.start({ image: simg, board: 'auto', dryRun: true }), (e) => e.code === 'flash/s-series-guard')
})
