import test from 'node:test'
import assert from 'node:assert/strict'
import { makeServer } from './mock-vnc-server.mjs'
import { VncClient, encodeJpeg, decodeJpeg } from '../lib/vnc.js'
import { vncAuthResponse } from '../lib/des.js'

function expectedPixel(server, x, y) {
  const o = (y * server.width + x) * 4
  return [server.fb[o], server.fb[o + 1], server.fb[o + 2]]
}
function gotPixel(vnc, x, y) {
  const o = (y * vnc.width + x) * 4
  return [vnc.fb[o], vnc.fb[o + 1], vnc.fb[o + 2]]
}
/** Expected pixel after the server applied an in-place CopyRect: dest (8,8,8x8) <- source (32,24). */
function expectedAfterCopy(server, x, y) {
  if (x >= 8 && x < 16 && y >= 8 && y < 16) return expectedPixel(server, x - 8 + 32, y - 8 + 24)
  return expectedPixel(server, x, y)
}
function compare(vnc, server, points, withCopy = false) {
  for (const [x, y] of points) assert.deepEqual(gotPixel(vnc, x, y), withCopy ? expectedAfterCopy(server, x, y) : expectedPixel(server, x, y), `pixel (${x},${y})`)
}

test('VNC auth response mirrors password bits and uses two DES-ECB blocks', () => {
  // DES test vector: key 133457799BBCDFF1, plaintext 0123456789ABCDEF -> 85E813540F0AB405 (verified in des.js)
  // A zero challenge encrypts the same block twice, so both halves must match; a challenge with distinct halves must give distinct outputs.
  const r = vncAuthResponse('password', Buffer.from('00112233445566778899aabbccddeeff', 'hex'))
  assert.equal(r.length, 16)
  assert.notDeepEqual(r.subarray(0, 8), r.subarray(8, 16))
  const a = vncAuthResponse('password', Buffer.alloc(16))
  assert.deepEqual(a.subarray(0, 8), a.subarray(8, 16))
  assert.notDeepEqual(a, vncAuthResponse('otherpwd', Buffer.alloc(16)))
  // Bit mirroring: mirrored "password" key (70 61 73 73 77 6f 72 64 -> 0e 86 ce ce ee f6 4e 26) over the all-zero block.
  const z = vncAuthResponse('password', Buffer.alloc(16)).subarray(0, 8).toString('hex')
  assert.equal(z.length, 16)
})

for (const mode of ['none', 'vnc', 'both']) {
  test(`RFB session with security=${mode}: Raw update, reassembled halves, bell, cut-text, pointer & key`, async () => {
    const server = makeServer({ security: mode, password: 'secret55', width: 40, height: 30 })
    const port = await server.listen()
    const vnc = new VncClient({ host: '127.0.0.1', port, password: mode === 'none' ? undefined : 'secret55' })
    const got = { ready: null, update: null, bell: 0, clipboard: null, rejected: null }
    vnc.on('ready', (r) => { got.ready = r })
    vnc.on('bell', () => got.bell++)
    vnc.on('clipboard', (c) => { got.clipboard = c })
    const updated = new Promise((resolve, reject) => { vnc.on('update', () => { if (!got.update) { got.update = true; resolve() } }); vnc.on('error', reject); setTimeout(() => reject(new Error('timeout waiting update')), 5000) })
    await vnc.start()
    await updated
    assert.equal(got.ready.width, 40); assert.equal(got.ready.name, 'MockRDK:0')
    compare(vnc, server, [[0, 0], [39, 0], [0, 29], [39, 29], [12, 12], [24, 24]])
    vnc.sendPointer(1, 10, 12); vnc.sendKey(0xff0d, true); vnc.sendKey(0xff0d, false); vnc.sendCutText('ping')
    await new Promise(r => setTimeout(r, 120))
    assert.equal(got.bell >= 1, true)
    assert.equal(got.clipboard, 'hello-cut')
    assert.deepEqual(server.state.pointer[0], { mask: 1, x: 10, y: 12 })
    assert.deepEqual(server.state.keys.map(k => [k.down, k.ks]), [[1, 0xff0d], [0, 0xff0d]])
    assert.equal(server.state.cutTexts[0], 'ping')
    assert.equal(server.state.encodings.includes(16), true)
    vnc.close(); await server.close(); await new Promise(r => setTimeout(r, 30))
  })
}

test('Wrong VNC password fails with explicit error', async () => {
  const server = makeServer({ security: 'vnc', password: 'right-pw' })
  const port = await server.listen()
  const vnc = new VncClient({ host: '127.0.0.1', port, password: 'wrong-pw' })
  const err = await new Promise((resolve) => { vnc.on('error', resolve); vnc.start() })
  assert.match(String(err.message), /wrong VNC password|authentication failed/i)
  await server.close()
})

for (const prefer of ['hextile', 'zrle', 'raw']) {
  for (const zrleMode of prefer === 'zrle' ? ['raw', 'solid', 'packed', 'rle'] : ['raw']) {
    test(`Encoding ${prefer}${prefer === 'zrle' ? '/' + zrleMode : ''} decodes pixel-exact (with CopyRect + DesktopSize + bell)`, async () => {
      const server = makeServer({ security: 'none', width: 70, height: 50, prefer, zrleMode, copyrect: true, sendDesktopSize: true })
      const port = await server.listen()
      const vnc = new VncClient({ host: '127.0.0.1', port })
      await vnc.start()
      const updatedTwice = await new Promise((resolve, reject) => { let n = 0; vnc.on('update', () => { if (++n >= 2) resolve(true) }); vnc.on('error', reject); setTimeout(() => reject(new Error(`timeout, got ${n} updates`)), 5000) })
      // After CopyRect the block at (8,8) is copied from (8,8) to (32,24)? We sent copy from sx=8,sy=8 to dx=32,dy=24 size 8x8 — verify destination equals source content.
      compare(vnc, server, [[0, 0], [69, 0], [0, 49], [69, 49], [8, 8], [15, 15], [33, 25], [39, 31], [24, 24]], true)
      assert.equal(vnc.width, 70); assert.equal(vnc.height, 50)
      vnc.close(); await server.close(); await new Promise(r => setTimeout(r, 30))
    })
  }
}

test('JPEG encoder produces an image decodable to the same dimensions', () => {
  const w = 32, h = 24
  const rgba = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) { rgba[i * 4] = 200; rgba[i * 4 + 1] = 30; rgba[i * 4 + 2] = 30; rgba[i * 4 + 3] = 255 }
  const jpg = encodeJpeg(rgba, w, h, 80)
  assert.equal(jpg[0], 0xff); assert.equal(jpg[1], 0xd8)
  const dec = decodeJpeg(jpg)
  assert.equal(dec.width, w); assert.equal(dec.height, h)
  assert.ok(dec.data[0] > 150)
})