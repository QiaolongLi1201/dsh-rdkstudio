/**
 * RFB (VNC) client + JPEG frame encoder used by the remote-desktop bridge.
 *
 * Supported: RFB 3.3 / 3.7 / 3.8, security None (1) and VNCAUTH (2), encodings
 * Raw (0), CopyRect (1), Hextile (5), ZRLE (16) and the DesktopSize (-223)
 * pseudo-encoding. The decoded framebuffer is RGBA and is published as JPEG
 * frames by the bridge. Tight/JPEG encodings are deliberately not advertised:
 * over an SSH tunnel the lossless encodings above are fast and simple.
 */
import zlib from 'node:zlib'
import jpeg from 'jpeg-js'
import net from 'node:net'
import { EventEmitter } from 'node:events'
import { vncAuthResponse } from './des.js'

const u16 = (b, o) => b.readUInt16BE(o)
const s32 = (b, o) => b.readInt32BE(o)

export class VncClient extends EventEmitter {
  /**
   * @param {object} o
   * @param {(host:string,port:number)=>Promise<any>} [o.connect] socket factory (an SSH direct-tcpip channel)
   * @param {string} [o.host] target host seen from the VNC client (default 127.0.0.1)
   * @param {number} [o.port] target port (default 5900)
   * @param {string} [o.password] VNC password (not the SSH password)
   */
  constructor(o = {}) {
    super()
    this.opts = o
    this.state = 'connecting'
    this.phase = 'version'
    this.buffer = Buffer.alloc(0)
    this.width = 0
    this.height = 0
    this.name = ''
    this.fb = null
    this.bpp = 32
    this.depth = 24
    this.bigEndian = false
    this.trueColor = true
    this.redShift = 16; this.greenShift = 8; this.blueShift = 0
    this.redMax = 255; this.greenMax = 255; this.blueMax = 255
    this.imageSerial = 0
    this.lastFrameAt = 0
    this.closed = false
    this.negotiatedMinor = 8
    this.securityType = 0
  }

  async start() {
    this.stream = this.opts.connect
      ? await this.opts.connect(this.opts.host || '127.0.0.1', Number(this.opts.port) || 5900)
      : await this.direct()
    if (this.closed) { try { this.stream.destroy() } catch { /* ignore */ } return this }
    this.stream.on('data', (d) => { this.buffer = Buffer.concat([this.buffer, d]); this.onData() })
    this.stream.on('error', (e) => this.fail(e))
    this.stream.on('close', () => this.handleClose())
    if (this.pendingClose) { this.close(); this.pendingClose = false }
    return this
  }

  direct() {
    return new Promise((resolve, reject) => {
      const s = net.connect(Number(this.opts.port) || 5900, this.opts.host || '127.0.0.1', () => { s.removeListener('error', reject); resolve(s) })
      s.on('error', reject)
    })
  }

  write(buf) { if (!this.closed && this.stream && !this.stream.destroyed) this.stream.write(buf) }

  fail(e) {
    if (this.closed) return
    this.closed = true
    this.state = 'error'
    this.buffer = Buffer.alloc(0)
    this.emit('error', e instanceof Error ? e : new Error(String(e)))
    try { this.stream && this.stream.destroy() } catch { /* ignore */ }
    try { this.zrleStream && this.zrleStream._destroy && this.zrleStream.destroy() } catch { /* ignore */ }
  }

  handleClose() {
    if (this.closed) return
    this.closed = true
    this.state = 'closed'
    this.emit('close')
  }

  close() {
    if (this.closed) { return }
    if (!this.stream) { this.pendingClose = true; return }
    this.closed = true
    this.state = 'closed'
    try { this.stream.destroy() } catch { /* ignore */ }
    try { this.zrleStream && this.zrleStream.destroy() } catch { /* ignore */ }
    this.emit('close')
  }

  onData() {
    try {
      while (!this.closed && this.step()) { /* consume */ }
    } catch (e) { this.fail(e) }
  }

  take(n) {
    if (this.buffer.length < n) return null
    const b = this.buffer.subarray(0, n)
    this.buffer = this.buffer.subarray(n)
    return b
  }

  /** Consume one protocol unit; returns true when it made progress. */
  step() {
    if (this.closed) return false
    switch (this.phase) {
      case 'version': {
        const idx = this.buffer.indexOf(0x0a)
        if (idx < 0) return false
        const line = this.buffer.subarray(0, idx).toString('ascii')
        this.buffer = this.buffer.subarray(idx + 1)
        const m = /^RFB (\d+)\.(\d+)/.exec(line)
        if (!m) throw new Error(`Unsupported VNC server greeting: ${JSON.stringify(line)}`)
        const minor = Number(m[2])
        this.negotiatedMinor = minor >= 8 ? 8 : minor >= 7 ? 7 : 3
        this.write(Buffer.from(`RFB 003.00${this.negotiatedMinor}\n`, 'ascii'))
        this.phase = this.negotiatedMinor >= 7 ? 'sec-types' : 'sec-type-v33'
        return true
      }
      case 'sec-types': {
        const n = this.take(1); if (!n) return false
        const count = n[0]
        if (count === 0) throw new Error('VNC server refused the connection (no security types offered)')
        const types = this.take(count)
        if (!types) { this.buffer = Buffer.concat([n, this.buffer]); return false }
        const list = [...types]
        if (list.includes(2) && this.opts.password) this.securityType = 2
        else if (list.includes(1)) this.securityType = 1
        else if (list.includes(2)) throw new Error('VNC server requires a VNC password (set it before connecting)')
        else throw new Error(`VNC server offered unsupported security types: ${list.join(', ')}`)
        this.write(Buffer.from([this.securityType]))
        this.afterSecurityChoice()
        return true
      }
      case 'sec-type-v33': {
        const t = this.take(4); if (!t) return false
        this.securityType = t.readUInt32BE(0)
        if (this.securityType === 1) { this.phase = 'client-init'; return true }
        if (this.securityType === 2) { this.phase = 'sec-vncauth'; return true }
        throw new Error(`VNC server requires unsupported security type ${this.securityType}`)
      }
      case 'sec-vncauth': {
        const ch = this.take(16); if (!ch) return false
        if (!this.opts.password) throw new Error('VNC server requires a password')
        this.write(vncAuthResponse(this.opts.password, ch))
        this.phase = 'sec-result'
        return true
      }
      case 'sec-result': {
        const r = this.take(4); if (!r) return false
        const code = r.readUInt32BE(0)
        if (code !== 0) throw new Error(code === 1 ? 'VNC authentication failed: wrong VNC password' : `VNC security failure (${code})`)
        this.phase = 'client-init'
        return true
      }
      case 'client-init': {
        this.write(Buffer.from([1])) // shared session
        this.phase = 'server-init'
        return true
      }
      case 'server-init': {
        // Before trusting any bytes in the server-init block, the server may (since RFB 3.7) send a SecurityResult
        // failure with an optional reason string instead of the init message. We already handled failure codes in
        // 'sec-result'; servers that send 0 then close are reported through socket close.
        if (this.buffer.length < 24) return false
        const fixed = this.buffer.subarray(0, 24)
        const w = u16(fixed, 0), h = u16(fixed, 2)
        const nameLen = fixed.readUInt32BE(20)
        if (this.buffer.length < 24 + nameLen) return false
        const rawName = this.buffer.subarray(24, 24 + nameLen).toString('utf8')
        this.buffer = this.buffer.subarray(24 + nameLen)
        this.width = w; this.height = h
        this.applyPixelFormat(fixed.subarray(4, 20))
        this.name = rawName
        this.fb = Buffer.alloc(this.width * this.height * 4)
        this.state = 'connected'
        this.phase = 'normal'
        this.sendSetPixelFormat()
        this.sendSetEncodings([16, 5, 1, 0, -223])
        this.emit('ready', { width: this.width, height: this.height, name: this.name })
        this.requestUpdate(false)
        return true
      }
      case 'normal': {
        const t = this.take(1); if (!t) return false
        const type = t[0]
        if (type === 0) {
          const h = this.take(3); if (!h) { this.buffer = Buffer.concat([t, this.buffer]); return false }
          this.rectsLeft = u16(h, 1)
          this.dirty = { x0: 0, y0: 0, x1: 0, y1: 0, any: false }
          this.phase = 'rects'
          return true
        }
        if (type === 1) {
          const h = this.take(5); if (!h) { this.buffer = Buffer.concat([t, this.buffer]); return false }
          const n = u16(h, 3)
          if (this.buffer.length < n * 6) { this.buffer = Buffer.concat([t, h, this.buffer]); return false }
          this.buffer = this.buffer.subarray(n * 6)
          return true
        }
        if (type === 2) { this.emit('bell'); return true }
        if (type === 3) {
          const h = this.take(7); if (!h) { this.buffer = Buffer.concat([t, this.buffer]); return false }
          const len = h.readUInt32BE(3)
          const txt = this.take(len); if (!txt) { this.buffer = Buffer.concat([t, h, this.buffer]); return false }
          this.emit('clipboard', txt.toString('latin1'))
          return true
        }
        throw new Error(`Unexpected RFB server message type ${type}`)
      }
      case 'rects': {
        if (this.rectsBusy) return false // waiting for an asynchronous ZRLE rect to finish inflating
        if (this.rectsLeft <= 0) {
          this.phase = 'normal'
          if (this.dirty && this.dirty.any) {
            this.imageSerial++
            this.lastFrameAt = Date.now()
            this.emit('update', this.fb, this.imageSerial, this.dirty)
          }
          if (this.state === 'connected') this.requestUpdate(true)
          return true
        }
        if (!this.readOneRect()) return false
        // A ZRLE rect is decoded asynchronously: readOneRect marks rectsBusy and returns true with the rect
        // consumed from the buffer; its rectsLeft-- happens in the inflate callback. Everything else completes here.
        if (this.rectsBusy) return false
        this.rectsLeft--
        return true
      }
      default:
        throw new Error(`RFB client in unknown phase ${this.phase}`)
    }
  }

  afterSecurityChoice() {
    if (this.securityType === 2) this.phase = 'sec-vncauth'
    else if (this.negotiatedMinor >= 8) this.phase = 'sec-result'
    else this.phase = 'client-init'
  }

  readOneRect() {
    if (this.buffer.length < 12) return false
    const x = u16(this.buffer, 0), y = u16(this.buffer, 2), w = u16(this.buffer, 4), h = u16(this.buffer, 6)
    const enc = s32(this.buffer, 8)
    if (enc === 0) {
      const bytesPerRow = w * (this.bpp >> 3)
      const need = 12 + bytesPerRow * h
      if (this.buffer.length < need) return false
      let o = 12
      for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) { this.putPixel(x + col, y + row, this.readPixel(this.buffer, o)); o += this.bpp >> 3 }
      }
      this.buffer = this.buffer.subarray(need)
      this.dirtyRect(x, y, w, h)
      return true
    }
    if (enc === 1) {
      if (this.buffer.length < 16) return false
      const sx = u16(this.buffer, 12), sy = u16(this.buffer, 14)
      this.buffer = this.buffer.subarray(16)
      this.copyRect(sx, sy, x, y, w, h)
      this.dirtyRect(x, y, w, h)
      return true
    }
    if (enc === 16) {
      if (this.rectsBusy) return false // one ZRLE rect inflates at a time; the state machine resumes from the zlib callback
      if (this.buffer.length < 16) return false
      const len = this.buffer.readUInt32BE(12)
      if (this.buffer.length < 16 + len) return false
      const comp = Buffer.from(this.buffer.subarray(16, 16 + len))
      this.buffer = this.buffer.subarray(16 + len)
      this.rectsBusy = true
      this.decodeZrleRect(comp, x, y, w, h, () => { this.rectsBusy = false; this.rectsLeft--; this.onData() })
      return true
    }
    if (enc === 5) {
      return this.decodeHextile(x, y, w, h) // consumes from this.buffer only when the whole rect is available
    }
    if (enc === -223) {
      this.buffer = this.buffer.subarray(12)
      this.resize(w || this.width, h || this.height)
      this.dirtyRect(0, 0, this.width, this.height)
      return true
    }
    throw new Error(`Unsupported RFB encoding ${enc}`)
  }

  applyPixelFormat(pf) {
    this.bpp = pf[0]; this.depth = pf[1]; this.bigEndian = !!pf[2]; this.trueColor = !!pf[3]
    this.redMax = u16(pf, 4); this.greenMax = u16(pf, 6); this.blueMax = u16(pf, 8)
    this.redShift = pf[10]; this.greenShift = pf[11]; this.blueShift = pf[12]
  }

  unpackToRgb(v) {
    if (!this.trueColor) return v & 0xffffff
    const r = this.redMax ? Math.round((((v >> this.redShift) & this.redMax) * 255) / this.redMax) : 0
    const g = this.greenMax ? Math.round((((v >> this.greenShift) & this.greenMax) * 255) / this.greenMax) : 0
    const b = this.blueMax ? Math.round((((v >> this.blueShift) & this.blueMax) * 255) / this.blueMax) : 0
    return (r << 16) | (g << 8) | b
  }

  /** Server pixel (own pixel format) -> 0xRRGGBB. */
  readPixel(buf, off) {
    let v
    if (this.bpp === 32) v = this.bigEndian ? buf.readUInt32BE(off) : buf.readUInt32LE(off)
    else if (this.bpp === 16) v = this.bigEndian ? buf.readUInt16BE(off) : buf.readUInt16LE(off)
    else v = buf[off]
    return this.unpackToRgb(v)
  }

  /** Client-requested pixel format CPIXEL (32bpp, little-endian, shifts 16/8/0): stored as 4 bytes or 3 bytes per RFB rules. */
  cpixel(buf, o) {
    // We requested 32bpp depth 24 truecolour with rgb shifts 16,8,0, little-endian:
    // RFB CPIXEL is 3 bytes because the most significant byte of the 32-bit pixel is all padding.
    const v = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16)
    return v
  }

  putPixel(x, y, px) {
    if (!this.fb || x < 0 || y < 0 || x >= this.width || y >= this.height) return
    const o = (y * this.width + x) * 4
    this.fb[o] = (px >> 16) & 255; this.fb[o + 1] = (px >> 8) & 255; this.fb[o + 2] = px & 255; this.fb[o + 3] = 255
  }

  fillRect(x, y, w, h, px) {
    const r = (px >> 16) & 255, g = (px >> 8) & 255, b = px & 255
    for (let yy = y; yy < y + h; yy++) {
      if (yy < 0 || yy >= this.height) continue
      for (let xx = x; xx < x + w; xx++) {
        if (xx < 0 || xx >= this.width) continue
        const o = (yy * this.width + xx) * 4
        this.fb[o] = r; this.fb[o + 1] = g; this.fb[o + 2] = b; this.fb[o + 3] = 255
      }
    }
  }

  copyRect(sx, sy, dx, dy, w, h) {
    if (!this.fb) return
    const tmp = Buffer.alloc(w * h * 4)
    for (let row = 0; row < h; row++) {
      const y0 = sy + row
      if (y0 < 0 || y0 >= this.height) continue
      for (let col = 0; col < w; col++) {
        const x0 = sx + col
        if (x0 < 0 || x0 >= this.width) continue
        this.fb.copy(tmp, (row * w + col) * 4, (y0 * this.width + x0) * 4, (y0 * this.width + x0) * 4 + 4)
      }
    }
    for (let row = 0; row < h; row++) {
      const y1 = dy + row
      if (y1 < 0 || y1 >= this.height) continue
      for (let col = 0; col < w; col++) {
        const x1 = dx + col
        if (x1 < 0 || x1 >= this.width) continue
        tmp.copy(this.fb, (y1 * this.width + x1) * 4, (row * w + col) * 4, (row * w + col) * 4 + 4)
      }
    }
  }

  resize(w, h) {
    const next = Buffer.alloc(w * h * 4)
    if (this.fb) {
      const cw = Math.min(w, this.width), chh = Math.min(h, this.height)
      for (let row = 0; row < chh; row++) this.fb.copy(next, row * w * 4, row * this.width * 4, row * this.width * 4 + cw * 4)
    }
    this.width = w; this.height = h; this.fb = next
    this.emit('resize', { width: w, height: h })
  }

  dirtyRect(x, y, w, h) {
    const d = this.dirty
    if (!d) return
    if (!d.any) { d.any = true; d.x0 = x; d.y0 = y; d.x1 = x + w; d.y1 = y + h }
    else { d.x0 = Math.min(d.x0, x); d.y0 = Math.min(d.y0, y); d.x1 = Math.max(d.x1, x + w); d.y1 = Math.max(d.y1, y + h) }
  }

  /**
   * ZRLE uses ONE zlib stream for the whole connection: the first compressed rect carries the
   * zlib header, later rects are raw continuations after Z_SYNC_FLUSH. A persistent Inflate
   * stream is therefore required; each rect's write callback fires after that rect's output
   * has been emitted, completing at a sync-flush boundary.
   */
  decodeZrleRect(comp, x, y, w, h, onDone) {
    if (!this.zrleStream) {
      const z = zlib.createInflate({ chunkSize: 131072 })
      z._chunks = []
      z.on('data', (c) => { z._chunks.push(Buffer.from(c)) })
      z.on('error', (e) => { this.fail(new Error('ZRLE inflate failed: ' + e.message)) })
      this.zrleStream = z
    }
    const z = this.zrleStream
    z._chunks = []
    z.write(comp, () => {
      if (this.closed) return
      const out = Buffer.concat(z._chunks); z._chunks = []
      try { this.decodeZrleTiles(out, x, y, w, h); this.dirtyRect(x, y, w, h) } catch (e) { this.fail(e); return }
      onDone()
    })
  }

  decodeZrleTiles(buf, rx, ry, rw, rh) {
    let o = 0
    const cpp = 3
    const need = (n) => { if (o + n > buf.length) throw new Error('ZRLE tile data truncated') }
    for (let ty = 0; ty < rh; ty += 64) {
      for (let tx = 0; tx < rw; tx += 64) {
        const tw = Math.min(64, rw - tx), th = Math.min(64, rh - ty)
        need(1)
        const sub = buf[o]; o += 1
        if (sub === 0) { // raw CPIXELs
          for (let yy = 0; yy < th; yy++) {
            need(tw * cpp)
            for (let xx = 0; xx < tw; xx++) { this.putPixel(rx + tx + xx, ry + ty + yy, this.cpixel(buf, o)); o += cpp }
          }
        } else if (sub === 1) { // solid
          need(cpp); const px = this.cpixel(buf, o); o += cpp
          this.fillRect(rx + tx, ry + ty, tw, th, px)
        } else if (sub >= 2 && sub <= 16) { // packed palette
          need(sub * cpp)
          const pal = []
          for (let i = 0; i < sub; i++) { pal.push(this.cpixel(buf, o)); o += cpp }
          const bpp = sub <= 2 ? 1 : sub <= 4 ? 2 : 4
          const rowBytes = Math.ceil((tw * bpp) / 8)
          need(rowBytes * th)
          const mask = (1 << bpp) - 1
          for (let yy = 0; yy < th; yy++) {
            const rowStart = o + yy * rowBytes
            let bit = 0
            for (let xx = 0; xx < tw; xx++) {
              const byte = buf[rowStart + (bit >> 3)]
              const shift = 8 - bpp - (bit & 7)
              this.putPixel(rx + tx + xx, ry + ty + yy, pal[(byte >> shift) & mask] ?? 0)
              bit += bpp
            }
          }
          o += rowBytes * th
        } else if (sub === 128) { // plain RLE
          let left = tw * th, i = 0
          while (left > 0) {
            need(cpp); const px = this.cpixel(buf, o); o += cpp
            let run = 1, add
            do { need(1); add = buf[o]; o += 1; run += add } while (add === 255)
            for (let k = 0; k < run && left > 0; k++, left--, i++) {
              this.putPixel(rx + tx + (i % tw), ry + ty + Math.floor(i / tw), px)
            }
          }
        } else if (sub >= 130) { // palette RLE
          const n = sub - 128
          need(n * cpp)
          const pal = []
          for (let i = 0; i < n; i++) { pal.push(this.cpixel(buf, o)); o += cpp }
          let left = tw * th, i = 0
          while (left > 0) {
            need(1); const idx = buf[o]; o += 1
            const isRun = (idx & 128) !== 0
            const palIdx = idx & 127
            let run = 1
            if (isRun) { let add; do { need(1); add = buf[o]; o += 1; run += add } while (add === 255) }
            for (let k = 0; k < run && left > 0; k++, left--, i++) {
              this.putPixel(rx + tx + (i % tw), ry + ty + Math.floor(i / tw), pal[palIdx] ?? 0)
            }
          }
        } else throw new Error(`Bad ZRLE subencoding ${sub}`)
      }
    }
  }

  /** Decode a Hextile rect; commit the consumed bytes only when the whole rect was available. */
  decodeHextile(x, y, w, h) {
    const buf = this.buffer
    const cbytes = this.bpp >> 3
    let o = 12
    const need = (n) => { if (o + n > buf.length) throw new RangeError('incomplete') }
    let bg = 0, fg = 0
    try {
      for (let ty = 0; ty < h; ty += 16) {
        for (let tx = 0; tx < w; tx += 16) {
          const tw = Math.min(16, w - tx), th = Math.min(16, h - ty)
          need(1)
          const mask = buf[o]; o += 1
          if (mask & 1) { // Raw
            for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) {
              need(cbytes); this.putPixel(x + tx + xx, y + ty + yy, this.readPixel(buf, o)); o += cbytes
            }
            continue
          }
          if (mask & 2) { need(cbytes); bg = this.readPixel(buf, o); o += cbytes; this.fillRect(x + tx, y + ty, tw, th, bg) }
          if (mask & 4) { need(cbytes); fg = this.readPixel(buf, o); o += cbytes }
          if (!(mask & 8)) continue
          need(1); const n = buf[o]; o += 1
          const coloured = !!(mask & 16)
          for (let i = 0; i < n; i++) {
            let cpx = fg
            if (coloured) { need(cbytes); cpx = this.readPixel(buf, o); o += cbytes }
            need(2)
            const xy = buf[o], wh = buf[o + 1]; o += 2
            const sx = (xy >> 4) & 15, sy = xy & 15
            const sw = ((wh >> 4) & 15) + 1, sh = (wh & 15) + 1
            this.fillRect(x + tx + sx, y + ty + sy, sw, sh, cpx)
          }
        }
      }
    } catch (e) {
      if (e instanceof RangeError) return false // wait for more bytes; nothing consumed
      throw e
    }
    this.buffer = buf.subarray(o)
    this.dirtyRect(x, y, w, h)
    return true
  }

  sendSetPixelFormat() {
    const b = Buffer.alloc(20)
    b[0] = 0
    let o = 4
    b[o++] = 32; b[o++] = 24; b[o++] = 0; b[o++] = 1
    b.writeUInt16BE(255, o); o += 2; b.writeUInt16BE(255, o); o += 2; b.writeUInt16BE(255, o); o += 2
    b[o++] = 16; b[o++] = 8; b[o++] = 0
    this.write(b)
  }

  sendSetEncodings(encs) {
    const b = Buffer.alloc(4 + encs.length * 4)
    b[0] = 2
    b.writeUInt16BE(encs.length, 2)
    encs.forEach((e, i) => b.writeInt32BE(e, 4 + i * 4))
    this.write(b)
  }

  requestUpdate(incremental) {
    if (this.closed || this.state !== 'connected') return
    const b = Buffer.alloc(10)
    b[0] = 3
    b[1] = incremental ? 1 : 0
    b.writeUInt16BE(0, 2); b.writeUInt16BE(0, 4); b.writeUInt16BE(this.width, 6); b.writeUInt16BE(this.height, 8)
    this.write(b)
  }

  sendPointer(mask, x, y) {
    if (this.state !== 'connected') return
    const b = Buffer.alloc(6)
    b[0] = 5; b[1] = mask & 0xff
    b.writeUInt16BE(Math.max(0, Math.min(this.width - 1, Math.round(x))), 2)
    b.writeUInt16BE(Math.max(0, Math.min(this.height - 1, Math.round(y))), 4)
    this.write(b)
  }

  sendKey(keysym, down) {
    if (this.state !== 'connected') return
    const b = Buffer.alloc(8)
    b[0] = 4; b[1] = down ? 1 : 0; b.writeUInt32BE(keysym >>> 0, 4)
    this.write(b)
  }

  sendCutText(text) {
    if (this.state !== 'connected') return
    const data = Buffer.from(String(text), 'latin1').subarray(0, 65536)
    const b = Buffer.alloc(8 + data.length)
    b[0] = 6
    b.writeUInt32BE(data.length, 4)
    data.copy(b, 8)
    this.write(b)
  }
}

/** Encode RGBA framebuffer to JPEG. */
export function encodeJpeg(rgba, width, height, quality = 70) {
  return jpeg.encode({ data: rgba, width, height }, Math.max(10, Math.min(95, Math.round(Number(quality) || 70)))).data
}

export function decodeJpeg(buf) {
  return jpeg.decode(buf, { useTArray: true, formatAsRGBA: true })
}