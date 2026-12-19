// End-to-end protocol integration with the REAL ssh2 client and a REAL ssh2 server (host simulated),
// a mock RFB server on the far side of a direct-tcpip tunnel, the HTTP API handler and the WebSocket bridge.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import ssh2 from 'ssh2'
const { Server: SshServer } = ssh2
import { WebSocket } from 'ws'
import { RdkService } from '../lib/service.js'
import { createApiHandler, attachWebSocket, API_PREFIX } from '../lib/api.js'
import { makeServer as makeVncServer } from './mock-vnc-server.mjs'

const PROBE_OUT = [
  '@@uname', 'Linux rdk-x5 6.1.83 aarch64 GNU/Linux', '@@os', 'Ubuntu 22.04.3 LTS|22.04|jammy', '@@model', 'RDK X5', '@@compat', 'd-robotics,rdk-x5|', '@@cpu', 'ARMv8', '@@nproc', '8', '@@mem', '3900 MB', '@@disk', '29G|8G|20G|29%|/', '@@kernelver', '6.1.83', '@@arch', 'aarch64', '@@bpurnl', '@@rdk_ver', '@@tros', '/opt/tros/humble/setup.bash', '@@ros_env', 'ROS_DISTRO=humble', '@@hostname', 'rdk-x5', '@@ip', '2: eth0 inet 192.168.1.23/24', '@@wlan', '@@gpu', '@@vnc', 'x11vnc', '1 1234 1 0 0:00:01 /usr/bin/x11vnc -display :0', '@@x11', 'DISPLAY=:0', 'X0', '@@suite', 'python3 gcc', '@@hbm', 'hrt_model_exec', '@@uptime', 'up 2 hours', '@@end', '',
].join('\n')

function makeSshServer(vncPort) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  const stats = { exec: [], shells: 0, tunnels: [], auth: 0 }
  const server = new SshServer({ hostKeys: [privateKey] }, (client) => {
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password' && ctx.username === 'root' && ctx.password === 'rdk-pass') { stats.auth++; ctx.accept() } else ctx.reject()
    })
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept()
        session.on('pty', (accept) => { try { accept && accept() } catch { /* ignore */ } })
        session.on('window-change', (accept) => { try { accept && accept() } catch { /* ignore */ } })
        session.on('exec', (accept, _reject, info) => {
          stats.exec.push(info.command)
          const stream = accept()
          // `sleep N` commands never finish on their own: the client must time them out (TERM→KILL);
          // the server records the signals it received so the test can assert the escalation.
          const sleepMatch = /^sleep (\d+)/.exec(info.command.trim())
          if (sleepMatch) {
            stats.sleepSignals = stats.sleepSignals || []
            session.on('signal', (acceptSignal, _rejectSignal, sig) => { stats.sleepSignals.push(sig && sig.name); try { acceptSignal && acceptSignal() } catch { /* ignore */ } })
            stream.on('signal', () => {}) // channel-level signal (ssh2 forwards to session 'signal' above)
            return
          }
          setTimeout(() => {
            if (info.command.includes('@@uname')) stream.write(PROBE_OUT)
            else if (info.command.includes('echo RDK_OK')) stream.write('RDK_OK\nLinux\n')
            else if (info.command.includes('ros2 topic list')) stream.write('/rosout\n/chatter\n/parameter_events\n')
            else if (info.command.includes('ls /opt/tros/*/setup.bash')) stream.write('/opt/tros/humble/setup.bash\n---\nROS_DISTRO=humble\n---\n/usr/bin/ros2\n---\n3.0.1\n')
            else if (info.command.includes('@@hrt')) stream.write('@@hrt\n/usr/bin/hrt_model_exec\n@@models\n@@bpu\nbpu0\n')
            else if (info.command.includes('ros2 node list')) stream.write('/talker\n')
            else stream.write(`ran: ${info.command.split('\n')[0]}\n`)
            stream.exit(0); stream.end()
          }, 5)
        })
        session.on('shell', (accept) => {
          stats.shells++
          const stream = accept()
          stream.write('root@rdk-x5:~# ')
          stream.on('data', (d) => { const s = d.toString(); if (s.includes('exit')) { stream.exit(0); stream.end(); return } stream.write(s.replace(/\r/g, '')) })
        })
      })
      client.on('tcpip', (accept, reject, info) => {
        stats.tunnels.push({ destIP: info.destIP, destPort: info.destPort })
        const stream = accept()
        const sock = net.connect(vncPort, '127.0.0.1')
        stream.pipe(sock).pipe(stream)
        const end = () => { try { stream.end() } catch { /* ignore */ } try { sock.destroy() } catch { /* ignore */ } }
        sock.on('error', end); stream.on('error', end); sock.on('close', end); stream.on('close', end)
      })
    })
    client.on('error', () => {})
  })
  return { server, stats, listen: () => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port))), close: () => new Promise((r) => server.close(() => r())) }
}

function waitFor(fn, ms = 8000, label = 'condition') { const t0 = Date.now(); return new Promise((resolve, reject) => { const tick = () => { let v; try { v = fn() } catch (e) { return reject(e) } if (v) return resolve(v); if (Date.now() - t0 > ms) return reject(new Error('timeout waiting for ' + label)); setTimeout(tick, 20) }; tick() }) }

test('SSH end-to-end: connect, probe X5 profile, exec, ros env, interactive shell, VNC over direct-tcpip → JPEG frames over WebSocket → input reaches RFB', async () => {
  const vnc = makeVncServer({ security: 'vnc', password: 'vncpw77', width: 96, height: 64, prefer: 'zrle', zrleMode: 'raw', copyrect: true, name: 'RDK-X5-Desktop' })
  const vncPort = await vnc.listen()
  const ssh = makeSshServer(vncPort); const sshPort = await ssh.listen()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-e2e-'))
  const service = new RdkService({ dataDir })
  const api = createApiHandler(service); const upgrade = attachWebSocket(null, service)
  const web = http.createServer((q, s) => api(q, s)); web.on('upgrade', (q, s, h) => upgrade(q, s, h)); await new Promise(r => web.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${web.address().port}`
  const ws = new WebSocket(`${base.replace('http', 'ws')}${API_PREFIX}/ws`)
  const frames = []; let stateEvents = 0
  ws.on('message', (data, isBinary) => { if (isBinary) frames.push(Buffer.from(data)); else { try { if (JSON.parse(data.toString()).type === 'state') stateEvents++ } catch { /* ignore */ } } })
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j) })
  try {
    // 1. add + connect + probe through the real SSH stack
    const dev = service.addDevice({ host: '127.0.0.1', port: sshPort, username: 'root', password: 'rdk-pass', name: 'X5-lab' })
    const connected = await service.connectDevice(dev.id)
    assert.equal(connected.state, 'online')
    const profile = await service.probeDevice(dev.id)
    assert.equal(profile.boardId, 'rdk-x5'); assert.equal(profile.family, 'rdk-x'); assert.equal(profile.memory, '3900 MB'); assert.deepEqual(profile.rosSetups, ['/opt/tros/humble/setup.bash']); assert.ok(profile.vncBinaries.includes('x11vnc')); assert.ok(profile.tools.includes('gcc'))
    // 2. exec
    const r = await service.execDevice(dev.id, 'echo hello-from-board'); assert.equal(r.code, 0); assert.match(r.stdout, /ran: echo hello-from-board/)
    const env = await service.rosAction(dev.id, 'env'); assert.match(env.stdout, /\/opt\/tros\/humble\/setup.bash/); assert.ok(ssh.stats.exec.length >= 3)
    // 3. interactive shell
    const sh = await service.shellOpen(dev.id, 100, 30); await new Promise(r => setTimeout(r, 80)); service.shellInput(sh.id, 'echo hi\n'); await new Promise(r => setTimeout(r, 120)); const out = service.shellRead(sh.id); assert.match(out.data, /root@rdk-x5:\~#/); assert.match(out.data, /echo hi|hi/); service.shellClose(sh.id)
    // 4. VNC: wrong password first → explicit error
    const bad = await service.startVnc({ deviceId: dev.id, password: 'wrongpw', quality: 60 }); await waitFor(() => { const s = service.vncSessions.get(dev.id); return s && s.state === 'error' && /password|口令/i.test(s.error) }, 5000, 'auth error'); service.stopVnc(dev.id); await new Promise(r => setTimeout(r, 60))
    // correct password
    frames.length = 0
    const started = await service.startVnc({ deviceId: dev.id, password: 'vncpw77', quality: 70 }); await waitFor(() => service.vncSessions.get(dev.id) && service.vncSessions.get(dev.id).state === 'connected', 8000, 'VNC connected via SSH tunnel')
    assert.equal(started.deviceId, dev.id); assert.ok(ssh.stats.tunnels.length >= 1); assert.equal(ssh.stats.tunnels[0].destIP, '127.0.0.1'); assert.equal(ssh.stats.tunnels[0].destPort, 5900)
    ws.send(JSON.stringify({ type: 'vnc-attach', deviceId: dev.id }))
    await waitFor(() => frames.length >= 1, 6000, 'JPEG frame over WebSocket')
    // parse binary frame: 4-byte BE length | JSON meta | JPEG
    const buf = frames[frames.length - 1]; const mlen = buf.readUInt32BE(0); const meta = JSON.parse(buf.subarray(4, 4 + mlen).toString('utf8')); const jpg = buf.subarray(4 + mlen)
    assert.equal(meta.type, 'frame'); assert.equal(meta.width, 96); assert.equal(meta.height, 64); assert.equal(jpg[0], 0xff); assert.equal(jpg[1], 0xd8)
    const decoded = (await import('jpeg-js')).default.decode(jpg); assert.equal(decoded.width, 96); assert.equal(decoded.height, 64)
    // pixel colours preserved: the gradient at top-left vs bottom-right differ
    const px = (x, y) => [decoded.data[(y * 96 + x) * 4], decoded.data[(y * 96 + x) * 4 + 1], decoded.data[(y * 96 + x) * 4 + 2]]
    const tl = px(1, 1), br = px(94, 62); assert.ok(br[0] > tl[0] + 60, `gradient red increases left→right ${tl} ${br}`); assert.ok(br[1] > tl[1] + 40, 'gradient green increases top→bottom')
    // 5. input through the tunnel reaches the RFB server
    ws.send(JSON.stringify({ type: 'vnc-input', deviceId: dev.id, event: { type: 'pointer', x: 12, y: 20, mask: 1 } }))
    await waitFor(() => vnc.state.pointer.some(p => p.x === 12 && p.y === 20 && p.mask === 1), 4000, 'pointer input at mock RFB')
    ws.send(JSON.stringify({ type: 'vnc-input', deviceId: dev.id, event: { type: 'key', keysym: 0xff0d, down: true } }))
    await waitFor(() => vnc.state.keys.some(k => k.ks === 0xff0d && k.down === 1), 4000, 'key input at mock RFB')
    // 6. agent-facing screenshot helper returns base64 JPEG
    const shot = await service.vncScreenshot(dev.id, { quality: 50 }); assert.equal(shot.width, 96); assert.equal(Buffer.from(shot.jpeg, 'base64')[0], 0xff); assert.ok(shot.bytes > 100)
    // 7. quality change triggers re-encode with new quality metadata
    const before = frames.length; ws.send(JSON.stringify({ type: 'vnc-quality', deviceId: dev.id, quality: 30 })); await waitFor(() => frames.length > before, 4000, 're-encode after quality change')
    // 8. stop
    service.stopVnc(dev.id); await new Promise(r => setTimeout(r, 80)); assert.equal(service.vncSessions.has(dev.id), false)
    console.log('E2E-STATS', JSON.stringify({ execs: ssh.stats.exec.length, tunnels: ssh.stats.tunnels.length, frames: frames.length, stateEvents, screenshotBytes: shot.bytes }))
  } finally {
    try { ws.close() } catch { /* ignore */ } service.dispose(); await new Promise(r => web.close(r)); await ssh.close(); await vnc.close()
  }
})

test('SSH auth failure is reported with a friendly message and does not echo the password', async () => {
  const vnc = makeVncServer({}); const vp = await vnc.listen(); const ssh = makeSshServer(vp); const sp = await ssh.listen()
  const service = new RdkService({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-auth-')) })
  try {
    const d = service.addDevice({ host: '127.0.0.1', port: sp, username: 'root', password: 'WRONG-secret-zzz', name: 'bad' })
    await assert.rejects(() => service.connectDevice(d.id), (e) => /认证失败|authentication failed/i.test(e.message) && !e.message.includes('WRONG-secret-zzz'))
    // the stable code survives the friendly-message wrapping
    await assert.rejects(() => service.connectDevice(d.id), (e) => e.code === 'ssh/auth-failed')
    const pub = service.getState().devices[0]; assert.equal(pub.state, 'error'); assert.match(pub.lastError, /认证失败|authentication failed/i)
    assert.equal(pub.lastErrorCode, 'ssh/auth-failed')
    // the failed device record is kept, with no secret material in the public shape
    assert.equal(pub.id, d.id); assert.equal(pub.host, '127.0.0.1'); assert.equal(pub.port, sp)
    for (const k of ['password', 'privateKey', 'passphrase']) assert.equal(Object.hasOwn(pub, k), false)
    assert.equal(pub.hasSecret, true)
    assert.equal(JSON.stringify(service.getState()).includes('WRONG-secret-zzz'), false)
  } finally { service.dispose(); await ssh.close(); await vnc.close() }
})

test('SSH error codes: refused, dns, timeout and connect-failed keep their code on connectDevice; credentials-missing is coded too', async () => {
  const service = new RdkService({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-codes-')) })
  try {
    // ── refused: a TCP port that is closed (bind then release a port so nothing listens)
    const srv = net.createServer(); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const closedPort = srv.address().port; await new Promise(r => srv.close(r))
    const refused = service.addDevice({ host: '127.0.0.1', port: closedPort, username: 'root', password: 'pw-refused', name: 'refused' })
    const tRef = Date.now()
    await assert.rejects(() => service.connectDevice(refused.id), (e) => e.code === 'ssh/refused' && /拒绝|refused/i.test(e.message) && !e.message.includes('pw-refused'))
    assert.ok(Date.now() - tRef < 10000, 'refused settles quickly')
    let pub = service.getState().devices.find(d => d.id === refused.id)
    assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'ssh/refused'); assert.ok(pub.lastError.length > 0)
    assert.equal(service.getState().devices.some(d => d.id === refused.id), true, 'device record kept after refused')

    // ── dns: a hostname under the reserved .invalid TLD never resolves
    const dns = service.addDevice({ host: 'no-such-board.invalid', port: 22, username: 'root', password: 'pw-dns', name: 'dns' })
    await assert.rejects(() => service.connectDevice(dns.id), (e) => e.code === 'ssh/dns' && !e.message.includes('pw-dns'))
    pub = service.getState().devices.find(d => d.id === dns.id)
    assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'ssh/dns'); assert.match(pub.lastError, /解析|resolve|dns/i)
    assert.equal(JSON.stringify(service.getState()).includes('pw-dns'), false)

    // ── timeout: a TCP server that accepts but never speaks SSH, with a short readyTimeout
    // (server-side sockets are resumed and closed on end so server.close() does not wait for a paused peer)
    const blackhole = net.createServer((sock) => { sock.on('error', () => {}); sock.on('end', () => sock.destroy()); sock.resume() })
    await new Promise(r => blackhole.listen(0, '127.0.0.1', r)); const bhPort = blackhole.address().port
    const to = service.addDevice({ host: '127.0.0.1', port: bhPort, username: 'root', password: 'pw-timeout', name: 'timeout' })
    const t0 = Date.now()
    await assert.rejects(() => service.connectDevice(to.id, { timeout: 700 }), (e) => e.code === 'ssh/timeout' && !e.message.includes('pw-timeout'))
    assert.ok(Date.now() - t0 < 6000, 'timeout path returns promptly after readyTimeout')
    pub = service.getState().devices.find(d => d.id === to.id)
    assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'ssh/timeout'); assert.match(pub.lastError, /超时|timed out|timeout/i)

    // ── credentials-missing: connecting without any stored secret is coded, and the device stays
    const noCred = service.addDevice({ host: '127.0.0.1', port: 22, name: 'no-cred' })
    await assert.rejects(() => service.connectDevice(noCred.id), (e) => e.code === 'rdk/credentials-missing')
    pub = service.getState().devices.find(d => d.id === noCred.id)
    assert.equal(pub.state, 'error'); assert.equal(pub.lastErrorCode, 'rdk/credentials-missing'); assert.equal(pub.credentialsMissing, true)

    // ── connect-failed: a server that accepts the socket but is not an SSH server (garbage banner)
    const garbage = net.createServer((sock) => { sock.on('error', () => {}); sock.on('end', () => sock.destroy()); sock.resume(); sock.end('HTTP/1.1 400 Bad Request\r\n\r\n') })
    await new Promise(r => garbage.listen(0, '127.0.0.1', r)); const gbPort = garbage.address().port
    const gb = service.addDevice({ host: '127.0.0.1', port: gbPort, username: 'root', password: 'pw-gb', name: 'garbage' })
    await assert.rejects(() => service.connectDevice(gb.id), (e) => /^ssh\//.test(e.code) && e.code !== 'ssh/aborted')
    pub = service.getState().devices.find(d => d.id === gb.id)
    assert.equal(pub.state, 'error'); assert.match(pub.lastErrorCode, /^ssh\//); assert.equal(JSON.stringify(pub).includes('pw-gb'), false)

    await new Promise(r => blackhole.close(r)); await new Promise(r => garbage.close(r))
  } finally { service.dispose() }
})

test('execOn: a timed-out command sends TERM then KILL and rejects with ssh/timeout within ~timeout + grace, without leaking timers; normal exec still works', async () => {
  const { execOn } = await import('../lib/ssh.js')
  const { EventEmitter } = await import('node:events')
  // Fake ssh2 connection: returns a stream that ignores TERM (simulating a hung remote process).
  const signals = []
  const makeConn = () => ({ exec(command, opts, cb) { const s = new EventEmitter(); s.stderr = new EventEmitter(); s.signal = (sig) => signals.push(sig); setImmediate(() => cb(null, s)); return s } })
  const t0 = Date.now()
  await assert.rejects(() => execOn(makeConn(), 'sleep 30', { timeoutMs: 300 }), (e) => e.code === 'ssh/timeout' && e.timedOut === true)
  const elapsed = Date.now() - t0
  assert.ok(elapsed >= 300, `must wait for the timeout window (${elapsed}ms)`)
  assert.ok(elapsed < 1000, `timeout+grace must settle quickly, got ${elapsed}ms`)
  assert.deepEqual(signals, ['TERM', 'KILL'], 'TERM first, then KILL after the grace window')

  // A process that exits on TERM: rejects with ssh/timeout as soon as it closes inside the grace window (no KILL sent).
  signals.length = 0
  const connTerm = { exec(command, opts, cb) { const s = new EventEmitter(); s.stderr = new EventEmitter(); s.signal = (sig) => { signals.push(sig); if (sig === 'TERM') setTimeout(() => s.emit('close', null, 'SIGTERM'), 20) }; setImmediate(() => cb(null, s)) } }
  const t1 = Date.now()
  await assert.rejects(() => execOn(connTerm, 'sleep 30', { timeoutMs: 200 }), (e) => e.code === 'ssh/timeout')
  assert.ok(Date.now() - t1 < 700, 'a TERM-responsive command settles before the KILL grace')
  assert.deepEqual(signals, ['TERM'])
  assert.equal(execOn.timedOut === undefined, true)

  // Normal completion: resolves with output, no signal, and the timeout timer is cleared (process does not hang on it).
  signals.length = 0
  const connOk = { exec(command, opts, cb) { const s = new EventEmitter(); s.stderr = new EventEmitter(); s.signal = (sig) => signals.push(sig); setImmediate(() => { cb(null, s); s.emit('data', Buffer.from('hello\n')); s.emit('close', 0, '') }) } }
  const r = await execOn(connOk, 'echo hello', { timeoutMs: 5000 })
  assert.equal(r.code, 0); assert.equal(r.stdout, 'hello\n'); assert.deepEqual(signals, [])

  // Real ssh2 round-trip: remote `sleep 30` with timeoutMs=300 over the real client/server rejects with ssh/timeout in ~0.3–1.2 s.
  const ssh = makeSshServer(1); const sp = await ssh.listen()
  const service = new RdkService({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-timeout-')) })
  try {
    const d = service.addDevice({ host: '127.0.0.1', port: sp, username: 'root', password: 'rdk-pass', name: 'slow' })
    await service.connectDevice(d.id)
    const t2 = Date.now()
    await assert.rejects(() => service.execDevice(d.id, 'sleep 30', { timeoutMs: 300 }), (e) => e.code === 'ssh/timeout')
    const ms = Date.now() - t2
    assert.ok(ms < 1500, `remote timeout returns quickly (${ms}ms)`)
    // the remote side saw at least TERM for the timed-out command
    assert.ok(Array.isArray(ssh.stats.sleepSignals) && ssh.stats.sleepSignals.includes('TERM'), `remote signals: ${JSON.stringify(ssh.stats.sleepSignals)}`)
    // the connection is still usable after the command timeout
    const after = await service.execDevice(d.id, 'echo still-alive', { timeoutMs: 5000 })
    assert.equal(after.code, 0); assert.match(after.stdout, /still-alive/)
  } finally { service.dispose(); await ssh.close() }
})
