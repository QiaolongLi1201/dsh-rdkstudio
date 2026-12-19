/**
 * SSH connection manager over ssh2. One logical board connection per device id.
 * - exec: buffered command execution with timeout + abort
 * - shell: persistent interactive shell (ring buffer; read/write/resize/close)
 * - sftp: read/write files
 * - forward: direct-tcpip tunnel used by the VNC bridge and other port forwards
 */
import ssh2 from 'ssh2'
const { Client } = ssh2
import { clampText, errMessage, newId } from './common.js'

export class SshError extends Error {
  constructor(code, message, detail) { super(message); this.code = code; this.detail = detail }
}

export function connectConfig(device, extra = {}) {
  const base = {
    host: device.host,
    port: Number(device.port) || 22,
    username: device.username || 'root',
    readyTimeout: 12000,
    keepaliveInterval: 5000,
    keepaliveCountMax: 4,
    tryKeyboard: false,
  }
  if (device.authMode === 'key' && device.privateKey) {
    base.privateKey = device.privateKey
    if (device.passphrase) base.passphrase = device.passphrase
  } else if (device.password) {
    base.password = device.password
  }
  return { ...base, ...extra }
}

export function openClient(device, extra, signal) {
  return new Promise((resolve, reject) => {
    const conn = new Client()
    let settled = false
    // Drop the listeners this function installed, but keep a no-op 'error' listener:
    // ssh2 may still emit a late protocol/socket error after we already rejected, and an
    // EventEmitter 'error' with no listener would crash the host process.
    const cleanup = () => { try { conn.removeAllListeners(); conn.on('error', () => {}) } catch { /* ignore */ } }
    const fail = (err) => {
      if (settled) return
      settled = true
      cleanup()
      // Destroy the socket first (an in-flight handshake must not keep a half-open TCP connection alive),
      // then release the client object.
      try { conn.destroy && conn.destroy() } catch { /* ignore */ }
      try { conn.end() } catch { /* ignore */ }
      reject(err)
    }
    const onAbort = () => fail(new SshError('ssh/aborted', 'SSH connection aborted'))
    if (signal) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    conn.on('ready', () => {
      if (settled) return
      settled = true
      if (signal) signal.removeEventListener('abort', onAbort)
      conn.removeListener('error', preError)
      conn.removeListener('close', preClose)
      conn.on('error', () => {}) // late errors after ready are handled per-stream; never let them be unhandled
      resolve(conn)
    })
    const preError = (err) => {
      let code = 'ssh/connect-failed'
      const level = (err && err.level) || ''
      const text = `${(err && err.message) || ''} ${(err && err.code) || ''}`
      if (level === 'client-authentication' || /authentication methods failed|authentication failed|no supported authentication/i.test(text)) code = 'ssh/auth-failed'
      else if (level === 'client-timeout' || /Timed out|ETIMEDOUT/i.test(text)) code = 'ssh/timeout'
      else if (level === 'client-dns' || /ENOTFOUND|EAI_AGAIN|EAI_NONAME|getaddrinfo/i.test(text)) code = 'ssh/dns'
      else if (/ECONNREFUSED/i.test(text)) code = 'ssh/refused'
      else if (level === 'client-socket' && /(EHOSTUNREACH|ENETUNREACH|EHOSTDOWN|ENETDOWN)/i.test(text)) code = 'ssh/connect-failed'
      else if (level === 'protocol' || /Connection lost before handshake|Handshake failed|Bad protocol/i.test(text)) code = 'ssh/connect-failed'
      fail(new SshError(code, errMessage(err), err && err.code))
    }
    const preClose = () => fail(new SshError('ssh/closed', 'Connection closed before authentication completed'))
    conn.on('error', preError)
    conn.on('close', preClose)
    conn.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
      // Some embedded dropbear/openssh configs request keyboard-interactive; answer all prompts with the password.
      finish(prompts.map(() => device.password || ''))
    })
    try {
      conn.connect(connectConfig(device, { tryKeyboard: true, ...extra }))
    } catch (e) { fail(new SshError('ssh/connect-failed', errMessage(e))) }
  })
}

/**
 * Execute one command; resolves { code, stdout, stderr, signal, durationMs }.
 * On timeout the remote process first receives TERM, then — if it is still running after
 * `graceMs` (default 400 ms) — KILL, and the promise rejects with SshError('ssh/timeout').
 * All timers are cleared as soon as the promise settles.
 */
export function execOn(conn, command, opts = {}) {
  const { timeoutMs = 30000, onData, maxBytes = 2 * 1024 * 1024, signal, graceMs = 400 } = opts
  return new Promise((resolve, reject) => {
    let done = false, timer = null, killTimer = null, timedOut = false, bytes = 0
    const stdout = [], stderr = []
    let stream
    const cleanup = () => { if (timer) { clearTimeout(timer); timer = null } if (killTimer) { clearTimeout(killTimer); killTimer = null } if (signal) signal.removeEventListener('abort', onAbort) }
    const finish = (fn, v) => { if (done) return; done = true; cleanup(); fn(v) }
    const timeoutError = () => {
      const err = new SshError('ssh/timeout', `Command timed out after ${timeoutMs}ms`)
      err.timedOut = true
      err.killed = true
      err.stdout = clampText(stdout.join(''), maxBytes)
      err.stderr = clampText(stderr.join(''), maxBytes)
      err.durationMs = startedAt ? Date.now() - startedAt : 0
      return err
    }
    let startedAt = 0
    const onAbort = () => { try { stream && stream.signal('KILL') } catch { /* ignore */ }; finish(reject, new SshError('ssh/aborted', 'Command aborted')) }
    try {
      conn.exec(command, { pty: false }, (err, s) => {
        if (err) { finish(reject, new SshError('ssh/exec-failed', errMessage(err))); return }
        stream = s
        const started = Date.now(); startedAt = started
        const push = (arr, chunk, channel) => {
          if (done || timedOut) return
          const text = chunk.toString('utf8')
          if (bytes < maxBytes) { arr.push(text); bytes += text.length }
          if (onData) { try { onData(channel, text) } catch { /* ignore */ } }
        }
        s.on('data', (c) => push(stdout, c, 'stdout'))
        s.stderr.on('data', (c) => push(stderr, c, 'stderr'))
        s.on('close', (code, sig) => {
          // A close that arrives during the TERM grace window still means the command timed out.
          if (timedOut) { finish(reject, timeoutError()); return }
          finish(resolve, {
          code: typeof code === 'number' ? code : -1,
          signal: sig || '',
          stdout: clampText(stdout.join(''), maxBytes),
          stderr: clampText(stderr.join(''), maxBytes),
          durationMs: Date.now() - started,
        })
        })
        s.on('error', (e) => { if (timedOut) finish(reject, timeoutError()); else finish(reject, new SshError('ssh/exec-failed', errMessage(e))) })
      })
    } catch (e) { finish(reject, new SshError('ssh/exec-failed', errMessage(e))) }
    if (timeoutMs > 0) timer = setTimeout(() => {
      timer = null
      if (done) return
      timedOut = true
      try { stream && stream.signal('TERM') } catch { /* ignore */ }
      killTimer = setTimeout(() => {
        killTimer = null
        if (done) return
        try { stream && stream.signal('KILL') } catch { /* ignore */ }
        finish(reject, timeoutError())
      }, Math.max(0, Number(graceMs) || 0))
    }, timeoutMs)
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function sftpOn(conn) {
  return new Promise((resolve, reject) => conn.sftp((err, sftp) => err ? reject(new SshError('ssh/sftp', errMessage(err))) : resolve(sftp)))
}

export function readRemoteFile(sftp, path) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const rs = sftp.createReadStream(path)
    let total = 0
    rs.on('data', (c) => { total += c.length; if (total <= 2 * 1024 * 1024) chunks.push(c) })
    rs.on('error', reject)
    rs.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

export function writeRemoteFile(sftp, path, content) {
  return new Promise((resolve, reject) => {
    const ws = sftp.createWriteStream(path)
    ws.on('error', reject)
    ws.on('close', () => resolve({ path, bytes: Buffer.byteLength(content) }))
    ws.end(content)
  })
}

export class DeviceConnection {
  constructor(deviceId, client) {
    this.id = deviceId
    this.client = client
    this.closed = false
    this.lastUsedAt = Date.now()
    this.shells = new Map()
    client.on('close', () => { this.closed = true; for (const sh of this.shells.values()) sh.markClosed() })
    client.on('error', () => { /* exec errors surface per stream */ })
  }
  async exec(command, opts) {
    this.lastUsedAt = Date.now()
    if (this.closed) throw new SshError('ssh/closed', 'Connection is closed')
    return execOn(this.client, command, opts)
  }
  async sftp() { return sftpOn(this.client) }
  openShell(cols = 120, rows = 36) {
    const id = newId('sh')
    return new Promise((resolve, reject) => {
      this.client.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
        if (err) { reject(new SshError('ssh/shell-failed', errMessage(err))); return }
        const buf = []
        let bufBytes = 0
        const shell = {
          id, stream, closed: false, exitCode: undefined,
          push(text) {
            buf.push(text); bufBytes += text.length
            while (bufBytes > 60000) { const first = buf.shift(); bufBytes -= first.length; if (!buf.length) break }
          },
          read() { const out = buf.join(''); buf.length = 0; bufBytes = 0; return out },
          markClosed(code) { this.closed = true; this.exitCode = code; this.push('\r\n[connection closed]\r\n') },
          close() { try { stream.end('exit\n') } catch { /* ignore */ } },
        }
        stream.on('data', (d) => shell.push(d.toString('utf8')))
        stream.stderr.on('data', (d) => shell.push(d.toString('utf8')))
        stream.on('close', (code) => shell.markClosed(code))
        stream.on('error', () => shell.markClosed(-1))
        this.shells.set(id, shell)
        resolve(shell)
      })
    })
  }
  /**
   * Open a direct-tcpip tunnel to host:port through the SSH server.
   * Returns the raw channel stream; used by VNC (5900) and other services.
   */
  forward(host, port, signal) {
    return new Promise((resolve, reject) => {
      if (this.closed) { reject(new SshError('ssh/closed', 'Connection is closed')); return }
      this.client.forwardOut('127.0.0.1', 0, host, port, (err, stream) => {
        if (err) reject(new SshError('ssh/forward-failed', errMessage(err))); else resolve(stream)
      })
      if (signal) signal.addEventListener('abort', () => reject(new SshError('ssh/aborted', 'Port forward aborted')), { once: true })
    })
  }
  dispose() {
    for (const sh of this.shells.values()) { try { sh.stream.close() } catch { /* ignore */ } }
    this.shells.clear()
    this.closed = true
    try { this.client.end() } catch { /* ignore */ }
  }
}
