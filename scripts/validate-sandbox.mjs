// Drive the REAL plugin engine (same lib/ that the installed bundle runs) against the RDK sandbox board.
// Usage: RDK_SANDBOX_PASSWORD=... node scripts/validate-sandbox.mjs [--vnc-password pw]
// The password is read from the environment only and never printed or persisted (temp dataDir).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { RdkService } from '../lib/service.js'

const HOST = process.env.RDK_SANDBOX_HOST || 'rdk-sandbox.example.invalid'
const PORT = Number(Number(process.env.RDK_SANDBOX_PORT || 2222))
const password = process.env.RDK_SANDBOX_PASSWORD
if (!password) { console.error('RDK_SANDBOX_PASSWORD is required'); process.exit(2) }
const vncPassword = process.env.RDK_SANDBOX_VNC_PASSWORD || ''
const outDir = process.env.RDK_VALIDATION_DIR || path.join(process.cwd(), 'docs', 'validation')
fs.mkdirSync(outDir, { recursive: true })
const report = { at: new Date().toISOString(), host: HOST, port: PORT, steps: [] }
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-validate-'))
const svc = new RdkService({ dataDir })
const redact = (s) => String(s ?? '').split(password).join('***').split(vncPassword || '\u0000').join('***')
async function step(name, fn) {
  const t0 = Date.now()
  try { const value = await fn(); const ms = Date.now() - t0; console.log(`PASS ${name} (${ms}ms)`); report.steps.push({ name, ok: true, ms, value }); return value }
  catch (e) { const ms = Date.now() - t0; const msg = redact(e && e.message || e); console.log(`FAIL ${name} (${ms}ms): ${msg.slice(0, 300)}`); report.steps.push({ name, ok: false, ms, error: msg }); return null }
}
function withTimeout(p, ms, label) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout ' + label)), ms))]) }

let dev, profile
await step('addDevice + connectDevice', async () => {
  dev = svc.addDevice({ host: HOST, port: PORT, username: 'root', password, name: 'RDK Sandbox' })
  const d = await svc.connectDevice(dev.id)
  return { id: d.id, state: d.state }
})
if (!dev) { fs.writeFileSync(path.join(outDir, 'sandbox-report.json'), JSON.stringify(report, null, 2)); process.exit(1) }
profile = await step('probeDevice (rdk_status)', async () => svc.probeDevice(dev.id))
await step('exec: identity', async () => { const r = await svc.execDevice(dev.id, 'echo "user=$(whoami) host=$(hostname)"; cat /etc/os-release 2>/dev/null | head -4; echo; uname -a'); return r })
await step('exec: ros/tros availability', async () => { const r = await svc.execDevice(dev.id, `(ls -d /opt/tros/* /opt/ros/* 2>/dev/null); echo '---'; (which ros2 tros hrt_model_exec hobot-config 2>/dev/null); echo '---'; (cat /etc/version /etc/rdk_version /etc/hobot-release 2>/dev/null | head -5)`); return r })
await step('exec: timeout handling', async () => { const r = await svc.execDevice(dev.id, 'sleep 2; echo done-after-2s', { timeoutMs: 8000 }); return r })
await step('ros env', async () => svc.rosAction(dev.id, 'env'))
await step('ros hbm', async () => svc.rosAction(dev.id, 'hbm'))
await step('ros network', async () => svc.rosAction(dev.id, 'network'))
await step('ros logs', async () => svc.rosAction(dev.id, 'logs'))
await step('shell: open, input, read, close', async () => {
  const sh = await svc.shellOpen(dev.id, 100, 30); await new Promise(r => setTimeout(r, 400))
  svc.shellRead(sh.id); svc.shellInput(sh.id, 'echo SHELL_MARK_$((6*7))\n'); await new Promise(r => setTimeout(r, 600))
  svc.shellRead(sh.id); svc.shellInput(sh.id, 'uname -m; pwd\n'); await new Promise(r => setTimeout(r, 600))
  const out = svc.shellRead(sh.id); svc.shellClose(sh.id); return { received: /SHELL_MARK_42/.test(out.data), aarch64: /aarch64/.test(out.data), tail: (out.data || '').slice(-200) }
})
await step('files: list /', async () => { const r = await svc.listDir(dev.id, '/'); return { count: r.entries.length, names: r.entries.slice(0, 12).map(e => e.name + (e.isDir ? '/' : '')) } })
await step('files: write + read /tmp/rdk-workbench-test.txt', async () => {
  const p = '/tmp/rdk-workbench-test.txt'; const content = 'hello from RDK Workbench ' + new Date().toISOString() + '\nline2\n'
  await svc.writeFile(dev.id, p, content); const r = await svc.readFile(dev.id, p); if (r.content !== content) throw new Error('read-back mismatch'); return { bytes: content.length, match: true }
})
await step('files: upload + download roundtrip', async () => {
  const local = path.join(dataDir, 'up.bin'); fs.writeFileSync(local, Buffer.alloc(300 * 1024, 0x5a))
  const up = await svc.uploadFile(dev.id, local, '/tmp/rdk-workbench-up.bin')
  const back = path.join(dataDir, 'down.bin'); const down = await svc.downloadFile(dev.id, '/tmp/rdk-workbench-up.bin', back)
  const same = fs.readFileSync(back).equals(fs.readFileSync(local)); await svc.execDevice(dev.id, 'rm -f /tmp/rdk-workbench-up.bin /tmp/rdk-workbench-test.txt')
  return { uploaded: up.bytes, downloaded: down.bytes, identical: same }
})
const vncEnv = await step('vnc prepare (board environment probe)', async () => svc.vncPrepare(dev.id))
if (vncEnv) report.vncEnv = vncEnv.output
// VNC: try to start (may fail if board has no VNC server) — only attempt when requested explicitly
if (process.env.RDK_VALIDATE_VNC === '1') {
  await step('vnc start', async () => { const s = await svc.startVnc({ deviceId: dev.id, password: vncPassword || undefined, quality: 70 }); return { state: s.state, error: s.error, port: s.port, width: s.width, height: s.height } })
  await new Promise(r => setTimeout(r, 800))
  await step('vnc first frame reaches viewers via WebSocket-style encode', async () => { const s = svc.vncSessions.get(dev.id); const t0 = Date.now(); while (Date.now() - t0 < 12000) { if (s.frame) return { afterMs: Date.now() - t0, frameBytes: s.lastJpegBytes || null }; if (!s.vnc.closed) s.vnc.requestUpdate(false); await new Promise(r => setTimeout(r, 250)) } throw new Error('no frame after 12s: ' + s.state + ' ' + s.error) })
  await step('vnc screenshot', async () => { const shot = await svc.vncScreenshot(dev.id, { quality: 60 }); fs.writeFileSync(path.join(outDir, 'sandbox-vnc.jpg'), Buffer.from(shot.jpeg, 'base64')); return { width: shot.width, height: shot.height, bytes: shot.bytes } })
  await step('vnc pointer + key (and incremental frame after input)', async () => { const s = svc.vncSessions.get(dev.id); const seq0 = s.seq; svc.vncInput(dev.id, { type: 'pointer', x: 300, y: 200, mask: 0 }); await new Promise(r => setTimeout(r, 300)); svc.vncInput(dev.id, { type: 'pointer', x: 301, y: 201, mask: 1 }); await new Promise(r => setTimeout(r, 100)); svc.vncInput(dev.id, { type: 'pointer', x: 301, y: 201, mask: 0 }); svc.vncInput(dev.id, { type: 'key', keysym: 0xff0d, down: true }); svc.vncInput(dev.id, { type: 'key', keysym: 0xff0d, down: false }); const t0 = Date.now(); while (Date.now() - t0 < 4000) { if (s.seq > seq0) break; await new Promise(r => setTimeout(r, 100)) } return { sent: true, state: s.state, framesBefore: seq0, framesAfter: s.seq, frameJavaError: s.error || '' } })
  await step('vnc stop', async () => svc.stopVnc(dev.id))
}
// Local side: flashing capabilities (runs on this Mac, not on the sandbox)
await step('local flash: caps / targets / images', async () => {
  const caps = svc.flashCaps(); const targets = svc.flashTargets(); const images = svc.flashImages().slice(0, 6).map(i => ({ name: i.name, size: i.size, format: i.format, boardHint: i.boardHint }))
  return { modes: caps.modes.map(m => `${m.id}:${m.available ? 'available' : 'guide-only'}`), xzAvailable: caps.xzAvailable, targetCount: targets.length, images }
})
await step('local flash: dry-run pipeline with a synthetic .img.gz (named rdk-x5)', async () => {
  const img = path.join(dataDir, 'rdk-x5-workbench-selftest.img.gz'); fs.writeFileSync(img, zlib.gzipSync(Buffer.alloc(512 * 1024, 0x33)))
  const job = await svc.flashStart({ image: img, board: 'rdk-x5', dryRun: true })
  for (let i = 0; i < 100; i++) { const j = svc.flash.get(job.id); if (j.state !== 'running') return { state: j.state, bytesDone: j.bytesDone, dryRun: j.dryRun, error: j.error || '' }; await new Promise(r => setTimeout(r, 30)) }
  throw new Error('dry run did not settle')
})
fs.writeFileSync(path.join(outDir, 'sandbox-report.json'), redact(JSON.stringify(report, null, 2)))
console.log('report written:', path.join(outDir, 'sandbox-report.json'))
svc.dispose()
process.exit(report.steps.some(s => !s.ok) ? 3 : 0)  // exit code only reflects hard failures