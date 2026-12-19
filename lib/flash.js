/**
 * Image flashing engine.
 *
 * Supported in 0.1: TF/SD card raw-image writing for RDK X3 / X5 (and any removable
 * medium) from `.img`, `.img.gz`, `.img.xz`. Real writing needs the DSH host process
 * to have permission on the raw device node; a `dryRun` validates the whole pipeline
 * (target checks, image inspection, decompression) without touching the device.
 *
 * S series: `/user-guide/system-flashing/s100-xburn` — S100/S100P use the in-app
 * XBurn flow, S600 uses the standalone XBurn tool. This bundle does not bundle the
 * proprietary XBurn binaries; it provides firmware inspection and a guided manual plan.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { clampText, errMessage, newId, nowIso } from './common.js'
import { Writable } from 'node:stream'

const IMAGE_EXTS = ['.img', '.img.xz', '.img.gz']

/** Build an Error carrying a stable machine-readable code (mirrors the service helper). */
function flashError(code, message) {
  const e = new Error(message)
  e.code = code
  return e
}

export function imageFormat(p) {
  const lower = String(p || '').toLowerCase()
  if (lower.endsWith('.img.xz')) return 'xz'
  if (lower.endsWith('.img.gz')) return 'gz'
  if (lower.endsWith('.img')) return 'raw'
  return null
}

/** Guess board hint from a file name (purely advisory; used only to warn). */
export function boardHintFromName(name) {
  const n = String(name || '').toLowerCase()
  if (/s600/.test(n)) return 'rdk-s600'
  if (/s100p/.test(n)) return 'rdk-s100p'
  if (/\bs100\b|s100[-_]|rdk[-_]?s100/.test(n)) return 'rdk-s100'
  if (/x5|sun55/.test(n)) return 'rdk-x5'
  if (/x3|sun8iw11/.test(n)) return 'rdk-x3'
  return null
}

function run(cmd, args, timeout = 15000) {
  const r = spawnSync(cmd, args, { timeout, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
  return { code: r.status === null ? -1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message) : '' }
}

/**
 * Parse the XML property lists emitted by `diskutil` (dict/array/key/string/integer/real/true/false/data/date).
 * A tokenizing parser with explicit loop guards; returns the root value under <plist>.
 */
export function parsePlist(xml) {
  const src = String(xml || '')
  const tokens = []
  const re = /<(\/?)([A-Za-z][A-Za-z0-9]*)(?:\s[^<>]*?)?(\/?)>|([^<]+)/g
  let m
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) { const text = m[4].trim(); if (text) tokens.push({ text }); continue }
    if (m[1] === '/' || m[3] === '/') tokens.push({ name: m[2], close: m[1] === '/', self: m[3] === '/' })
    else tokens.push({ name: m[2], open: true, self: false, close: false })
  }
  let i = 0
  const skipDecl = () => { while (i < tokens.length && tokens[i].text !== undefined) i++ }
  skipDecl()
  // advance to <plist>
  while (i < tokens.length && !(tokens[i].name === 'plist' && !tokens[i].close && !tokens[i].self)) i++
  if (i < tokens.length) i++
  const textOf = () => { let out = ''; if (i < tokens.length && tokens[i].text !== undefined) { out = tokens[i].text; i++ } return out }
  function value() {
    let guard = 0
    while (i < tokens.length && guard++ < 1000) {
      const t = tokens[i]
      if (t.text !== undefined) { i++; continue }
      if (t.close) return undefined
      if (t.name === 'key') { i++; i++; continue } // container loop consumes its own keys
      i++
      const name = t.name
      if (name === 'true') return true
      if (name === 'false') return false
      if (name === 'string' || name === 'date') { if (t.self) return ''; const v = textOf(); if (i < tokens.length && tokens[i].close) i++; return v }
      if (name === 'integer') { if (t.self) return 0; const v = textOf(); if (i < tokens.length && tokens[i].close) i++; return parseInt(v, 10) }
      if (name === 'real') { if (t.self) return 0; const v = textOf(); if (i < tokens.length && tokens[i].close) i++; return parseFloat(v) }
      if (name === 'data') { if (t.self) return ''; const v = textOf(); if (i < tokens.length && tokens[i].close) i++; return v }
      if (name === 'dict') {
        const o = {}
        if (t.self) return o
        let steps = 0
        while (i < tokens.length && steps++ < 100000) {
          const c = tokens[i]
          if (c.close && c.name === 'dict') { i++; return o }
          if (c.open && c.name === 'key') {
            i++
            let key = ''
            if (i < tokens.length && tokens[i].text !== undefined) { key = tokens[i].text; i++ }
            if (i < tokens.length && tokens[i].close && tokens[i].name === 'key') i++
            o[key] = value()
            continue
          }
          if (c.text !== undefined) { i++; continue }
          i++ // skip anything unexpected
        }
        return o
      }
      if (name === 'array') {
        const arr = []
        if (t.self) return arr
        let steps = 0
        while (i < tokens.length && steps++ < 100000) {
          const c = tokens[i]
          if (c.close && c.name === 'array') { i++; return arr }
          if (c.text !== undefined) { i++; continue }
          if (c.close) { i++; continue }
          arr.push(value())
        }
        return arr
      }
      // unknown scalar tag: consume text and closing tag
      if (t.self) return null
      const v = textOf(); if (i < tokens.length && tokens[i].close) i++; return v
    }
    return undefined
  }
  return value()
}

function darwinTargets() {
  const out = []
  const r = run('diskutil', ['list', '-plist', 'external', 'physical'])
  if (r.code !== 0) return out
  const pl = parsePlist(r.stdout)
  const whole = (pl && pl.AllDisksAndPartitions) || []
  for (const disk of whole) {
    const id = disk.DeviceIdentifier
    if (!id) continue
    const info = run('diskutil', ['info', '-plist', id])
    const inf = info.code === 0 ? parsePlist(info.stdout) : null
    if (!inf) continue
    out.push({
      id: inf.DeviceIdentifier || id,
      node: inf.DeviceNode || `/dev/${id}`,
      rawNode: `/dev/r${inf.DeviceIdentifier || id}`,
      name: inf.MediaName || inf.VolumeName || inf.DeviceIdentifier || id,
      size: Number(inf.TotalSize) || Number(inf.Size) || 0,
      bus: inf.BusProtocol || 'Unknown',
      removable: inf.RemovableMedia ?? inf.Ejectable ?? true,
      internal: !!inf.Internal,
      mounted: !!inf.Mounted || (inf.MountPoint && String(inf.MountPoint).length > 0),
      mountPoint: inf.MountPoint || '',
      model: inf.MediaName || '',
      platform: 'darwin',
    })
  }
  return out
}

function linuxTargets() {
  const out = []
  const ls = run('lsblk', ['-J', '-b', '-o', 'NAME,KNAME,PATH,SIZE,TYPE,TRAN,RM,MODEL,MOUNTPOINT'])
  if (ls.code === 0) {
    try {
      const parsed = JSON.parse(ls.stdout)
      for (const b of parsed.blockdevices || []) {
        if (b.type !== 'disk') continue
        const removable = b.rm === true || b.rm === '1' || b.tran === 'usb' || b.tran === 'mmc'
        if (!removable) continue
        out.push({ id: b.kname || b.name, node: b.path || `/dev/${b.kname || b.name}`, rawNode: b.path || `/dev/${b.kname || b.name}`, name: b.model || b.name, size: Number(b.size) || 0, bus: b.tran || 'unknown', removable: true, internal: false, mounted: !!b.mountpoint, mountPoint: b.mountpoint || '', platform: 'linux' })
      }
      return out
    } catch { /* fall through to sysfs */ }
  }
  let names = []
  try { names = fs.readdirSync('/sys/block') } catch { return out }
  for (const n of names) {
    if (/^(loop|ram|zram|dm-|md|sr)/.test(n)) continue
    let uevent = ''
    try { uevent = fs.readFileSync(`/sys/block/${n}/uevent`, 'utf8') } catch { continue }
    const kv = Object.fromEntries(uevent.split('\n').filter(Boolean).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)] }))
    const removable = kv.DEVTYPE === 'disk' && (/^(mmcblk|sd[a-z])/.test(n)) && (kv.TRAN === 'usb' || kv.TRAN === 'mmc' || kv.TRAN === 'sdio')
    if (!removable) continue
    let size = 0
    try { size = Number(fs.readFileSync(`/sys/block/${n}/size`, 'utf8').trim()) * 512 } catch { /* ignore */ }
    out.push({ id: n, node: `/dev/${n}`, rawNode: `/dev/${n}`, name: kv.MODEL || n, size, bus: kv.TRAN || 'unknown', removable: true, internal: false, mounted: false, mountPoint: '', platform: 'linux' })
  }
  return out
}

export function listFlashTargets() {
  if (process.platform === 'darwin') return darwinTargets()
  if (process.platform === 'linux') return linuxTargets()
  return []
}

export function ejectTarget(target) {
  if (process.platform === 'darwin') {
    const r = run('diskutil', ['eject', target.id], 30000)
    return { ok: r.code === 0, output: clampText(`${r.stdout}${r.stderr}`) }
  }
  if (process.platform === 'linux') {
    const r = run('udisksctl', ['power-off', '-b', target.node], 30000)
    return { ok: r.code === 0, output: clampText(`${r.stdout}${r.stderr}`) }
  }
  return { ok: false, output: 'Eject is not supported on this platform' }
}

/** Unmount every mounted volume on a whole disk (best-effort). */
function unmountTarget(target) {
  if (process.platform === 'darwin') {
    const r = run('diskutil', ['unmountDisk', 'force', target.node], 30000)
    return { ok: r.code === 0, detail: `${r.stdout}${r.stderr}`.trim() }
  }
  let names = []
  try { names = fs.readdirSync(`/sys/block/${target.id}`).filter(n => n !== 'device' && n !== 'queue' && n !== 'subsystem') } catch { /* ignore */ }
  let lastErr = ''
  for (const part of names) { const r = run('udisksctl', ['unmount', '-b', `/dev/${part}`, '--force'], 20000); if (r.code !== 0) lastErr = r.stderr }
  return { ok: true, detail: lastErr }
}

export function listImages(dirs) {
  const seen = new Set()
  const out = []
  for (const dir of dirs) {
    if (!dir) continue
    let names = []
    try { names = fs.readdirSync(dir) } catch { continue }
    for (const n of names) {
      if (n.startsWith('.')) continue
      if (!IMAGE_EXTS.some(ext => n.toLowerCase().endsWith(ext))) continue
      const full = path.join(dir, n)
      if (seen.has(full)) continue
      seen.add(full)
      try {
        const st = fs.statSync(full)
        if (!st.isFile()) continue
        out.push({ path: full, name: n, dir, size: st.size, mtime: st.mtimeMs, format: imageFormat(full), boardHint: boardHintFromName(n) })
      } catch { /* ignore */ }
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime)
}

/** Read header bytes from an image (decompressing only the first `n` bytes when compressed). */
export function readImageHead(image, n = 65536) {
  return new Promise((resolve) => {
    const fmt = imageFormat(image)
    const out = []
    let got = 0, done = false
    let src
    try {
      if (fmt === 'raw') src = fs.createReadStream(image, { start: 0, end: n - 1 })
      else if (fmt === 'gz') src = fs.createReadStream(image).pipe(zlib.createGunzip())
      else if (fmt === 'xz') src = spawn('xz', ['-dc', image], { stdio: ['ignore', 'pipe', 'ignore'] }).stdout
      else { resolve(Buffer.alloc(0)); return }
    } catch { resolve(Buffer.alloc(0)); return }
    const finish = () => { if (done) return; done = true; try { src.destroy() } catch { /* ignore */ } resolve(Buffer.concat(out)) }
    src.on('data', (c) => { const b = Buffer.from(c); out.push(b.subarray(0, n - got)); got += b.length; if (got >= n) finish() })
    src.on('end', finish)
    src.on('error', finish)
    setTimeout(finish, 12000).unref?.()
  })
}

/** Inspect an image: format, size, and basic layout hints (GPT / ext4 size). */
export async function inspectImage(image) {
  if (!image || typeof image !== 'string') throw flashError('flash/image-required', 'image path is required')
  let st
  try { st = fs.statSync(image) } catch (e) {
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) throw flashError('flash/image-not-found', `镜像文件不存在：${image}`)
    if (e && (e.code === 'EACCES' || e.code === 'EPERM')) throw flashError('flash/image-unreadable', `无法读取镜像文件（权限不足）：${image}`)
    throw flashError('flash/image-unreadable', `无法读取镜像文件：${image}（${errMessage(e)}）`)
  }
  if (!st.isFile()) throw flashError('flash/image-unreadable', `镜像路径不是普通文件：${image}`)
  const format = imageFormat(image)
  const info = { path: image, name: path.basename(image), format, compressedSize: st.size, bytes: st.size, fsBytes: 0, layout: 'unknown', boardHint: boardHintFromName(image), readable: false, warning: '' }
  if (!format) { info.warning = 'Unsupported image extension. Supported: .img, .img.xz, .img.gz'; info.code = 'flash/unsupported-format'; return info }
  const head = await readImageHead(image, 2 * 1024 * 1024)
  info.readable = head.length >= 512
  if (head.length >= 1024 && head.subarray(512, 520).toString('ascii') === 'EFI PART') { info.layout = 'gpt'; info.gptMeta = 'GPT partition table detected' }
  else if (head.length >= 0x440 && head.readUInt16LE(0x438) === 0xef53) {
    // ext2/3/4 superblock at 1024 bytes into the filesystem; offset 0 for raw image's first partition
    const blocks = head.readUInt32LE(0x404)
    const logBlock = head.readUInt32LE(0x400 + 24)
    info.fsBytes = blocks * (1024 << logBlock)
    info.layout = 'ext'
    info.gptMeta = `ext filesystem, ${(info.fsBytes / 1048576).toFixed(1)} MiB`
  } else if (head.length >= 4 && head.readUInt32LE(0) === 0xedfe0dd0) { info.layout = 'dtb' }
  if (info.layout === 'unknown') info.warning = 'Image layout not recognized (neither GPT nor ext superblock at offset 0). Write will copy the whole file; make sure it matches the board.'
  if (format === 'xz' && process.platform === 'darwin') { const which = run('which', ['xz']); if (which.code !== 0) info.warning += ' `xz` was not found on PATH; decompression needs xz.' }
  return info
}

/** Uncompressed byte size: exact for raw/gz, header-derived fs size for ext images. */
export async function imageLength(info) {
  if (info.format === 'raw') return info.bytes
  if (info.layout === 'ext' && info.fsBytes > 0) return Math.min(info.fsBytes, info.bytes || info.fsBytes)
  return info.fsBytes || info.bytes
}

export class FlashManager {
  constructor(opts = {}) {
    this.jobs = new Map()
    this.onEvent = opts.onEvent || (() => {})
    this.allowInternal = !!opts.allowInternal
    this.allowFixtureTarget = !!opts.allowFixtureTarget // tests: allow a regular file as the write target under a temp dir
  }
  list() { return [...this.jobs.values()].map(j => this.publicJob(j)) }
  get(id) { return this.jobs.get(id) }
  publicJob(j) {
    return { id: j.id, state: j.state, phase: j.phase, percent: j.percent, bytesDone: j.bytesDone, bytesTotal: j.bytesTotal, speedBps: j.speedBps, etaSec: j.etaSec, image: j.image, target: j.target, board: j.board, dryRun: j.dryRun, verifiedBytes: j.verifiedBytes ?? null, startedAt: j.startedAt, finishedAt: j.finishedAt, error: j.error, errorCode: j.errorCode || '', message: j.message, log: j.log.slice(-40) }
  }
  #emit(j) { this.onEvent(this.publicJob(j)) }

  async start(request) {
    const { image, board = 'auto', dryRun = false, verifyBytes = 0, force = false, eject = false } = request
    if (!image || typeof image !== 'string') throw flashError('flash/image-required', 'image path is required')
    const info = await inspectImage(image)
    if (!info.format) throw flashError('flash/unsupported-format', info.warning)
    if (!info.readable) throw flashError('flash/image-unreadable', 'Image is not readable or is empty')
    // Board/image guards are decided from the image name + explicit board alone, before any target is touched.
    // The board hint from the file name applies to `auto` too: an S-series-named image may never fall through to dd.
    // Hint from the BASE NAME only: a full path can contain unrelated directory names (e.g. a temp dir whose random
    // suffix happens to contain "x5") and would otherwise cause a spurious board-mismatch.
    const hint = boardHintFromName(path.basename(image))
    const S_BOARDS = ['rdk-s100', 'rdk-s100p', 'rdk-s600']
    const explicitS = S_BOARDS.includes(board)
    const inferredS = hint && S_BOARDS.includes(hint)
    if (inferredS && board !== 'auto' && hint !== board && !force) throw flashError('flash/board-mismatch', `Image name suggests ${hint} but board is ${board}. Rename/select matching firmware or pass force.`)
    if ((explicitS || inferredS) && !(board === 'auto' && !inferredS) && !force) {
      throw flashError('flash/s-series-guard', 'S 系列使用 XBurn 专用烧录流程，不走 TF 卡 dd 写入。请按《S 系列烧录指引》使用官方 XBurn；详见 docs/USAGE.md 的『烧录镜像·Flash』章节或 rdk_flash caps 的说明。')
    }
    if (hint && board !== 'auto' && board !== hint && !force) throw flashError('flash/board-mismatch', `Image name suggests ${hint} but board is ${board}. Rename/select matching firmware or pass force.`)
    let target
    if (request.targetId) {
      target = listFlashTargets().find(t => t.id === request.targetId)
    } else if (request.targetPath && this.allowFixtureTarget) {
      target = { id: request.targetPath, node: request.targetPath, rawNode: request.targetPath, name: path.basename(request.targetPath), size: 0, removable: true, platform: 'fixture' }
    }
    if (!target && dryRun) target = { id: 'dry-run', node: '(none)', rawNode: '(none)', name: 'dry-run', size: 0, removable: true, platform: 'fixture' }
    if (!target) throw flashError('flash/target-not-found', `Target not found among removable disks: ${request.targetId || request.targetPath || '(none)'}. Run flash targets to refresh the removable-disk list.`)
    if (target.platform !== 'fixture' && target.removable === false) throw flashError('flash/target-not-removable', `Refusing to write to a fixed disk: ${target.id || target.node}`)
    if (target.platform !== 'fixture' && target.internal && !this.allowInternal) throw flashError('flash/internal-disk', 'Refusing to write to an internal disk. Choose the removable TF card reader, never the system disk.')
    const job = { id: newId('flash'), state: 'running', phase: 'preparing', percent: 0, bytesDone: 0, bytesTotal: await imageLength(info), speedBps: 0, etaSec: null, image, target: { id: target.id, node: target.node, name: target.name, size: target.size }, board, dryRun, verifiedBytes: null, errorCode: '', startedAt: Date.now(), finishedAt: null, error: '', message: '', log: [] }
    const log = (m) => { job.log.push(`[${new Date().toISOString().slice(11, 19)}] ${m}`); this.#emit(job) }
    this.jobs.set(job.id, job)
    log(`Job ${job.id}: ${info.name} (${info.format}${info.layout !== 'unknown' ? ', ' + info.layout : ''}) → ${target.node}${dryRun ? ' [dry-run]' : ''}`)
    // Run asynchronously; callers get the job id immediately.
    this.#run(job, info, target, { verifyBytes: Number(verifyBytes) || 0, eject: !!eject, log })
    return this.publicJob(job)
  }

  async #run(job, info, target, opts) {
    const { log, eject = false } = opts
    const dryRun = !!job.dryRun
    let reader = null, writer = null, feeder = null
    // Cancellation must settle the promise returned by writer.end()/finish deterministically:
    let rejectFinish
    const aborted = new Promise((resolve) => { rejectFinish = resolve }); aborted.catch(() => {})
    const stopPumps = () => {
      // Stop feeding bytes immediately: destroy the reader, the write stream and any xz feeder.
      try { reader && reader.destroy() } catch { /* ignore */ }
      try { writer && writer.destroy() } catch { /* ignore */ }
      try { feeder && feeder.kill('SIGTERM') } catch { /* ignore */ }
      try { reader && reader.removeAllListeners && reader.removeAllListeners('data') } catch { /* ignore */ }
    }
    const fail = (message, code) => {
      if (job.state !== 'running') return
      job.state = 'error'; job.errorCode = code || ''; job.error = code ? `${code}: ${message}` : message; job.finishedAt = Date.now(); job.message = 'failed'
      log(`ERROR ${message}`)
      stopPumps()
    }
    job.cancel = () => {
      if (job.state !== 'running') return false
      job.state = 'cancelled'; job.finishedAt = Date.now(); job.message = 'cancelled'
      stopPumps()
      log('Cancelled by user')
      try { rejectFinish('cancelled') } catch { /* ignore */ }
      return true
    }
    try {
      if (target.platform !== 'fixture') {
        const um = unmountTarget(target)
        log(um.ok ? 'Target unmounted' : `Warning: unmount reported: ${clampText(um.detail, 200)}`)
      }
      const writeNode = process.platform === 'darwin' && target.rawNode ? target.rawNode : target.node
      job.phase = 'writing'; job.message = dryRun ? 'validating pipeline (no write)' : 'writing'; this.#emit(job)

      // Build the decompressed source stream.
      if (info.format === 'raw') reader = fs.createReadStream(job.image, { highWaterMark: 4 * 1024 * 1024 })
      else if (info.format === 'gz') { const z = zlib.createGunzip(); reader = fs.createReadStream(job.image).pipe(z); feeder = null; reader.on('error', (e) => fail(e.message)); z.on('error', (e) => fail(e.message)) }
      else if (info.format === 'xz') {
        feeder = spawn('xz', ['-dc', job.image], { stdio: ['ignore', 'pipe', 'pipe'] })
        reader = feeder.stdout
        let xzErr = ''; feeder.stderr.on('data', d => { xzErr += d.toString() })
        feeder.on('error', (e) => fail(`xz not available: ${e.message}`))
        feeder.on('close', (code) => { if (code !== 0 && code !== null && job.state === 'running') fail(`xz exited with code ${code} ${clampText(xzErr, 300)}`) })
      }

      if (dryRun) {
        writer = new Writable({ write(_c, _e, cb) { cb() } })
      } else {
        // Open the raw device for writing with explicit error mapping.
        try { const fd = fs.openSync(writeNode, 'r+'); writer = fs.createWriteStream(null, { fd, autoClose: true, highWaterMark: 4 * 1024 * 1024 }) }
        catch (e) {
          if (e && (e.code === 'EACCES' || e.code === 'EPERM')) return fail(`No write permission on ${writeNode}. 真实写入必须由有权访问原始设备的 DSH 主进程执行（请授权或调整设备写权限后重试）；也可以先用 dryRun=true 做一次试运行验证整条流水线。`, 'flash/needs-admin')
          return fail(errMessage(e), 'flash/open-failed')
        }
      }

      let written = 0, lastEmit = 0, hashed = opts.verifyBytes > 0 ? crypto.createHash('sha256') : null, hashedBytes = 0
      const started = Date.now()
      const onChunk = (chunk) => {
        if (job.state !== 'running') return
        written += chunk.length
        if (written > job.bytesTotal) job.bytesTotal = written
        // Hash exactly the first opts.verifyBytes bytes, even when a chunk straddles the boundary.
        if (hashed && hashedBytes < opts.verifyBytes) { const take = Math.min(chunk.length, opts.verifyBytes - hashedBytes); if (take > 0) { hashed.update(chunk.subarray(0, take)); hashedBytes += take } }
        job.bytesDone = written
        if (job.bytesTotal > 0) job.percent = Math.min(100, Math.round((written / job.bytesTotal) * 1000) / 10)
        const elapsed = (Date.now() - started) / 1000
        job.speedBps = elapsed > 0.05 ? Math.round(written / elapsed) : 0
        job.etaSec = job.speedBps > 0 && job.bytesTotal > written ? Math.round((job.bytesTotal - written) / job.speedBps) : null
        const now = Date.now()
        if (now - lastEmit >= 250) { lastEmit = now; this.#emit(job) }
      }
      // Manual pump for reliable byte accounting + backpressure.
      reader.on('data', (chunk) => {
        if (job.state !== 'running') return
        onChunk(chunk)
        if (!writer.write(chunk)) reader.pause()
      })
      writer.on('drain', () => { if (job.state === 'running') reader.resume() })
      reader.on('error', (e) => fail(errMessage(e), 'flash/read-error'))
      reader.on('end', () => { if (job.state === 'running') writer.end() })
      writer.on('error', (e) => { if (job.state === 'running') fail(errMessage(e) + (e.code === 'EACCES' ? ' (raw device requires elevated permission)' : ''), e.code === 'EACCES' ? 'flash/needs-admin' : 'flash/write-error') })
      writer.on('finish', async () => {
        if (job.state !== 'running') return
        try {
        if (opts.verifyBytes > 0 && hashed && job.bytesTotal > 0) {
          if (job.state !== 'running') return
          job.phase = 'verifying'; job.message = 'verifying'; this.#emit(job)
          try {
            const n = Math.min(hashedBytes || opts.verifyBytes, written)
            const fh = fs.openSync(target.platform === 'fixture' ? target.node : writeNode, 'r')
            const buf = Buffer.alloc(n)
            let off = 0
            while (off < n) { const r = fs.readSync(fh, buf, off, Math.min(1024 * 1024, n - off), off); if (r <= 0) break; off += r }
            fs.closeSync(fh)
            const h2 = crypto.createHash('sha256').update(buf.subarray(0, off)).digest('hex')
            if (h2 !== hashed.digest('hex')) return fail(`Verification failed: first ${n} bytes on target differ from source`, 'flash/verify-failed')
            if (job.state !== 'running') return // cancelled while verifying
            job.verifiedBytes = n
            log(`Verified first ${(n / 1048576).toFixed(1)} MiB (sha256 match)`)
          } catch (e) { return fail(`Verification read failed: ${errMessage(e)}`, 'flash/verify-error') }
        }
        if (eject && target.platform !== 'fixture') {
          job.phase = 'ejecting'; this.#emit(job)
          const r = ejectTarget(target); log(r.ok ? 'Target ejected' : `Eject report: ${clampText(r.output, 200)}`)
        }
        if (job.state !== 'running') return
        job.state = 'done'; job.phase = 'done'; job.finishedAt = Date.now(); job.message = dryRun ? 'dry-run complete (nothing written)' : 'flash complete'; job.percent = 100
        log(`${dryRun ? 'Dry-run' : 'Write'} complete: ${(written / 1048576).toFixed(1)} MiB in ${((job.finishedAt - job.startedAt) / 1000).toFixed(1)}s`)
        } catch (e) { fail(errMessage(e), 'flash/post-write') }
      })
    } catch (e) { fail(errMessage(e), 'flash/internal') }
  }
}
