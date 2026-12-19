/**
 * RDK Workbench HTTP + WebSocket endpoints.
 *
 * These are ordinary named routes on the DSH web server (localhost only) and
 * are reached by the plugin's own client module through the DSH carrier
 * (desktop `dsh-app://app` forwarding or the web origin). The routes only work
 * from the owner page because DSH's WebServer applies its own trust fence to
 * every route; bodies are JSON and responses carry no-store.
 */
import { clampText, errMessage, newId } from './common.js'
import { buildSeedPrompt } from './seed-prompt.js'
import { inspectImage } from './flash.js'

function json(res, status, body) {
  const data = Buffer.from(JSON.stringify(body))
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': data.length })
  res.end(data)
}

export async function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let total = 0
    req.on('data', (c) => { total += c.length; if (total > limit) { reject(Object.assign(new Error('Request body too large'), { status: 413, code: 'rdk/body-too-large' })); req.destroy(); return } chunks.push(c) })
    req.on('end', () => {
      if (!chunks.length) { resolve({}); return }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { reject(Object.assign(new Error('Body is not valid JSON'), { status: 400, code: 'rdk/invalid-json' })) }
    })
    req.on('error', reject)
  })
}

export const API_PREFIX = '/api/rdkstudio'

export function createApiHandler(service) {
  const routes = {
    'GET state': async () => service.getState(),
    'POST devices': async (body) => service.addDevice(body),
    'POST devices/update': async (body) => service.updateDevice(body.id, body.patch || {}),
    'POST devices/remove': async (body) => service.removeDevice(body.id),
    'POST devices/select': async (body) => service.selectDevice(body.id || null),
    'POST devices/connect': async (body) => service.connectDevice(body.id),
    'POST devices/disconnect': async (body) => service.disconnectDevice(body.id),
    'POST devices/probe': async (body) => service.probeDevice(body.id),
    // P1-02: clearing credentials is an explicit action; leaving edit-form secrets empty keeps them.
    'POST devices/clear-secret': async (body) => service.clearDeviceSecret(body.id),
    'POST devices/clear-all-secrets': async () => service.clearAllSecrets(),
    'POST devices/exec': async (body) => service.execDevice(body.id, body.command, { timeoutMs: body.timeoutMs, cwd: body.cwd, sourceTros: body.sourceTros }),
    'POST files/list': async (body) => service.listDir(body.id, body.path || '/'),
    'POST files/read': async (body) => service.readFile(body.id, body.path, Number(body.maxBytes) || 200000),
    'POST files/write': async (body) => service.writeFile(body.id, body.path, body.content),
    'POST files/upload': async (body) => service.uploadFile(body.id, body.localPath, body.remotePath),
    'POST files/download': async (body) => service.downloadFile(body.id, body.remotePath, body.localPath),
    'GET flash/caps': async () => service.flashCaps(),
    'GET flash/targets': async () => ({ targets: service.flashTargets() }),
    'GET flash/images': async () => ({ images: service.flashImages() }),
    'POST flash/inspect': async (body) => inspectImage(body.path),
    'POST flash/start': async (body) => service.flashStart(body),
    'POST flash/cancel': async (body) => service.flashCancel(body.id || body.jobId),
    'POST flash/eject': async (body) => service.flashEject(body.targetId),
    'POST flash/add-dir': async (body) => ({ images: service.addImageDir(body.dir) }),
    'GET guide': async (_b, url) => service.guide(url.searchParams.get('board') || 'unknown', url.searchParams.get('topic') || 'all'),
    'POST vnc/prepare': async (body) => service.vncPrepare(body.deviceId),
    'POST vnc/start': async (body) => service.startVnc(body),
    'POST vnc/stop': async (body) => service.stopVnc(body.deviceId),
    'POST vnc/input': async (body) => { service.vncInput(body.deviceId, body.event || {}); return { ok: true } },
    'POST ros': async (body) => service.rosAction(body.deviceId, body.action, body.timeoutMs),
    'POST shell/open': async (body) => service.shellOpen(body.deviceId, body.cols, body.rows),
    'POST shell/input': async (body) => service.shellInput(body.id, body.data),
    'POST shell/resize': async (body) => service.shellResize(body.id, body.cols, body.rows),
    'POST shell/close': async (body) => service.shellClose(body.id),
    'POST shell/read': async (body) => service.shellRead(body.id),
    'POST chat/seed': async (body) => {
      const dev = body.deviceId ? service.getState().devices.find(d => d.id === body.deviceId) || null : null
      return { prompt: buildSeedPrompt(body.action || 'status', dev, body.board || null) }
    },
  }
  return async function handle(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      if (req.method === 'GET' && url.pathname.startsWith(`${API_PREFIX}/vendor/`)) { await serveVendor(req, res, url.pathname); return }
      let sub = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname
      sub = sub.replace(/^\/+/, '').replace(/\/+$/, '')
      const key = `${req.method} ${sub}`
      const fn = routes[key]
      if (!fn) { json(res, 404, { ok: false, error: { code: 'rdk/not-found', message: 'not found' } }); return }
      let body = {}
      if (req.method === 'POST') body = await readBody(req)
      const value = await fn(body, url)
      json(res, 200, { ok: true, value })
    } catch (e) {
      const status = e && e.status ? e.status : 200
      json(res, status, { ok: false, error: { code: (e && e.code) || 'rdk/error', message: errMessage(e) } })
    }
  }
}

/** WebSocket upgrade handler for live state, VNC frames and shell streams. */
export function attachWebSocket(server, service) {
  return async function upgrade(req, socket, head) {
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      if (url.pathname !== `${API_PREFIX}/ws`) { socket.destroy(); return }
      const { WebSocketServer } = await import('ws')
      // A dedicated noServer WSS per upgrade keeps DSH's upgrade pipeline untouched.
      const wss = new WebSocketServer({ noServer: true })
      wss.handleUpgrade(req, socket, head, (ws) => {
        const sub = new Set(['state'])
        const send = (m) => { if (ws.readyState === 1) { try { ws.send(JSON.stringify(m)) } catch { /* ignore */ } } }
        ws.send(JSON.stringify({ type: 'state', state: service.getState() }))
        // Every workbench message type (state, device, job, vnc, shell, transfer) is forwarded on this
        // owner-only socket; `subscribe`/`unsubscribe` are accepted for forward compatibility.
        const unsub = service.subscribe((m) => send(m))
        ws.on('message', (raw) => {
          let msg = null
          try { msg = JSON.parse(raw.toString('utf8')) } catch { return }
          if (!msg || typeof msg !== 'object') return
          if (msg.type === 'subscribe') { for (const ch of msg.channels || []) if (typeof ch === 'string') sub.add(ch); return }
          if (msg.type === 'unsubscribe') { for (const ch of msg.channels || []) sub.delete(ch); return }
          if (msg.type === 'vnc-attach') {
            for (const other of service.vncSessions.values()) { if (other.deviceId !== msg.deviceId) other.sockets.delete(ws) }
            const s = service.vncSessions.get(msg.deviceId)
            if (!s) { ws._vncDevice = undefined; send({ type: 'vnc', vnc: { deviceId: msg.deviceId, state: 'idle' } }); return }
            s.sockets.add(ws)
            ws._vncDevice = msg.deviceId
            send({ type: 'vnc', vnc: service.publicVnc(s) })
            if (s.vnc.width && s.state === 'connected') send({ type: 'vnc-size', width: s.vnc.width, height: s.vnc.height, name: s.vnc.name, port: s.port })
            // A new viewer needs the latest frame: ask the board for a fresh update and force an encode.
            service.scheduleEncode(s, true)
            try { if (s.state === 'connected') s.vnc.requestUpdate(false) } catch { /* ignore */ }
            return
          }
          if (msg.type === 'vnc-detach') { const s = service.vncSessions.get(msg.deviceId); if (s) s.sockets.delete(ws); return }
          if (msg.type === 'vnc-input') { service.vncInput(msg.deviceId, msg.event || {}); return }
          if (msg.type === 'vnc-quality') { service.setVncQuality(msg.deviceId, msg.quality); return }
          if (msg.type === 'vnc-viewonly') { const s = service.vncSessions.get(msg.deviceId); if (s) s.viewOnly = !!msg.viewOnly; return }
          if (msg.type === 'shell-input') { try { service.shellInput(msg.id, msg.data) } catch (e) { send({ type: 'shell', id: msg.id, data: `\r\n[workbench] ${errMessage(e)}\r\n` }) } return }
          if (msg.type === 'shell-resize') { try { service.shellResize(msg.id, msg.cols, msg.rows) } catch { /* ignore */ } return }
          if (msg.type === 'shell-close') { try { service.shellClose(msg.id) } catch { /* ignore */ } return }
        })
        ws.on('close', () => {
          unsub()
          if (ws._vncDevice) { const s = service.vncSessions.get(ws._vncDevice); if (s) s.sockets.delete(ws) }
        })
        ws.on('error', () => { /* ignore */ })
      })
    } catch { try { socket.destroy() } catch { /* ignore */ } }
  }
}
/** Plain-JS vendor assets (xterm.js) served only to the authenticated owner. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
export async function serveVendor(req, res, pathname) {
  const name = pathname.startsWith(`${API_PREFIX}/vendor/`) ? pathname.slice(`${API_PREFIX}/vendor/`.length) : ''
  const map = { 'xterm.js': ['assets/xterm.js', 'text/javascript; charset=utf-8'], 'addon-fit.js': ['assets/addon-fit.js', 'text/javascript; charset=utf-8'], 'xterm.css': ['assets/xterm.css', 'text/css; charset=utf-8'] }
  const hit = map[name]
  if (!hit) { json(res, 404, { ok: false, error: { code: 'rdk/not-found', message: 'not found' } }); return }
  try {
    const file = path.join(here, hit[0]); const body = fs.readFileSync(file)
    res.writeHead(200, { 'content-type': hit[1], 'cache-control': 'no-store', 'content-length': body.length, 'x-content-type-options': 'nosniff' }); res.end(body)
  } catch (e) { json(res, 500, { ok: false, error: errMessage(e) }) }
}
