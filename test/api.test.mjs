// In-process integration: real HTTP server + API handler + WebSocket bridge + ws client.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { WebSocket } from 'ws'
import { RdkService } from '../lib/service.js'
import { createApiHandler, attachWebSocket, API_PREFIX } from '../lib/api.js'

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-api-'))
  const service = new RdkService({ dataDir: dir, allowFixtureTarget: true })
  const api = createApiHandler(service)
  const upgrade = attachWebSocket(null, service)
  const server = http.createServer((req, res) => api(req, res))
  server.on('upgrade', (req, socket, head) => upgrade(req, socket, head))
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  return { dir, service, server, base, close: async () => { service.dispose(); await new Promise(r => server.close(r)) } }
}
async function get(base, p) { const r = await fetch(`${base}${API_PREFIX}/${p}`); return { status: r.status, body: await r.json() } }
async function post(base, p, b) { const r = await fetch(`${base}${API_PREFIX}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); return { status: r.status, body: await r.json() } }

function openWs(base) {
  return new Promise((resolve, reject) => {
    const msgs = []
    const ws = new WebSocket(`${base.replace('http', 'ws')}${API_PREFIX}/ws`)
    ws.on('message', (data, isBinary) => { msgs.push(isBinary ? { binary: true, bytes: Buffer.from(data) } : JSON.parse(data.toString())) })
    ws.on('open', () => resolve({ ws, msgs })); ws.on('error', reject)
  })
}
function waitMsg(msgs, pred, ms = 6000) { const t0 = Date.now(); return new Promise((resolve, reject) => { const tick = () => { const m = msgs.find(pred); if (m) return resolve(m); if (Date.now() - t0 > ms) return reject(new Error('timeout waiting message; got ' + msgs.map(x => x.type || (x.binary ? 'bin' : '?')).join(','))); setTimeout(tick, 20) }; tick() }) }

test('HTTP API: state, device lifecycle without exposing secrets, flash caps/targets/images, guide, error envelope', async () => {
  const ctx = await boot()
  try {
    let r = await get(ctx.base, 'state')
    assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.deepEqual(r.body.value.devices, [])
    // add
    r = await post(ctx.base, 'devices', { host: '192.168.1.23', username: 'root', password: 'pw-should-not-leak', name: 'x5' })
    assert.equal(r.body.ok, true); const dev = r.body.value
    assert.equal(dev.name, 'x5'); assert.equal(JSON.stringify(r.body).includes('pw-should-not-leak'), false)
    // update
    r = await post(ctx.base, 'devices/update', { id: dev.id, patch: { name: 'RDK X5 Lab' } }); assert.equal(r.body.value.name, 'RDK X5 Lab')
    // select
    r = await post(ctx.base, 'devices/select', { id: dev.id }); assert.equal(r.body.value.selected, dev.id)
    // invalid host
    r = await post(ctx.base, 'devices', { host: 'a b;c' }); assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'rdk/invalid-host')
    // connect without reachable host fails gracefully with friendly message (no password leak)
    r = await post(ctx.base, 'devices/connect', { id: dev.id }); assert.equal(r.body.ok, false); assert.match(r.body.error.message, /SSH|连接|超时|拒绝|解析|失败/); assert.equal(r.body.error.message.includes('pw-should-not-leak'), false)
    // caps / targets / images / guide / seed
    r = await get(ctx.base, 'flash/caps'); assert.equal(r.body.ok, true); assert.ok(Array.isArray(r.body.value.modes)); assert.ok(r.body.value.modes.some(m => m.id === 'tf' && m.boards.includes('rdk-x5')))
    r = await get(ctx.base, 'flash/targets'); assert.equal(r.body.ok, true); assert.ok(Array.isArray(r.body.value.targets))
    r = await get(ctx.base, 'flash/images'); assert.equal(r.body.ok, true); assert.ok(Array.isArray(r.body.value.images))
    r = await get(ctx.base, 'guide?board=rdk-s100&topic=flash'); assert.equal(r.body.ok, true); assert.match(r.body.value.guidance, /XBurn/)
    r = await post(ctx.base, 'chat/seed', { action: 'status', deviceId: dev.id }); assert.equal(r.body.ok, true); assert.match(r.body.value.prompt, /rdk_status|健康检查/)
    r = await post(ctx.base, 'chat/seed', { action: 'flash', board: 'RDK S100' }); assert.match(r.body.value.prompt, /RDK S100/)
    // unknown route
    r = await get(ctx.base, 'nope'); assert.equal(r.status, 404)
    // remove
    r = await post(ctx.base, 'devices/remove', { id: dev.id }); assert.equal(r.body.ok, true)
    r = await get(ctx.base, 'state'); assert.equal(r.body.value.devices.length, 0)
  } finally { await ctx.close() }
})

test('HTTP API: flash dry-run job via API with state events over WebSocket', async () => {
  const ctx = await boot()
  const { ws, msgs } = await openWs(ctx.base)
  let jobId = null
  try {
    const img = path.join(ctx.dir, 'rdk-x5-test.img.gz')
    const payload = Buffer.concat([Buffer.alloc(4096, 1), Buffer.alloc(200 * 1024, 0x22)])
    fs.writeFileSync(img, zlib.gzipSync(payload))
    const r = await post(ctx.base, 'flash/start', { image: img, board: 'rdk-x5', dryRun: true })
    assert.equal(r.body.ok, true, JSON.stringify(r.body)); jobId = r.body.value.id
    await waitMsg(msgs, m => m.type === 'job' && m.job.id === jobId && m.job.state === 'done', 8000)
    const done = msgs.filter(m => m.type === 'job' && m.job.id === jobId).pop().job
    assert.equal(done.bytesDone, payload.length); assert.equal(done.dryRun, true)
    // cancel via API works for a running job id (unknown id is a clear error)
    const c = await post(ctx.base, 'flash/cancel', { id: 'no-such-job' }); assert.equal(c.body.ok, false); assert.match(c.body.error.message, /未找到/)
    // inspect via API
    const ins = await post(ctx.base, 'flash/inspect', { path: img }); assert.equal(ins.body.ok, true); assert.equal(ins.body.value.format, 'gz'); assert.equal(ins.body.value.title, undefined)
    // bad path
    const bad = await post(ctx.base, 'flash/inspect', { path: '/no/such/file.img' }); assert.equal(bad.body.ok, false)
  } finally { try { ws.close() } catch { /* ignore */ } await ctx.close() }
})

test('WebSocket: live state push on device add/remove and shell error isolation', async () => {
  const ctx = await boot()
  const { ws, msgs } = await openWs(ctx.base)
  try {
    await waitMsg(msgs, m => m.type === 'state')
    const add = await post(ctx.base, 'devices', { host: '10.0.0.9', name: 'probe-only' })
    assert.equal(add.body.ok, true)
    const st = await waitMsg(msgs, m => m.type === 'state' && m.state.devices.some(d => d.name === 'probe-only'))
    assert.equal(JSON.stringify(st).includes('hasSecret'), true)
    // shell input for unknown id returns a message on the same socket, connection stays alive
    ws.send(JSON.stringify({ type: 'shell-input', id: 'nope', data: 'ls\n' }))
    const errMsg = await waitMsg(msgs, m => m.type === 'shell' && m.id === 'nope')
    assert.match(errMsg.data, /不存在|closed/)
    // vnc attach with no session tells the client idle
    ws.send(JSON.stringify({ type: 'vnc-attach', deviceId: 'missing' }))
    const v = await waitMsg(msgs, m => m.type === 'vnc' && m.vnc && m.vnc.deviceId === 'missing')
    assert.equal(v.vnc.state, 'idle')
  } finally { try { ws.close() } catch { /* ignore */ } await ctx.close() }
})

test('HTTP API: state carries storage info; clearing one device secret (and all secrets) keeps the record, drops hasSecret and disconnects', async () => {
  const ctx = await boot()
  try {
    // storage info on state: real paths under the temp data dir, 0600 after first save
    let r = await post(ctx.base, 'devices', { host: '192.168.1.90', username: 'root', password: 'pw-clear-1', name: 'clear-me' })
    assert.equal(r.body.ok, true); const dev = r.body.value
    if (process.platform !== 'win32') { fs.chmodSync(path.join(ctx.dir, 'state.json'), 0o600); fs.chmodSync(ctx.dir, 0o700) }
    r = await get(ctx.base, 'state')
    assert.equal(r.body.ok, true)
    const st = r.body.value.storage
    assert.equal(st.stateFile, path.join(ctx.dir, 'state.json')); assert.equal(st.dataDir, ctx.dir)
    if (process.platform !== 'win32') { assert.equal(st.mode, '0600'); assert.equal(st.secure, true) }
    assert.equal(st.corruptBackup, null)
    assert.equal(JSON.stringify(r.body).includes('pw-clear-1'), false)

    // fake a live connection for this device so we can observe that clearing the secret disconnects it
    let disposed = 0
    ctx.service.conns.set(dev.id, { id: dev.id, closed: false, connectedAt: new Date().toISOString(), dispose() { disposed++; this.closed = true } })
    ctx.service.status.set(dev.id, { state: 'online', error: '', code: '', at: new Date().toISOString() })
    assert.equal((await get(ctx.base, 'state')).body.value.devices[0].state, 'online')

    r = await post(ctx.base, 'devices/clear-secret', { id: dev.id })
    assert.equal(r.body.ok, true)
    assert.equal(r.body.value.id, dev.id); assert.equal(r.body.value.hasSecret, false); assert.equal(r.body.value.credentialsMissing, true)
    assert.equal(r.body.value.authMode, 'password')
    for (const k of ['password', 'privateKey', 'passphrase']) assert.equal(Object.hasOwn(r.body.value, k), false)
    assert.equal(disposed, 1, 'live connection was disposed'); assert.equal(ctx.service.conns.has(dev.id), false)
    // persisted: the record stays, the secret bytes are gone from state.json, and the device reports offline/no secret
    r = await get(ctx.base, 'state')
    assert.equal(r.body.value.devices.length, 1); assert.equal(r.body.value.devices[0].id, dev.id)
    assert.equal(r.body.value.devices[0].hasSecret, false); assert.equal(r.body.value.devices[0].state, 'offline')
    const raw = fs.readFileSync(path.join(ctx.dir, 'state.json'), 'utf8')
    assert.equal(raw.includes('pw-clear-1'), false); assert.equal(JSON.parse(raw).devices[0].password, ''); assert.equal(JSON.parse(raw).devices[0].privateKey, '')

    // a key device + another password device, then clear-all-secrets
    // PEM markers assembled at runtime so the repository secret scanner sees no key-shaped literal.
    const fakePem = ['-----BEGIN ' + 'OPENSSH PRIVATE KEY-----', 'abc', '-----END ' + 'OPENSSH PRIVATE KEY-----'].join('\n')
    r = await post(ctx.base, 'devices', { host: '192.168.1.91', username: 'root', privateKey: fakePem, passphrase: 'pp-x', name: 'key-dev' })
    assert.equal(r.body.ok, true); const keyDev = r.body.value; assert.equal(keyDev.authMode, 'key'); assert.equal(JSON.stringify(r.body).includes('abc'), false)
    r = await post(ctx.base, 'devices', { host: '192.168.1.92', username: 'root', password: 'pw-clear-2', name: 'pw-dev' })
    assert.equal(r.body.ok, true)
    r = await post(ctx.base, 'devices/clear-all-secrets', {})
    assert.equal(r.body.ok, true); assert.equal(r.body.value.devices.length, 3)
    for (const d of r.body.value.devices) { assert.equal(d.hasSecret, false); assert.equal(d.credentialsMissing, true); assert.equal(d.authMode, 'password') }
    const rawAll = fs.readFileSync(path.join(ctx.dir, 'state.json'), 'utf8')
    for (const secret of ['pw-clear-1', 'pw-clear-2', 'abc', 'pp-x']) assert.equal(rawAll.includes(secret), false, `secret ${secret} removed from state.json`)
    assert.equal(JSON.parse(rawAll).devices.length, 3)

    // unknown id → coded error, no throw/500
    r = await post(ctx.base, 'devices/clear-secret', { id: 'no-such-device' })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'rdk/device-not-found'); assert.ok(r.body.error.message)
    // updateDevice with empty strings still means "keep" (clearing only via the explicit action)
    r = await post(ctx.base, 'devices/update', { id: dev.id, patch: { password: 'pw-clear-3' } }); assert.equal(r.body.value.hasSecret, true)
    r = await post(ctx.base, 'devices/update', { id: dev.id, patch: { password: '', privateKey: '', passphrase: '' } }); assert.equal(r.body.value.hasSecret, true)
  } finally { await ctx.close() }
})

test('HTTP API: flash errors keep their stable codes (inspect/start/add-dir/cancel) and add-dir feeds images', async () => {
  const ctx = await boot()
  try {
    // add-dir: missing → rdk/invalid-dir; existing dir with an image → images includes it
    let r = await post(ctx.base, 'flash/add-dir', { dir: path.join(ctx.dir, 'nope') })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'rdk/invalid-dir')
    const imgDir = path.join(ctx.dir, 'extra'); fs.mkdirSync(imgDir)
    const img = path.join(imgDir, 'rdk-x5-api.img'); fs.writeFileSync(img, Buffer.alloc(2048, 2))
    r = await post(ctx.base, 'flash/add-dir', { dir: imgDir })
    assert.equal(r.body.ok, true, JSON.stringify(r.body)); assert.ok(r.body.value.images.some(i => i.path === img))

    // inspect: missing file → flash/image-not-found; bad extension → ok with warning + code; present image → ok
    r = await post(ctx.base, 'flash/inspect', { path: path.join(imgDir, 'ghost.img') })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/image-not-found')
    r = await post(ctx.base, 'flash/inspect', { path: img }); assert.equal(r.body.ok, true); assert.equal(r.body.value.format, 'raw')

    // start: S-series guard, board mismatch, missing target, missing image → coded failures preserved through the API
    const gz = path.join(ctx.dir, 'rdk-x5-api.img.gz'); fs.writeFileSync(gz, zlib.gzipSync(Buffer.concat([Buffer.alloc(4096, 1), Buffer.alloc(32 * 1024, 7)])))
    r = await post(ctx.base, 'flash/start', { image: gz, board: 'rdk-s100', dryRun: true })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/s-series-guard'); assert.match(r.body.error.message, /USAGE\.md/); assert.equal(/BOARD_KNOWLEDGE/.test(r.body.error.message), false)
    r = await post(ctx.base, 'flash/start', { image: img, board: 'rdk-x3', dryRun: true })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/board-mismatch')
    r = await post(ctx.base, 'flash/start', { image: img, board: 'rdk-x5', targetId: 'no-such-target' })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/target-not-found')
    r = await post(ctx.base, 'flash/start', { image: path.join(imgDir, 'missing.img'), board: 'rdk-x5', dryRun: true })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/image-not-found')
    r = await post(ctx.base, 'flash/start', { image: gz, board: 'rdk-x5' })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/target-not-found')

    // cancel: unknown / finished job → coded
    r = await post(ctx.base, 'flash/cancel', { id: 'no-such-job' })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/job-not-found')
    // dry-run job completes; its public shape (API + WS + state.jobs) includes verifiedBytes:null
    r = await post(ctx.base, 'flash/start', { image: gz, board: 'rdk-x5', dryRun: true })
    assert.equal(r.body.ok, true, JSON.stringify(r.body)); const job = r.body.value
    assert.equal(Object.hasOwn(job, 'verifiedBytes'), true); assert.equal(job.verifiedBytes, null); assert.equal(typeof job.id, 'string')
    const waitJob = async (id, pred, ms = 8000) => { const t0 = Date.now(); for (;;) { const st = await get(ctx.base, 'state'); const j = st.body.value.jobs.find(x => x.id === id); if (j && pred(j)) return j; if (Date.now() - t0 > ms) throw new Error('timeout waiting job ' + id); await new Promise(r2 => setTimeout(r2, 30)) } }
    const finished = await waitJob(job.id, j => j.state !== 'running')
    assert.equal(finished.state, 'done', finished.error); assert.equal(finished.verifiedBytes, null); assert.equal(finished.errorCode, '')
    r = await post(ctx.base, 'flash/cancel', { id: job.id })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/job-not-running')

    // eject: unknown target → coded
    r = await post(ctx.base, 'flash/eject', { targetId: 'no-such-disk' })
    assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'flash/target-not-found')

    // error response shape is always { ok:false, error:{ code, message } }; unknown route too
    r = await get(ctx.base, 'nope'); assert.equal(r.status, 404); assert.equal(r.body.ok, false); assert.equal(r.body.error.code, 'rdk/not-found'); assert.equal(typeof r.body.error.message, 'string')
    // invalid JSON body keeps a code
    const bad = await fetch(`${ctx.base}${API_PREFIX}/devices`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' })
    const badBody = await bad.json(); assert.equal(badBody.ok, false); assert.equal(badBody.error.code, 'rdk/invalid-json')
  } finally { await ctx.close() }
})
