/* RDK overlays — device / flash-confirm modals and toasts, rendered in the frame-wide `shell.overlay` seat.
 * (Moved out of the former full-page panel; same behaviour, now independent of the right-sidebar tab bodies.)
 */
const RDK_OVERLAYS = (() => {
  const h = (...a) => React.createElement(...a)
  const t = (k, vars) => RDKI18N.t(k, vars)
  const I = RDK_ICONS
  function focusDomId(id) { try { if (typeof document !== 'undefined' && document && typeof document.getElementById === 'function') { const el = document.getElementById(id); if (el && typeof el.focus === 'function') el.focus() } } catch { /* ignore */ } }

function StorageLine({ snap }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), I = RDK_ICONS
  const st = snap && snap.state && snap.state.storage
  const warn = !!(st && st.secure === false)
  return h('div', { className: 'rdk-storage' },
    h(I.Key, { size: 13 }),
    h('span', null, t('storage.localOnly')),
    st && st.mode ? h('span', null, ' · ', warn ? t('storage.permsWarn', { mode: st.mode }) : t('storage.permsOk', { mode: st.mode })) : null)
}

/* ───────────── Modals ───────────── */
function RdkModal({ snap }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const { Button, Alert, Field } = RDK_UI; const I = RDK_ICONS
  const m = snap.modal || { type: 'flashConfirm' }; const ref = React.useRef(null)
  useEffect(() => { const onKey = (e) => { if (e.key === 'Escape') { store.set({ modal: null }); store.setSection('flash', { confirm: false }) } }; window.addEventListener('keydown', onKey); if (ref.current) { const first = ref.current.querySelector('input,textarea,select,button'); if (first) try { first.focus() } catch { /* ignore */ } } return () => window.removeEventListener('keydown', onKey) }, [m && m.type])
  const close = () => { store.set({ modal: null }); store.setSection('flash', { confirm: false, confirmText: '', err: '' }) }
  if (m.type === 'add') return h(DeviceForm, { modal: m, mode: 'add', ref })
  if (m.type === 'edit') return h(DeviceForm, { modal: m, mode: 'edit', ref })
  if (m.type === 'clear-secret') return h('div', { className: 'rdk-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) close() } }, h('div', { className: 'rdk-modal', role: 'alertdialog', 'aria-modal': true, 'aria-label': t('storage.clearDevice'), ref },
    h('div', { className: 'rdk-modal-head' }, h(I.Key, { size: 22 }), h('div', { className: 'rdk-grow' }, h('strong', { style: { fontSize: 16 } }, t('storage.clearDevice') + ' · ' + (m.name || '')))),
    h('p', { className: 'rdk-muted', style: { margin: 0 } }, t('storage.clearDeviceConfirm')),
    h('div', { className: 'rdk-row', style: { justifyContent: 'flex-end' } }, h(Button, { onClick: close }, t('common.cancel')), h(Button, { variant: 'danger solid', icon: I.Trash, onClick: async () => { try { await store.clearDeviceSecret(m.id); close() } catch { /* notice shown */ } } }, t('storage.confirmClear')))))
  if (m.type === 'clear-all-secrets') return h('div', { className: 'rdk-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) close() } }, h('div', { className: 'rdk-modal', role: 'alertdialog', 'aria-modal': true, 'aria-label': t('storage.clearAll'), ref },
    h('div', { className: 'rdk-modal-head' }, h(I.Key, { size: 22 }), h('div', { className: 'rdk-grow' }, h('strong', { style: { fontSize: 16 } }, t('storage.clearAll')))),
    h('p', { className: 'rdk-muted', style: { margin: 0 } }, t('storage.clearAllConfirm')),
    h('div', { className: 'rdk-row', style: { justifyContent: 'flex-end' } }, h(Button, { onClick: close }, t('common.cancel')), h(Button, { variant: 'danger solid', icon: I.Trash, onClick: async () => { try { await store.clearAllSecrets(); close() } catch { /* notice shown */ } } }, t('storage.confirmClear')))))
  if (m.type === 'remove') return h('div', { className: 'rdk-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) close() } }, h('div', { className: 'rdk-modal', role: 'dialog', 'aria-modal': true, 'aria-label': t('common.delete'), ref },
    h('div', { className: 'rdk-modal-head' }, h(I.Trash, { size: 22 }), h('div', { className: 'rdk-grow' }, h('strong', { style: { fontSize: 16 } }, t('common.delete') + ' · ' + m.name))),
    h('p', { className: 'rdk-muted', style: { margin: 0 } }, t('devices.removeConfirm')),
    h('div', { className: 'rdk-row', style: { justifyContent: 'flex-end' } }, h(Button, { onClick: close }, t('common.cancel')), h(Button, { variant: 'danger solid', icon: I.Trash, onClick: () => store.removeDevice(m.id) }, t('common.delete')))))
  if (m.type === 'flashConfirm') {
    const f = snap.flash; const tg = (f.targets || []).find(x => x.id === f.targetId)
    if (!tg) return null
    return h('div', { className: 'rdk-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) close() } }, h('div', { className: 'rdk-modal', role: 'alertdialog', 'aria-modal': true, 'aria-label': t('flash.confirm.title'), ref },
      h('div', { className: 'rdk-modal-head' }, h('span', { style: { color: 'var(--rdk-danger)' } }, h(I.Card, { size: 24 })), h('div', { className: 'rdk-grow' }, h('strong', { style: { fontSize: 16 } }, t('flash.confirm.title')))),
      h(Alert, { tone: 'err' }, t('flash.confirm.body', { target: `${tg.name} (${tg.node})`, size: RDK_UI.fmtBytes(tg.size) })),
      h('div', { className: 'rdk-small' }, t('flash.confirm.image'), h('span', { className: 'rdk-mono' }, typeof f.image === 'string' ? f.image : (f.image ? f.image.name : '—'))),
      h(Field, { label: t('flash.confirm.type', { id: tg.id }) }, h('input', { className: 'rdk-input rdk-mono', autoComplete: 'off', value: f.confirmText || '', onChange: (e) => store.setSection('flash', { confirmText: e.target.value }), placeholder: tg.id })),
      f.confirmText && f.confirmText !== tg.id ? h('div', { className: 'rdk-small', style: { color: 'var(--rdk-danger)' } }, t('flash.confirm.mismatch')) : null,
      f.err ? h(Alert, { tone: 'err' }, f.err) : null,
      h('div', { className: 'rdk-row', style: { justifyContent: 'flex-end' } }, h(Button, { onClick: close }, t('common.cancel')), h(Button, { variant: 'danger solid', icon: I.Card, disabled: !!f.busy || f.confirmText !== tg.id, onClick: () => store.startFlash(false) }, t('flash.start.real')))))
  }
  return null
}

function DeviceForm({ modal, mode, ref }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const { Button, Alert, Field } = RDK_UI; const I = RDK_ICONS
  const [f, setF] = React.useState({ name: modal.name || '', host: modal.host || '', port: modal.port || '22', username: modal.username || 'root', password: '', privateKey: '', passphrase: '', modelOverride: modal.modelOverride || '' })
  const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false)
  const [hostErr, setHostErr] = React.useState(''); const [portErr, setPortErr] = React.useState('')
  const [savedDevice, setSavedDevice] = React.useState(null); const [savedReason, setSavedReason] = React.useState('')
  const on = (k) => (e) => {
    const val = e.target.value
    setF(s => ({ ...s, [k]: val }))
    if (k === 'host' && hostErr) { const i = RDK_UI.hostIssue(val); setHostErr(i === 'empty' ? '' : i === 'invalid' ? t('form.hostInvalid') : '') }
    if (k === 'port' && portErr) setPortErr(RDK_UI.portIssue(val) ? t('form.portInvalid') : '')
    if (err) setErr('')
  }
  const close = () => store.set({ modal: null })
  const validate = () => {
    let first = null
    if (mode === 'add') {
      const issue = RDK_UI.hostIssue(f.host)
      if (issue === 'empty') { setHostErr(t('form.hostRequired')); first = 'rdk-form-host' }
      else if (issue === 'invalid') { setHostErr(t('form.hostInvalid')); first = 'rdk-form-host' }
      else setHostErr('')
    } else setHostErr('')
    if (RDK_UI.portIssue(f.port)) { setPortErr(t('form.portInvalid')); if (!first) first = 'rdk-form-port' }
    else setPortErr('')
    if (first) { setTimeout(() => focusDomId(first), 0); return false }
    return true
  }
  const focusForError = (e) => {
    const code = String((e && e.code) || '')
    if (/host/.test(code) && mode === 'add') focusDomId('rdk-form-host')
    else if (/port/.test(code)) focusDomId('rdk-form-port')
    else focusDomId('rdk-form-password')
  }
  const retryConnect = async () => {
    if (!savedDevice || busy) return
    setBusy(true)
    try {
      // A freshly typed secret updates the already-saved device — never create a second device record on retry.
      const patch = {}
      if (f.password) patch.password = f.password
      if (f.privateKey) patch.privateKey = f.privateKey
      if (f.passphrase) patch.passphrase = f.passphrase
      if (Object.keys(patch).length) { await store.api('devices/update', { id: savedDevice.id, patch }); await store.loadState() }
      await store.connectDevice(savedDevice.id)
      setSavedDevice(null); setSavedReason(''); close()
    }
    catch (e) { setSavedReason(RDK_UI.errorText(e)); focusDomId('rdk-form-password') }
    finally { setBusy(false) }
  }
  const submit = async (connect) => {
    if (busy) return
    if (savedDevice) { if (connect) await retryConnect(); return }
    setErr(''); setSavedDevice(null); setSavedReason('')
    if (!validate()) return
    setBusy(true)
    try {
      if (mode === 'add') {
        const payload = { host: f.host.trim(), port: Number(f.port) || 22, username: f.username.trim() || 'root', password: f.password, privateKey: f.privateKey || undefined, passphrase: f.passphrase || undefined, name: f.name.trim() || f.host.trim() }
        await store.addDevice(payload, connect)
        close()
      } else {
        const patch = {}; for (const k of ['name', 'username', 'modelOverride']) if (f[k] !== undefined) patch[k] = f[k]; if (String(f.port) !== String(modal.port)) patch.port = f.port; if (f.password) patch.password = f.password; if (f.privateKey) patch.privateKey = f.privateKey; if (f.passphrase) patch.passphrase = f.passphrase; if (patch.name !== undefined && !String(patch.name).trim()) delete patch.name
        await store.updateDevice(modal.id, patch)
        close()
      }
    } catch (e) {
      if (e && e.device) {
        setSavedDevice(e.device); setSavedReason(RDK_UI.errorText(e)); setF(s => ({ ...s, password: '' }))
        focusDomId('rdk-form-password')
      } else { setErr(RDK_UI.errorText(e)); focusForError(e) }
    } finally { setBusy(false) }
  }
  return h('div', { className: 'rdk-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) close() } }, h('form', { className: 'rdk-modal', role: 'dialog', 'aria-modal': true, 'aria-label': t(mode === 'add' ? 'add.title' : 'edit.title'), ref, onSubmit: (e) => { e.preventDefault(); submit(true) } },
    h('div', { className: 'rdk-modal-head' }, h(I.Board, { size: 24 }), h('div', { className: 'rdk-grow' }, h('strong', { style: { fontSize: 16 } }, t(mode === 'add' ? 'add.title' : 'edit.title')), h('div', { className: 'rdk-small rdk-muted' }, t(mode === 'add' ? 'add.subtitle' : 'edit.keepSecret'))), h(Button, { size: 'sm', variant: 'ghost', icon: I.X, onClick: close, 'aria-label': t('common.close') })),
    err ? h(Alert, { tone: 'err' }, err) : null,
    savedDevice ? h(Alert, { tone: 'err' }, h('div', null, t('overview.savedButFailed', { name: savedDevice.name, reason: savedReason })),
      h('div', { className: 'rdk-row wrap', style: { marginTop: 8, gap: 8 } },
        h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, type: 'button', disabled: busy, onClick: retryConnect }, busy ? t('hero.connecting') : t('overview.retryConnect')),
        h(Button, { size: 'sm', type: 'button', onClick: () => { setSavedDevice(null); setSavedReason(''); close() } }, t('overview.closeForm')))) : null,
    h('div', { className: 'rdk-row wrap' }, h('div', { className: 'rdk-grow' }, h(Field, { label: t('add.host'), htmlFor: 'rdk-form-host', error: hostErr, errorId: 'rdk-form-host-err' }, h('input', { className: 'rdk-input', id: 'rdk-form-host', name: 'rdk-host', autoComplete: 'off', spellCheck: false, placeholder: t('hero.ipPlaceholder'), value: f.host, onChange: on('host'), onBlur: () => { if (mode !== 'add') return; const i = RDK_UI.hostIssue(f.host); setHostErr(i === 'invalid' ? t('form.hostInvalid') : '') }, disabled: mode === 'edit', 'aria-invalid': hostErr ? 'true' : undefined, 'aria-describedby': hostErr ? 'rdk-form-host-err' : undefined }))), h('div', { style: { width: 96 } }, h(Field, { label: t('add.port'), htmlFor: 'rdk-form-port', error: portErr, errorId: 'rdk-form-port-err' }, h('input', { className: 'rdk-input', id: 'rdk-form-port', inputMode: 'numeric', value: f.port, onChange: on('port'), 'aria-invalid': portErr ? 'true' : undefined, 'aria-describedby': portErr ? 'rdk-form-port-err' : undefined }))), h('div', { style: { width: 120 } }, h(Field, { label: t('add.user'), htmlFor: 'rdk-form-user' }, h('input', { className: 'rdk-input', id: 'rdk-form-user', autoComplete: 'username', value: f.username, onChange: on('username') })))),
    h(Field, { label: t('add.name'), htmlFor: 'rdk-form-name' }, h('input', { className: 'rdk-input', id: 'rdk-form-name', placeholder: t('common.optional'), value: f.name, onChange: on('name') })),
    h(Field, { label: t('add.password') + (mode === 'edit' ? ' — ' + t('edit.keepSecret') : ''), htmlFor: 'rdk-form-password' }, h(RDK_UI.PasswordInput, { id: 'rdk-form-password', name: 'rdk-password', autoComplete: mode === 'edit' ? 'off' : 'new-password', value: f.password, onChange: on('password'), placeholder: mode === 'add' ? t('form.passwordPlaceholder') : '', 'aria-label': t('add.password') })),
    h('details', null, h('summary', { className: 'rdk-small rdk-muted', style: { cursor: 'pointer' } }, t('add.key')), h('div', { style: { marginTop: 8 } }, h(Field, { label: 'PEM' }, h('textarea', { className: 'rdk-area', rows: 4, spellCheck: false, value: f.privateKey, onChange: on('privateKey'), autoComplete: 'off' })), h('div', { style: { marginTop: 8 } }, h(Field, { label: t('add.passphrase') }, h('input', { className: 'rdk-input', type: 'password', autoComplete: 'off', value: f.passphrase, onChange: on('passphrase') }))))),
    mode === 'edit' ? h(Field, { label: t('profile.board') }, h('select', { className: 'rdk-select', value: f.modelOverride, onChange: on('modelOverride') }, h('option', { value: '' }, t('form.autoDetect')), ((RDK_STORE.getSnapshot().state && RDK_STORE.getSnapshot().state.models) || []).map(b => h('option', { key: b.id, value: b.id }, b.label)))) : null,
    mode === 'edit' ? h('div', { style: { marginTop: -4 } }, h(StorageLine, { snap: RDK_STORE.getSnapshot() })) : null,
    h('div', { className: 'rdk-row', style: { justifyContent: 'flex-end', marginTop: 4, flexWrap: 'wrap' } },
      mode === 'edit' && modal.hasSecret ? h(Button, { variant: 'ghost', size: 'sm', icon: I.Key, type: 'button', onClick: () => store.set({ modal: { type: 'clear-secret', id: modal.id, name: modal.name } }) }, t('storage.clearDevice')) : null,
      h('span', { className: 'rdk-grow' }),
      h(Button, { onClick: close, type: 'button' }, t('common.cancel')),
      mode === 'add' ? h(Button, { icon: I.Check, disabled: busy, onClick: () => submit(false), type: 'button' }, t('add.submitOnly')) : null,
      mode === 'add' ? h(Button, { variant: 'primary', icon: busy ? undefined : I.Power, type: 'submit', disabled: busy }, busy ? h('span', { className: 'rdk-spin' }) : null, busy ? t('add.solving') : t('add.submit')) : h(Button, { variant: 'primary', icon: busy ? undefined : I.Check, type: 'submit', disabled: busy }, busy ? h('span', { className: 'rdk-spin' }) : null, busy ? t('common.busy') : t('edit.save')))))
}

  /** Frame-wide overlay root: modal (device forms, confirmations) + toast stack. Rendered in `shell.overlay`. */
  function RdkOverlays() {
    const store = RDK_STORE
    const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    const showModal = snap.modal || (snap.flash && snap.flash.confirm)
    return h('div', { className: 'rdk-page rdk-overlay', 'data-rdk-overlay': 'true' },
      RDK_VIEWS.BoardMenu ? h(RDK_VIEWS.BoardMenu) : null,
      showModal ? h(RdkModal, { snap }) : null,
      snap.notices.map(n => h('div', { key: n.id, className: 'rdk-toast', role: n.isErr ? 'alert' : 'status', style: n.isErr ? { borderColor: 'var(--rdk-danger)' } : null }, n.text)))
  }

  return { RdkOverlays, RdkModal, DeviceForm, StorageLine }
})()
