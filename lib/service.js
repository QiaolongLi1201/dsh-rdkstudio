/**
 * RdkService: the single Host implementation behind both the RDK Workbench UI
 * (REST + WebSocket) and the agent tools. Keeping one implementation means the
 * human and DeepSeek drive the same operations and observe the same state.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dataDir, errMessage, newId, nowIso, clampText, shellQuote, JsonStore } from './common.js'
import { BOARD_MODELS, KNOWLEDGE, PROBE_SCRIPT, buildProfile, parseProbe } from './boards.js'
import { DeviceConnection, SshError, openClient } from './ssh.js'
import { FlashManager, listFlashTargets, listImages, inspectImage, ejectTarget, imageFormat, boardHintFromName } from './flash.js'
import { VncClient, encodeJpeg } from './vnc.js'
import { VERSION } from './version.js'

const SERVICE_VERSION = VERSION

/** Build an Error carrying a stable machine-readable code. */
function codedError(code, message) {
  const e = new Error(message)
  e.code = code
  return e
}

/** Return an octal permission string such as "0600" for a stat result. */
function octalMode(st) {
  return '0' + (st.mode & 0o777).toString(8).padStart(3, '0')
}

/** Map a VNC failure message onto a stable error code. */
function classifyVncError(e) {
  const msg = errMessage(e)
  if (e && typeof e.code === 'string' && /^vnc\//.test(e.code)) return e.code
  if (/wrong VNC password|authentication failed|requires a (VNC )?password|requires a password/i.test(msg)) return 'vnc/auth-failed'
  if (/unsupported|Unsupported RFB/i.test(msg)) return 'vnc/unsupported'
  if (/没有可连接|no VNC service/i.test(msg)) return 'vnc/no-service'
  return 'rdk/vnc-error'
}

export class RdkService {
  constructor(opts = {}) {
    this.dataDir = opts.dataDir || dataDir()
    try { fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 }) } catch { /* ignore */ }
    this.store = new JsonStore(path.join(this.dataDir, 'state.json'), { devices: [], lastDeviceId: null, settings: { imageDirs: [] } })
    if (!Array.isArray(this.store.data.devices)) this.store.data.devices = []
    if (!this.store.data.settings) this.store.data.settings = { imageDirs: [] }
    this.conns = new Map() // deviceId -> DeviceConnection
    this.connecting = new Map() // deviceId -> in-flight connect promise
    this.status = new Map() // deviceId -> { state: 'online'|'offline'|'connecting'|'error', error?, at }
    this.listeners = new Set()
    this.vncSessions = new Map() // deviceId -> session
    this.shells = new Map() // shellId -> shell
    this.flash = new FlashManager({ onEvent: (job) => this.broadcast({ type: 'job', job }), allowInternal: false, allowFixtureTarget: opts.allowFixtureTarget })
    this.extraOptions = opts
  }

  // ───────────────────────── events ─────────────────────────
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  broadcast(msg) { for (const fn of this.listeners) { try { fn(msg) } catch { /* ignore */ } } }
  #emitState() { this.broadcast({ type: 'state', state: this.getState() }) }

  // ───────────────────────── devices ─────────────────────────
  #device(id) { const d = this.store.data.devices.find(d => d.id === id); if (!d) { const e = new Error(`Unknown device: ${id}`); e.code = 'rdk/device-not-found'; throw e } return d }
  /**
   * Resolve a device reference used by both the UI/tools and the service:
   * - empty ref (undefined / null / '') → the device selected as lastDeviceId, if any;
   * - otherwise exact match on id, then name, then host (multiple matches → the first one).
   * Returns the public device (never secrets) or null.
   */
  resolveDeviceRef(ref) {
    const d = this.#find(ref)
    return d ? this.publicDevice(d) : null
  }
  #find(ref) {
    const devices = this.store.data.devices
    if (ref === undefined || ref === null || ref === '') return devices.find(d => d.id === this.store.data.lastDeviceId) || null
    return devices.find(d => d.id === ref) || devices.find(d => d.name === ref) || devices.find(d => d.host === ref) || null
  }
  publicDevice(d) {
    const st = this.status.get(d.id)
    const conn = this.conns.get(d.id)
    const showErr = st && st.state !== 'online' && st.state !== 'connecting'
    return { id: d.id, name: d.name, host: d.host, port: d.port || 22, username: d.username || 'root', authMode: d.authMode || 'password', hasSecret: !!(d.password || d.privateKey), modelOverride: d.modelOverride || null, createdAt: d.createdAt, state: conn ? 'online' : (st ? st.state : 'offline'), lastError: showErr ? st.error || '' : '', lastErrorCode: showErr ? st.code || '' : '', connectedAt: conn ? conn.connectedAt || null : null, profile: d.profile || null, credentialsMissing: !(d.password || d.privateKey) }
  }
  /** Where credentials/state live and whether the state file is private to the user. */
  storageInfo() {
    const stateFile = this.store.file
    let fileStat = null, dirStat = null
    try { fileStat = fs.statSync(stateFile) } catch { /* not created yet */ }
    try { dirStat = fs.statSync(this.dataDir) } catch { /* missing */ }
    const secure = fileStat ? (fileStat.mode & 0o077) === 0 : dirStat ? (dirStat.mode & 0o077) === 0 : true
    return { stateFile, dataDir: this.dataDir, mode: fileStat ? octalMode(fileStat) : null, dirMode: dirStat ? octalMode(dirStat) : null, secure, corruptBackup: this.store.corruptBackup || null }
  }
  getState() {
    return {
      version: SERVICE_VERSION,
      platform: process.platform,
      arch: process.arch,
      storage: this.storageInfo(),
      devices: this.store.data.devices.map(d => this.publicDevice(d)),
      lastDeviceId: this.store.data.lastDeviceId || null,
      jobs: this.flash.list(),
      vnc: [...this.vncSessions.values()].map(s => this.publicVnc(s)),
      models: BOARD_MODELS,
      host: { hostname: os.hostname(), release: os.release() },
      settings: { imageDirs: this.store.data.settings.imageDirs || [] },
    }
  }
  #setStatus(id, state, error = '', code = '') { this.status.set(id, { state, error, code: state === 'error' || state === 'connecting' ? code || '' : '', at: nowIso() }); this.#emitState() }

  addDevice(input = {}) {
    const host = String(input.host || '').trim()
    if (!host || /[\s;&|`$<>]/.test(host)) { const e = new Error('设备地址 host 不能为空，且只能包含 IP 或主机名'); e.code = 'rdk/invalid-host'; throw e }
    const port = Number(input.port || 22)
    if (!Number.isInteger(port) || port < 1 || port > 65535) { const e = new Error('端口必须是 1-65535 的整数'); e.code = 'rdk/invalid-port'; throw e }
    let username = String(input.username || 'root').trim() || 'root'
    if (!/^[a-zA-Z0-9._-]+$/.test(username)) { const e = new Error('用户名格式不合法'); e.code = 'rdk/invalid-user'; throw e }
    const dupe = this.store.data.devices.find(d => d.host === host && (d.port || 22) === port && d.username === username)
    if (dupe) {
      // Re-adding an existing host:port:user is an update, not a silent no-op. New credentials/name replace the
      // stored ones and the live connection is dropped so the next connect uses them.
      let changed = false
      if (typeof input.name === 'string' && input.name.trim() && input.name.trim() !== dupe.name) { dupe.name = input.name.trim(); changed = true }
      if (typeof input.password === 'string' && input.password !== '' && input.password !== dupe.password) { dupe.password = input.password; dupe.privateKey = ''; dupe.passphrase = ''; dupe.authMode = 'password'; changed = true }
      if (typeof input.privateKey === 'string' && input.privateKey !== '' && input.privateKey !== dupe.privateKey) { dupe.privateKey = input.privateKey; dupe.password = ''; dupe.authMode = 'key'; changed = true }
      if (typeof input.passphrase === 'string' && input.passphrase !== dupe.passphrase) { dupe.passphrase = input.passphrase; changed = true }
      if (changed) { if (this.conns.has(dupe.id) || this.vncSessions.has(dupe.id)) { try { this.disconnectDevice(dupe.id) } catch { /* ignore */ } } this.status.delete(dupe.id); this.store.save(); this.#emitState() }
      return this.publicDevice(dupe)
    }
    const name = String(input.name || '').trim() || `${host}`
    const authMode = input.privateKey ? 'key' : 'password'
    const dev = { id: newId('dev'), name, host, port, username, authMode, password: input.password || '', privateKey: input.privateKey || '', passphrase: input.passphrase || '', createdAt: nowIso() }
    this.store.data.devices.push(dev)
    this.store.save()
    this.#emitState()
    return this.publicDevice(dev)
  }
  updateDevice(id, patch = {}) {
    const d = this.#device(id)
    let reconnectNeeded = false
    for (const k of ['name', 'username']) if (typeof patch[k] === 'string' && patch[k].trim()) { if (d[k] !== patch[k].trim()) { d[k] = patch[k].trim(); if (k === 'username') reconnectNeeded = true } }
    if (patch.port !== undefined) {
      const port = Number(patch.port)
      if (!Number.isInteger(port) || port < 1 || port > 65535) { const e = new Error('端口必须是 1-65535 的整数'); e.code = 'rdk/invalid-port'; throw e }
      if ((d.port || 22) !== port) { d.port = port; reconnectNeeded = true }
    }
    if (patch.password !== undefined && patch.password !== '') { d.password = String(patch.password); d.privateKey = ''; d.passphrase = ''; d.authMode = 'password'; reconnectNeeded = true }
    if (patch.privateKey !== undefined && patch.privateKey !== '') { d.privateKey = String(patch.privateKey); d.password = ''; d.authMode = 'key'; reconnectNeeded = true }
    if (patch.passphrase !== undefined) { d.passphrase = String(patch.passphrase); reconnectNeeded = true }
    if (patch.modelOverride !== undefined) {
      const next = patch.modelOverride || null
      const prev = d.modelOverride || null
      d.modelOverride = next
      if (d.profile) {
        const inf = next ? BOARD_MODELS.find(b => b.id === next) : null
        if (inf) { d.profile.boardId = inf.id; d.profile.family = inf.family; d.profile.label = inf.label; d.profile.overridden = true }
        else if (!next) {
          // Back to auto: drop the manual-override flag from the cached profile too, so the UI stops presenting the
          // old board as manually chosen; the next probe/inspect fills in the auto-detected values.
          d.profile.overridden = false
        }
      }
    }
    if (reconnectNeeded) { if (this.conns.has(id) || this.vncSessions.has(id)) { try { this.disconnectDevice(id) } catch { /* ignore */ } } this.status.delete(id) }
    this.store.save(); this.#emitState(); return this.publicDevice(d)
  }
  /**
   * P1-02「清除凭据」：wipe the stored secret of one device (password / private key / passphrase),
   * keep the device record, drop its live connection and reset the auth mode to password.
   * Leaving the inputs empty in updateDevice still means "keep the existing secret".
   */
  clearDeviceSecret(id) {
    const d = this.#device(id)
    d.password = ''; d.privateKey = ''; d.passphrase = ''; d.authMode = 'password'
    if (this.conns.has(id) || this.vncSessions.has(id)) { try { this.disconnectDevice(id) } catch { /* ignore */ } }
    this.status.delete(id)
    this.store.save(); this.#emitState()
    return this.publicDevice(d)
  }
  /** P1-02「清除全部凭据」：same as clearDeviceSecret for every device; records stay. */
  clearAllSecrets() {
    const out = []
    for (const d of this.store.data.devices) {
      d.password = ''; d.privateKey = ''; d.passphrase = ''; d.authMode = 'password'
      if (this.conns.has(d.id) || this.vncSessions.has(d.id)) { try { this.disconnectDevice(d.id) } catch { /* ignore */ } }
      this.status.delete(d.id)
      out.push(this.publicDevice(d))
    }
    this.store.save(); this.#emitState()
    return { devices: out }
  }
  async removeDevice(id) {
    const d = this.#device(id)
    this.disconnectDevice(id)
    this.store.data.devices = this.store.data.devices.filter(x => x.id !== id)
    if (this.store.data.lastDeviceId === id) this.store.data.lastDeviceId = null
    this.store.save(); this.#emitState()
    return { removed: id }
  }
  selectDevice(id) {
    if (id) this.#device(id)
    this.store.data.lastDeviceId = id || null
    this.store.save(); this.#emitState()
    return { selected: id || null }
  }

  async #ensureConn(id, opts = {}) {
    const d = this.#device(id)
    const conn = this.conns.get(id)
    if (conn && !conn.closed) { conn.lastUsedAt = Date.now(); return conn }
    // Concurrent callers (tool + UI, retries, probes) share one in-flight attempt instead of opening duplicate SSH sessions.
    const inflight = this.connecting.get(id)
    if (inflight) return inflight
    if (!(d.password || d.privateKey)) {
      const err = codedError('rdk/credentials-missing', '设备凭据未填写：请在 RDK 工作台 → 添加设备/编辑设备 中填写 SSH 密码（或私钥）后再连接。')
      this.#setStatus(id, 'error', err.message, err.code); throw err
    }
    const attempt = (async () => {
      this.#setStatus(id, 'connecting')
      try {
        const client = await openClient(d, { readyTimeout: opts.timeout || 12000 })
        const c = new DeviceConnection(id, client); c.connectedAt = nowIso()
        c.client.on('close', () => {
          if (this.conns.get(id) === c) {
            this.conns.delete(id)
            if ((this.status.get(id) || {}).state === 'online') this.#setStatus(id, 'offline')
            this.broadcast({ type: 'device', device: this.publicDevice(d) })
          }
        })
        this.conns.set(id, c)
        this.#setStatus(id, 'online')
        this.broadcast({ type: 'device', device: this.publicDevice(d) })
        return c
      } catch (e) {
        const msg = this.#friendlySshError(e, d)
        const code = (e && typeof e.code === 'string' && /^ssh\//.test(e.code)) ? e.code : 'ssh/connect-failed'
        this.#setStatus(id, 'error', msg, code)
        const err = codedError(code, msg)
        err.cause = e
        throw err
      }
    })()
    this.connecting.set(id, attempt)
    try { return await attempt } finally { if (this.connecting.get(id) === attempt) this.connecting.delete(id) }
  }
  #friendlySshError(e, d) {
    const code = e && e.code
    if (code === 'ssh/auth-failed') return `SSH 认证失败（${d.username}@${d.host}:${d.port || 22}）。请检查用户名/密码（RDK 官方镜像默认 root/root，请在设备表单里重填；不要发到对话中）。`
    if (code === 'ssh/timeout') return `连接超时（${d.host}:${d.port || 22}）。请确认设备已开机并与电脑在同一网络，或改用 Type-C USB 网卡地址。`
    if (code === 'ssh/refused') return `连接被拒绝（${d.host}:${d.port || 22}）：SSH 服务未启动或端口未开放。`
    if (code === 'ssh/dns') return `无法解析主机名 ${d.host}，请改用 IP 地址。`
    return `SSH 连接失败：${errMessage(e)}`
  }
  disconnectDevice(id) {
    const conn = this.conns.get(id); if (conn) conn.dispose(); this.conns.delete(id)
    for (const [sid, s] of this.vncSessions) if (s.deviceId === id) this.stopVnc(id)
    this.#setStatus(id, 'offline')
    return { disconnected: id }
  }
  async connectDevice(id, opts) {
    const conn = await this.#ensureConn(id, opts || {})
    try {
      const r = await conn.exec('echo RDK_OK; uname -s', { timeoutMs: 8000 })
      if (!/RDK_OK/.test(r.stdout)) { const e = codedError('ssh/exec-failed', '远程终端未返回预期响应'); throw e }
    } catch (e) {
      const code = (e && typeof e.code === 'string' && /^ssh\//.test(e.code)) ? e.code : 'ssh/exec-failed'
      this.disconnectDevice(id)
      const err = codedError(code, `SSH 已连接但无法执行命令：${errMessage(e)}`)
      this.#setStatus(id, 'error', err.message, code)
      throw err
    }
    return this.publicDevice(this.#device(id))
  }
  async probeDevice(id) {
    const dev = this.#device(id)
    const conn = this.conns.get(id) && !this.conns.get(id).closed ? this.conns.get(id) : await this.#ensureConn(id)
    const r = await conn.exec(PROBE_SCRIPT, { timeoutMs: 20000 })
    const sections = parseProbe(r.stdout)
    if (!sections.uname) throw codedError('ssh/exec-failed', `设备探针失败（exit ${r.code}）：${clampText(r.stderr || r.stdout, 400)}`)
    const profile = buildProfile(sections)
    profile.rawSections = Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.slice(0, 16)]))
    profile.probedAt = nowIso()
    if (dev.modelOverride) { profile.boardId = dev.modelOverride; const inf = BOARD_MODELS.find(b => b.id === dev.modelOverride); if (inf) { profile.family = inf.family; profile.label = inf.label } profile.overridden = true }
    dev.profile = profile; this.store.save(); this.#emitState()
    return profile
  }
  async execDevice(id, command, opts = {}) {
    if (!command || typeof command !== 'string' || !command.trim()) throw codedError('rdk/invalid-command', 'command 不能为空')
    if (command.length > 100000) throw codedError('rdk/command-too-long', '命令过长')
    const conn = await this.#ensureConn(id)
    let cmd = command
    if (opts.cwd) cmd = `cd ${shellQuote(opts.cwd)} && ${command}`
    if (opts.sourceTros) cmd = `${this.#trosPrefix(this.#device(id))}; ${cmd}`
    const r = await conn.exec(cmd, { timeoutMs: Math.min(Number(opts.timeoutMs) || 30000, 300000), signal: opts.signal })
    return r
  }
  #trosPrefix(dev) {
    const setups = (dev.profile && dev.profile.rosSetups) || []
    const setup = setups.find(s => /\/opt\/tros\//.test(s)) || setups[0]
    return setup ? `source ${shellQuote(setup)} >/dev/null 2>&1` : 'true # (未在设备上发现 TROS/ROS setup.bash)'
  }

  async listDir(id, remotePath = '/') {
    const conn = await this.#ensureConn(id)
    const sftp = await conn.sftp()
    try {
      const list = await new Promise((resolve, reject) => sftp.readdir(remotePath, (err, items) => err ? reject(codedError('files/sftp-failed', `${err.message}`)) : resolve(items)))
      const isDirOf = (it) => {
        if (it.attrs && typeof it.attrs.mode === 'number' && it.attrs.mode > 0) return (it.attrs.mode & 0o170000) === 0o040000
        if (typeof it.isDirectory === 'function') { try { return it.isDirectory() } catch { /* ignore */ } }
        if (typeof it.longname === 'string') return it.longname.startsWith('d')
        return false
      }
      return { path: remotePath, entries: list.map(it => ({ name: it.filename, longname: it.longname, isDir: isDirOf(it), size: it.attrs ? it.attrs.size : 0, mtime: it.attrs ? it.attrs.mtime : 0 })).slice(0, 500) }
    } finally { try { sftp.end() } catch { /* ignore */ } }
  }
  async readFile(id, remotePath, maxBytes = 200000) {
    if (!remotePath || typeof remotePath !== 'string') throw codedError('files/path-required', 'remotePath required')
    const conn = await this.#ensureConn(id); const sftp = await conn.sftp()
    try {
      const res = await new Promise((resolve, reject) => {
        const chunks = []; let total = 0; let truncated = false
        const rs = sftp.createReadStream(remotePath)
        rs.on('data', (c) => { if (total + c.length > maxBytes) { truncated = true; try { rs.destroy() } catch { /* ignore */ } resolve({ content: Buffer.concat(chunks).toString('utf8'), truncated }); return } chunks.push(c); total += c.length })
        rs.on('error', (e) => reject(codedError(/no such file|not exist|ENOENT/i.test(errMessage(e)) ? 'files/remote-not-found' : 'files/sftp-failed', errMessage(e))))
        rs.on('end', () => resolve({ content: Buffer.concat(chunks).toString('utf8'), truncated }))
      })
      return res
    } finally { try { sftp.end() } catch { /* ignore */ } }
  }
  async writeFile(id, remotePath, content) {
    if (typeof content !== 'string') throw codedError('files/content-required', 'write 需要 content')
    if (!remotePath || typeof remotePath !== 'string' || !remotePath.startsWith('/')) throw codedError('files/absolute-path-required', 'remotePath must be an absolute path')
    const conn = await this.#ensureConn(id); const sftp = await conn.sftp()
    try {
      return await new Promise((resolve, reject) => {
        const ws = sftp.createWriteStream(remotePath)
        ws.on('error', (e) => reject(codedError(/no such file|not exist|ENOENT/i.test(errMessage(e)) ? 'files/dest-not-found' : 'files/sftp-failed', errMessage(e))))
        ws.on('close', () => resolve({ path: remotePath, bytes: Buffer.byteLength(String(content)) }))
        ws.end(String(content ?? ''))
      })
    } finally { try { sftp.end() } catch { /* ignore */ } }
  }
  async uploadFile(id, localPath, remotePath) {
    if (!localPath || typeof localPath !== 'string') throw codedError('files/path-required', 'localPath required')
    if (!remotePath || typeof remotePath !== 'string' || !remotePath.startsWith('/')) throw codedError('files/absolute-path-required', 'remotePath must be an absolute path')
    if (!fs.existsSync(localPath)) throw codedError('files/local-not-found', `local file not found: ${localPath}`)
    const conn = await this.#ensureConn(id); const sftp = await conn.sftp()
    try {
      const st = fs.statSync(localPath); let sent = 0, last = 0
      await new Promise((resolve, reject) => {
        sftp.fastPut(localPath, remotePath, { step: (total, chunk, total2) => { sent = total2; const now = Date.now(); if (now - last > 300) { last = now; this.broadcast({ type: 'transfer', deviceId: id, direction: 'upload', remotePath, sent, total: total2 }) } } }, (err) => err ? reject(codedError('files/sftp-failed', errMessage(err))) : resolve())
      })
      this.broadcast({ type: 'transfer', deviceId: id, direction: 'upload', remotePath, sent: st.size, total: st.size, done: true })
      return { localPath, remotePath, bytes: st.size }
    } finally { try { sftp.end() } catch { /* ignore */ } }
  }
  async downloadFile(id, remotePath, localPath) {
    if (!remotePath || typeof remotePath !== 'string') throw codedError('files/path-required', 'remotePath required')
    if (!localPath || typeof localPath !== 'string' || !localPath.startsWith('/')) throw codedError('files/absolute-path-required', 'localPath must be an absolute path')
    const conn = await this.#ensureConn(id); const sftp = await conn.sftp()
    try {
      let last = 0
      await new Promise((resolve, reject) => sftp.fastGet(remotePath, localPath, { step: (total, chunk, total2) => { const now = Date.now(); if (now - last > 300) { last = now; this.broadcast({ type: 'transfer', deviceId: id, direction: 'download', remotePath, sent: total2, total: total2 }) } } }, (err) => err ? reject(codedError(/no such file|not exist|ENOENT/i.test(errMessage(err)) ? 'files/remote-not-found' : 'files/sftp-failed', errMessage(err))) : resolve()))
      return { remotePath, localPath, bytes: fs.statSync(localPath).size }
    } finally { try { sftp.end() } catch { /* ignore */ } }
  }

  // ───────────────────────── interactive shell ─────────────────────────
  async shellOpen(id, cols = 120, rows = 36) {
    const conn = await this.#ensureConn(id)
    const shell = await conn.openShell(cols, rows)
    this.shells.set(shell.id, { ...shell, deviceId: id })
    const entry = this.shells.get(shell.id)
    const origPush = shell.push.bind(shell)
    shell.push = (text) => { origPush(text); this.broadcast({ type: 'shell', id: shell.id, data: text }) }
    shell.onClose = () => { this.broadcast({ type: 'shell', id: shell.id, closed: true }); this.shells.delete(shell.id) }
    shell.stream.on('close', () => shell.onClose && shell.onClose())
    return { id: shell.id, deviceId: id }
  }
  shellInput(shellId, data) { const s = this.shells.get(shellId); if (!s) throw codedError('rdk/shell-not-found', '终端会话不存在或已关闭'); if (!s.closed) s.stream.write(String(data ?? '')) ; return { ok: true } }
  // resize/close are idempotent: an already-closed or unknown id is a no-op success (the UI may close twice).
  shellResize(shellId, cols, rows) { const s = this.shells.get(shellId); if (s && !s.closed) { try { s.stream.setWindow(Math.max(20, cols | 0), Math.max(5, rows | 0)) } catch { /* ignore */ } } return { ok: true, id: shellId } }
  shellClose(shellId) { const s = this.shells.get(shellId); if (s) { try { s.close() } catch { /* ignore */ } this.shells.delete(shellId) } return { ok: true, id: shellId } }
  shellRead(shellId) { const s = this.shells.get(shellId); return s ? { id: s.id, data: s.read(), closed: s.closed, exitCode: s.exitCode } : null }

  // ───────────────────────── VNC ─────────────────────────
  publicVnc(s) {
    return { id: s.id, deviceId: s.deviceId, state: s.state, error: s.error || '', errorCode: s.error ? (s.errorCode || '') : '', width: s.vnc.width || 0, height: s.vnc.height || 0, name: s.vnc.name || '', port: s.port || 0, quality: s.quality, viewOnly: s.viewOnly, seq: s.seq || 0, viewers: s.sockets ? s.sockets.size : 0, clipboard: s.clipboard || '' }
  }
  async vncPrepare(id) {
    const conn = await this.#ensureConn(id)
    const script = `echo "@@bin"; for c in x11vnc vncserver tigervncserver Xtigervnc Xorg Xwayland xfce4-session; do command -v $c 2>/dev/null; done; echo "@@pkg"; (dpkg -l 2>/dev/null | grep -E 'x11vnc|tigervnc|tightvnc|xfce4-session|xubuntu-desktop|lxqt|xorg\\b' | awk '{print $2" "$3}' | head -20) || true; echo "@@sock"; ls /tmp/.X11-unix 2>/dev/null; echo "@@listen"; (ss -ltnp 2>/dev/null || netstat -ltn 2>/dev/null) | grep -E ':59[0-9][0-9]|:590[0-9]' | head -8; echo "@@disp"; who 2>/dev/null; ls /home/*/.Xauthority 2>/dev/null; echo /root/.Xauthority; ls -l /root/.Xauthority /home/*/.Xauthority 2>/dev/null; echo "@@os"; (. /etc/os-release; echo "$ID $VERSION_CODENAME")`
    const r = await conn.exec(script, { timeoutMs: 15000 })
    return { deviceId: id, output: r.stdout }
  }
  async startVnc(request = {}) {
    const id = request.deviceId || this.store.data.lastDeviceId
    const dev = this.#device(id)
    const existing = this.vncSessions.get(id)
    if (existing && existing.state === 'connected') { if (request.quality) existing.quality = this.#clampQ(request.quality); if (request.viewOnly !== undefined) existing.viewOnly = !!request.viewOnly; return this.publicVnc(existing) }
    if (existing) this.stopVnc(id)
    const conn = await this.#ensureConn(id)
    const session = { id: newId('vnc'), deviceId: id, state: 'connecting', error: '', port: 0, quality: this.#clampQ(request.quality || 70), viewOnly: !!request.viewOnly, sockets: new Set(), seq: 0, encoding: false, pending: false, clipboard: '' }
    this.vncSessions.set(id, session)
    const candidates = Array.isArray(request.ports) && request.ports.length ? request.ports.map(Number) : [5900, 5901, 5902, 5903, 5904, 5905]
    const password = request.password !== undefined ? String(request.password) : ''
    session.vnc = new VncClient({ password: password || undefined, connect: async (host, port) => {
      // Try candidate displays in order until the board accepts the TCP forward and VNC greets us.
      let lastErr = null
      for (const p of candidates) {
        try {
          const stream = await conn.forward('127.0.0.1', p)
          session.port = p
          return stream
        } catch (e) { lastErr = e }
      }
      throw codedError('vnc/no-service', `板端 5900-5905 没有可连接的 VNC 服务（${errMessage(lastErr)}）。请确认已安装并启动 x11vnc 或桌面环境自带 VNC 服务；可以使用 rdk_vnc 的 prepare 操作检查板端环境。`)
    } })
    const vnc = session.vnc
    vnc.on('ready', (info) => {
      session.state = 'connected'; session.error = ''
      this.broadcast({ type: 'vnc', vnc: this.publicVnc(session) })
      this.#vncSend(session, { type: 'size', width: info.width, height: info.height, name: info.name, port: session.port })
      this.#emitState()
    })
    vnc.on('resize', (sz) => this.#vncSend(session, { type: 'size', width: sz.width, height: sz.height }))
    vnc.on('bell', () => this.#vncSend(session, { type: 'bell' }))
    vnc.on('clipboard', (text) => { session.clipboard = clampText(text, 8000); this.#vncSend(session, { type: 'server-clipboard', text: session.clipboard }) })
    vnc.on('error', (e) => { session.state = 'error'; session.error = errMessage(e); session.errorCode = classifyVncError(e); this.#vncSend(session, { type: 'error', code: session.errorCode, message: session.error }); this.broadcast({ type: 'vnc', vnc: this.publicVnc(session) }); this.#emitState() })
    vnc.on('close', () => { if (session.state !== 'error') session.state = 'closed'; this.#vncSend(session, { type: 'closed' }); for (const ws of session.sockets) { try { ws.close() } catch { /* ignore */ } } session.sockets.clear(); if (this.vncSessions.get(id) === session) this.vncSessions.delete(id); this.#emitState() })
    vnc.on('update', (fb, serial, dirty) => { session.frame = { fb, serial, dirty }; this.scheduleEncode(session) })
    try { await vnc.start() } catch (e) { session.state = 'error'; session.error = errMessage(e); session.errorCode = classifyVncError(e); this.#emitState() }
    // wait briefly for handshake outcome so callers get a meaningful status
    for (let i = 0; i < 40 && (session.state === 'connecting'); i++) await new Promise(r => setTimeout(r, 100))
    return this.publicVnc(session)
  }
  #clampQ(q) { const n = Number(q); return Number.isFinite(n) ? Math.max(15, Math.min(95, Math.round(n))) : 70 }
  /** Encode the latest framebuffer to JPEG and push it to every attached viewer. */
  scheduleEncode(session, force = false) {
    if (session.encoding) { session.pending = true; return }
    const run = () => {
      const f = session.frame
      if (!f || session.state !== 'connected' || session.vnc.closed) return
      session.pending = false; session.encoding = true
      let jpg
      try { jpg = encodeJpeg(f.fb, session.vnc.width, session.vnc.height, session.quality) } catch (e) { session.encoding = false; session.error = `JPEG 编码失败：${errMessage(e)}`; return }
      session.encoding = false
      if (!session.frameEmitted || force) session.seq++
      session.frameEmitted = true
      const meta = { type: 'frame', deviceId: session.deviceId, seq: session.seq, width: session.vnc.width, height: session.vnc.height, bytes: jpg.length, quality: session.quality, ts: Date.now() }
      const metaBuf = Buffer.from(JSON.stringify(meta))
      // binary frame layout: 4-byte BE meta length | meta UTF-8 JSON | JPEG bytes
      const hdr = Buffer.alloc(4); hdr.writeUInt32BE(metaBuf.length, 0)
      const packet = Buffer.concat([hdr, metaBuf, Buffer.from(jpg.buffer, jpg.byteOffset, jpg.byteLength)])
      for (const ws of session.sockets) if (ws.readyState === 1) { try { ws.send(packet, { binary: true }) } catch { /* ignore */ } }
      session.lastJpegAt = Date.now(); session.lastJpegBytes = jpg.length
      if (session.pending) { session.pending = false; setImmediate(run) }
    }
    setImmediate(run)
  }
  setVncQuality(id, quality) {
    const s = this.vncSessions.get(id); if (!s) return
    s.quality = this.#clampQ(quality)
    if (s.frame && s.state === 'connected') this.scheduleEncode(s, true)
  }
  /** Read-only ROS/TROS/BPU checks shared by the rdk_ros tool and the Development tab. */
  async rosAction(id, action, timeoutMs) {
    const common = { timeoutMs: timeoutMs || 20000 }
    if (action === 'env') return this.execDevice(id, `(ls -d /opt/tros/jazzy /opt/tros/humble /opt/ros/jazzy /opt/ros/humble /opt/ros/foxy /opt/ros/noetic 2>/dev/null); echo '---setup---'; ls /opt/tros/*/setup.bash /opt/ros/*/setup.bash 2>/dev/null; echo '---tros-ros2---'; bash -c 'source /opt/tros/jazzy/setup.bash >/dev/null 2>&1 || source /opt/tros/humble/setup.bash >/dev/null 2>&1; command -v ros2; ros2 pkg list 2>/dev/null | grep -c -E "^hobot_|^mipi_cam$|^dnn_node$"; ros2 pkg list 2>/dev/null | grep -E "^hobot_(usb_cam|codec|shm)$|^mipi_cam$|^dnn_node$" | head -6 | tr "\\n" " "'; echo; echo '---version---'; cat /etc/version 2>/dev/null | head -2`, common)
    if (action === 'topics') return this.execDevice(id, `ros2 topic list 2>&1 | head -80`, { timeoutMs: timeoutMs || 30000, sourceTros: true })
    if (action === 'nodes') return this.execDevice(id, `ros2 node list 2>&1 | head -60`, { timeoutMs: timeoutMs || 30000, sourceTros: true })
    if (action === 'hbm') return this.execDevice(id, `echo "@@hrt"; command -v hrt_model_exec || true; echo "@@models"; ls /opt/hobot/model_zoo 2>/dev/null | head -20; ls /app/model/basic 2>/dev/null | head -20; echo "@@bpu"; ls /sys/class/remoteproc 2>/dev/null; for f in /sys/class/remoteproc/*/name; do cat $f 2>/dev/null; echo; done`, common)
    if (action === 'logs') return this.execDevice(id, `echo "@@uname"; uname -a; echo "@@dmesg"; (dmesg 2>/dev/null | tail -30 || echo "dmesg needs root"); echo "@@journal"; (journalctl -b -n 20 --no-pager 2>/dev/null || true)`, common)
    if (action === 'network') return this.execDevice(id, `echo "@@dev"; (nmcli device status 2>/dev/null || true); echo "@@addr"; (ip -4 addr show scope global 2>/dev/null || ifconfig 2>/dev/null | grep 'inet ') | head -10; echo "@@wifi"; (nmcli -f IN-USE,SSID,SIGNAL device wifi list 2>/dev/null | head -12 || true)`, common)
    throw codedError('rdk/unknown-action', `unknown ros action: ${action}`)
  }
  /** One-shot helper for agent vision: wait for the next framebuffer, return base64 JPEG. */
  async vncScreenshot(id, { timeoutMs = 15000, quality } = {}) {
    const s = this.vncSessions.get(id)
    if (!s) throw codedError('vnc/not-connected', '该设备当前没有 VNC 会话。先调用 rdk_vnc start。')
    if (s.state !== 'connected') throw codedError(s.error ? (s.errorCode || classifyVncError(new Error(s.error))) : 'vnc/not-connected', `VNC 会话未就绪（${s.state}${s.error ? ': ' + s.error : ''}）`)
    const q = quality ? this.#clampQ(quality) : s.quality
    let jpg = null
    const started = Date.now(); let lastReq = 0
    // Some servers (x11vnc after its first client, or an idle framebuffer) send the initial update only
    // after repeated requests; nudge with a full non-incremental request until a frame arrives.
    while (Date.now() - started < (timeoutMs || 12000)) {
      if (s.frame) {
        try { jpg = encodeJpeg(s.frame.fb, s.vnc.width, s.vnc.height, q) } catch (e) { throw codedError('vnc/encode-failed', `JPEG 编码失败：${errMessage(e)}`) }
        break
      }
      if (Date.now() - lastReq > 700) { lastReq = Date.now(); try { if (s.state === 'connected') s.vnc.requestUpdate(false) } catch { /* ignore */ } }
      await new Promise(r => setTimeout(r, 150))
    }
    if (!jpg) throw codedError('vnc/no-frame', `VNC 当前没有画面更新，无法截图（状态：${s.state}${s.error ? '，' + s.error : ''}）`)
    return { jpeg: Buffer.from(jpg).toString('base64'), width: s.vnc.width, height: s.vnc.height, quality: q, bytes: jpg.length }
  }
  #vncSend(session, msg) { const t = JSON.stringify(msg); for (const ws of session.sockets) if (ws.readyState === 1) { try { ws.send(t) } catch { /* ignore */ } } }
  stopVnc(id) { const s = this.vncSessions.get(id); if (!s) return { stopped: false }; try { s.vnc.close() } catch { /* ignore */ }; this.vncSessions.delete(id); for (const ws of s.sockets) { try { ws.close() } catch { /* ignore */ } } this.#emitState(); return { stopped: true } }
  vncInput(id, msg) {
    const s = this.vncSessions.get(id); if (!s || s.state !== 'connected') return
    if (msg.type === 'pointer' && !s.viewOnly) s.vnc.sendPointer(Number(msg.mask) || 0, Number(msg.x) || 0, Number(msg.y) || 0)
    else if (msg.type === 'key' && !s.viewOnly) s.vnc.sendKey(Number(msg.keysym) >>> 0, !!msg.down)
    else if (msg.type === 'cut' && !s.viewOnly) s.vnc.sendCutText(String(msg.text ?? ''))
    else if (msg.type === 'refresh') s.vnc.requestUpdate(false)
  }

  // ───────────────────────── flashing ─────────────────────────
  flashCaps() {
    const hasXz = !!findOnPath('xz')
    return {
      platform: process.platform,
      modes: [
        { id: 'tf', title: 'TF / SD 卡烧录', boards: ['rdk-x3', 'rdk-x5'], formats: ['.img', '.img.xz', '.img.gz'], available: process.platform === 'darwin' || process.platform === 'linux', note: '本机写入读卡器中的 TF 卡；真实写入需要对原始设备的写权限。' },
        { id: 'emmc', title: 'eMMC 烧录', boards: ['rdk-x3', 'rdk-x5'], formats: [], available: false, note: '需要板卡处于对应的烧录模式并使用官方工具；当前版本仅给出指引。' },
        { id: 'xburn-s100', title: 'S100 / S100P 专用烧录（XBurn）', boards: ['rdk-s100', 'rdk-s100p'], formats: [], available: false, note: '使用官方 XBurn 固件与流程；本插件提供检查与指引，不内置 XBurn 二进制。' },
        { id: 'xburn', title: 'RDK S600 手动烧录（XBurn）', boards: ['rdk-s600'], formats: [], available: false, note: 'S600 使用独立 XBurn 工具与匹配固件，不走 TF 卡流程。' },
      ],
      xzAvailable: hasXz,
    }
  }
  flashTargets() { return listFlashTargets() }
  flashImages() {
    const dirs = [path.join(os.homedir(), 'Downloads'), path.join(os.homedir(), 'Desktop'), path.join(os.homedir(), 'Documents'), path.join(this.dataDir, 'images'), ...(this.store.data.settings.imageDirs || [])]
    return listImages([...new Set(dirs)])
  }
  addImageDir(dir) {
    if (typeof dir !== 'string' || !dir.trim()) throw codedError('rdk/invalid-dir', 'addDir 需要 dir：要加入镜像扫描的目录路径')
    let st = null
    try { st = fs.statSync(dir) } catch { /* missing */ }
    if (!st || !st.isDirectory()) throw codedError('rdk/invalid-dir', `目录不存在或不是目录：${dir}`)
    const s = new Set(this.store.data.settings.imageDirs || []); s.add(dir)
    this.store.data.settings.imageDirs = [...s]; this.store.save(); this.#emitState(); return this.flashImages()
  }
  async flashStart(req) {
    try { return await this.flash.start(req || {}) }
    catch (e) {
      // Preserve the stable code from FlashManager (flash/s-series-guard, flash/target-not-found, …).
      if (e && typeof e.code === 'string' && e.code) { const err = codedError(e.code, errMessage(e)); err.cause = e; throw err }
      throw codedError('flash/start-failed', errMessage(e))
    }
  }
  flashCancel(id) {
    const j = this.flash.get(id)
    if (!j) throw codedError('flash/job-not-found', `未找到该烧录任务：${id || '(缺少 jobId)'}`)
    if (j.state !== 'running' || typeof j.cancel !== 'function') throw codedError('flash/job-not-running', `该烧录任务已不在运行中（当前状态：${j.state || 'unknown'}），无法取消`)
    j.cancel(); return this.flash.publicJob(j)
  }
  flashEject(targetId) {
    if (!targetId || typeof targetId !== 'string') throw codedError('rdk/missing-id', 'eject 需要 targetId（来自 flash targets）')
    const t = listFlashTargets().find(t => t.id === targetId)
    if (!t) throw codedError('flash/target-not-found', `未找到该可移动磁盘（可能已拔出）：${targetId}`)
    const r = ejectTarget(t)
    if (!r || r.ok === false) throw codedError('flash/eject-failed', `弹出磁盘失败：${(r && r.output) || '未知原因'}`)
    return { ok: true, ejected: t.id, output: r.output || '' }
  }

  // ───────────────────────── agent tools support ─────────────────────────
  guide(board = 'unknown', topic = 'all') {
    const family = board === 'rdk-x3' || board === 'rdk-x5' ? 'rdk-x' : (board === 'rdk-s100' || board === 'rdk-s100p' || board === 'rdk-s600' ? 'rdk-s' : (board === 'rdk-x' || board === 'rdk-s' ? board : 'unknown'))
    const k = KNOWLEDGE[family]
    if (topic && k[topic]) return { board: family, topic, guidance: k[topic] }
    // 'all' or an unknown topic → the whole knowledge card for the family (never fails).
    return { board: family, topic: 'all', guidance: k }
  }

  dispose() {
    this.connecting.clear()
    for (const s of [...this.vncSessions.values()]) { try { s.vnc.close() } catch { /* ignore */ } }
    for (const c of this.conns.values()) c.dispose()
    this.conns.clear(); this.vncSessions.clear()
  }
}

function findOnPath(bin) {
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    try { if (fs.existsSync(path.join(dir, bin))) return path.join(dir, bin) } catch { /* ignore */ }
  }
  return null
}
