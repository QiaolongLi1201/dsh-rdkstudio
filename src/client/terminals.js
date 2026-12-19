/* RDK_TERMINALS — xterm.js instances for interactive SSH shells streamed over the workbench WebSocket. */
const RDK_TERMINALS = (() => {
  const terms = new Map() // id -> { term, fit, host, opened, pending: [] }
  let activeId = null
  let assetsLoaded = null

  /** xterm.js is not a DSH baseline module; load the vendored UMD build from the public Host API instead. */
  function ensureAssets() {
    if (globalThis.Terminal) return Promise.resolve(true)
    if (assetsLoaded) return assetsLoaded
    assetsLoaded = (async () => {
      try {
        if (typeof document !== 'undefined' && !document.getElementById('rdkstudio-xterm-css')) {
          const link = document.createElement('link'); link.id = 'rdkstudio-xterm-css'; link.rel = 'stylesheet'; link.href = 'api/rdkstudio/vendor/xterm.css'; document.head.appendChild(link)
        }
        const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => resolve(true); s.onerror = () => reject(new Error('failed to load ' + src)); document.head.appendChild(s) })
        await load('api/rdkstudio/vendor/xterm.js')
        await load('api/rdkstudio/vendor/addon-fit.js')
        return !!globalThis.Terminal
      } catch (e) { assetsLoaded = null; console.warn('[rdkstudio] terminal assets', e); return false }
    })()
    return assetsLoaded
  }

  async function prepare() { // called when the Terminal tab decides to create a shell
    const ok = await ensureAssets()
    if (!ok) RDK_STORE.pushNotice(RDKI18N.t('notify.terminalAssetsFailed'), true)
    return ok
  }

  function create(id) {
    const XTerm = globalThis.Terminal || (globalThis.window && globalThis.window.Terminal)
    const Fit = (globalThis.FitAddon && globalThis.FitAddon.FitAddon) || (globalThis.FitAddon && globalThis.FitAddon)
    if (!XTerm) return null
    const term = new XTerm({ cursorBlink: true, fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)', fontSize: 13, lineHeight: 1.25, scrollback: 4000, allowProposedApi: true, theme: { background: '#00000000', foreground: '#d4d4d4', cursor: '#d4d4d4', selectionBackground: '#3a6ea566' }, convertEol: false })
    let fit = null
    if (Fit) { try { fit = new Fit(); term.loadAddon(fit) } catch { fit = null } }
    const entry = { term, fit, opened: false, pending: [], host: null, id }
    term.onData((data) => { RDK_STORE.send({ type: 'shell-input', id, data }) })
    term.onResize(({ cols, rows }) => { RDK_STORE.send({ type: 'shell-resize', id, cols, rows }) })
    terms.set(id, entry)
    return entry
  }
  function mount(id, hostEl) {
    const e = terms.get(id); if (!e || !hostEl) return
    if (e.opened) {
      // The terminal already owns DOM; if React mounted a fresh host, re-attach the same element (keeps scrollback & state).
      if (e.term.element && hostEl.childElementCount === 0) hostEl.appendChild(e.term.element)
      e.host = hostEl; return
    }
    e.host = hostEl
    try { e.term.open(hostEl); e.opened = true } catch (err) { console.warn('[rdkstudio] xterm open', err) }
    for (const d of e.pending.splice(0)) { try { e.term.write(d) } catch { /* ignore */ } }
  }
  function fit(id) {
    const e = terms.get(id); if (!e || !e.opened || !e.host) return
    try { if (e.fit) e.fit.fit(); else { const cols = Math.max(40, Math.floor((e.host.clientWidth - 16) / 8)); const rows = Math.max(10, Math.floor((e.host.clientHeight - 16) / 16)); e.term.resize(cols, rows) } } catch { /* ignore */ }
    try { e.term.focus() } catch { /* ignore */ }
  }
  function onData(msg) {
    if (msg.closed) { RDK_STORE.pushNotice(RDKI18N.t('term.closed') + (msg.id ? ` (${msg.id})` : '')); return }
    const e = terms.get(msg.id); if (!e) return
    if (e.opened) { try { e.term.write(msg.data) } catch { /* ignore */ } } else e.pending.push(msg.data)
  }
  async function open(deviceId) {
    const s = RDK_STORE.getSnapshot()
    const cols = 120, rows = 32
    const r = await RDK_STORE.api('shell/open', { deviceId, cols, rows })
    create(r.id)
    return r
  }
  function close(id) { const e = terms.get(id); if (e) { try { e.term.dispose() } catch { /* ignore */ } terms.delete(id) } RDK_STORE.send({ type: 'shell-close', id }) }
  function setActive(id) { activeId = id }
  function resizeAll() { for (const id of terms.keys()) fit(id) }
  function write(id, data) { const e = terms.get(id); if (e && e.opened) { try { e.term.write(data) } catch { /* ignore */ } } }
  return { terms, mount, fit, onData, open, close, setActive, resizeAll, write, prepare, ensureAssets }
})()