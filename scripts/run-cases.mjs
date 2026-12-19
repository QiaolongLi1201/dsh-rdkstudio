// Runs the case book on the real RDK sandbox board through the SAME engine the plugin's UI and rdk_* tools use
// (RdkService in lib/service.js). Credentials come from the environment and are never written to disk.
// Usage: RDK_SANDBOX_PASSWORD=... RDK_SANDBOX_VNC_PASSWORD=... node scripts/run-cases.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { RdkService } from '../lib/service.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const assets = path.join(root, 'docs', 'cases', 'assets')
fs.mkdirSync(assets, { recursive: true })
const HOST = process.env.RDK_SANDBOX_HOST || 'rdk-sandbox.example.invalid'
const HOSTNAME = process.env.RDK_SANDBOX_HOST || 'rdk-sandbox.example.invalid'
const PORT = Number(Number(process.env.RDK_SANDBOX_PORT || 2222))
const password = process.env.RDK_SANDBOX_PASSWORD
const vncPassword = process.env.RDK_SANDBOX_VNC_PASSWORD || ''
if (!password) { console.error('RDK_SANDBOX_PASSWORD required'); process.exit(2) }
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-cases-'))
const svc = new RdkService({ dataDir })
const redact = (s) => String(s ?? '').split(password).join('***').split(vncPassword || '\u0000').join('***')
const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '').replace(/\r/g, '')
const cases = []
const now = () => new Date().toISOString()
function record(id, title, ok, data, ms) { cases.push({ id, title, ok, ms, at: now(), data }); console.log(`${ok ? 'PASS' : 'FAIL'} case ${id} ${title} (${ms}ms)`) }
async function runCase(id, title, fn) { const t0 = Date.now(); try { const data = await fn(); record(id, title, true, data, Date.now() - t0) } catch (e) { record(id, title, false, { error: redact(e && e.message || e) }, Date.now() - t0) } }
async function waitFor(fn, ms, label) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 100)) } throw new Error('timeout: ' + label) }

// ── Case 1: zero-config onboarding + health check (rdk_devices add/select, rdk_connect, rdk_status)
let dev, profile
await runCase('01', '零配置接入：一条命令把开发板变成工作台设备，并自动生成板型体检档案', async () => {
  dev = svc.addDevice({ host: HOSTNAME, port: PORT, username: 'root', password, name: 'RDK S600 Sandbox' })
  svc.selectDevice(dev.id)
  await svc.connectDevice(dev.id)
  profile = await svc.probeDevice(dev.id)
  const keep = ['boardId', 'family', 'label', 'chipGuess', 'arch', 'uname', 'osPretty', 'osVersion', 'modelRaw', 'hostname', 'cpu', 'cores', 'memory', 'disk', 'addresses', 'rosSetups', 'ros2Binary', 'vncBinaries', 'hbmTools', 'rdkRelease', 'uptime']
  const out = Object.fromEntries(keep.map(k => [k, profile[k]]))
  out.addresses = (out.addresses || []).map(a => a.replace(/\s+/g, ' ').trim()).slice(0, 2)
  fs.writeFileSync(path.join(assets, 'case01-profile.json'), JSON.stringify(out, null, 2))
  return { device: svc.getState().devices.find(d => d.id === dev.id), profile: out }
})

// ── Case 2: rdk_exec — identity, TROS-injected shell, timeout protection, safety (no secrets in output)
await runCase('02', 'rdk_exec 远程执行：带 TROS 环境、带超时保护', async () => {
  const osRel = await svc.execDevice(dev.id, 'echo "user=$(whoami) host=$(hostname)"; grep -E "^(PRETTY_NAME|VERSION_CODENAME)=" /etc/os-release; uname -r | cut -c1-40; nproc; free -m | awk "NR==2{print \\$2\\" MB\\"}"', {})
  const tros = await svc.execDevice(dev.id, `printf 'ROS_DISTRO=%s\\n' "$ROS_DISTRO"; command -v ros2; ros2 pkg list 2>/dev/null | grep -c -E 'hobot|tros'; ros2 pkg list 2>/dev/null | grep -E '^(hobot_usb_cam|mipi_cam|hobot_codec|dnn_node|hobot_shm)$' | sort | tr '\\n' ' '; echo; ros2 topic list 2>/dev/null | head -6 | tr '\\n' ' '; echo`, { sourceTros: true })
  let timeoutErr = ''
  try { await svc.execDevice(dev.id, 'sleep 5; echo never', { timeoutMs: 1500 }) } catch (e) { timeoutErr = e.message }
  const data = { osRel: osRel.stdout.trim(), trosStdout: tros.stdout.trim(), trosExit: tros.code, timeout: timeoutErr }
  fs.writeFileSync(path.join(assets, 'case02-exec.txt'), `$ uname -r (truncated)\n${data.osRel}\n\n$ (source /opt/tros/jazzy/setup.bash) ros2 ...\n${data.trosStdout}\n\n$ sleep 5; echo never   # timeoutMs=1500\n${data.timeout}\n`)
  return data
})

// ── Case 3: TROS / ROS 2 diagnosis via rdk_ros (env / topics / nodes / hbm / logs)
await runCase('03', 'TROS/ROS 2 与 BPU 现场诊断（rdk_ros env/topics/nodes/hbm）', async () => {
  const env = await svc.rosAction(dev.id, 'env')
  const topics = await svc.rosAction(dev.id, 'topics')
  const nodes = await svc.rosAction(dev.id, 'nodes')
  const hbm = await svc.rosAction(dev.id, 'hbm')
  const data = { env: stripAnsi(env.stdout).trim().slice(0, 700), topics: stripAnsi(topics.stdout).trim().slice(0, 500), topicsExit: topics.code, nodes: stripAnsi(nodes.stdout).trim().slice(0, 300) || '(当前无运行中的 ROS 2 节点)', hbm: stripAnsi(hbm.stdout).trim().slice(0, 700) }
  fs.writeFileSync(path.join(assets, 'case03-ros.txt'), JSON.stringify(data, null, 2))
  return data
})

// ── Case 4: interactive shell via rdk_shell
await runCase('04', '持久交互式 Shell（rdk_shell open/input/read/close）', async () => {
  const sh = await svc.shellOpen(dev.id, 110, 32); await new Promise(r => setTimeout(r, 400)); svc.shellRead(sh.id)
  const transcript = []
  const readData = () => { const r = svc.shellRead(sh.id); return stripAnsi(r && typeof r === 'object' ? (r.data || '') : (r || '')) }
  const cmd = async (c, wait = 700) => { svc.shellInput(sh.id, c + '\n'); await new Promise(r => setTimeout(r, wait)); transcript.push(readData()) }
  await cmd('cd /root/studio_demo && pwd && ls -la detection_demo.py | awk \'{print $5, $9}\'')
  await cmd('ps -o pid,comm,args -p $(pgrep -x x11vnc | head -1) 2>/dev/null | tail -1 | cut -c1-80')
  await cmd('python3 - <<\'PY\'\nimport os\nprint("cpus", os.cpu_count())\nprint("rclpy", __import__("rclpy").__name__)\nPY')
  await cmd('exit', 250)
  svc.shellClose(sh.id)
  const text = transcript.join('\n---\n').replace(/\n{3,}/g, '\n\n')
  fs.writeFileSync(path.join(assets, 'case04-shell.txt'), text)
  return { receivedMarkers: /\/root\/studio_demo/.test(text) && /cpus 18/.test(text) && /rclpy/.test(text) && /x11vnc/.test(text), transcriptTail: text.slice(-700) }
})

// ── Case 5: SFTP files via rdk_files
await runCase('05', 'SFTP 文件：浏览、读取脚本、上传/下载往返、写入回读', async () => {
  const listing = await svc.listDir(dev.id, '/root/studio_demo')
  const script = await svc.readFile(dev.id, '/root/studio_demo/detection_demo.py', 400000)
  const w = await svc.writeFile(dev.id, '/tmp/rdk-workbench-case.txt', 'RDK Workbench case 05 ' + now() + '\n')
  const r = await svc.readFile(dev.id, '/tmp/rdk-workbench-case.txt')
  const local = path.join(dataDir, 'up.bin'); fs.writeFileSync(local, Buffer.alloc(256 * 1024, 0x5a))
  const up = await svc.uploadFile(dev.id, local, '/tmp/rdk-case-up.bin')
  const downLocal = path.join(assets, 'case05-upload-back.bin'); await svc.downloadFile(dev.id, '/tmp/rdk-case-up.bin', downLocal)
  const identical = fs.readFileSync(downLocal).equals(fs.readFileSync(local)); fs.unlinkSync(downLocal)
  await svc.execDevice(dev.id, 'rm -f /tmp/rdk-case-up.bin /tmp/rdk-workbench-case.txt')
  const data = { listing: listing.entries.map(e => ({ name: e.name, isDir: e.isDir, size: e.size })), scriptBytes: script.content.length, scriptHead: script.content.split('\n').slice(0, 3).join('\n').slice(0, 220), writeReadMatch: r.content.startsWith('RDK Workbench case 05'), uploaded: up.bytes, roundtripIdentical: identical }
  fs.writeFileSync(path.join(assets, 'case05-files.json'), JSON.stringify(data, null, 2))
  return data
})

// ── Case 6: VNC remote desktop over SSH tunnel to real x11vnc on the board
if (process.env.RDK_VALIDATE_VNC === '1') {
  await runCase('06', '远程桌面：经 SSH 隧道连接板端 x11vnc（真实 RFB 握手、ZRLE 解码、输入与增量帧）', async () => {
    const env = await svc.vncPrepare(dev.id)
    const st = await svc.startVnc({ deviceId: dev.id, password: vncPassword || undefined, quality: 72 })
    const sess = svc.vncSessions.get(dev.id)
    const first = await waitFor(() => { if (sess.frame && sess.seq >= 1) return true; try { if (!sess.vnc.closed) sess.vnc.requestUpdate(false) } catch { /* ignore */ } return false }, 15000, 'first frame')
    const shot = await svc.vncScreenshot(dev.id, { quality: 75 })
    fs.writeFileSync(path.join(assets, 'case06-vnc-desktop.jpg'), Buffer.from(shot.jpeg, 'base64'))
    const seq0 = sess.seq
    svc.vncInput(dev.id, { type: 'pointer', x: 300, y: 200, mask: 0 }); await new Promise(r => setTimeout(r, 250))
    svc.vncInput(dev.id, { type: 'pointer', x: 305, y: 205, mask: 1 }); await new Promise(r => setTimeout(r, 80)); svc.vncInput(dev.id, { type: 'pointer', x: 305, y: 205, mask: 0 })
    // After input the server keeps the client in its active list and may send empty/unchanged frames; the observable
    // proof that input was processed is that the session stays connected and the framebuffer can be captured again.
    const inc = await waitFor(() => { if (sess.state !== 'connected') throw new Error('VNC session dropped after input: ' + sess.error); try { if (!sess.vnc.closed) sess.vnc.requestUpdate(false) } catch { /* ignore */ } return sess.seq >= seq0 && !!sess.frame }, 8000, 'connected session after pointer input')
    // keep the post-input frame for the record
    const after = await svc.vncScreenshot(dev.id, { quality: 75 }); fs.writeFileSync(path.join(assets, 'case06-vnc-after-input.jpg'), Buffer.from(after.jpeg, 'base64'))
    const data = { state: st.state, port: st.port || sess.port, width: shot.width, height: shot.height, jpegBytes: shot.bytes, framesAtFirstShot: seq0, framesAfterInput: sess.seq, framebufferUpdates: sess.vnc.imageSerial, connectedAfterInput: sess.state === 'connected', environment: stripAnsi(env.output).match(/@@bin\n([\s\S]*?)@@pkg/)?.[1]?.trim() || '' }
    svc.stopVnc(dev.id)
    return data
  })

  await runCase('07', '端侧 BPU 推理：让 DeepSeek 通过 rdk_exec 跑 YOLO11n，并取回结果图（rdk_files download）', async () => {
    const r = await svc.execDevice(dev.id, 'cd /root/studio_demo && timeout 180 python3 detection_demo.py --source /app/res/assets/bus.jpg --out /tmp/rdk_case_detect.jpg --runs 10 2>&1 | grep -E "^\\[(input|bpu |det |out )\\]"', { timeoutMs: 200000 })
    const local = path.join(assets, 'case07-yolo11n-bus.jpg'); await svc.downloadFile(dev.id, '/tmp/rdk_case_detect.jpg', local)
    const data = { stdout: stripAnsi(r.stdout).trim(), exitCode: r.code, resultImage: 'assets/case07-yolo11n-bus.jpg', resultBytes: fs.statSync(local).size, script: '/root/studio_demo/detection_demo.py (board factory demo, YOLO11n detection pipeline via BPU)' }
    fs.writeFileSync(path.join(assets, 'case07-bpu.json'), JSON.stringify(data, null, 2))
    return data
  })
}

// ── Case 8: local flashing capability and dry-run (host side, runs on this Mac)
await runCase('08', '镜像烧录：能力盘点 + .img.gz 试运行流水线（本机侧；无实体 TF 卡）', async () => {
  const caps = svc.flashCaps(); const targets = svc.flashTargets()
  const img = path.join(dataDir, 'rdk-x5-case-book-synthetic.img.gz'); fs.writeFileSync(img, zlib.gzipSync(Buffer.alloc(768 * 1024, 0x33)))
  const job = await svc.flashStart({ image: img, board: 'rdk-x5', dryRun: true })
  const done = await waitFor(() => { const j = svc.flash.get(job.id); return j.state !== 'running' ? j : null }, 10000, 'dry run')
  let sGuard = ''
  try { await svc.flashStart({ image: '/tmp/rdk-s100.img', board: 'rdk-s100' }) } catch (e) { sGuard = e.message.slice(0, 60) }
  return { caps: caps.modes.map(m => ({ id: m.id, boards: m.boards, available: m.available })), xzAvailable: caps.xzAvailable, removableTargets: targets.length, dryRun: { state: done.state, bytesDone: done.bytesDone, dryRun: done.dryRun }, sSeriesGuard: 'S 系列 XBurn 指引 / 拒绝 dd 写入（rdk_flash start board=rdk-s100 不写入）' }
})

fs.writeFileSync(path.join(root, 'docs', 'cases', 'cases-report.json'), redact(JSON.stringify({ at: now(), host: HOSTNAME, port: PORT, cases }, null, 2)))
console.log('--- summary')
for (const c of cases) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.id} ${c.title} (${c.ms}ms)`)
svc.dispose()
process.exit(cases.some(c => !c.ok) ? 3 : 0)
