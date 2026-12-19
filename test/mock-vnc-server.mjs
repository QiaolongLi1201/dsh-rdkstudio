// Mock RFB server exercising the VncClient: None or VNCAUTH, Raw / CopyRect / Hextile / ZRLE / DesktopSize / bell / cut text.
import net from 'node:net'
import zlib from 'node:zlib'
import { EventEmitter } from 'node:events'
import { desEncryptBlock } from '../lib/des.js'

function clientToServerVncauth(password, challenge) {
  // Server side: encrypt challenge with the mirrored password bits, compare with the response.
  const key = Buffer.alloc(8)
  Buffer.from(String(password || ''), 'latin1').subarray(0, 8).copy(key)
  for (let i = 0; i < 8; i++) { let v = key[i], r = 0; for (let b = 0; b < 8; b++) r = (r << 1) | ((v >> b) & 1); key[i] = r }
  const a = Buffer.from(desEncryptBlock(key, challenge.subarray(0, 8)))
  const b = Buffer.from(desEncryptBlock(key, challenge.subarray(8, 16)))
  return Buffer.concat([a, b])
}

export function makeServer(opts = {}) {
  const width = opts.width || 64, height = opts.height || 48
  const security = opts.security ?? 'none' // 'none' | 'vnc' | 'both'
  const password = opts.password || 'secret55'
  const events = new EventEmitter()
  const state = { encodings: [], pointer: [], keys: [], cutTexts: [], rfbs: [], framesSent: 0, closed: false }

  // Build a simple RGB framebuffer: gradient + a red block at (8,8,16,16)
  const fb = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4
    const inBlock = x >= 8 && x < 24 && y >= 8 && y < 24
    fb[o] = inBlock ? 220 : Math.round((x / (width - 1)) * 200)
    fb[o + 1] = inBlock ? 40 : Math.round((y / (height - 1)) * 200)
    fb[o + 2] = inBlock ? 40 : 80
    fb[o + 3] = 255
  }

  const server = net.createServer((sock) => {
    state.sock = sock
    let phase = 'version'
    let buf = Buffer.alloc(0)
    let minor = 8
    let chosenSec = 0
    let challenge = null
    let expectResult = false
    let fbRequests = 0
    // ZRLE uses ONE zlib stream per connection, exactly like x11vnc: the first compressed rect carries the
    // zlib header, later rects are raw continuations ending at Z_SYNC_FLUSH. Packets are produced in order.
    const zrleDef = zlib.createDeflate({ level: 6 })
    zrleDef._out = []
    zrleDef.on('data', (c) => { zrleDef._out.push(Buffer.from(c)) })
    const deflateChunk = (body) => new Promise((resolve) => {
      zrleDef._out = []
      zrleDef.write(body)
      zrleDef.flush(zlib.constants.Z_SYNC_FLUSH, () => { const out = Buffer.concat(zrleDef._out); zrleDef._out = []; resolve(out) })
    })

    sock.on('close', () => { state.closed = true; events.emit('closed') })
    sock.on('error', () => {})
    sock.write('RFB 003.008\n')

    const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b }
    const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b }

    function pixel(x, y) { // our format: 32bpp LE, shifts 16/8/0
      const o = (y * width + x) * 4
      return (fb[o] << 16) | (fb[o + 1] << 8) | fb[o + 2]
    }
    function rawRect(x, y, w, h) {
      const parts = [Buffer.concat([u16(x), u16(y), u16(w), u16(h), u32(0)])]
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { const b = Buffer.alloc(4); b.writeUInt32LE(pixel(x + xx, y + yy) >>> 0, 0); parts.push(b) }
      return Buffer.concat(parts)
    }
    const enc = () => { // choose first supported from client list
      const list = state.encodings
      if (opts.prefer === 'zrle' && list.includes(16)) return 16
      if (opts.prefer === 'hextile' && list.includes(5)) return 5
      if (opts.prefer === 'copyrect' && list.includes(1)) return 1
      return list.includes(0) ? 0 : (list.includes(16) ? 16 : list.includes(5) ? 5 : 0)
    }
    function zrleTileRaw(px, tw, th) {
      const out = [Buffer.from([0])]
      for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) { const v = px[yy * tw + xx]; const b = Buffer.alloc(3); b[0] = v & 255; b[1] = (v >> 8) & 255; b[2] = (v >> 16) & 255; out.push(b) }
      return Buffer.concat(out)
    }
    async function zrleRect(x, y, w, h, mode) {
      // Tile into 64x64 tile(s). mode: 'raw' | 'solid' | 'packed' | 'rle'
      const tiles = []
      for (let ty = 0; ty < h; ty += 64) for (let tx = 0; tx < w; tx += 64) {
        const tw = Math.min(64, w - tx), th = Math.min(64, h - ty)
        const px = []
        for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) px.push(pixel(x + tx + xx, y + ty + yy))
        if (mode === 'solid') {
          const uniform = px.every((v) => v === px[0])
          if (uniform) { const b = Buffer.alloc(4); b[0] = 1; const v = px[0]; b[1] = v & 255; b[2] = (v >> 8) & 255; b[3] = (v >> 16) & 255; tiles.push(b) }
          else tiles.push(zrleTileRaw(px, tw, th))
        } else if (mode === 'packed' && px.length <= 16) {
          const palette = [...new Set(px)]
          if (palette.length <= 16) { // small tile: exercise the packed-palette subencoding
            const parts = [Buffer.from([2 + palette.length])]
            for (const v of palette) parts.push(Buffer.from([v & 255, (v >> 8) & 255, (v >> 16) & 255]))
            const bpp = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : 4
            const rowBytes = Math.ceil((tw * bpp) / 8)
            for (let yy = 0; yy < th; yy++) {
              const row = Buffer.alloc(rowBytes); let bit = 0
              for (let xx = 0; xx < tw; xx++) {
                const idx = palette.indexOf(px[yy * tw + xx]); const shift = 8 - bpp - (bit & 7); row[bit >> 3] |= idx << shift; bit += bpp
              }
              parts.push(row)
            }
            tiles.push(Buffer.concat(parts))
          } else tiles.push(zrleTileRaw(px, tw, th))
        } else if (mode === 'rle') {
          // palette RLE with palette of unique values, run encoded (fallback to raw when the palette is too large for one byte)
          const palette = [...new Set(px)]
          if (palette.length > 120) { tiles.push(zrleTileRaw(px, tw, th)); continue }
          const parts = [Buffer.from([128 + palette.length])]
          for (const v of palette) parts.push(Buffer.from([v & 255, (v >> 8) & 255, (v >> 16) & 255]))
          let i = 0
          while (i < px.length) {
            let run = 1; while (i + run < px.length && px[i + run] === px[i]) run++
            const idx = palette.indexOf(px[i])
            if (run === 1) parts.push(Buffer.from([idx]))
            else {
              parts.push(Buffer.from([idx | 128]))
              let r = run - 1
              while (r >= 255) { parts.push(Buffer.from([255])); r -= 255 }
              parts.push(Buffer.from([r]))
            }
            i += run
          }
          tiles.push(Buffer.concat(parts))
        } else tiles.push(zrleTileRaw(px, tw, th))
      }
      const body = Buffer.concat(tiles)
      const comp = await deflateChunk(body) // persistent stream; this rect ends at a sync-flush boundary
      return Buffer.concat([u16(x), u16(y), u16(w), u16(h), u32(16), u32(comp.length), comp])
    }
    function hextileRect(x, y, w, h) {
      // tiles of 16x16; tiles that are uniform => solid bg; else raw
      const parts = [u16(x), u16(y), u16(w), u16(h), u32(5)]
      for (let ty = 0; ty < h; ty += 16) for (let tx = 0; tx < w; tx += 16) {
        const tw = Math.min(16, w - tx), th = Math.min(16, h - ty)
        let same = true; const first = pixel(x + tx, y + ty)
        for (let yy = 0; yy < th && same; yy++) for (let xx = 0; xx < tw; xx++) if (pixel(x + tx + xx, y + ty + yy) !== first) { same = false; break }
        if (same) { const b = Buffer.alloc(5); b[0] = 2; b.writeUInt32LE(first >>> 0, 1); parts.push(b) }
        else { parts.push(Buffer.from([1])); for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) { const b = Buffer.alloc(4); b.writeUInt32LE(pixel(x + tx + xx, y + ty + yy) >>> 0, 0); parts.push(b) } }
      }
      return Buffer.concat(parts)
    }
    async function sendUpdate() {
      if (sock.destroyed) return
      fbRequests++
      const rects = []
      const e = enc()
      if (e === 16) rects.push(await zrleRect(0, 0, width, height, opts.zrleMode || 'raw'))
      else if (e === 5) rects.push(hextileRect(0, 0, width, height))
      else rects.push(rawRect(0, 0, width, height))
      if (opts.copyrect && state.encodings.includes(1)) {
        rects.push(Buffer.concat([u16(8), u16(8), u16(8), u16(8), u32(1), u16(32), u16(24)]))
      }
      if (opts.sendDesktopSize) rects.push(Buffer.concat([u16(0), u16(0), u16(width), u16(height), u32(-223 >>> 0)]))
      const parts = [Buffer.from([0, 0]), u16(rects.length), ...rects]
      parts.push(Buffer.from([2])) // bell
      const ct = Buffer.from('hello-cut', 'latin1'); parts.push(Buffer.concat([Buffer.from([3, 0, 0, 0]), u32(ct.length), ct]))
      const packet = Buffer.concat(parts)
      // Send each packet in two halves with a pause, to exercise client reassembly. Writes are
      // serialized through a queue so a second request arriving mid-write cannot interleave bytes
      // (a real RFB server writes frames one after another on a single ordered TCP stream).
      outbox.push(packet)
      if (!flushing) flushOutbox()
    }
    let flushing = false
    const outbox = []
    function flushOutbox() {
      flushing = true
      const packet = outbox.shift()
      if (!packet) { flushing = false; return }
      const cut = Math.floor(packet.length / 2)
      if (!sock.destroyed) sock.write(packet.subarray(0, cut))
      setTimeout(() => { if (!sock.destroyed) { sock.write(packet.subarray(cut)); state.framesSent++; events.emit('frameSent', fbRequests) } flushOutbox() }, 2)
    }

    let updateChain = Promise.resolve()
    function onFrame(chunk) {
      buf = Buffer.concat([buf, chunk])
      for (;;) {
        if (phase === 'version') {
          const i = buf.indexOf(10); if (i < 0) return
          state.rfbs.push(buf.subarray(0, i).toString()); buf = buf.subarray(i + 1)
          if (security === 'none') { sock.write(Buffer.from([1, 1])); phase = 'choose' }
          else if (security === 'vnc') { sock.write(Buffer.from([1, 2])); phase = 'choose' }
          else { sock.write(Buffer.from([2, 1, 2])); phase = 'choose' }
          continue
        }
        if (phase === 'choose') {
          if (!buf.length) return; chosenSec = buf[0]; buf = buf.subarray(1)
          if (chosenSec === 2) {
            challenge = Buffer.from(opts.challengeHex || '00112233445566778899aabbccddeeff', 'hex')
            sock.write(challenge); phase = 'vncauth'; continue
          }
          if (minor >= 7) { sock.write(u32(0)); }
          phase = 'init'; continue
        }
        if (phase === 'vncauth') {
          if (buf.length < 16) return
          const resp = buf.subarray(0, 16); buf = buf.subarray(16)
          const expected = clientToServerVncauth(password, challenge)
          if (Buffer.compare(resp, expected) !== 0) { sock.write(u32(1)); sock.end(); phase = 'dead'; return }
          sock.write(u32(0)); phase = 'init'; continue
        }
        if (phase === 'init') {
          if (!buf.length) return; buf = buf.subarray(1) // shared flag
          const pf = Buffer.alloc(16); pf[0] = 32; pf[1] = 24; pf[2] = 0; pf[3] = 1; pf.writeUInt16BE(255, 4); pf.writeUInt16BE(255, 6); pf.writeUInt16BE(255, 8); pf[10] = 16; pf[11] = 8; pf[12] = 0
          // Advertise a different server format first (BGR shifts) to exercise SetPixelFormat handling: we expect the client to set its format before updates; we then use the client's requested format.
          const nm = Buffer.from(opts.name || 'MockRDK:0')
          sock.write(Buffer.concat([u16(width), u16(height), pf, u32(nm.length), nm]))
          phase = 'msgs'; continue
        }
        if (phase === 'msgs') {
          if (!buf.length) return
          const type = buf[0]
          if (type === 0) { if (buf.length < 20) return; buf = buf.subarray(20); continue }
          if (type === 2) { if (buf.length < 4) return; const n = buf.readUInt16BE(2); if (buf.length < 4 + n * 4) return; const encs = []; for (let i = 0; i < n; i++) encs.push(buf.readInt32BE(4 + i * 4)); buf = buf.subarray(4 + n * 4); state.encodings = encs; continue }
          if (type === 3) { if (buf.length < 10) return; const inc = buf[1]; buf = buf.subarray(10); if (!inc || state.encodings.length > 0) { updateChain = updateChain.then(sendUpdate); } continue }
          if (type === 5) { if (buf.length < 6) return; state.pointer.push({ mask: buf[1], x: buf.readUInt16BE(2), y: buf.readUInt16BE(4) }); buf = buf.subarray(6); continue }
          if (type === 4) { if (buf.length < 8) return; state.keys.push({ down: buf[1], ks: buf.readUInt32BE(4) }); buf = buf.subarray(8); continue }
          if (type === 6) { if (buf.length < 8) return; const len = buf.readUInt32BE(4); if (buf.length < 8 + len) return; state.cutTexts.push(buf.subarray(8, 8 + len).toString('latin1')); buf = buf.subarray(8 + len); continue }
          phase = 'bad'; events.emit('error', new Error('bad client msg ' + type)); return
        }
        return
      }
    }
    sock.on('data', onFrame)
  })
  events.state = state
  events.fb = fb
  events.width = width; events.height = height
  events.listen = () => new Promise((resolve) => server.listen(0, '127.0.0.1', () => { state.port = server.address().port; resolve(state.port) }))
  events.close = () => new Promise((resolve) => { try { state.sock && state.sock.destroy() } catch {} server.close(() => resolve()) })
  return events
}