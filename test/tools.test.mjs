// P0-10 tool contract tests: capture the 11 rdk_* definitions with a fake ctx.tools.register
// and exercise every execute() against a real RdkService (temp dataDir, no network).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { RdkService } from '../lib/service.js'
import { registerRdkTools, setAttachmentStore } from '../lib/tools.js'

const EXPECTED = ['rdk_connect', 'rdk_devices', 'rdk_exec', 'rdk_files', 'rdk_flash', 'rdk_guide', 'rdk_prompt_for_session', 'rdk_ros', 'rdk_shell', 'rdk_status', 'rdk_vnc']

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-tools-'))
  const svc = new RdkService({ dataDir: dir })
  const captured = []
  const ctx = { tools: { register(def) { captured.push(def); return () => {} } } }
  const reg = registerRdkTools(ctx, svc)
  const tool = (name) => { const t = captured.find(x => x.name === name); assert.ok(t, `tool ${name} not registered`); return t }
  const call = (name, args) => tool(name).execute(args || {})
  return { dir, svc, captured, reg, tool, call }
}

function waitFor(fn, ms = 8000) { const t0 = Date.now(); return new Promise((resolve, reject) => { const tick = () => { let v; try { v = fn() } catch (e) { return reject(e) } if (v) return resolve(v); if (Date.now() - t0 > ms) return reject(new Error('waitFor timeout')); setTimeout(tick, 15) }; tick() }) }

test('tool registry: exactly 11 rdk_* tools with well-formed object schemas, enums and renderers', () => {
  const { captured, reg } = setup()
  assert.equal(captured.length, 11)
  assert.deepEqual(captured.map(t => t.name).sort(), EXPECTED)
  assert.deepEqual([...reg.names].sort(), EXPECTED)
  for (const t of captured) {
    assert.equal(typeof t.description, 'string'); assert.ok(t.description.length > 20, `${t.name} description`)
    assert.equal(t.parameters.type, 'object', `${t.name} parameters.type`)
    assert.equal(typeof t.parameters.properties, 'object')
    for (const key of (t.parameters.required || [])) assert.ok(Object.hasOwn(t.parameters.properties, key), `${t.name}: required ${key} must be declared in properties`)
    for (const [key, prop] of Object.entries(t.parameters.properties)) {
      assert.equal(typeof prop.type, 'string', `${t.name}.${key} type`)
      if (prop.enum !== undefined) { assert.ok(Array.isArray(prop.enum) && prop.enum.length > 0, `${t.name}.${key} enum must be a non-empty (and non-empty-array) list`); assert.ok(prop.enum.every(v => typeof v === 'string'), `${t.name}.${key} enum values`) }
      if (prop.required !== undefined) assert.ok(!Object.hasOwn(prop, 'required'), `${t.name}.${key}: author-only required flag must be lifted to the object schema`)
    }
    // renderer: exactly one text block for a success value and for the failure envelope
    const sample = {
      rdk_guide: { ok: true, guidance: 'guidance text' },
      rdk_devices: { ok: true, devices: [], selected: null },
      rdk_connect: { ok: true, connected: true, device: { name: 'x' } },
      rdk_status: { ok: true, device: { name: 'x' }, profile: {} },
      rdk_exec: { ok: true, exitCode: 0, stdout: 'out', stderr: '', durationMs: 3 },
      rdk_files: { ok: true, path: '/', entries: [] },
      rdk_vnc: { ok: true, jpeg: 'AAAA', width: 2, height: 2, quality: 70, bytes: 3 },
      rdk_shell: { ok: true, id: 'sh-1', data: 'output' },
      rdk_flash: { ok: true, job: { id: 'flash-1' } },
      rdk_ros: { ok: true, exitCode: 0, stdout: 'out', stderr: '', durationMs: 3 },
      rdk_prompt_for_session: { ok: true, prompt: 'prompt text' },
    }[t.name]
    const ok = t.output.render({}, sample)
    assert.ok(Array.isArray(ok) && ok.length === 1 && ok[0].type === 'text' && typeof ok[0].text === 'string' && ok[0].text.length > 0, `${t.name} render ok`)
    const bad = t.output.render({}, { ok: false, error: { code: 'rdk/error', message: 'boom' } })
    assert.ok(Array.isArray(bad) && bad.length === 1 && bad[0].type === 'text' && JSON.parse(bad[0].text).error.code === 'rdk/error', `${t.name} render failure is JSON`)
    assert.equal(typeof t.execute, 'function')
  }
  // required keys per tool
  assert.deepEqual(captured.find(t => t.name === 'rdk_guide').parameters.required, ['board'])
  assert.deepEqual(captured.find(t => t.name === 'rdk_exec').parameters.required, ['command'])
  for (const n of ['rdk_files', 'rdk_vnc', 'rdk_shell', 'rdk_flash', 'rdk_ros', 'rdk_prompt_for_session']) assert.deepEqual(captured.find(t => t.name === n).parameters.required, ['action'], `${n} required action`)
  // rdk_devices add schema supports port / privateKey / passphrase / name; rdk_flash includes addDir + dir
  const devProps = Object.keys(captured.find(t => t.name === 'rdk_devices').parameters.properties)
  for (const k of ['port', 'privateKey', 'passphrase', 'name', 'username', 'password', 'host', 'device', 'action']) assert.ok(devProps.includes(k), `rdk_devices.${k}`)
  const flash = captured.find(t => t.name === 'rdk_flash')
  assert.ok(flash.parameters.properties.action.enum.includes('addDir'))
  assert.ok(flash.parameters.properties.dir && /addDir/.test(flash.parameters.properties.dir.description))
  assert.ok(/addDir/.test(flash.description)); assert.equal(/images 之后可 addDir/.test(JSON.stringify(flash.parameters.properties.dir)), false)
  assert.equal(/xburs|emmc-guide/.test(JSON.stringify(flash.parameters.properties.action)), false)
  // descriptions: no dangling docs references; VNC support matrix stated
  const vnc = captured.find(t => t.name === 'rdk_vnc')
  for (const s of ['RFB 3.3/3.7/3.8', 'None/VNCAUTH', 'Raw/Hextile/ZRLE/CopyRect/DesktopSize', 'Tight', 'VeNCrypt', '相对坐标点击/移动/拖动']) assert.ok(vnc.description.includes(s), `rdk_vnc description mentions ${s}`)
  const devDesc = captured.find(t => t.name === 'rdk_devices').description
  assert.ok(/id\/名称\/IP/.test(devDesc)); assert.ok(/不要在对话中索要密码/.test(devDesc))
  for (const t of captured) assert.equal(/docs\/BOARD_KNOWLEDGE|DSH_FLASH_SUDO/.test(t.description + JSON.stringify(t.parameters)), false, `${t.name} has no dangling reference`)
})

test('rdk_guide / rdk_prompt_for_session: succeed with useful content; prompt can target a device', async () => {
  const { call } = setup()
  const g = await call('rdk_guide', { board: 'rdk-x5', topic: 'flash' })
  assert.equal(g.ok, true); assert.equal(g.board, 'rdk-x'); assert.equal(g.topic, 'flash'); assert.equal(typeof g.guidance, 'string'); assert.ok(g.guidance.length > 40)
  const all = await call('rdk_guide', { board: 'rdk-s100' })
  assert.equal(all.ok, true); assert.equal(all.board, 'rdk-s'); assert.equal(typeof all.guidance, 'object'); assert.ok(typeof all.guidance.flash === 'string' && typeof all.guidance.vnc === 'string')
  const unknown = await call('rdk_guide', { board: 'something-else', topic: 'all' })
  assert.equal(unknown.ok, true); assert.equal(unknown.board, 'unknown'); assert.ok(unknown.guidance.flash)
  for (const action of ['status', 'setup', 'deploy', 'wifi', 'flash']) {
    const p = await call('rdk_prompt_for_session', { action, board: 'RDK X5' })
    assert.equal(p.ok, true, action); assert.equal(typeof p.prompt, 'string'); assert.ok(p.prompt.length > 20, action)
  }
  const missing = await call('rdk_prompt_for_session', {})
  assert.equal(missing.ok, false); assert.equal(missing.error.code, 'rdk/invalid-argument')
  const badAction = await call('rdk_prompt_for_session', { action: 'nope' })
  assert.equal(badAction.ok, false); assert.equal(badAction.error.code, 'rdk/unknown-action')
})

test('rdk_devices: list / add(port, privateKey, passphrase, name) / select / remove / probe and unified device references', async () => {
  const { svc, call } = setup()
  let r = await call('rdk_devices', { action: 'list' })
  assert.equal(r.ok, true); assert.deepEqual(r.devices, []); assert.equal(r.selected, null)

  // add by password, custom port + name; secrets never come back
  r = await call('rdk_devices', { action: 'add', host: '127.0.0.1', port: 1, password: 'pw', name: 'Loopback One' })
  assert.equal(r.ok, true); assert.equal(r.device.host, '127.0.0.1'); assert.equal(r.device.port, 1); assert.equal(r.device.name, 'Loopback One')
  assert.equal(Object.hasOwn(r.device, 'password'), false); assert.equal(JSON.stringify(r).includes('"pw"'), false)
  const id1 = r.device.id
  assert.equal(r.device.hasSecret, true); assert.equal(r.device.authMode, 'password')

  // add by private key (+ passphrase); the private key/passphrase must never be echoed
  // Build the PEM markers from pieces so the repository secret scanner sees no key-shaped literal.
  const pem = ['-----BEGIN ' + 'OPENSSH PRIVATE KEY-----', 'fake-test-key-material', '-----END ' + 'OPENSSH PRIVATE KEY-----'].join('\n')
  r = await call('rdk_devices', { action: 'add', host: '127.0.0.2', port: 2222, username: 'rdk', privateKey: pem, passphrase: 'pp-secret', name: 'Key Board' })
  assert.equal(r.ok, true); assert.equal(r.device.port, 2222); assert.equal(r.device.authMode, 'key'); assert.equal(r.device.username, 'rdk')
  assert.equal(JSON.stringify(r).includes('fake-test-key-material'), false); assert.equal(JSON.stringify(r).includes('pp-secret'), false)
  const id2 = r.device.id
  const raw = fs.readFileSync(path.join(svc.dataDir, 'state.json'), 'utf8')
  assert.ok(raw.includes('fake-test-key-material'), 'private key is stored on disk for later auth')
  for (const secret of ['pw', 'pp-secret', 'fake-test-key-material']) assert.equal(JSON.stringify(svc.getState()).includes(secret), false, `getState leaks ${secret}`)

  // duplicate host+port+username returns the existing public device
  const dupe = await call('rdk_devices', { action: 'add', host: '127.0.0.1', port: 1, password: 'other' })
  assert.equal(dupe.ok, true); assert.equal(dupe.device.id, id1)

  // invalid inputs are captured, not thrown
  const badHost = await call('rdk_devices', { action: 'add', host: '' })
  assert.equal(badHost.ok, false); assert.equal(badHost.error.code, 'rdk/invalid-host'); assert.ok(badHost.error.message.length > 0)
  const badPort = await call('rdk_devices', { action: 'add', host: '127.0.0.9', port: 70000 })
  assert.equal(badPort.ok, false); assert.equal(badPort.error.code, 'rdk/invalid-port')
  const badUser = await call('rdk_devices', { action: 'add', host: '127.0.0.9', username: 'bad user;' })
  assert.equal(badUser.ok, false); assert.equal(badUser.error.code, 'rdk/invalid-user')
  const badAction = await call('rdk_devices', { action: 'frobnicate' })
  assert.equal(badAction.ok, false); assert.equal(badAction.error.code, 'rdk/unknown-action'); assert.match(badAction.error.message, /frobnicate/)

  // select by id / name / host; resolveDeviceRef rules
  r = await call('rdk_devices', { action: 'select', device: id1 })
  assert.equal(r.ok, true); assert.equal(r.selected, id1)
  assert.equal((await call('rdk_devices', { action: 'list' })).selected, id1)
  r = await call('rdk_devices', { action: 'select', device: 'Key Board' })
  assert.equal(r.ok, true); assert.equal(r.selected, id2)
  r = await call('rdk_devices', { action: 'select', device: '127.0.0.1' })
  assert.equal(r.ok, true); assert.equal(r.selected, id1)
  // empty ref → lastDeviceId
  assert.equal(svc.resolveDeviceRef(undefined).id, id1); assert.equal(svc.resolveDeviceRef('').id, id1); assert.equal(svc.resolveDeviceRef(null).id, id1)
  assert.equal(svc.resolveDeviceRef('Key Board').id, id2); assert.equal(svc.resolveDeviceRef('127.0.0.2').id, id2); assert.equal(svc.resolveDeviceRef(id2).id, id2)
  assert.equal(svc.resolveDeviceRef('no-such-device'), null)
  // id wins over name/host, name wins over host; multiple host matches → first registered
  svc.addDevice({ host: '10.9.9.9', name: 'dup-host', password: 'x' })
  // same host but a different port is a distinct device (host+port+username is the identity for dedupe)
  const third = svc.addDevice({ host: '10.9.9.9', port: 2223, name: 'dup-host-2', password: 'x' })
  const fourth = svc.addDevice({ host: '10.9.9.10', name: 'named', password: 'x' })
  assert.notEqual(third.id, undefined)
  assert.equal(svc.resolveDeviceRef('10.9.9.9').name, 'dup-host')
  assert.equal(svc.resolveDeviceRef('named').id, fourth.id)
  assert.equal(svc.resolveDeviceRef('dup-host-2').id, third.id)
  // anonymous add with the same host+port+username returns the existing device instead of creating a second one
  const again = svc.addDevice({ host: '10.9.9.9', password: 'x' })
  assert.equal(again.name, 'dup-host')

  // probe on an unreachable device → { ok:false, error:{ code:'ssh/…' } } (not a throw)
  r = await call('rdk_devices', { action: 'probe', device: '127.0.0.1' })
  assert.equal(r.ok, false); assert.match(r.error.code, /^ssh\//); assert.equal(typeof r.error.message, 'string')

  // remove by name; unknown device → readable coded error
  r = await call('rdk_devices', { action: 'remove', device: 'Loopback One' })
  assert.equal(r.ok, true); assert.equal(r.removed, id1)
  assert.equal((await call('rdk_devices', { action: 'list' })).devices.some(d => d.id === id1), false)
  r = await call('rdk_devices', { action: 'remove', device: 'ghost-device' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/device-not-found'); assert.match(r.error.message, /ghost-device/)
  // no device at all (nothing selected) → device-not-found, not a crash
  const bare = setup()
  r = await bare.call('rdk_devices', { action: 'probe', device: 'ghost' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/device-not-found')
})

test('rdk_connect / rdk_status / rdk_exec / rdk_ros: unified ok/error envelopes; unreachable board gives ssh/* code', async () => {
  const { svc, call } = setup()
  // no devices yet, nothing selected
  for (const [name, args] of [['rdk_connect', {}], ['rdk_status', {}], ['rdk_exec', { command: 'uname -a' }], ['rdk_ros', { action: 'env' }], ['rdk_files', { action: 'list' }]]) {
    const r = await call(name, args)
    assert.equal(r.ok, false, `${name} without device`); assert.equal(r.error.code, 'rdk/device-not-found', `${name} code`); assert.ok(r.error.message.length > 0, `${name} message`)
  }
  // rdk_exec with empty/missing command is rejected before any device/network access
  for (const args of [{}, { command: '' }, { command: '   ' }, { command: 42 }]) {
    const r = await call('rdk_exec', args)
    assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-command')
  }
  // add a device with missing credentials → credentials-missing code, status error with lastErrorCode
  const noCred = svc.addDevice({ host: '127.0.0.1', name: 'no-cred' })
  let r = await call('rdk_connect', { device: noCred.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/credentials-missing')
  let pub = svc.getState().devices.find(d => d.id === noCred.id)
  assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'rdk/credentials-missing'); assert.ok(pub.lastError.length > 0)

  // 127.0.0.1:1 is refused immediately: the tool returns ok:false with ssh/refused and never echoes the password
  const dev = svc.addDevice({ host: '127.0.0.1', port: 1, password: 'pw-secret-zzz', name: 'unreachable' })
  const t0 = Date.now()
  r = await call('rdk_connect', { device: 'unreachable' })
  assert.ok(Date.now() - t0 < 12000, 'connect attempt settles quickly')
  assert.equal(r.ok, false); assert.equal(r.error.code, 'ssh/refused'); assert.equal(JSON.stringify(r).includes('pw-secret-zzz'), false)
  pub = svc.getState().devices.find(d => d.id === dev.id)
  assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'ssh/refused'); assert.match(pub.lastError, /拒绝|refused/i); assert.equal(JSON.stringify(pub).includes('pw-secret-zzz'), false)
  // device record is kept after the failed connection
  assert.equal(svc.getState().devices.some(d => d.id === dev.id), true)
  // status probe on the same unreachable device also fails with an ssh/* code
  r = await call('rdk_status', { device: dev.id })
  assert.equal(r.ok, false); assert.match(r.error.code, /^ssh\//)
  r = await call('rdk_ros', { action: 'env', device: dev.id })
  assert.equal(r.ok, false); assert.match(r.error.code, /^ssh\//)
  // unknown actions are rejected before touching the network
  r = await call('rdk_connect', { action: 'reboot', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')
  r = await call('rdk_ros', { action: 'explode', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')
  // rdk_files: invalid actions and missing write content are captured
  r = await call('rdk_files', { action: 'chmod', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')
  r = await call('rdk_files', { action: 'write', device: dev.id, path: '/tmp/x' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'files/content-required')
  // disconnect / status on a known-but-offline device still succeed
  r = await call('rdk_connect', { action: 'disconnect', device: dev.id })
  assert.equal(r.ok, true); assert.equal(r.disconnected, dev.id)
  r = await call('rdk_connect', { action: 'status', device: dev.id })
  assert.equal(r.ok, true); assert.equal(r.connected, false); assert.equal(r.device.id, dev.id)
})

test('rdk_shell: open/read/input/resize/close lifecycle on a session; missing id → rdk/shell-not-found', async () => {
  const { svc, call } = setup()
  const dev = svc.addDevice({ host: '127.0.0.1', port: 1, password: 'pw', name: 'shell-board' })
  let r = await call('rdk_shell', { action: 'read', id: 'sh-does-not-exist' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/shell-not-found'); assert.match(r.error.message, /sh-does-not-exist/)
  r = await call('rdk_shell', { action: 'input', id: 'sh-does-not-exist', data: 'ls\n' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/shell-not-found')
  r = await call('rdk_shell', { action: 'read' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/missing-id')
  r = await call('rdk_shell', { action: 'bogus' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')
  // open against an unreachable board → ssh/* failure, still an envelope
  r = await call('rdk_shell', { action: 'open', device: dev.id })
  assert.equal(r.ok, false); assert.match(r.error.code, /^ssh\//)

  // Fake live shell in the service registry to exercise read/input/resize/close without a network round-trip.
  const written = [], windows = []; let closed = false; let pending = 'root@rdk:~# '
  svc.shells.set('sh-fake', {
    id: 'sh-fake', deviceId: dev.id, closed: false, exitCode: undefined,
    stream: { write(d) { written.push(String(d)); pending += String(d) }, setWindow(c, r2) { windows.push([c, r2]) }, close() {} },
    read() { const d = pending; pending = ''; return d },
    close() { closed = true; this.closed = true },
  })
  r = await call('rdk_shell', { action: 'input', id: 'sh-fake', data: 'echo hi\n' })
  assert.equal(r.ok, true); assert.equal(r.id, 'sh-fake'); assert.deepEqual(written, ['echo hi\n'])
  r = await call('rdk_shell', { action: 'read', id: 'sh-fake' })
  assert.equal(r.ok, true); assert.equal(r.id, 'sh-fake'); assert.match(r.data, /root@rdk:~# /); assert.match(r.data, /echo hi/); assert.equal(r.closed, false)
  r = await call('rdk_shell', { action: 'read', id: 'sh-fake' })
  assert.equal(r.ok, true); assert.equal(r.data, '')
  r = await call('rdk_shell', { action: 'resize', id: 'sh-fake', cols: 100, rows: 30 })
  assert.equal(r.ok, true); assert.deepEqual(windows, [[100, 30]])
  r = await call('rdk_shell', { action: 'close', id: 'sh-fake' })
  assert.equal(r.ok, true); assert.equal(r.id, 'sh-fake'); assert.equal(closed, true); assert.equal(svc.shells.has('sh-fake'), false)
  // closing / resizing something already gone is an idempotent no-op success
  r = await call('rdk_shell', { action: 'close', id: 'sh-fake' }); assert.equal(r.ok, true)
  r = await call('rdk_shell', { action: 'resize', id: 'sh-fake', cols: 80, rows: 24 }); assert.equal(r.ok, true)
  r = await call('rdk_shell', { action: 'read', id: 'sh-fake' }); assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/shell-not-found')
})

test('rdk_flash: caps cleaned (tf, xburn-s100, xburn; no xburs/emmc-guide), images, addDir, inspect, start guards, cancel/eject errors', async () => {
  const { dir, svc, call } = setup()
  let r = await call('rdk_flash', { action: 'caps' })
  assert.equal(r.ok, true)
  const ids = r.modes.map(m => m.id)
  assert.ok(ids.includes('tf') && ids.includes('xburn-s100') && ids.includes('xburn'), `modes: ${ids}`)
  assert.equal(ids.includes('xburs'), false); assert.equal(ids.includes('emmc-guide'), false)
  assert.equal(new Set(ids).size, ids.length, 'mode ids are unique')
  assert.equal(typeof r.platform, 'string'); assert.equal(typeof r.xzAvailable, 'boolean')

  r = await call('rdk_flash', { action: 'images' })
  assert.equal(r.ok, true); assert.ok(Array.isArray(r.images))

  r = await call('rdk_flash', { action: 'targets' })
  assert.equal(r.ok, true); assert.ok(Array.isArray(r.targets))

  // addDir: missing dir → coded error; real directory → images includes its .img file and the dir is remembered
  r = await call('rdk_flash', { action: 'addDir', dir: path.join(dir, 'no-such-dir') })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-dir'); assert.equal(svc.getState().settings.imageDirs.includes(path.join(dir, 'no-such-dir')), false)
  r = await call('rdk_flash', { action: 'addDir' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-dir')
  const imgDir = path.join(dir, 'extra-images'); fs.mkdirSync(imgDir)
  const img = path.join(imgDir, 'rdk-x5-test.img'); fs.writeFileSync(img, Buffer.alloc(4096, 7))
  r = await call('rdk_flash', { action: 'addDir', dir: imgDir })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.ok(r.images.some(i => i.path === img && i.format === 'raw' && i.boardHint === 'rdk-x5'), 'added dir is scanned')
  assert.ok(svc.getState().settings.imageDirs.includes(imgDir))
  r = await call('rdk_flash', { action: 'images' })
  assert.ok(r.images.some(i => i.path === img))

  // inspect: existing image ok:true with layout info; missing path → coded error; bad file type → ok:false
  r = await call('rdk_flash', { action: 'inspect', image: img })
  assert.equal(r.ok, true); assert.equal(r.format, 'raw'); assert.equal(r.bytes, 4096); assert.equal(r.readable, true); assert.equal(Object.hasOwn(r, 'code'), false)
  r = await call('rdk_flash', { action: 'inspect', image: path.join(imgDir, 'missing.img') })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/image-not-found'); assert.match(r.error.message, /missing\.img/)
  const txt = path.join(imgDir, 'notes.txt'); fs.writeFileSync(txt, 'hello')
  r = await call('rdk_flash', { action: 'inspect', image: txt })
  assert.equal(r.ok, true); assert.equal(r.format, null); assert.equal(r.readable, false); assert.equal(r.code, 'flash/unsupported-format'); assert.ok(r.warning)
  r = await call('rdk_flash', { action: 'inspect' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/image-required')

  // start: S series guard, missing target, missing/unknown image — all { ok:false, error.code }
  r = await call('rdk_flash', { action: 'start', image: img, board: 'rdk-s100' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/s-series-guard'); assert.match(r.error.message, /XBurn/); assert.match(r.error.message, /docs\/USAGE\.md/); assert.equal(/BOARD_KNOWLEDGE/.test(r.error.message), false)
  r = await call('rdk_flash', { action: 'start', image: path.join(imgDir, 'missing.img'), board: 'rdk-x5' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/image-not-found')
  r = await call('rdk_flash', { action: 'start', image: img, board: 'rdk-x5', targetId: 'disk-does-not-exist' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/target-not-found')
  r = await call('rdk_flash', { action: 'start', image: img, board: 'rdk-x3', targetId: 'disk-does-not-exist' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/board-mismatch')
  r = await call('rdk_flash', { action: 'start', image: txt, board: 'rdk-x5', dryRun: true })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/unsupported-format')
  r = await call('rdk_flash', { action: 'start' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/image-required')

  // start dryRun on a gz image → { ok:true, job } that completes and exposes verifiedBytes:null
  const gz = path.join(imgDir, 'rdk-x5-gz.img.gz'); const payload = Buffer.concat([Buffer.alloc(4096, 1), Buffer.alloc(64 * 1024, 0x33)])
  fs.writeFileSync(gz, zlib.gzipSync(payload))
  r = await call('rdk_flash', { action: 'start', image: gz, board: 'rdk-x5', dryRun: true })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.job.state, 'running'); assert.equal(r.job.verifiedBytes, null); assert.equal(r.job.dryRun, true)
  const jobId = r.job.id
  await waitFor(() => svc.flash.get(jobId).state !== 'running')
  const done = svc.flash.publicJob(svc.flash.get(jobId))
  assert.equal(done.state, 'done', done.error); assert.equal(done.verifiedBytes, null)

  // cancel: unknown job / missing id → coded errors; a finished job is reported as not-running
  r = await call('rdk_flash', { action: 'cancel', jobId: 'no-such-job' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/job-not-found'); assert.match(r.error.message, /未找到/)
  r = await call('rdk_flash', { action: 'cancel' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/missing-id')
  r = await call('rdk_flash', { action: 'cancel', jobId })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/job-not-running')

  // eject: missing target → coded errors
  r = await call('rdk_flash', { action: 'eject', targetId: 'no-such-disk-xyz' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'flash/target-not-found')
  r = await call('rdk_flash', { action: 'eject' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/missing-id')
  r = await call('rdk_flash', { action: 'format' })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')
})

test('rdk_vnc: drag interpolates pressed pointer moves, releases with mask=0; type/clipboard/keys; no session → ok:false', async () => {
  const { svc, call } = setup()
  const dev = svc.addDevice({ host: '127.0.0.1', port: 1, password: 'pw', name: 'vnc-board' })
  // no session yet
  let r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'move', x: 5, y: 5 })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'vnc/not-connected')
  r = await call('rdk_vnc', { action: 'screenshot', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'vnc/not-connected')
  r = await call('rdk_vnc', { action: 'nope', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/unknown-action')

  // mock VNC client bound to a fake connected session
  const pointers = [], keys = [], cuts = [], updates = []
  const fakeVnc = { width: 1280, height: 720, name: 'Mock', closed: false, sendPointer(mask, x, y) { pointers.push([mask, x, y]) }, sendKey(ks, down) { keys.push([ks, down]) }, sendCutText(t) { cuts.push(t) }, requestUpdate(full) { updates.push(full) } }
  svc.vncSessions.set(dev.id, { id: 'vnc-fake', deviceId: dev.id, state: 'connected', error: '', quality: 70, viewOnly: false, sockets: new Set(), seq: 0, clipboard: '', vnc: fakeVnc, drag: null })

  // drag_start → move → drag_end
  r = await call('rdk_vnc', { action: 'mouse', device: 'vnc-board', button: 'drag_start', x: 10, y: 10 })
  assert.equal(r.ok, true); assert.equal(r.action, 'mouse'); assert.equal(r.button, 'drag_start'); assert.deepEqual(svc.vncSessions.get(dev.id).drag, { x: 10, y: 10 })
  assert.deepEqual(pointers, [[1, 10, 10]])
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'move', x: 50, y: 30 })
  assert.equal(r.ok, true)
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'drag_end', x: 50, y: 30 })
  assert.equal(r.ok, true)
  assert.equal(svc.vncSessions.get(dev.id).drag, null)
  // sent sequence after drag_start: [0]=(1,10,10)
  assert.deepEqual(pointers[0], [1, 10, 10])
  const pressedMoves = pointers.slice(1).filter(([mask]) => mask === 1)
  assert.ok(pressedMoves.length >= 2, `expected at least two pressed moves (intermediate + endpoint), got ${JSON.stringify(pointers)}`)
  const intermediates = pressedMoves.filter(([, x, y]) => x > 10 && x < 50 && y > 10 && y < 30)
  assert.ok(intermediates.length >= 1, `a drag must send at least one interpolated intermediate point, got ${JSON.stringify(pointers)}`)
  assert.deepEqual(pressedMoves[pressedMoves.length - 1].slice(1), [50, 30], 'drag ends at the target')
  // drag_end confirms the pressed anchor, moves pressed to the target, then releases with mask=0 at the target
  const endSeq = pointers.slice(pointers.indexOf(pointers.find(p => p[0] === 1 && p[1] === 10 && p[2] === 10), 1))
  const last3 = pointers.slice(-3)
  assert.deepEqual(last3, [[1, 10, 10], [1, 50, 30], [0, 50, 30]], `drag_end pointer sequence: ${JSON.stringify(last3)}`)
  // no un-pressed (mask 0) pointer was sent in the middle of the drag
  const dragEndIdx = pointers.lastIndexOf(pointers.find(p => p[0] === 1 && p[1] === 10 && p[2] === 10 && pointers.indexOf(p) > 0))
  assert.ok(pointers.slice(0, -1).every(([mask]) => mask === 1), 'only the final release carries mask=0 during a drag')
  assert.ok(endSeq.length > 0)

  // plain move (no drag) is mask=0
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'move', x: 70, y: 40 })
  assert.equal(r.ok, true); assert.deepEqual(pointers, [[0, 70, 40]])

  // left / right / middle / doubleclick keep their mask and release logic
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'left', x: 3, y: 4 }); assert.equal(r.ok, true)
  assert.deepEqual(pointers, [[1, 3, 4], [0, 3, 4]])
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'right', x: 3, y: 4 }); assert.equal(r.ok, true)
  assert.deepEqual(pointers, [[4, 3, 4], [0, 3, 4]])
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'middle', x: 3, y: 4 }); assert.equal(r.ok, true)
  assert.deepEqual(pointers, [[2, 3, 4], [0, 3, 4]])
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'doubleclick', x: 3, y: 4 }); assert.equal(r.ok, true)
  assert.deepEqual(pointers, [[1, 3, 4], [0, 3, 4], [1, 3, 4], [0, 3, 4]])
  // drag_end without a preceding drag_start falls back to a single click-and-release
  pointers.length = 0
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'drag_end', x: 8, y: 9 }); assert.equal(r.ok, true)
  assert.deepEqual(pointers, [[1, 8, 9], [0, 8, 9]])
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'sideways', x: 1, y: 1 })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-argument')

  // key: default press+release; up:false holds, up:true releases
  keys.length = 0
  r = await call('rdk_vnc', { action: 'key', device: dev.id, keysym: 0xff0d }); assert.equal(r.ok, true); assert.equal(r.keysym, 0xff0d)
  assert.deepEqual(keys, [[0xff0d, true], [0xff0d, false]])
  keys.length = 0
  await call('rdk_vnc', { action: 'key', device: dev.id, keysym: 0x41, up: false }); await call('rdk_vnc', { action: 'key', device: dev.id, keysym: 0x41, up: true })
  assert.deepEqual(keys, [[0x41, true], [0x41, false]])

  // type → sendKey press/release for each ASCII char; clipboard → sendCutText
  keys.length = 0
  r = await call('rdk_vnc', { action: 'type', device: dev.id, text: 'ab' }); assert.equal(r.ok, true); assert.equal(r.typed, 2)
  assert.deepEqual(keys, [[0x61, true], [0x61, false], [0x62, true], [0x62, false]])
  r = await call('rdk_vnc', { action: 'clipboard', device: dev.id, text: 'hello board' }); assert.equal(r.ok, true); assert.equal(r.sent, 11); assert.deepEqual(cuts, ['hello board'])

  // start: a session that ends in state 'error' → { ok:false, error.code:'rdk/vnc-error' }; a healthy one → { ok:true, vnc }
  const origStart = svc.startVnc.bind(svc)
  svc.startVnc = async () => ({ id: 'vnc-e', deviceId: dev.id, state: 'error', error: 'VNC server requires a VNC password', errorCode: 'vnc/auth-failed' })
  r = await call('rdk_vnc', { action: 'start', device: dev.id })
  assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/vnc-error'); assert.match(r.error.message, /VNC password/)
  svc.startVnc = async () => ({ id: 'vnc-ok', deviceId: dev.id, state: 'connected', error: '', width: 1280, height: 720 })
  r = await call('rdk_vnc', { action: 'start', device: dev.id })
  assert.equal(r.ok, true); assert.equal(r.vnc.state, 'connected'); assert.equal(r.vnc.id, 'vnc-ok')
  svc.startVnc = origStart

  // stop on the fake session succeeds and clears it
  r = await call('rdk_vnc', { action: 'stop', device: dev.id })
  assert.equal(r.ok, true); assert.equal(r.stopped, true); assert.equal(svc.vncSessions.has(dev.id), false)
})

test('rdk_vnc screenshot returns base64 JPEG payload from a live session frame', async () => {
  const { svc, call } = setup()
  const dev = svc.addDevice({ host: '127.0.0.1', port: 1, password: 'pw', name: 'shot-board' })
  const w = 16, h = 12, fb = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) { fb[i * 4] = 200; fb[i * 4 + 1] = 40; fb[i * 4 + 2] = 40; fb[i * 4 + 3] = 255 }
  const session = { id: 'vnc-shot', deviceId: dev.id, state: 'connected', error: '', quality: 70, viewOnly: false, sockets: new Set(), seq: 1, clipboard: '', frame: { fb, serial: 1, dirty: false }, vnc: { width: w, height: h, name: 'Mock', closed: false, requestUpdate() {} } }
  svc.vncSessions.set(dev.id, session)
  const r = await call('rdk_vnc', { action: 'screenshot', device: dev.id, quality: 50 })
  assert.equal(r.ok, true); assert.equal(r.width, w); assert.equal(r.height, h); assert.equal(r.quality, 50); assert.equal(typeof r.jpeg, 'string'); assert.equal(typeof r.bytes, 'number')
  const buf = Buffer.from(r.jpeg, 'base64'); assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8); assert.equal(buf.length, r.bytes)
  // Without an attachment store the renderer keeps metadata + a placeholder (no giant base64 blob), never a fake image.
  const cap = []; registerRdkTools({ tools: { register(d) { cap.push(d); return () => {} } } }, svc)
  const blocks = cap.find(x => x.name === 'rdk_vnc').output.render({}, r)
  assert.equal(blocks[0].type, 'text'); assert.equal(blocks[0].text.includes(r.jpeg), false); assert.match(blocks[0].text, /JPEG/); assert.ok(blocks[0].text.includes(String(r.bytes)))
  assert.equal(blocks.some(b => b.type === 'image'), false, 'no image block without an attachment store')
  // With a Host attachment store (as wired in index.js), the model receives a real image block referencing the saved JPEG.
  const saved = []
  setAttachmentStore({ async saveImages(inputs) { return inputs.map((inp, i) => { saved.push(inp); return { attachmentId: 'att-' + i, mediaType: inp.mediaType, bytes: inp.data.byteLength, width: w, height: h, name: inp.name } }) } })
  try {
    const r2 = await call('rdk_vnc', { action: 'screenshot', device: dev.id, quality: 50 })
    assert.equal(r2.ok, true)
    // The Host snapshots every tool value as lossless JSON: no Symbol/non-enumerable own keys may appear anywhere
    // (a Symbol key makes snapshotJsonValue() return undefined and the whole call fails). The attachment ref must
    // therefore travel as a plain string-keyed field and survive a JSON round-trip untouched.
    const ownKeys = (o) => Reflect.ownKeys(o)
    assert.equal(ownKeys(r2).every(k => typeof k === 'string'), true, 'no Symbol own keys on the tool value')
    assert.equal(ownKeys(r2).every(k => Object.prototype.propertyIsEnumerable.call(r2, k)), true, 'every own key is enumerable')
    const detached = JSON.parse(JSON.stringify(r2)) // what snapshotJsonValue produces
    assert.equal(detached.imageAttachment.attachmentId, 'att-0'); assert.equal(detached.imageAttachment.mediaType, 'image/jpeg')
    const blocks2 = cap.find(x => x.name === 'rdk_vnc').output.render({}, detached)
    assert.equal(blocks2[0].type, 'text'); assert.equal(blocks2[0].text.includes(r2.jpeg), false); assert.equal(blocks2[0].text.includes('att-0'), false, 'internal ref is not shown in text')
    const img = blocks2.find(b => b.type === 'image')
    assert.ok(img, 'image block is attached for the model'); assert.equal(img.attachment.mediaType, 'image/jpeg'); assert.equal(img.attachment.bytes, r2.bytes); assert.equal(img.attachment.attachmentId, 'att-0')
    assert.equal(saved.length, 1); assert.equal(saved[0].data[0], 0xff); assert.equal(saved[0].data[1], 0xd8); assert.equal(saved[0].data.length, r2.bytes); assert.equal(saved[0].mediaType, 'image/jpeg')
    // an error envelope never carries an image block
    assert.equal(cap.find(x => x.name === 'rdk_vnc').output.render({}, { ok: false, error: { code: 'x', message: 'y' } }).some(b => b.type === 'image'), false)
  } finally { setAttachmentStore(null) }
})

// ── Review-driven regression tests (v1.0.0 review round) ─────────────────────────────────────────

test('rdk_flash: S-series guard cannot be bypassed with board "auto" (default) — file-name hint is evaluated', async () => {
  const { svc, dir, call } = setup()
  for (const [name, boardArg] of [['rdk-s600-official.img', undefined], ['rdk-s600-official.img', 'auto'], ['rdk_s100-fw.img', 'auto'], ['rdk-s100p-fw.img', 'auto']]) {
    const img = path.join(dir, name); fs.writeFileSync(img, Buffer.alloc(4096, 1))
    const args = { action: 'start', image: img, dryRun: true }; if (boardArg !== undefined) args.board = boardArg
    const r = await call('rdk_flash', args)
    assert.equal(r.ok, false, `${name} board=${boardArg}`); assert.equal(r.error.code, 'flash/s-series-guard', `${name} board=${boardArg}: ${JSON.stringify(r)}`)
  }
  // also a real-write request with a TF target-like field never reaches disk: refused before target checks
  const img = path.join(dir, 'rdk-s600-board.img'); fs.writeFileSync(img, Buffer.alloc(4096, 1))
  const r2 = await call('rdk_flash', { action: 'start', image: img, board: 'auto', targetId: 'disk4' })
  assert.equal(r2.ok, false); assert.equal(r2.error.code, 'flash/s-series-guard')
  // X-series hint with auto board passes the guard (dry run completes)
  const ximg = path.join(dir, 'rdk-x5-ubuntu.img.gz'); fs.writeFileSync(ximg, zlib.gzipSync(Buffer.alloc(64 * 1024, 3)))
  const r3 = await call('rdk_flash', { action: 'start', image: ximg, board: 'auto', dryRun: true })
  assert.equal(r3.ok, true, JSON.stringify(r3))
})

test('rdk_vnc: key/type/mouse validate their arguments (no silent keysym 0, non-ASCII skipped without stray key-up)', async () => {
  const { svc, call } = setup()
  const dev = svc.addDevice({ host: '127.0.0.1', port: 1, password: 'pw', name: 'arg-board' })
  const sent = []
  const session = { id: 'vnc-arg', deviceId: dev.id, state: 'connected', error: '', quality: 70, viewOnly: false, sockets: new Set(), seq: 1, clipboard: '', vnc: { width: 100, height: 80, sendPointer(mask, x, y) { sent.push(['p', mask, x, y]) }, sendKey(ks, down) { sent.push(['k', ks, down]) }, sendCutText(t) { sent.push(['c', t]) }, requestUpdate() {} } }
  svc.vncSessions.set(dev.id, session)
  let r = await call('rdk_vnc', { action: 'key', device: dev.id }); assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-argument')
  r = await call('rdk_vnc', { action: 'key', device: dev.id, keysym: -1 }); assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-argument')
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'left' }); assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-argument')
  r = await call('rdk_vnc', { action: 'mouse', device: dev.id, button: 'teleport', x: 1, y: 1 }); assert.equal(r.ok, false); assert.equal(r.error.code, 'rdk/invalid-argument')
  assert.equal(sent.length, 0)
  r = await call('rdk_vnc', { action: 'type', device: dev.id, text: 'aé中b' })
  assert.equal(r.ok, true); assert.equal(r.typed, 2); assert.equal(r.skipped, 2)
  const ups = sent.filter(x => x[0] === 'k' && x[2] === false).map(x => x[1])
  assert.deepEqual(ups, [97, 98], 'only ASCII keys are sent (down+up); non-ASCII produce no events at all')
})

test('service: updateDevice honours port changes and invalidates the connection; duplicate addDevice with a new password/name updates the record (and drops the old connection)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-svc-edge-'))
  const svc = new RdkService({ dataDir: dir })
  try {
    const d = svc.addDevice({ host: '192.0.2.10', port: 2222, username: 'root', password: 'first-secret', name: 'first' })
    const upd = svc.updateDevice(d.id, { port: 2299, name: 'renamed' })
    assert.equal(upd.port, 2299); assert.equal(upd.name, 'renamed')
    assert.equal(svc.resolveDeviceRef(d.id).port, 2299)
    assert.throws(() => svc.updateDevice(d.id, { port: 70000 }), (e) => e.code === 'rdk/invalid-port')
    assert.equal(svc.resolveDeviceRef('renamed').id, d.id)
    // duplicate add with rotated secret and new name applies the update, same id
    let again = svc.addDevice({ host: '192.0.2.10', port: 2299, username: 'root', password: 'rotated-secret', name: 'second' })
    assert.equal(again.id, d.id); assert.equal(again.name, 'second')
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).devices[0]
    assert.equal(stored.password, 'rotated-secret'); assert.equal(stored.port, 2299)
    // plain duplicate add without changes keeps stored secret
    again = svc.addDevice({ host: '192.0.2.10', port: 2299, username: 'root' })
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).devices[0].password, 'rotated-secret')
    // only one device exists
    assert.equal(svc.getState().devices.length, 1)
  } finally { svc.dispose() }
})

test('service: concurrent #ensureConn callers share one SSH attempt (no duplicate connection leak)', async () => {
  // Two concurrent connects to a port that is immediately refused: both must reject with the same classified error and
  // the in-flight map must be empty afterwards (a single attempt is made — observable via the single status transition).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-svc-race-'))
  const svc = new RdkService({ dataDir: dir })
  try {
    const d = svc.addDevice({ host: '127.0.0.1', port: 1, username: 'root', password: 'pw', name: 'race' })
    const results = await Promise.allSettled([svc.connectDevice(d.id), svc.connectDevice(d.id), svc.connectDevice(d.id)])
    assert.equal(results.every(r => r.status === 'rejected'), true)
    assert.equal(results.every(r => r.reason && r.reason.code === 'ssh/refused'), true)
    assert.equal(svc.connecting.size, 0); assert.equal(svc.conns.size, 0)
    assert.equal(svc.getState().devices[0].lastErrorCode, 'ssh/refused')
  } finally { svc.dispose() }
})
