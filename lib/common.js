/** Foundation helpers shared by the RDK Workbench host plugins. */
import path from 'node:path'
import os from 'node:os'

export function homeDir() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

export function dataDir() {
  return path.join(homeDir(), 'rdkstudio')
}

export function nowIso() {
  return new Date().toISOString()
}

let counter = 0
export function newId(prefix) {
  counter = (counter + 1) % 100000
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`
}

export function clampText(text, max = 24000) {
  const s = typeof text === 'string' ? text : String(text ?? '')
  if (s.length <= max) return s
  return `${s.slice(0, Math.floor(max * 0.6))}\n…[truncated ${s.length - max} chars]…\n${s.slice(-Math.floor(max * 0.35))}`
}

export function errMessage(e) {
  if (e && typeof e === 'object' && typeof e.message === 'string') return e.message
  return String(e)
}

export function shellQuote(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** Minimal JSON-RPC-ish result helpers for the Connection channel. */
export function ok(value) { return { ok: true, value } }
export function fail(code, message, details = {}) { return { ok: false, error: { code, message, details } } }

/** Tiny persistent JSON store with atomic writes. */
import fs from 'node:fs'

export class JsonStore {
  constructor(file, fallback) {
    this.file = file
    this.fallback = fallback
    /** Absolute path of the backup created when the state file was corrupt, or null. */
    this.corruptBackup = null
    this.data = this.#load()
  }
  #load() {
    let raw
    try { raw = fs.readFileSync(this.file, 'utf8') } catch { return structuredClone(this.fallback) } // missing file: first run
    // A valid JSON value that is not a plain object (null, array, number…) is treated like corruption:
    // the service expects an object with `.devices`/`.settings`, and silently accepting it would crash at startup.
    try { const parsed = JSON.parse(raw); if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed } catch { /* corrupt: back it up instead of silently overwriting it */ }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    let backup = `${this.file}.corrupt-${stamp}`
    try {
      if (fs.existsSync(backup)) backup = `${backup}-${process.pid}`
      fs.renameSync(this.file, backup)
      this.corruptBackup = backup
    } catch { this.corruptBackup = null }
    return structuredClone(this.fallback)
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 })
    try { fs.chmodSync(tmp, 0o600) } catch { /* ignore */ }
    fs.renameSync(tmp, this.file)
  }
  update(fn) {
    const next = fn(this.data)
    if (next !== undefined) this.data = next
    this.save()
    return this.data
  }
}
