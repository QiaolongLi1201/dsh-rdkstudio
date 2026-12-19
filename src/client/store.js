// Bridge to the DSH client: the right-sidebar controller (tab navigation) is attached by client-main once available.
const RDK_PANEL_EVENTS = (() => {
  const ev = {
    sidebarRight: null,
    onSelectedDeviceChanged: (sel, prev) => {
      RDK_VNC_STREAM.detach()
      RDK_STORE.setSection('vnc', { env: null, envLoading: false, size: null, error: '', lastDisconnect: '', connecting: false })
      const s = RDK_STORE.getSnapshot()
      const own = (s.shellTabs || []).filter(t => t.deviceId === sel)
      const active = own.length ? own[0].id : null
      RDK_STORE.set({ activeShell: active })
      if (active) { RDK_TERMINALS.setActive(active); setTimeout(() => RDK_TERMINALS.fit(active), 50) } else RDK_TERMINALS.setActive(null)
    },
    onActiveShell: (id) => { RDK_TERMINALS.setActive(id); if (id) setTimeout(() => RDK_TERMINALS.fit(id), 30) },
  }
  return ev
})()

/* RdkStore — client-side state shared by the right-sidebar RDK tab views, overlays and socket client. */
const RDK_STORE = (() => {
  const MAX_WS_ATTEMPTS = 6
  const EMPTY_FILES = { path: '/', entries: [], loading: false, err: '', preview: null, previewName: '', previewLoading: false, previewTruncated: false, uploadLocal: '', uploadRemote: '', downloadPath: '', busy: false, msg: '', loadedForDevice: null, seq: 0 }
  const EMPTY_DEV = { action: null, loading: false, result: null, err: '', mode: 'tros', seq: 0 }
  const initial = {
    phase: 'loading', error: '', state: null, ws: 'idle', wsAttempt: 0, modal: null, chipMenu: null,
    selectedId: null, notices: [], shellTabs: [], activeShell: null,
    flash: { mode: 'tf', images: [], targets: [], caps: null, image: null, targetId: null, board: 'auto', dryRun: false, verifyMb: 4, inspect: null, inspectError: '', inspectPath: '', busy: false, err: '', confirm: false, confirmText: '', loading: false, loaded: false },
    vnc: { connecting: false, password: '', quality: 70, fit: true, viewOnly: false, env: null, envLoading: false, size: null, error: '', lastDisconnect: '', frameAt: 0, seq: 0 },
    files: { byDevice: {} },
    dev: { byDevice: {}, loading: {} },
    profileBusy: false, profileErr: '', localeRev: 0,
  }
  let snapshot = initial
  const listeners = new Set()
  const apiBase = 'api/rdkstudio'
  function set(patch) {
    const next = typeof patch === 'function' ? patch(snapshot) : patch
    snapshot = { ...snapshot, ...next }
    for (const fn of listeners) { try { fn() } catch (e) { console.error('[rdkstudio] listener', e) } }
  }
  function setSection(section, patch) { set(s => ({ [section]: { ...s[section], ...(typeof patch === 'function' ? patch(s[section], s) : patch) } })) }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }
  function getSnapshot() { return snapshot }
  function setLocale() { set(s => ({ localeRev: (s.localeRev || 0) + 1 })) }

  /** Per-device file browser views (falls back to a blank view for a device that was never loaded). */
  function filesFor(snap) { const s = snap || snapshot; return (s && s.files && s.files.byDevice && s.files.byDevice[s.selectedId]) || EMPTY_FILES }
  function devFor(snap) { const s = snap || snapshot; return (s && s.dev && s.dev.byDevice && s.dev.byDevice[s.selectedId]) || EMPTY_DEV }
  function setFiles(deviceId, patch) {
    if (!deviceId) return
    set(s => {
      const by = s.files.byDevice || {}
      const cur = by[deviceId] || EMPTY_FILES
      const next = typeof patch === 'function' ? patch(cur) : patch
      return { files: { ...s.files, byDevice: { ...by, [deviceId]: { ...cur, ...next } } } }
    })
  }
  function setDev(deviceId, patch) {
    if (!deviceId) return
    set(s => {
      const by = s.dev.byDevice || {}
      const cur = by[deviceId] || EMPTY_DEV
      const next = typeof patch === 'function' ? patch(cur) : patch
      return { dev: { ...s.dev, byDevice: { ...by, [deviceId]: { ...cur, ...next } } } }
    })
  }

  async function api(path, body) {
    const opts = body === undefined ? { method: 'GET', credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    let res
    try { res = await fetch(`${apiBase}/${path}`, opts) } catch (e) {
      const err = new Error(RDKI18N.t('error.cannotReachService') + (e && e.message ? e.message : e))
      err.code = 'rdk/network'
      throw err
    }
    if (!res.ok) { const err = new Error(`HTTP ${res.status}`); err.code = 'http/' + res.status; throw err }
    let data
    try { data = await res.json() } catch { throw new Error('Invalid response') }
    if (!data.ok) { const err = new Error(data.error && data.error.message ? data.error.message : 'Unknown error'); err.code = data.error && data.error.code; throw err }
    return data.value
  }

  // ── WebSocket with bounded exponential backoff and a manual retry ──
  let ws = null, wsTimer = null, wsClosed = false, wsAttempts = 0, wsGaveUp = false

  function wsRetryLater() {
    if (wsTimer) return
    wsTimer = setTimeout(() => {
      wsTimer = null
      if (wsClosed || listeners.size === 0) return
      connectSocket()
    }, Math.min(1000 * Math.pow(2, Math.max(0, wsAttempts - 1)), 10000))
  }

  function connectSocket() {
    wsClosed = false
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return
    let target = null
    try {
      const conn = globalThis.__RDK_DSH_CONNECTION__
      if (conn && typeof conn.openWebSocket === 'function') target = conn.openWebSocket('/api/rdkstudio/ws')
    } catch { target = null }
    if ((!target && typeof location === 'undefined') || (!target && /^https?:$/.test(location.protocol))) {
      try {
        const u = new URL('/api/rdkstudio/ws', document.baseURI)
        u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
        target = new WebSocket(u.href)
      } catch { target = null }
    }
    if (!target) {
      if (wsAttempts >= MAX_WS_ATTEMPTS) { wsGaveUp = true; set({ ws: 'gaveup', wsAttempt: wsAttempts }); return }
      wsAttempts++
      wsGaveUp = false
      set({ ws: 'reconnecting', wsAttempt: wsAttempts })
      wsRetryLater()
      return
    }
    ws = target
    if (snapshot.ws !== 'open' && snapshot.ws !== 'reconnecting') set({ ws: 'connecting' })
    const add = (name, fn) => { if (typeof target.addEventListener === 'function') target.addEventListener(name, fn); else if (typeof target.on === 'function') target.on(name, fn); else target['on' + name] = fn }
    add('open', () => {
      if (ws !== target) return
      wsAttempts = 0; wsGaveUp = false
      set({ ws: 'open', wsAttempt: 0 })
      try { target.send(JSON.stringify({ type: 'subscribe', channels: ['state', 'vnc', 'jobs', 'shell'] })) } catch { /* ignore */ }
      try { if (RDK_VNC_STREAM.attached()) target.send(JSON.stringify({ type: 'vnc-attach', deviceId: snapshot.selectedId })) } catch { /* ignore */ }
      // Catch up on any state missed while the socket was down.
      loadState().catch(() => {})
    })
    add('close', () => {
      if (ws !== target) return
      ws = null
      RDK_VNC_STREAM.onSocketClosed()
      if (wsClosed || listeners.size === 0) return
      if (wsAttempts >= MAX_WS_ATTEMPTS) { wsGaveUp = true; set({ ws: 'gaveup', wsAttempt: wsAttempts }); return }
      wsAttempts++
      set({ ws: 'reconnecting', wsAttempt: wsAttempts })
      wsRetryLater()
    })
    add('error', () => { if (ws !== target) return; if (snapshot.ws !== 'gaveup') set({ ws: 'error', wsAttempt: wsAttempts }) })
    add('message', (ev) => { const data = ev && ev.data !== undefined ? ev.data : ev; handleMessage(data) })
  }

  /** Manual retry from the UI banner: reset the backoff and reconnect immediately. */
  function retrySocket() {
    if (wsTimer) { clearTimeout(wsTimer); wsTimer = null }
    wsAttempts = 0; wsGaveUp = false; wsClosed = false
    try { if (ws && ws.close) { const old = ws; ws = null; old.close() } } catch { /* ignore */ }
    connectSocket()
  }

  function disconnectSocket() {
    wsClosed = true; wsAttempts = 0; wsGaveUp = false
    if (wsTimer) { clearTimeout(wsTimer); wsTimer = null }
    try { if (ws && ws.close) { const old = ws; ws = null; old.close() } } catch { /* ignore */ }
    ws = null
  }

  function send(obj) { if (!ws) return false; try { ws.send(JSON.stringify(obj)); return true } catch { return false } }

  async function handleMessage(raw) {
    if (typeof Blob !== 'undefined' && raw instanceof Blob) { raw.arrayBuffer().then(ab => RDK_VNC_STREAM.onFrame(ab)); return }
    if (raw instanceof ArrayBuffer) { RDK_VNC_STREAM.onFrame(raw); return }
    if (ArrayBuffer.isView(raw)) { const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength); RDK_VNC_STREAM.onFrame(ab); return }
    if (typeof raw === 'string' && raw.length && raw.charCodeAt(0) === 0) { const b = Uint8Array.from(raw, c => c.charCodeAt(0) & 0xff); RDK_VNC_STREAM.onFrame(b.buffer); return }
    if (raw && typeof raw === 'object' && raw.type === undefined && typeof raw.data !== 'undefined') raw = raw.data
    if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { return } }
    if (!raw || typeof raw !== 'object') return
    const msg = raw
    if (msg.type === 'state') { onState(msg.state) }
    else if (msg.type === 'vnc') { const v = msg.vnc || {}; if (!v.deviceId || v.deviceId === snapshot.selectedId || v.state === 'idle') RDK_VNC_STREAM.onStatus(msg.vnc) }
    else if (msg.type === 'frame' || msg.type === 'size' || msg.type === 'bell' || msg.type === 'error' || msg.type === 'closed' || msg.type === 'server-clipboard') { RDK_VNC_STREAM.onControl(msg) }
    else if (msg.type === 'job') { if (msg.job.state === 'error' && msg.job.error) setSection('flash', { err: RDKI18N.errorText({ code: msg.job.errorCode, message: msg.job.error }) }); onStatePatchJobs(msg.job); setSection('flash', { busy: msg.job.state === 'running' }) }
    else if (msg.type === 'shell') { RDK_TERMINALS.onData(msg) }
    else if (msg.type === 'transfer') {
      const fid = msg.deviceId || snapshot.selectedId
      if (fid) setFiles(fid, { msg: `${msg.direction === 'upload' ? '↑' : '↓'} ${msg.remotePath} ${msg.done ? '✓' : Math.round((msg.sent || 0) / 1048576) + ' MiB'}`, busy: !msg.done })
    }
  }
  function onStatePatchJobs(job) {
    const st = snapshot.state; if (!st) return
    const jobs = (st.jobs || []).filter(j => j.id !== job.id).concat([job]).sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))
    set({ state: { ...st, jobs } })
  }
  function onState(st) {
    if (!st) return
    const prevSel = snapshot.selectedId
    const sel = prevSel && st.devices.some(d => d.id === prevSel) ? prevSel : (st.lastDeviceId && st.devices.some(d => d.id === st.lastDeviceId) ? st.lastDeviceId : (st.devices[0] ? st.devices[0].id : null))
    set({ state: st, phase: 'ready', error: '', selectedId: sel })
    if (sel !== prevSel) RDK_PANEL_EVENTS.onSelectedDeviceChanged(sel, prevSel)
  }

  async function loadState() {
    try { const st = await api('state'); onState(st); set({ phase: 'ready', error: '' }); return st }
    catch (e) { set({ phase: snapshot.state ? 'ready' : 'error', error: RDKI18N.errorText(e) }); throw e }
  }

  async function refreshFlash() {
    setSection('flash', { loading: true, err: '' })
    try {
      const [caps, targets, images] = await Promise.all([api('flash/caps'), api('flash/targets'), api('flash/images')])
      setSection('flash', s => ({ loading: false, caps, loaded: true, targets: targets.targets || [], images: images.images || [], targetId: s.targetId && (targets.targets || []).some(t => t.id === s.targetId) ? s.targetId : null }))
    } catch (e) { setSection('flash', { loading: false, err: RDKI18N.errorText(e) }) }
  }
  async function refreshTargets() { try { const r = await api('flash/targets'); setSection('flash', { targets: r.targets || [] }) } catch (e) { setSection('flash', { err: RDKI18N.errorText(e) }) } }
  async function refreshImages() { try { const r = await api('flash/images'); setSection('flash', { images: r.images || [] }) } catch (e) { setSection('flash', { err: RDKI18N.errorText(e) }) } }

  async function startFlash(dryRun) {
    const f = snapshot.flash
    if (!f.image) { setSection('flash', { err: RDKI18N.t('flash.noImage') }); return }
    if (!dryRun && !f.targetId) { setSection('flash', { err: RDKI18N.t('flash.noTarget') }); return }
    setSection('flash', { busy: true, err: '' })
    try {
      const job = await api('flash/start', { image: typeof f.image === 'string' ? f.image : f.image.path, targetId: f.targetId || undefined, board: f.board, dryRun: !!dryRun, verifyBytes: dryRun ? 0 : Math.round((Number(f.verifyMb) || 0) * 1048576), eject: false })
      onStatePatchJobs(job)
      setSection('flash', { busy: true, confirm: null, confirmText: '' })
    } catch (e) { setSection('flash', { busy: false, err: RDKI18N.errorText(e) }) }
  }
  async function cancelFlash(id) { try { const job = await api('flash/cancel', { id }); onStatePatchJobs(job); setSection('flash', { busy: false }) } catch (e) { setSection('flash', { err: RDKI18N.errorText(e) }) } }
  async function ejectFlash(targetId) { try { const r = await api('flash/eject', { targetId }); if (r && r.ok === false) setSection('flash', { err: r.output || RDKI18N.t('errorText.flash_eject_failed') }); await refreshTargets() } catch (e) { setSection('flash', { err: RDKI18N.errorText(e) }) } }

  // ── devices ──
  async function selectDevice(id) {
    set({ selectedId: id })
    try { await api('devices/select', { id }); await loadState() } catch (e) { pushNotice(RDKI18N.errorText(e), true) }
    RDK_PANEL_EVENTS.onSelectedDeviceChanged(id, null)
  }
  async function addDevice(input, connect) {
    const d = await api('devices', input)
    await loadState()
    set({ selectedId: d.id })
    RDK_PANEL_EVENTS.onSelectedDeviceChanged(d.id, null)
    if (connect) {
      try { await connectDevice(d.id) }
      catch (e) {
        // The device record is already saved: tell the caller which device so the form can offer "retry connection".
        const err = e instanceof Error ? e : new Error(String(e))
        if (err.device === undefined) err.device = d
        throw err
      }
    } else pushNotice(RDKI18N.t('notify.deviceSaved', { name: d.name }))
    return d
  }
  async function connectDevice(id) {
    try { const d = await api('devices/connect', { id }); await loadState(); pushNotice(RDKI18N.t('notify.connected', { name: d.name })); await probeDevice(id); return d }
    catch (e) { pushNotice(RDKI18N.errorText(e), true); throw e }
  }
  async function disconnectDevice(id) { try { await api('devices/disconnect', { id }); await loadState() } catch (e) { pushNotice(RDKI18N.errorText(e), true) } }
  async function probeDevice(id) {
    set({ profileBusy: true, profileErr: '' })
    try { await api('devices/probe', { id }); await loadState(); set({ profileBusy: false }) }
    catch (e) { set({ profileBusy: false, profileErr: RDKI18N.errorText(e) }) }
  }
  async function removeDevice(id) {
    try {
      await api('devices/remove', { id })
      set({ modal: null })
      await loadState()
      pushNotice(RDKI18N.t('notify.deviceRemoved'))
    } catch (e) { pushNotice(RDKI18N.errorText(e), true) }
  }
  async function updateDevice(id, patch) {
    try { await api('devices/update', { id, patch }); await loadState(); set({ modal: null }); pushNotice(RDKI18N.t('notify.saved')) }
    catch (e) { pushNotice(RDKI18N.errorText(e), true); throw e }
  }
  /** Remove the credentials stored on this machine for one device (the record stays; reconnect needs a new secret). */
  async function clearDeviceSecret(id) {
    try { const d = await api('devices/clear-secret', { id }); await loadState(); pushNotice(RDKI18N.t('storage.cleared', { name: d && d.name ? d.name : '' })); return d }
    catch (e) { pushNotice(RDKI18N.errorText(e), true); throw e }
  }
  async function clearAllSecrets() {
    try { const r = await api('devices/clear-all-secrets', {}); await loadState(); pushNotice(RDKI18N.t('storage.clearedAll')); return r }
    catch (e) { pushNotice(RDKI18N.errorText(e), true); throw e }
  }

  let noticeId = 0
  function pushNotice(text, isErr) { const id = ++noticeId; set(s => ({ notices: [...s.notices.slice(-2), { id, text: String(text), isErr: !!isErr }] })); setTimeout(() => { set(s => ({ notices: s.notices.filter(n => n.id !== id) })) }, isErr ? 7000 : 3800) }

  // ── shells (tabs carry their deviceId; the terminal view filters by the selected device) ──
  async function openShell(deviceId) {
    if (!deviceId) { pushNotice(RDKI18N.t('term.noDevice'), true); return }
    try {
      if (!(await RDK_TERMINALS.prepare())) return
      const r = await RDK_TERMINALS.open(deviceId)
      set(s => {
        let tabs = s.shellTabs.filter(x => x.id !== r.id).concat([{ id: r.id, deviceId, title: r.title || '' }])
        const counts = {}
        tabs = tabs.map(x => { counts[x.deviceId] = (counts[x.deviceId] || 0) + 1; return { ...x, title: RDKI18N.t('term.tab', { n: counts[x.deviceId] }) } })
        return { shellTabs: tabs, activeShell: r.id }
      })
      RDK_PANEL_EVENTS.onActiveShell(r.id)
    } catch (e) { pushNotice(RDKI18N.errorText(e), true) }
  }
  async function closeShell(id) {
    RDK_TERMINALS.close(id)
    set(s => {
      const tab = s.shellTabs.find(x => x.id === id)
      const tabs = s.shellTabs.filter(x => x.id !== id)
      const dev = tab ? tab.deviceId : s.selectedId
      let active = s.activeShell
      if (active === id) { const own = tabs.filter(x => x.deviceId === dev); active = own.length ? own[own.length - 1].id : null }
      setTimeout(() => RDK_PANEL_EVENTS.onActiveShell(active), 0)
      return { shellTabs: tabs, activeShell: active }
    })
  }
  function setActiveShell(id) { set({ activeShell: id }); RDK_PANEL_EVENTS.onActiveShell(id) }

  // ── files (per-device cache + request sequence so a slow response cannot overwrite a newer view) ──
  async function listFiles(path, deviceId) {
    const id = deviceId || snapshot.selectedId; if (!id) return
    const seq = ((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) + 1
    setFiles(id, { seq, loading: true, err: '', path, preview: null, previewName: '', previewTruncated: false })
    try {
      const r = await api('files/list', { id, path })
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return
      const entries = (r.entries || []).slice().sort((a, b) => (b.isDir ? 1 : 0) - (a.isDir ? 1 : 0) || a.name.localeCompare(b.name))
      setFiles(id, { loading: false, entries, path: r.path || path, loadedForDevice: id })
    } catch (e) {
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return
      setFiles(id, { loading: false, err: RDKI18N.errorText(e), entries: [] })
    }
  }
  async function readBoardFile(path, deviceId) {
    const id = deviceId || snapshot.selectedId; if (!id) return
    const seq = ((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) + 1
    setFiles(id, { seq, loading: false, previewLoading: true, previewName: path, preview: null, previewTruncated: false, err: '' })
    try {
      const r = await api('files/read', { id, path, maxBytes: 300000 })
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return
      setFiles(id, { previewLoading: false, preview: r.content, previewTruncated: !!r.truncated })
    } catch (e) {
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return
      setFiles(id, { previewLoading: false, err: RDKI18N.errorText(e) })
    }
  }
  async function saveBoardFile(path, content, deviceId) {
    const id = deviceId || snapshot.selectedId; if (!id) return false
    const seq = ((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) + 1
    setFiles(id, { seq, loading: false, busy: true, err: '', msg: '' })
    try {
      const r = await api('files/write', { id, path, content })
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return false
      setFiles(id, { busy: false, msg: RDKI18N.t('files.savedMsg', { path, bytes: r.bytes }) })
      pushNotice(RDKI18N.t('notify.savedPath', { path }))
      return true
    } catch (e) {
      if (((snapshot.files.byDevice[id] || EMPTY_FILES).seq || 0) !== seq) return false
      setFiles(id, { busy: false, err: RDKI18N.errorText(e) })
      return false
    }
  }
  async function uploadBoardFile() {
    const id = snapshot.selectedId; if (!id) return
    const f = snapshot.files.byDevice[id] || EMPTY_FILES
    if (!f.uploadLocal || !f.uploadRemote) { setFiles(id, { err: RDKI18N.t('files.needUploadPaths'), msg: '' }); return }
    setFiles(id, { busy: true, err: '', msg: RDKI18N.t('files.uploading') })
    try {
      const r = await api('files/upload', { id, localPath: f.uploadLocal, remotePath: f.uploadRemote })
      setFiles(id, { busy: false, msg: `↑ ${r.remotePath} (${r.bytes} B)` })
      pushNotice(RDKI18N.t('notify.uploaded', { path: r.remotePath }))
      refreshCurrentDir(id)
    } catch (e) { setFiles(id, { busy: false, err: RDKI18N.errorText(e), msg: '' }) }
  }
  async function downloadBoardFile(path, localPath) {
    const id = snapshot.selectedId; if (!id) return
    if (!localPath) { setFiles(id, { err: RDKI18N.t('files.needDownloadPath'), msg: '' }); return }
    setFiles(id, { busy: true, err: '', msg: RDKI18N.t('files.downloading') })
    try {
      const r = await api('files/download', { id, remotePath: path, localPath })
      setFiles(id, { busy: false, msg: `↓ ${r.localPath} (${r.bytes} B)` })
      pushNotice(RDKI18N.t('notify.downloaded', { path: r.localPath }))
    } catch (e) { setFiles(id, { busy: false, err: RDKI18N.errorText(e), msg: '' }) }
  }
  function refreshCurrentDir(deviceId) {
    const id = deviceId || snapshot.selectedId; if (!id) return
    const cur = snapshot.files.byDevice[id]
    if (cur && cur.path) listFiles(cur.path, id)
  }

  // ── VNC control via REST ──
  async function vncPrepare() { const id = snapshot.selectedId; if (!id) return; setSection('vnc', { envLoading: true, error: '' }); try { const r = await api('vnc/prepare', { deviceId: id }); setSection('vnc', { envLoading: false, env: r.output }) } catch (e) { setSection('vnc', { envLoading: false, error: RDKI18N.errorText(e) }) } }
  /** Open (or reveal) one of the plugin's right-sidebar tabs for the on-screen session. */
  function openSidebarTab(kind) {
    const ctrl = RDK_PANEL_EVENTS.sidebarRight
    if (ctrl && typeof ctrl.openTab === 'function') { ctrl.openTab(kind); return true }
    pushNotice(RDKI18N.t('error.cannotReachService'), true)
    return false
  }

  async function vncStart() {
    const id = snapshot.selectedId; const v = snapshot.vnc; if (!id) return
    setSection('vnc', { connecting: true, error: '', lastDisconnect: '' })
    try {
      const r = await api('vnc/start', { deviceId: id, password: v.password || undefined, quality: v.quality })
      if (r && r.state === 'error') { setSection('vnc', { connecting: false, error: RDKI18N.errorText({ code: r.errorCode, message: r.error || RDKI18N.t('vnc.error') }), lastDisconnect: '' }); return }
      set({ state: { ...snapshot.state, vnc: (snapshot.state.vnc || []).filter(x => x.deviceId !== id).concat([r]) } })
      RDK_VNC_STREAM.attach(id)
    } catch (e) { setSection('vnc', { connecting: false, error: RDKI18N.errorText(e), lastDisconnect: '' }) }
  }
  async function vncStop() { const id = snapshot.selectedId; if (!id) return; RDK_VNC_STREAM.detach(); try { await api('vnc/stop', { deviceId: id }) } catch (e) { pushNotice(RDKI18N.errorText(e), true) } setSection('vnc', { connecting: false, env: null, error: '', lastDisconnect: '' }); await loadState().catch(() => {}) }
  function vncQuality(q) { setSection('vnc', { quality: q }); if (snapshot.vnc && RDK_VNC_STREAM.attached()) send({ type: 'vnc-quality', deviceId: snapshot.selectedId, quality: q }) }
  function vncViewOnly(v) { setSection('vnc', { viewOnly: v }); if (RDK_VNC_STREAM.attached()) send({ type: 'vnc-viewonly', deviceId: snapshot.selectedId, viewOnly: v }) }

  // ── development checks (per-device results; stale responses are dropped) ──
  async function runDev(action) {
    const id = snapshot.selectedId; if (!id) { pushNotice(RDKI18N.t('agent.noDevice'), true); return }
    const seq = ((snapshot.dev.byDevice[id] || EMPTY_DEV).seq || 0) + 1
    setDev(id, { seq, action, loading: true, result: null, err: '' })
    try {
      const r = await api('ros', { deviceId: id, action })
      if (((snapshot.dev.byDevice[id] || EMPTY_DEV).seq || 0) !== seq) return
      setDev(id, { loading: false, result: { deviceId: id, action, ...r } })
    } catch (e) {
      if (((snapshot.dev.byDevice[id] || EMPTY_DEV).seq || 0) !== seq) return
      setDev(id, { loading: false, err: RDKI18N.errorText(e) })
    }
  }


  return { initial, set, setSection, setFiles, setDev, subscribe, getSnapshot, setLocale, filesFor, devFor, api, connectSocket, retrySocket, onState, disconnectSocket, send, loadState, refreshFlash, refreshTargets, refreshImages, startFlash, cancelFlash, ejectFlash, selectDevice, addDevice, connectDevice, disconnectDevice, probeDevice, removeDevice, updateDevice, clearDeviceSecret, clearAllSecrets, pushNotice, openShell, closeShell, setActiveShell, listFiles, readBoardFile, saveBoardFile, uploadBoardFile, downloadBoardFile, refreshCurrentDir, vncPrepare, vncStart, vncStop, vncQuality, vncViewOnly, runDev, MAX_WS_ATTEMPTS, EMPTY_FILES, EMPTY_DEV , openSidebarTab }
})()
