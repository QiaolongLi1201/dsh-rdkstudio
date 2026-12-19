/* RDK_VNC_STREAM — receives JPEG frames from the workbench WebSocket and renders to a canvas. */
const RDK_VNC_STREAM = (() => {
  let attachedDevice = null
  let canvas = null, ctx = null
  let pending = null, drawing = false
  let lastW = 0, lastH = 0
  const state = RDK_STORE

  function attached() { return attachedDevice }
  function attach(deviceId) { attachedDevice = deviceId; if (RDK_STORE.send({ type: 'vnc-attach', deviceId })) { /* re-render on next control/frame */ } }
  function detach() { if (attachedDevice) RDK_STORE.send({ type: 'vnc-detach', deviceId: attachedDevice }); attachedDevice = null }
  function setCanvas(el) { canvas = el; ctx = el ? el.getContext('2d', { alpha: false }) : null; if (el && pending) { drawPending() } }
  function onSocketClosed() { /* socket reconnect re-attaches from open handler */ }

  function onStatus(vnc) {
    const cur = RDK_STORE.getSnapshot()
    if (!vnc) return
    if (vnc.deviceId !== cur.selectedId && vnc.state !== 'idle') return
    const st = vnc.state
    const patch = { connecting: st === 'connecting' }
    if (st === 'error') { patch.error = RDKI18N.errorText({ code: vnc.errorCode, message: vnc.error || RDKI18N.t('vnc.error') }); patch.lastDisconnect = '' }
    else if (st === 'closed') { patch.error = ''; patch.lastDisconnect = 'closed' }
    else if (st === 'connected') { patch.error = ''; patch.lastDisconnect = '' }
    if (vnc.width) { patch.size = { width: vnc.width, height: vnc.height, name: vnc.name || '', port: vnc.port || 0 } }
    RDK_STORE.setSection('vnc', patch)
  }
  function onControl(msg) {
    const cur = RDK_STORE.getSnapshot()
    if (msg.type === 'size') { RDK_STORE.setSection('vnc', { size: { width: msg.width, height: msg.height, name: msg.name || '', port: msg.port || 0 }, connecting: false }) }
    else if (msg.type === 'error') { RDK_STORE.setSection('vnc', { connecting: false, error: RDKI18N.errorText({ code: msg.code || msg.errorCode, message: msg.message || RDKI18N.t('vnc.error') }), lastDisconnect: 'error' }) }
    else if (msg.type === 'closed') { RDK_STORE.setSection('vnc', { connecting: false, error: '', lastDisconnect: 'closed' }) }
    else if (msg.type === 'bell') { try { if (canvas) { canvas.style.outline = '2px solid var(--rdk-accent)'; setTimeout(() => { canvas.style.outline = '' }, 120) } } catch { /* ignore */ } }
    else if (msg.type === 'server-clipboard') { RDK_STORE.pushNotice(RDKI18N.t('notify.boardClipboard', { text: String(msg.text || '').slice(0, 120) })) }
  }
  function onFrame(buffer) {
    const bytes = new Uint8Array(buffer)
    if (bytes.length < 8) return
    const metaLen = (bytes[0] << 24 | bytes[1] << 16 | bytes[2] << 8 | bytes[3]) >>> 0
    if (8 + metaLen > bytes.length) return
    let meta
    try { meta = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + metaLen))) } catch { return }
    if (meta.type !== 'frame') return
    if (meta.deviceId && meta.deviceId !== RDK_STORE.getSnapshot().selectedId) return
    const jpeg = bytes.subarray(4 + metaLen)
    RDK_STORE.setSection('vnc', { frameAt: Date.now(), seq: meta.seq })
    pending = { meta, jpeg }
    drawPending()
  }
  function drawPending() {
    if (drawing || !pending || !canvas || !ctx) return
    drawing = true
    const { meta, jpeg } = pending; pending = null
    const blob = new Blob([jpeg], { type: 'image/jpeg' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      try {
        if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight }
        ctx.drawImage(img, 0, 0)
        lastW = img.naturalWidth; lastH = img.naturalHeight
      } catch (e) { console.warn('[rdkstudio] draw frame', e) }
      URL.revokeObjectURL(url); drawing = false
      if (pending) drawPending()
    }
    img.onerror = () => { URL.revokeObjectURL(url); drawing = false }
    img.src = url
  }
  /** Map a pointer event to VNC framebuffer coordinates. */
  function toRemote(ev) {
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const w = canvas.width || lastW || 1, h = canvas.height || lastH || 1
    return { x: Math.max(0, Math.min(w - 1, Math.round((ev.clientX - rect.left) * (w / Math.max(1, rect.width))))), y: Math.max(0, Math.min(h - 1, Math.round((ev.clientY - rect.top) * (h / Math.max(1, rect.height))))) }
  }
  function sendInput(event) { const s = RDK_STORE.getSnapshot(); if (s.vnc && s.vnc.viewOnly) return; RDK_STORE.send({ type: 'vnc-input', deviceId: s.selectedId || attachedDevice, event }) }

  // DOM event binding on the canvas is done by the RdkVncView React component (onPointerDown etc.) which calls these helpers.
  return { attach, detach, attached, setCanvas, onFrame, onControl, onStatus, onSocketClosed, toRemote, sendInput }
})()