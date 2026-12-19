/* RDK Workbench — main React panel (no JSX; h() calls). */
const RDK_PANEL_EVENTS = (() => {
  const ev = {
    askDeepSeek: null,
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

function EmptyDevice({ icon, title, from }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), { Button, Empty } = RDK_UI, I = RDK_ICONS
  return h(Empty, { icon, title, hint: t('empty.noDeviceHint'), action: h(Button, { variant: 'primary', icon: I.Plus, onClick: () => RDK_STORE.set({ modal: { type: 'add', from: from || 'overview' } }) }, t('empty.goAdd')) })
}

function OfflineNotice({ name }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), { Button, Alert } = RDK_UI, I = RDK_ICONS
  return h(Alert, { tone: 'warn' }, h('div', { className: 'rdk-row wrap', style: { justifyContent: 'space-between', gap: 8 } },
    h('span', null, t('empty.offlineHint', { name: name || '' })),
    h(Button, { size: 'sm', icon: I.Board, onClick: () => RDK_STORE.set({ tab: 'devices' }) }, t('empty.goReconnect'))))
}

function RdkPanel() {
  const h = React.createElement
  const { useState, useEffect, useRef, useCallback } = React
  const store = RDK_STORE
  const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const t = (k, vars) => RDKI18N.t(k, vars)
  const { StateDot, Pill, Alert, Button, Field, KV, fmtBytes, fmtSpeed, fmtTime, Empty, cls } = RDK_UI
  const I = RDK_ICONS

  useEffect(() => {
    let cancelled = false
    store.loadState().then(() => { if (!cancelled) store.connectSocket() }).catch(() => { store.connectSocket() })
    return () => { cancelled = true }
  }, [])

  const devices = snap.state ? snap.state.devices : []
  const selected = devices.find(d => d.id === snap.selectedId) || null
  const selectedProfile = selected && selected.profile ? selected.profile : null
  const board = selectedProfile && selectedProfile.boardId ? selectedProfile.boardId : null

  const tab = snap.tab
  const setTab = (name) => { store.set({ tab: name }) }
  const ask = (prompt) => { store.askDeepSeek(prompt) }

  const Tabs = () => h('div', { className: 'rdk-tabs', role: 'tablist', 'aria-label': t('panel.title') },
    [['overview', 'nav.overview', I.Sparkle], ['devices', 'nav.devices', I.Board], ['flash', 'nav.flash', I.Card], ['desktop', 'nav.desktop', I.Desktop], ['terminal', 'nav.terminal', I.Terminal], ['files', 'nav.files', I.Folder], ['develop', 'nav.develop', I.Code]].map(([id, label, ic]) =>
      h('button', { key: id, type: 'button', role: 'tab', 'aria-selected': tab === id, className: cls('rdk-tab', tab === id && 'active'), onClick: () => setTab(id) }, h(ic, { size: 15 }), t(label), id === 'devices' && devices.length ? h('span', { className: 'rdk-pill', style: { padding: '0 6px', fontSize: 11 } }, devices.length) : null, id === 'desktop' && snap.state && (snap.state.vnc || []).some(v => v.deviceId === snap.selectedId && v.state === 'connected') ? h('span', { className: 'rdk-dot online' }) : null)))

  const DeviceChip = () => selected ? h('div', { className: 'rdk-row', style: { gap: 8 } },
    h('span', { className: cls('rdk-pill', selected.state === 'online' ? 'ok' : selected.state === 'error' ? 'err' : '') }, h(StateDot, { state: selected.state }), selected.name || selected.host, '·', selected.state === 'online' ? t('devices.state.online') : selected.state === 'connecting' ? t('devices.state.connecting') : selected.state === 'error' ? t('devices.state.error') : t('devices.state.offline'))) : null

  const errBanner = snap.phase === 'error' ? h(Alert, { tone: 'err' }, t('error.load'), snap.error, ' ', h('button', { type: 'button', className: 'rdk-btn sm', onClick: () => store.loadState().then(() => store.connectSocket()).catch(() => {}) }, t('error.retry'))) : null
  const wsBanner = snap.ws === 'reconnecting' || snap.ws === 'closed' || snap.ws === 'error'
    ? h('div', { className: 'rdk-alert warn rdk-row wrap', role: 'status', style: { justifyContent: 'space-between' } },
      h('span', { className: 'rdk-row', style: { gap: 8 } }, h('span', { className: 'rdk-spin' }), h('span', null, t('ws.reconnecting', { n: snap.wsAttempt || 1 }))),
      h(Button, { size: 'sm', onClick: () => store.retrySocket() }, t('ws.retryNow')))
    : snap.ws === 'gaveup'
      ? h('div', { className: 'rdk-alert err rdk-row wrap', role: 'alert', style: { justifyContent: 'space-between' } },
        h('span', { className: 'rdk-row', style: { gap: 8, flexWrap: 'wrap' } }, h('strong', null, t('ws.gaveUp')), h('span', { className: 'rdk-small' }, t('ws.gaveUpHint'))),
        h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, onClick: () => store.retrySocket() }, t('ws.retryConnect')))
      : null

  let body = null
  if (snap.phase === 'loading') body = h('div', { className: 'rdk-card', style: { display: 'flex', gap: 10, alignItems: 'center' } }, h('span', { className: 'rdk-spin' }), t('common.loading'))
  else if (tab === 'overview') body = h(OverviewTab, { snap, selected, selectedProfile, board, ask, setTab })
  else if (tab === 'devices') body = h(DevicesTab, { snap, selected, selectedProfile, devices })
  else if (tab === 'flash') body = h(FlashTab, { snap })
  else if (tab === 'desktop') body = h(DesktopTab, { snap, selected, board, ask })
  else if (tab === 'terminal') body = h(TerminalTab, { snap, selected })
  else if (tab === 'files') body = h(FilesTab, { snap, selected })
  else if (tab === 'develop') body = h(DevelopTab, { snap, selected, selectedProfile, ask })

  return h('div', { className: 'rdk-page' },
    h('div', { className: 'rdk-wrap' },
      h('div', { className: 'rdk-head' },
        h('div', { className: 'rdk-row', style: { gap: 10 } },
          h('span', { className: 'rdk-ai-avatar' }, h(I.Radar, { size: 18 })),
          h('div', null, h('div', { className: 'rdk-title' }, t('panel.title')), h('div', { className: 'rdk-small rdk-muted' }, 'RDK X3 · X5 · S100 · S100P · S600'))),
        h('span', { className: 'rdk-badge' }, h(I.Sparkle, { size: 12 }), t('tag.ai'))),
      h('div', { className: 'rdk-head' }, h('div', { className: 'rdk-grow' }, Tabs()), h(DeviceChip), selected ? h('button', { type: 'button', className: 'rdk-btn sm ghost', title: t('common.refresh'), 'aria-label': t('common.refresh'), onClick: () => { store.loadState(); if (selected.state === 'online' && selected.profile) store.probeDevice(selected.id) } }, '⟳ ' + (snap.profileBusy ? t('common.loading') : t('common.refresh'))) : null,
        h(Button, { variant: 'primary', icon: I.Plus, onClick: () => store.set({ modal: { type: 'add', from: 'header' } }) }, t('common.addDevice'))),
      errBanner, wsBanner,
      body),
    snap.modal || snap.flash.confirm ? h(RdkModal, { snap }) : null,
    snap.notices.map(n => h('div', { key: n.id, className: 'rdk-toast', role: n.isErr ? 'alert' : 'status', style: n.isErr ? { borderColor: 'var(--rdk-danger)' } : null }, n.text)))
}

/* ───────────── Overview ───────────── */
function OverviewTab({ snap, selected, selectedProfile, board, ask, setTab }) {
  const store = RDK_STORE, h = React.createElement
  const emptyForm = { host: '', username: 'root', password: '', port: '22', name: '' }
  const [form, setForm] = React.useState(emptyForm)
  const [showAdvanced, setShowAdvanced] = React.useState(false)
  const [connecting, setConnecting] = React.useState(false)
  const [formErr, setFormErr] = React.useState('')
  const [hostErr, setHostErr] = React.useState('')
  const [portErr, setPortErr] = React.useState('')
  const [savedDevice, setSavedDevice] = React.useState(null)
  const [savedReason, setSavedReason] = React.useState('')
  const t = (k, vars) => RDKI18N.t(k, vars)
  const { Alert, Button, Field, Pill, cls } = RDK_UI; const I = RDK_ICONS

  const validateHost = (showEmpty) => {
    const issue = RDK_UI.hostIssue(form.host)
    if (issue === 'empty') { setHostErr(showEmpty ? t('hero.needHost') : ''); return false }
    if (issue === 'invalid') { setHostErr(t('form.hostInvalid')); return false }
    setHostErr(''); return true
  }
  const validatePort = () => {
    if (RDK_UI.portIssue(form.port)) { setPortErr(t('form.portInvalid')); return false }
    setPortErr(''); return true
  }
  const onChange = (k) => (e) => {
    const val = e.target.value
    setForm(s => ({ ...s, [k]: val }))
    if (k === 'host' && hostErr) { const i = RDK_UI.hostIssue(val); setHostErr(i === 'empty' ? '' : i === 'invalid' ? t('form.hostInvalid') : '') }
    if (k === 'port' && portErr) setPortErr(RDK_UI.portIssue(val) ? t('form.portInvalid') : '')
    if (formErr) setFormErr('')
  }
  const submit = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    if (connecting) return
    if (savedDevice) { await retryConnect(); return }
    setFormErr(''); setSavedDevice(null); setSavedReason('')
    const hostOk = validateHost(true)
    const portOk = validatePort()
    if (!hostOk) { focusDomId('rdk-overview-host'); return }
    if (!portOk) { setShowAdvanced(true); setTimeout(() => focusDomId('rdk-overview-port'), 0); return }
    setConnecting(true)
    try {
      await store.addDevice({ host: form.host.trim(), username: form.username.trim() || 'root', password: form.password, port: Number(form.port) || 22, name: form.name.trim() || form.host.trim() }, true)
      setForm(emptyForm); setHostErr(''); setPortErr('')
    } catch (err) {
      if (err && err.device) {
        setSavedDevice(err.device)
        setSavedReason(RDK_UI.errorText(err))
        setForm(s => ({ ...s, password: '' }))
      } else {
        setFormErr(RDK_UI.errorText(err))
        const code = String((err && err.code) || '')
        if (/host/.test(code)) focusDomId('rdk-overview-host')
        else if (/port/.test(code)) focusDomId('rdk-overview-port')
        else focusDomId('rdk-overview-password')
      }
    } finally { setConnecting(false) }
  }
  const retryConnect = async () => {
    if (!savedDevice || connecting) return
    setConnecting(true)
    try {
      // If the user typed a fresh password while the banner was visible, store it on the saved device first.
      if (form.password) await store.updateDevice(savedDevice.id, { password: form.password })
      await store.connectDevice(savedDevice.id)
      setSavedDevice(null); setSavedReason(''); setForm(emptyForm); setHostErr(''); setPortErr('')
    } catch (err) { setSavedReason(RDK_UI.errorText(err)) }
    finally { setConnecting(false) }
  }
  const dismissSaved = () => { setSavedDevice(null); setSavedReason(''); setForm(emptyForm); setFormErr(''); setHostErr(''); setPortErr('') }

  const caps = [['flash', I.Card, 'cap.flash.t', 'cap.flash.d'], ['devices', I.Board, 'cap.connect.t', 'cap.connect.d'], ['desktop', I.Desktop, 'cap.vnc.t', 'cap.vnc.d'], ['develop', I.Code, 'cap.dev.t', 'cap.dev.d']]
  const aiPrompt = snap.aiPrompt || ''
  const [composer, setComposer] = React.useState('')
  const sendGoal = () => { const p = composer.trim() || aiPrompt; if (!p) return; ask(p); setComposer('') }
  const quick = [['status', 'quick.status.p'], ['tros', 'quick.tros.p'], ['deploy', 'quick.deploy.p'], ['wifi', 'quick.wifi.p'], ['vnc', 'quick.vnc.p'], ['kernel', 'quick.kernel.p']]
  const steps = [['onboarding.step1', 'onboarding.step1.d'], ['onboarding.step2', 'onboarding.step2.d'], ['onboarding.step3', 'onboarding.step3.d']]

  return h(React.Fragment, null,
    h('section', { className: 'rdk-hero', 'aria-label': t('panel.title') },
      h('span', { className: 'rdk-badge' }, h(I.Sparkle, { size: 12 }), t('hero.badge')),
      h('h1', null, t('hero.title')),
      h('p', { className: 'rdk-lead' }, t('hero.subtitle')),
      h('div', { className: 'rdk-hero-grid' },
        h('form', { className: 'rdk-connect', onSubmit: submit, noValidate: true },
          h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('strong', { style: { fontSize: 14 } }, t('common.addDevice')), h('div', { className: 'rdk-stepper' }, h('span', { className: 'rdk-step' }, h('b', null, '1'), 'SSH'), h(I.ChevronRight, { size: 12 }), h('span', { className: 'rdk-step' }, h('b', null, '2'), t('cap.connect.t')), h(I.ChevronRight, { size: 12 }), h('span', { className: 'rdk-step' }, h('b', null, '3'), t('tag.ai')))),
          h('div', { className: 'rdk-row', style: { alignItems: 'flex-end' } },
            h('div', { className: 'rdk-grow' }, h(Field, { label: t('hero.ipLabel'), htmlFor: 'rdk-overview-host', error: hostErr, errorId: 'rdk-overview-host-err' }, h('input', { className: 'rdk-input', id: 'rdk-overview-host', name: 'host', autoComplete: 'off', spellCheck: false, placeholder: t('hero.ipPlaceholder'), value: form.host, onChange: onChange('host'), onBlur: () => { const i = RDK_UI.hostIssue(form.host); setHostErr(i === 'invalid' ? t('form.hostInvalid') : '') }, 'aria-label': t('hero.ipLabel'), 'aria-invalid': hostErr ? 'true' : undefined, 'aria-describedby': hostErr ? 'rdk-overview-host-err' : undefined }))),
            showAdvanced ? h('div', { style: { width: 92 } }, h(Field, { label: t('hero.portLabel'), htmlFor: 'rdk-overview-port', error: portErr, errorId: 'rdk-overview-port-err' }, h('input', { className: 'rdk-input', id: 'rdk-overview-port', inputMode: 'numeric', value: form.port, onChange: onChange('port'), 'aria-invalid': portErr ? 'true' : undefined, 'aria-describedby': portErr ? 'rdk-overview-port-err' : undefined }))) : null,
            h(Button, { variant: 'primary', type: 'submit', disabled: connecting, icon: connecting ? undefined : I.Power }, connecting ? h('span', { className: 'rdk-spin' }) : null, connecting ? t('hero.connecting') : t('hero.connectBtn'))),
          showAdvanced ? h('div', { className: 'rdk-row wrap' },
            h('div', { className: 'rdk-grow' }, h(Field, { label: t('hero.userLabel'), htmlFor: 'rdk-overview-user' }, h('input', { className: 'rdk-input', id: 'rdk-overview-user', autoComplete: 'username', value: form.username, onChange: onChange('username') }))),
            h('div', { className: 'rdk-grow' }, h(Field, { label: t('hero.passLabel'), htmlFor: 'rdk-overview-password' }, h(RDK_UI.PasswordInput, { id: 'rdk-overview-password', name: 'rdk-overview-password', autoComplete: 'current-password', value: form.password, onChange: onChange('password'), 'aria-label': t('hero.passLabel') }))),
            h('div', { className: 'rdk-grow' }, h(Field, { label: t('hero.nameLabel'), htmlFor: 'rdk-overview-name' }, h('input', { className: 'rdk-input', id: 'rdk-overview-name', value: form.name, onChange: onChange('name'), placeholder: t('common.optional') })))) : null,
          savedDevice ? h(Alert, { tone: 'err' }, h('div', null, t('overview.savedButFailed', { name: savedDevice.name, reason: savedReason })),
            h('div', { className: 'rdk-row wrap', style: { marginTop: 8, gap: 8 } },
              h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, disabled: connecting, onClick: retryConnect }, connecting ? t('hero.connecting') : t('overview.retryConnect')),
              h(Button, { size: 'sm', onClick: dismissSaved }, t('overview.closeForm')))) : null,
          !savedDevice && (formErr || (snap.overview && snap.overview.err)) ? h(Alert, { tone: 'err' }, formErr || snap.overview.err) : null,
          h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } },
            h('button', { type: 'button', className: 'rdk-btn ghost sm', onClick: () => setShowAdvanced(v => !v), 'aria-expanded': showAdvanced }, showAdvanced ? t('common.close') : t('hero.advanced')),
            h('span', { className: 'rdk-small rdk-muted' }, t('hero.noCredentials'))),
          h(StorageLine, { snap })),
        h('div', { className: 'rdk-stepper', style: { margin: 0 } },
          h('span', { className: 'rdk-step' }, t('nav.devices'), ' ', h('b', null, String(snap.state ? snap.state.devices.length : 0))), h(I.ChevronRight, { size: 12 }),
          selected ? h('span', { className: 'rdk-step' }, selected.name, ' · ', selected.state === 'online' ? t('devices.state.online') : selected.state === 'connecting' ? t('devices.state.connecting') : selected.state === 'error' ? t('devices.state.error') : t('devices.state.offline')) : h('span', { className: 'rdk-step' }, t('devices.empty'))))),
    !selected ? h('section', { className: 'rdk-onboarding', 'aria-label': t('onboarding.title') },
      h('div', { className: 'rdk-row wrap', style: { justifyContent: 'space-between' } },
        h('strong', null, t('onboarding.title')),
        h('div', { className: 'rdk-row wrap', style: { gap: 8 } },
          h(Button, { variant: 'primary', size: 'sm', icon: I.Plus, onClick: () => store.set({ modal: { type: 'add', from: 'overview' } }) }, t('onboarding.goAdd')),
          h(Button, { size: 'sm', icon: I.Card, onClick: () => setTab('flash') }, t('onboarding.flashGuide')))),
      h('div', { className: 'rdk-onboarding-steps' }, steps.map(([tk, dk], i) => h('div', { key: i, className: 'rdk-onboard-step' },
        h('span', { className: 'rdk-onboard-n' }, String(i + 1)),
        h('div', null, h('strong', null, t(tk)), h('span', { className: 'rdk-onboard-d' }, t(dk))))))) : null,
    h('div', { className: 'rdk-cap-grid', role: 'navigation', 'aria-label': t('panel.title') }, caps.map(([id, ic, tk, dk]) => h('button', { key: id, type: 'button', className: 'rdk-cap', onClick: () => setTab(id) }, h('span', { className: 'rdk-ic' }, h(ic, { size: 20 })), h('strong', null, t(tk)), h('span', { className: 'rdk-desc' }, t(dk)), h('span', { className: 'rdk-go' }, t('cap.open'), h(I.ChevronRight, { size: 13 }))))),
    h('section', { className: 'rdk-ai', 'aria-label': t('agent.title') },
      h('div', { className: 'rdk-ai-head' }, h('span', { className: 'rdk-ai-avatar' }, h(I.Sparkle, { size: 16 })), h('strong', null, t('agent.title')), selected && selected.state === 'online' ? h(Pill, { tone: 'ok' }, selected.name) : h('span', { className: 'rdk-small rdk-muted' }, t('agent.noDevice'))),
      h('div', { className: 'rdk-quick' }, quick.map(([k, pk]) => h('button', { key: k, type: 'button', className: 'rdk-chip', onClick: () => ask(t(pk)) }, t('quick.' + k)))),
      h('div', { className: 'rdk-ai-compose' },
        h('div', { className: 'rdk-grow' }, h('textarea', { className: 'rdk-area', rows: 2, placeholder: t('agent.placeholder'), value: composer, onChange: (e) => setComposer(e.target.value), onKeyDown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); sendGoal() } }, 'aria-label': t('agent.title') })),
        h(Button, { variant: 'primary', onClick: sendGoal }, h(I.Send, { size: 15 }), t('agent.ask'))),
      h('span', { className: 'rdk-small rdk-muted' }, t('agent.hint'))),
    selected && selectedProfile ? h('section', { className: 'rdk-card' },
      h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', null, h('div', { className: 'rdk-h2' }, t('profile.title'), ' · ', selected.name), h('div', { className: 'rdk-sub' }, `${selectedProfile.osPretty || ''} ${selectedProfile.arch || ''} · ${selectedProfile.memory || ''}`)), h(Button, { size: 'sm', icon: I.Refresh, disabled: snap.profileBusy, onClick: () => store.probeDevice(selected.id) }, snap.profileBusy ? t('common.loading') : t('devices.probe'))),
      h('div', { style: { height: 12 } }),
      h(ProfileKV, { profile: selectedProfile })) : null)
}

function ProfileKV({ profile }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), { KV } = RDK_UI
  const ros = (profile.rosSetups || [])
  const vnc = (profile.vncBinaries || []).join(', ')
  const items = [
    { label: t('profile.board'), value: `${profile.label || 'Generic Linux'}${profile.overridden ? ' (' + t('profile.overridden') + ')' : ''}` },
    { label: t('profile.os'), value: [profile.osPretty, profile.osVersion].filter(Boolean).join(' ') },
    { label: t('profile.kernel'), value: profile.uname ? profile.uname.split(' ').slice(2, 3).join(' ') : '', mono: true },
    { label: t('profile.arch'), value: profile.arch },
    { label: t('profile.memory'), value: profile.memory },
    { label: t('profile.cores'), value: profile.cores },
    { label: t('profile.disk'), value: profile.disk ? `${profile.disk.total} (${profile.disk.pct})` : '' },
    { label: t('profile.hostname'), value: profile.hostname, mono: true },
    { label: t('profile.ip'), value: (profile.addresses || []).map(a => a.replace(/^\d+:\s*/, '').split(/\s+/).slice(0, 4).join(' ')).join(' ; '), mono: true },
    { label: t('profile.tros'), value: ros.length ? ros.join('  ') : t('profile.trosNone'), mono: true },
    { label: t('profile.vnc'), value: vnc || t('profile.vncNone') },
    { label: t('profile.bpu'), value: profile.detectedTools || (profile.hbmTools || []).join(', ') || (profile.bpu || '') },
    { label: t('profile.tools'), value: (profile.tools || []).join(' ') },
    { label: t('profile.uptime'), value: profile.uptime },
  ]
  return h('div', null, h(KV, { items }),
    profile.modelRaw ? h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 10 } }, 'DTB: ', h('span', { className: 'rdk-mono' }, profile.modelRaw.trim())) : null)
}

/* ───────────── Devices ───────────── */
function DevicesTab({ snap, selected, devices }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const { Button, StateDot, Pill, Alert, Empty, cls } = RDK_UI; const I = RDK_ICONS
  const [busyId, setBusyId] = React.useState(null)
  const act = async (id, fn) => { setBusyId(id); try { await fn(id) } catch { /* notice shown */ } setBusyId(null) }
  const storage = snap.state && snap.state.storage
  const anySecret = (devices || []).some(d => d.hasSecret)
  const stateLabel = (d) => d.state === 'online' ? t('devices.state.online') : d.state === 'connecting' ? t('devices.state.connecting') : d.state === 'error' ? t('devices.state.error') : t('devices.state.offline')
  const errFor = (d) => { const code = d.lastErrorCode || d.errorCode; if (!d.lastError && !code) return ''; return RDKI18N.errorText({ code, message: d.lastError || '' }) }
  return h(React.Fragment, null,
    h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('devices.title')), h('p', { className: 'rdk-sub' }, t('cap.connect.d'))), h(Button, { variant: 'primary', icon: I.Plus, onClick: () => store.set({ modal: { type: 'add', from: 'devices' } }) }, t('common.addDevice'))),
    h('section', { className: 'rdk-card' },
      h('div', { className: 'rdk-row wrap', style: { justifyContent: 'space-between', gap: 8 } },
        h('div', { className: 'rdk-h2' }, t('storage.title')),
        anySecret ? h(Button, { size: 'sm', variant: 'ghost', icon: I.Key, onClick: () => store.set({ modal: { type: 'clear-all-secrets' } }) }, t('storage.clearAll')) : null),
      h('div', { style: { marginTop: 8 } }, h(StorageLine, { snap })),
      storage && storage.stateFile ? h('div', { className: 'rdk-small rdk-muted rdk-mono', style: { marginTop: 4, wordBreak: 'break-all' } }, t('storage.stateFile') + ' ' + storage.stateFile) : null,
      storage && storage.corruptBackup ? h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'warn' }, t('storage.corrupt', { file: storage.corruptBackup }))) : null),
    !devices.length ? h(Empty, { icon: I.Board, title: t('devices.empty'), action: h(Button, { variant: 'primary', icon: I.Plus, onClick: () => store.set({ modal: { type: 'add', from: 'devices' } }) }, t('devices.addFirst')) }) : h('div', { className: 'rdk-list' }, devices.map(d => {
      const termCount = (snap.shellTabs || []).filter(x => x.deviceId === d.id).length
      const vncOn = ((snap.state && snap.state.vnc) || []).some(v => v.deviceId === d.id && v.state === 'connected')
      return h('div', { key: d.id, className: cls('rdk-card rdk-dev', d.state === 'online' && 'online', selected && selected.id === d.id && 'selected'), role: 'group', 'aria-label': d.name },
        h('span', { className: 'rdk-dev-ic' }, h(I.Board, { size: 20 })),
        h('div', { className: 'rdk-grow' }, h('div', { className: 'rdk-row', style: { gap: 8, flexWrap: 'wrap' } }, h('strong', null, d.name), h('span', { className: 'rdk-mono rdk-muted' }, `${d.username}@${d.host}:${d.port}`), d.profile ? h(Pill, { tone: 'accent' }, d.profile.label || d.profile.boardId) : null, selected && selected.id === d.id ? h(Pill, { tone: 'ok' }, t('devices.selected')) : null),
          h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 3 } }, d.state === 'error' ? t('devices.errorDetail', { state: t('devices.state.error'), reason: errFor(d) }) : `${stateLabel(d)}${d.state === 'offline' && d.profile ? ' · ' + (d.profile.osPretty || '') + ' ' + (d.profile.arch || '') : ''}`),
          (termCount || vncOn) && d.state === 'online' ? h('div', { className: 'rdk-small rdk-muted rdk-activity', style: { marginTop: 4 } }, termCount ? h(Pill, null, t('device.activity.terminals', { n: termCount })) : null, vncOn ? h(Pill, { tone: 'ok' }, t('device.activity.vncConnected')) : null) : null),
        h('div', { className: 'rdk-row', style: { gap: 6, flexWrap: 'wrap' } },
          !(selected && selected.id === d.id) ? h(Button, { size: 'sm', onClick: () => store.selectDevice(d.id) }, t('devices.setDefault')) : null,
          d.state === 'online' ? h(Button, { size: 'sm', icon: I.Refresh, disabled: busyId === d.id || snap.profileBusy, onClick: () => act(d.id, (id) => store.probeDevice(id)) }, t('devices.probe'))
            : d.state === 'error' ? h(Button, { size: 'sm', variant: 'primary', icon: I.Power, disabled: busyId === d.id, onClick: () => act(d.id, (id) => store.connectDevice(id)) }, busyId === d.id ? t('hero.connecting') : t('devices.reconnect'))
              : h(Button, { size: 'sm', variant: 'primary', icon: I.Power, disabled: busyId === d.id, onClick: () => act(d.id, (id) => store.connectDevice(id)) }, busyId === d.id ? t('hero.connecting') : t('devices.reconnect')),
          d.state === 'online' ? h(Button, { size: 'sm', onClick: () => act(d.id, (id) => store.disconnectDevice(id)) }, t('devices.disconnect')) : null,
          h(Button, { size: 'sm', icon: I.Key, onClick: () => store.set({ modal: { type: 'edit', id: d.id, host: d.host, username: d.username, name: d.name, port: String(d.port || 22), password: '', privateKey: '', passphrase: '', modelOverride: d.modelOverride || '', hasSecret: !!d.hasSecret } }), title: t('edit.title'), 'aria-label': t('edit.title') + ' ' + d.name }, t('edit.title')),
          d.hasSecret ? h(Button, { size: 'sm', variant: 'ghost', icon: I.Key, onClick: () => store.set({ modal: { type: 'clear-secret', id: d.id, name: d.name } }), title: t('storage.clearDevice'), 'aria-label': t('storage.clearDevice') + ' ' + d.name }, t('storage.clearDevice')) : null,
          h(Button, { size: 'sm', variant: 'ghost', icon: I.Trash, onClick: () => store.set({ modal: { type: 'remove', id: d.id, name: d.name } }), title: t('common.delete'), 'aria-label': t('common.delete') + ' ' + d.name })))
      }
    )),
    snap.profileErr ? h(Alert, { tone: 'err' }, snap.profileErr) : null,
    selected && selected.profile ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2', style: { marginBottom: 10 } }, t('profile.title'), ' · ', selected.name), h(ProfileKV, { profile: selected.profile })) : selected ? h(Empty, { icon: I.Radar, title: t('profile.empty') }) : null)
}

/* ───────────── Flash ───────────── */
function FlashTab({ snap }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const f = snap.flash; const { Button, Alert, Pill, Field, fmtBytes, Empty, cls } = RDK_UI; const I = RDK_ICONS
  const caps = f.caps
  const modes = [['tf', I.Card, 'flash.mode.tf', 'flash.mode.tf.who', 'flash.mode.tf.d', true], ['emmc', I.Cpu, 'flash.mode.emmc', 'flash.mode.emmc.who', 'flash.mode.emmc.d', false], ['s100', I.Board, 'flash.mode.s100', 'flash.mode.s100.who', 'flash.mode.s100.d', false], ['s600', I.Board, 'flash.mode.s600', 'flash.mode.s600.who', 'flash.mode.s600.d', false]]
  const mode = f.mode
  React.useEffect(() => { RDK_STORE.refreshFlash() }, [])
  const guideText = () => {
    if (mode === 'emmc') return t('flash.mode.emmc.d')
    if (mode === 's100') return t('flash.mode.s100.d') + ' ' + t('flash.guide.s100.extra')
    if (mode === 's600') return t('flash.mode.s600.d') + ' ' + t('flash.guide.s600.extra')
    return ''
  }
  const jobStateText = (j) => j.state === 'running' ? t('flash.job.running') : j.state === 'done' ? (j.dryRun ? t('flash.job.drydone') : t('flash.job.done')) : j.state === 'error' ? t('flash.job.error') : t('flash.job.cancelled')
  const boardOptions = [['auto', t('flash.board.auto')], ['rdk-x3', 'RDK X3'], ['rdk-x5', 'RDK X5'], ['rdk-s100', 'RDK S100'], ['rdk-s100p', 'RDK S100P'], ['rdk-s600', 'RDK S600']]
  const inspectPath = f.inspectPath || ''
  const doInspect = async () => { const p = (inspectPath || '').trim(); if (!p) return; store.setSection('flash', { inspectError: '', inspect: null }); try { const r = await store.api('flash/inspect', { path: p }); store.setSection('flash', { inspect: r, image: r.readable ? r : f.image }) } catch (e) { store.setSection('flash', { inspectError: RDK_UI.errorText(e) }) } }

  return h(React.Fragment, null,
    h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('flash.title')), h('p', { className: 'rdk-sub' }, t('flash.subtitle'))),
    h('div', { className: 'rdk-modes', role: 'group', 'aria-label': t('flash.title') }, modes.map(([id, ic, tk, wk, dk, avail]) => h('button', { key: id, type: 'button', className: cls('rdk-mode', mode === id && 'active'), 'aria-pressed': mode === id, onClick: () => store.setSection('flash', { mode: id, err: '' }) }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h(ic, { size: 20 }), h('span', { className: cls('rdk-pill', avail ? 'ok' : 'warn') }, avail ? (caps && caps.modes[0] && caps.modes[0].available ? t('flash.available') : t('flash.guideOnly')) : t('flash.guideOnly'))), h('strong', null, t(tk)), h('span', { className: 'rdk-who' }, t(wk)), h('span', { className: 'rdk-what' }, t(dk))))),
    !caps && f.loading ? h('div', { className: 'rdk-card', style: { display: 'flex', gap: 10, alignItems: 'center' } }, h('span', { className: 'rdk-spin' }), t('common.loading')) : null,
    f.err ? h(Alert, { tone: 'err' }, f.err) : null,
    mode !== 'tf' ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row' }, h(I.Info, { size: 18 }), h('h3', null, t('flash.guide.title', { board: mode === 's100' ? 'RDK S100 / S100P' : mode === 's600' ? 'RDK S600' : 'eMMC' }))), h('p', { style: { whiteSpace: 'pre-wrap', marginTop: 10 } }, guideText()),
      h('p', { className: 'rdk-small rdk-muted' }, t('flash.image.inspectHint')),
      h('div', { className: 'rdk-row', style: { marginTop: 8 } }, h('div', { className: 'rdk-grow' }, h('input', { className: 'rdk-input', placeholder: t('flash.image.pathPlaceholder'), value: inspectPath, onChange: (e) => store.setSection('flash', { inspectPath: e.target.value }) })), h(Button, { onClick: doInspect }, t('flash.image.inspect'))),
      f.inspect ? h('div', { style: { marginTop: 10 } }, h(ImageInfo, { info: f.inspect })) : null, f.inspectError ? h(Alert, { tone: 'err', children: f.inspectError }) : null) :
      h(React.Fragment, null,
        h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2' }, '① ', t('flash.step.image')), h('p', { className: 'rdk-sub' }, t('flash.images.found')),
          h('div', { className: 'rdk-row', style: { marginTop: 10 } }, h('div', { className: 'rdk-grow' }, h('input', { className: 'rdk-input', name: 'rdk-image-path', autoComplete: 'off', placeholder: t('flash.image.pathPlaceholder'), value: inspectPath, onChange: (e) => store.setSection('flash', { inspectPath: e.target.value }), onKeyDown: (e) => { if (e.key === 'Enter') doInspect() } })), h(Button, { icon: I.Eye, onClick: doInspect }, t('flash.image.inspect')), h(Button, { variant: 'ghost', icon: I.Refresh, onClick: () => store.refreshImages() }, t('common.refresh'))),
          f.inspectError ? h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'err', children: f.inspectError })) : null,
          f.inspect ? h('div', { style: { marginTop: 10 } }, h(ImageInfo, { info: f.inspect })) : null,
          f.images.length ? h('div', { className: 'rdk-list', style: { marginTop: 10, maxHeight: 260, overflow: 'auto' } }, f.images.map(img => { const active = f.image && ((typeof f.image === 'string' ? f.image : f.image.path) === img.path); return h('button', { key: img.path, type: 'button', className: cls('rdk-item', active && 'active'), onClick: () => store.setSection('flash', { image: img, inspect: img, inspectPath: img.path, err: '', board: img.boardHint || f.board }) }, h(I.Image, { size: 18 }), h('div', { className: 'rdk-grow' }, h('div', { style: { fontWeight: 550 } }, img.name), h('div', { className: 'rdk-small rdk-muted rdk-mono' }, img.path)), h(Pill, null, img.format), h(Pill, null, fmtBytes(img.size)), img.boardHint ? h(Pill, { tone: 'accent' }, img.boardHint) : null, active ? h(I.Check, { size: 16 }) : null) })) : (!f.loading ? h('div', { style: { marginTop: 8 } }, h('span', { className: 'rdk-small rdk-muted' }, t('flash.images.none'))) : null)),
        h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-h2' }, '② ', t('flash.step.target')), h(Button, { size: 'sm', variant: 'ghost', icon: I.Refresh, onClick: () => store.refreshTargets() }, t('flash.targets.refresh'))),
          !f.targets.length ? h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'warn' }, t('flash.targets.none'))) : h('div', { className: 'rdk-list', style: { marginTop: 10 } }, f.targets.map(tg => h('div', { key: tg.id, className: cls('rdk-item', f.targetId === tg.id && 'active'), role: 'group' }, h(I.Card, { size: 20 }), h('div', { className: 'rdk-grow' }, h('div', { style: { fontWeight: 550 } }, `${tg.name} `, h('span', { className: 'rdk-mono rdk-muted' }, tg.node)), h('div', { className: 'rdk-small rdk-muted' }, `${t('flash.target.size')}: ${fmtBytes(tg.size)} · ${t('flash.target.bus')}: ${tg.bus}${tg.mounted ? ' · ' + t('flash.target.mounted') : ''}${tg.internal ? ' · ⚠ ' + t('flash.target.systemRisk') : ''}`)), h(Button, { size: 'sm', variant: f.targetId === tg.id ? 'primary' : undefined, onClick: () => store.setSection('flash', { targetId: tg.id, err: '' }), 'aria-pressed': f.targetId === tg.id }, f.targetId === tg.id ? t('flash.target.chosen') : t('flash.target.choose')), h(Button, { size: 'sm', variant: 'ghost', onClick: () => store.ejectFlash(tg.id) }, t('flash.target.eject')))))),
        h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2' }, '③ ', t('flash.step.write')),
          h('div', { className: 'rdk-grid2', style: { marginTop: 10 } },
            h(Field, { label: t('flash.board.label') }, h('select', { className: 'rdk-select', value: f.board, onChange: (e) => store.setSection('flash', { board: e.target.value }) }, boardOptions.map(([v, l]) => h('option', { key: v, value: v }, l)))),
            h(Field, { label: t('flash.verify') }, h('select', { className: 'rdk-select', value: String(f.verifyMb), onChange: (e) => store.setSection('flash', { verifyMb: Number(e.target.value) }), disabled: f.dryRun }, [['0', t('flash.verify.off')], ['4', t('flash.verify.mb', { n: 4 })], ['16', t('flash.verify.mb', { n: 16 })]].map(([v, l]) => h('option', { key: v, value: v }, l))))),
          h('label', { className: 'rdk-row', style: { marginTop: 12, cursor: 'pointer', gap: 8 } }, h('input', { type: 'checkbox', checked: !!f.dryRun, onChange: (e) => store.setSection('flash', { dryRun: e.target.checked, err: '' }) }), h('span', { style: { fontWeight: 550 } }, t('flash.dryRun')), h('span', { className: 'rdk-small rdk-muted' }, t('flash.dryRun.hint'))),
          f.image ? h('div', { className: 'rdk-small', style: { marginTop: 10 } }, h('span', { className: 'rdk-muted' }, t('flash.currentImage')), h('span', { className: 'rdk-mono' }, typeof f.image === 'string' ? f.image : f.image.name), '  ·  ', h('span', { className: 'rdk-muted' }, t('flash.currentTarget')), h('span', { className: 'rdk-mono' }, f.targetId || '—')) : null,
          h('div', { className: 'rdk-row', style: { marginTop: 14, justifyContent: 'flex-end' } },
            f.dryRun ? h(Button, { variant: 'primary', icon: I.Play, disabled: !!f.busy, onClick: () => store.startFlash(true) }, t('flash.start')) : h(Button, { variant: 'danger solid', icon: I.Card, disabled: !!f.busy || !f.image || !f.targetId, onClick: () => store.setSection('flash', { confirm: true, confirmText: '', err: '' }) }, t('flash.start.real'))),
          f.dryRun === false ? h('p', { className: 'rdk-small rdk-muted', style: { marginTop: 8 } }, t('flash.needAdmin')) : null),
        snap.state && snap.state.jobs && snap.state.jobs.length ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2', style: { marginBottom: 10 } }, t('flash.jobs')), h('div', { className: 'rdk-list' }, snap.state.jobs.slice().reverse().map(j => h(FlashJob, { key: j.id, job: j, stateText: jobStateText(j) })))) : null))
}

function ImageInfo({ info }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), { Alert, Pill } = RDK_UI
  return h('div', null, h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
    h(Pill, { tone: 'accent' }, info.name || info.path), h(Pill, null, t('flash.image.format') + ': ' + info.format),
    info.layout !== 'unknown' ? h(Pill, { tone: 'ok' }, t('flash.image.layout') + ': ' + info.layout) : h(Pill, { tone: 'warn' }, t('flash.image.layout') + ': ' + t('common.unknown')),
    h(Pill, null, t('flash.image.compressed') + ': ' + RDK_UI.fmtBytes(info.compressedSize)), info.bytes && info.bytes !== info.compressedSize ? h(Pill, null, t('flash.image.bytes') + ': ' + RDK_UI.fmtBytes(info.bytes)) : null,
    info.boardHint ? h(Pill, { tone: 'accent' }, t('flash.image.hint') + ': ' + info.boardHint) : null),
    info.gptMeta ? h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 4 } }, info.gptMeta) : null,
    info.warning ? h('div', { style: { marginTop: 6 } }, h(Alert, { tone: 'warn' }, info.warning)) : null)
}

function FlashJob({ job, stateText }) {
  const h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars), { Button, Pill, fmtBytes, fmtSpeed, fmtTime, cls } = RDK_UI
  const I = RDK_ICONS
  const running = job.state === 'running'
  const tone = job.state === 'done' ? (job.dryRun ? 'accent' : 'ok') : job.state === 'error' ? 'err' : job.state === 'running' ? 'accent' : ''
  const imageName = String(job.image === null || job.image === undefined ? '' : (typeof job.image === 'object' ? (job.image.name || job.image.path || '') : job.image)).split('/').pop()
  const verified = job.state === 'done' && job.verifiedBytes !== null && job.verifiedBytes !== undefined
  return h('div', { className: 'rdk-item', style: { flexDirection: 'column', alignItems: 'stretch', gap: 8, cursor: 'default' } },
    h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-row', style: { gap: 8, flexWrap: 'wrap' } }, h('strong', { className: 'rdk-mono' }, job.id), h(Pill, { tone }, stateText), job.dryRun ? h(Pill, { tone: 'warn' }, 'DRY-RUN') : null, verified ? h(Pill, { tone: 'ok' }, t('flash.verified', { mb: (Number(job.verifiedBytes) / 1048576).toFixed(1) })) : null, h('span', { className: 'rdk-small rdk-muted' }, imageName)), running ? h(Button, { size: 'sm', variant: 'danger', icon: I.Stop, onClick: () => RDK_STORE.cancelFlash(job.id) }, t('flash.job.cancel')) : null),
    h('div', { className: cls('rdk-progress', running && job.bytesTotal === 0 && 'indeterminate'), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(job.percent || 0) }, h('i', { style: { width: `${running && job.bytesTotal === 0 ? 35 : Math.max(0, Math.min(100, job.percent || 0))}%` } })),
    h('div', { className: 'rdk-small rdk-muted rdk-row wrap', style: { gap: 14 } },
      h('span', null, `${Math.round(job.percent || 0)}% · ${fmtBytes(job.bytesDone)} / ${fmtBytes(job.bytesTotal)}`), h('span', null, `${t('flash.job.speed')} ${fmtSpeed(job.speedBps)}`), running ? h('span', null, `${t('flash.job.eta')} ${fmtTime(job.etaSec)}`) : null, h('span', null, `${t('flash.job.phase')}: ${job.phase}`)),
    job.error ? h('div', { className: 'rdk-small', style: { color: 'var(--rdk-danger)', whiteSpace: 'pre-wrap' } }, RDK_UI.errorText({ code: job.errorCode, message: job.error })) : null,
    job.log && job.log.length ? h('details', null, h('summary', { className: 'rdk-small rdk-muted', style: { cursor: 'pointer' } }, t('flash.job.log')), h('pre', { className: 'rdk-pre', style: { marginTop: 6, maxHeight: 180 } }, job.log.join('\n'))) : null)
}

/* ───────────── Desktop (VNC) ───────────── */
function DesktopTab({ snap, selected, board, ask }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const v = snap.vnc; const { Button, Alert, Field, Pill, Empty, cls } = RDK_UI; const I = RDK_ICONS
  const online = selected && selected.state === 'online'
  const vncServer = snap.state && (snap.state.vnc || []).find(x => x.deviceId === snap.selectedId)
  const connected = vncServer && vncServer.state === 'connected'
  const errored = !!(v.error || v.lastDisconnect || (vncServer && (vncServer.state === 'error' || vncServer.state === 'closed')))
  const canvasRef = React.useRef(null)
  useEffect(() => { RDK_VNC_STREAM.setCanvas(canvasRef.current); return () => RDK_VNC_STREAM.setCanvas(null) }, [connected, snap.tab])
  // Pointer handling
  const onPointer = (e) => {
    if (!connected) return
    const { x, y } = RDK_VNC_STREAM.toRemote(e)
    if (e.type === 'pointerdown') { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ } RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: e.button === 2 ? 4 : e.button === 1 ? 2 : 1 }) }
    else if (e.type === 'pointerup') { RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: 0 }) }
    else if (e.type === 'pointermove') { const buttons = e.buttons || 0; RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: buttons ? ((buttons & 1) ? 1 : (buttons & 2) ? 2 : 4) : 0 }) }
    else if (e.type === 'contextmenu') { e.preventDefault() }
    else if (e.type === 'wheel') { e.preventDefault(); const b = e.deltaY < 0 ? 8 : 16; RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: b }); setTimeout(() => RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: 0 }), 40) }
  }
  const keyEvent = (down) => (e) => {
    if (!connected) return
    const ks = keysymFromEvent(e)
    if (!ks) return
    e.preventDefault()
    RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down })
  }
  const typeText = (text) => { for (const ch of String(text)) { const ks = ch.codePointAt(0); if (ks >= 0x20 && ks <= 0x7e) RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: true }) ; RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: false }) } }
  const [clip, setClip] = React.useState('')
  const envLines = (v.env || '').split('\n'); const env = {}; let cur = null; for (const line of envLines) { const m = /^@@(\w+)$/.exec(line.trim()); if (m) { cur = m[1]; env[cur] = []; continue } if (cur && line.trim()) env[cur].push(line.trim()) }
  return h(React.Fragment, null,
    h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('vnc.title')), h('p', { className: 'rdk-sub' }, t('vnc.subtitle'))),
    !selected ? h(EmptyDevice, { icon: I.Desktop, title: t('vnc.noDevice'), from: 'desktop' }) : !online ? h(OfflineNotice, { name: selected.name }) : h(React.Fragment, null,
      h('section', { className: 'rdk-card' },
        h('div', { className: 'rdk-row wrap', style: { gap: 10 } },
          h('div', { className: 'rdk-grow', style: { minWidth: 200 } }, h(Field, { label: t('vnc.password') }, h('input', { className: 'rdk-input', type: 'password', autoComplete: 'off', placeholder: t('vnc.passwordPlaceholder'), value: v.password, onChange: (e) => store.setSection('vnc', { password: e.target.value }), 'aria-label': t('vnc.password') }))),
          connected ? h(Button, { variant: 'danger', icon: I.X, onClick: () => store.vncStop() }, t('vnc.disconnect')) : h(Button, { variant: 'primary', icon: I.Desktop, disabled: !!v.connecting, onClick: () => store.vncStart() }, v.connecting ? h('span', { className: 'rdk-spin' }) : null, v.connecting ? t('vnc.connecting') : (errored ? t('vnc.reconnect') : t('vnc.connect'))),
          h(Button, { icon: I.Radar, disabled: !!v.envLoading, onClick: () => store.vncPrepare() }, v.envLoading ? t('common.loading') : t('vnc.prepare')),
          h(Button, { icon: I.Sparkle, onClick: () => ask(t('quick.vnc.p')) }, t('dev.askDeepSeek'))),
        v.error ? h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'err' }, v.error, /password|口令/i.test(v.error) ? ' ' + t('vnc.needPassword') : '')) : null,
        v.lastDisconnect && !v.error && !connected ? h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'warn' }, t('vnc.closed'))) : null,
        connected ? h('div', { className: 'rdk-row wrap', style: { marginTop: 12, gap: 10 } },
          h('span', { className: 'rdk-row', style: { gap: 6 } }, h(I.Image, { size: 15 }), h('span', { className: 'rdk-small' }, `${v.size ? t('vnc.size') + ' ' + v.size.width + ' × ' + v.size.height : ''}${vncServer.port ? ' · ' + t('vnc.port') + ' :' + vncServer.port : ''}`)),
          h('div', { className: 'rdk-sep' }),
          h('label', { className: 'rdk-row rdk-small', style: { gap: 6 } }, t('vnc.quality'), h('input', { className: 'rdk-range', type: 'range', min: 15, max: 95, step: 5, value: v.quality, onChange: (e) => store.vncQuality(Number(e.target.value)), 'aria-label': t('vnc.quality') }), h('span', { className: 'rdk-mono' }, String(v.quality))),
          h(Button, { size: 'sm', onClick: () => store.setSection('vnc', { fit: !v.fit }) }, v.fit ? t('vnc.scale100') : t('vnc.fit')),
          h('label', { className: 'rdk-row rdk-small', style: { gap: 6, cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: !!v.viewOnly, onChange: (e) => store.vncViewOnly(e.target.checked) }), t('vnc.viewOnly')),
          h('div', { className: 'rdk-sep' }),
          h('div', { className: 'rdk-row', style: { gap: 6 } }, h('input', { className: 'rdk-input', style: { width: 170, padding: '4px 8px' }, placeholder: t('vnc.clipboardPlaceholder'), value: clip, onChange: (e) => setClip(e.target.value), 'aria-label': t('vnc.sendClipboard'), disabled: !!v.viewOnly }), h(Button, { size: 'sm', disabled: !clip || !!v.viewOnly, onClick: () => { RDK_VNC_STREAM.sendInput({ type: 'cut', text: clip }); setClip('') } }, t('vnc.sendClipboard'))),
          h(Button, { size: 'sm', disabled: !!v.viewOnly, onClick: () => { for (const ks of [0xffe3, 0xffe9, 0xff63]) RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: true }); for (const ks of [0xff63, 0xffe9, 0xffe3]) RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: false }) } }, t('vnc.ctrlAltDel'))) : null),
      h('div', { className: 'rdk-vnc-stage' },
        h('div', { className: 'rdk-vnc-viewport' },
          h('canvas', { ref: canvasRef, className: cls('rdk-canvas', !v.fit && 'actual'), tabIndex: 0, 'aria-label': t('vnc.title') + ' canvas', style: { display: connected ? 'block' : 'none', cursor: v.viewOnly ? 'default' : 'crosshair' },
            onPointerDown: onPointer, onPointerUp: onPointer, onPointerMove: onPointer, onContextMenu: onPointer, onWheel: onPointer,
            onKeyDown: keyEvent(true), onKeyUp: keyEvent(false),
            onPaste: (e) => { const txt = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; if (txt) { e.preventDefault(); RDK_VNC_STREAM.sendInput({ type: 'cut', text: txt }) } } })),
        !connected ? h('div', { className: 'rdk-vnc-overlay' }, v.connecting ? h(React.Fragment, null, h('span', { className: 'rdk-spin' }), h('span', null, t('vnc.connecting'))) : h(React.Fragment, null, h(I.Desktop, { size: 30 }), h('strong', null, errored ? t('vnc.error') : t('vnc.connect')), errored ? h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, disabled: !!v.connecting, onClick: () => store.vncStart() }, t('vnc.reconnect')) : null, h('span', { className: 'rdk-small rdk-muted' }, t('vnc.aiHint')), h('span', { className: 'rdk-small rdk-muted rdk-vnc-support' }, t('vnc.support')))) : null),
      connected ? h('p', { className: 'rdk-small rdk-muted rdk-vnc-support', style: { marginTop: 8 } }, t('vnc.support')) : null,
      v.env ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-h2' }, t('vnc.prepare')), h(Button, { size: 'sm', variant: 'ghost', icon: I.Refresh, onClick: () => store.vncPrepare() }, t('common.refresh'))),
        h('div', { className: 'rdk-kv', style: { marginTop: 10 } }, [['bin', 'vnc.env.bin'], ['pkg', 'vnc.env.pkg'], ['sock', 'vnc.env.sock'], ['listen', 'vnc.env.listen'], ['disp', 'vnc.env.disp']].map(([k, lk]) => h('div', { key: k }, h('div', { className: 'rdk-k' }, t(lk)), h('div', { className: 'rdk-v mono', style: { whiteSpace: 'pre-wrap' } }, (env[k] && env[k].length ? env[k].join('\n') : t('vnc.env.none')))))),
        h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'info' }, t('vnc.env.tip')))) : null))
}

function keysymFromEvent(e) {
  const key = e.key
  const special = { Enter: 0xff0d, Backspace: 0xff08, Tab: 0xff09, Escape: 0xff1b, Delete: 0xffff, Home: 0xff50, End: 0xff57, PageUp: 0xff55, PageDown: 0xff56, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53, ArrowDown: 0xff54, Insert: 0xff63, F1: 0xffbe, F2: 0xffbf, F3: 0xffc0, F4: 0xffc1, F5: 0xffc2, F6: 0xffc3, F7: 0xffc4, F8: 0xffc5, F9: 0xffc6, F10: 0xffc7, F11: 0xffc8, F12: 0xffc9, Shift: 0xffe1, Control: 0xffe3, Alt: 0xffe9, Meta: 0xffe7, CapsLock: 0xffe5 }
  if (special[key] !== undefined) return special[key]
  if (e.ctrlKey && key.length === 1) { const c = key.toUpperCase().charCodeAt(0); if (c >= 64 && c <= 95) return c - 64 }
  if (key.length === 1) return key.codePointAt(0)
  return 0
}

/* ───────────── Terminal ───────────── */
function TerminalTab({ snap, selected }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const { Button, Alert, Empty, cls } = RDK_UI; const I = RDK_ICONS
  const online = selected && selected.state === 'online'
  const tabs = selected ? (snap.shellTabs || []).filter(tb => tb.deviceId === selected.id) : []
  const active = tabs.find(x => x.id === snap.activeShell) || tabs[0] || null
  // One stable host element per shell tab; only the active host is visible. Switching tabs never recreates xterm state.
  useEffect(() => { if (active) requestAnimationFrame(() => RDK_TERMINALS.fit(active.id)) }, [active && active.id, snap.tab])
  useEffect(() => { if (!active) return; const onR = () => RDK_TERMINALS.fit(active.id); window.addEventListener('resize', onR); return () => window.removeEventListener('resize', onR) }, [active && active.id])
  useEffect(() => { if (active && snap.activeShell !== active.id) RDK_STORE.setActiveShell(active.id) }, [active && active.id, snap.activeShell])
  const header = h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('term.title')), h('p', { className: 'rdk-sub' }, t('term.subtitle')))
  if (!selected) return h(React.Fragment, null, header, h(EmptyDevice, { icon: I.Terminal, title: t('term.noDevice'), from: 'terminal' }))
  if (!online) return h(React.Fragment, null, header, h(OfflineNotice, { name: selected.name }))
  return h(React.Fragment, null, header,
    h('div', { className: 'rdk-row wrap', style: { justifyContent: 'space-between' } },
      h('div', { className: 'rdk-term-tabs', role: 'tablist', 'aria-label': t('term.title') }, tabs.map(tb => h('div', { key: tb.id, className: cls('rdk-term-tab', active && active.id === tb.id && 'active'), role: 'tab', 'aria-selected': !!(active && active.id === tb.id) },
        h('button', { type: 'button', onClick: () => store.setActiveShell(tb.id), style: { appearance: 'none', border: 'none', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', padding: 0 } }, h(I.Terminal, { size: 13, style: { verticalAlign: '-2px', marginRight: 4 } }), tb.title),
        h('button', { type: 'button', 'aria-label': t('term.close') + ' ' + tb.title, title: t('term.close'), onClick: (e) => { e.stopPropagation(); store.closeShell(tb.id) }, style: { appearance: 'none', border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '0 2px', display: 'inline-flex' } }, h(I.X, { size: 12 }))))),
      h(Button, { variant: 'primary', icon: I.Plus, onClick: () => store.openShell(selected.id) }, t('term.new'))),
    h('div', { className: 'rdk-term-wrap' }, tabs.length ? tabs.map(tb => h('div', { key: tb.id, className: 'rdk-term-host', 'aria-label': tb.title, 'aria-hidden': !(active && active.id === tb.id), style: { display: active && active.id === tb.id ? 'block' : 'none' }, ref: (el) => { if (el) RDK_TERMINALS.mount(tb.id, el) } })) : h('div', { style: { height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 } }, h(I.Terminal, { size: 30 }), h('span', { className: 'rdk-muted' }, t('term.subtitle')), h(Button, { variant: 'primary', icon: I.Plus, onClick: () => store.openShell(selected.id) }, t('term.new')))),
    h('p', { className: 'rdk-small rdk-muted', style: { marginTop: 8 } }, t('term.toolsHint')))
}

/* ───────────── Files ───────────── */
function FilesTab({ snap, selected }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const f = store.filesFor(snap); const { Button, Alert, Field, Empty, fmtBytes, cls } = RDK_UI; const I = RDK_ICONS
  const online = selected && selected.state === 'online'
  const [pathInput, setPathInput] = React.useState(f.path || '/')
  useEffect(() => { setPathInput(f.path || '/') }, [f.path, snap.selectedId])
  const go = (p) => { const v = (p || '/').trim() || '/'; store.listFiles(v) }
  const up = () => { const p = (f.path || '/').replace(/\/+$/, ''); const i = p.lastIndexOf('/'); go(i <= 0 ? '/' : p.slice(0, i)) }
  const openEntry = (en) => { if (en.isDir) go((f.path === '/' ? '/' : f.path + '/') + en.name); else store.readBoardFile((f.path === '/' ? '/' : f.path + '/') + en.name) }
  const [editor, setEditor] = React.useState(null)
  useEffect(() => { setEditor(null) }, [snap.selectedId])
  const onSave = async () => { if (!selected || f.previewTruncated) return; const ok = await store.saveBoardFile(editor.path, editor.content); if (ok) { store.readBoardFile(editor.path); setEditor(null) } }
  useEffect(() => {
    if (!online || !selected) return
    const cur = RDK_STORE.getSnapshot().files.byDevice[selected.id]
    if (cur && (cur.loading || cur.loadedForDevice === selected.id)) return
    RDK_STORE.listFiles((cur && cur.path) || '/')
  }, [online, selected && selected.id, snap.tab])
  const header = h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('files.title')), h('p', { className: 'rdk-sub' }, t('files.subtitle')))
  if (!selected) return h(React.Fragment, null, header, h(EmptyDevice, { icon: I.Folder, title: t('term.noDevice'), from: 'files' }))
  if (!online) return h(React.Fragment, null, header, h(OfflineNotice, { name: selected.name }))

  const rowFor = (en) => h('div', { key: en.name, className: cls('rdk-file-row', en.isDir && 'dir'), onClick: en.isDir ? () => openEntry(en) : undefined, onDoubleClick: !en.isDir ? () => openEntry(en) : undefined, role: en.isDir ? 'button' : undefined, tabIndex: en.isDir ? 0 : undefined, onKeyDown: en.isDir ? (e) => { if (e.key === 'Enter') openEntry(en) } : undefined },
    h('span', { className: 'rdk-row', style: { gap: 8, minWidth: 0 } }, en.isDir ? h(I.Folder, { size: 16 }) : h(I.File, { size: 16 }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: en.name }, en.name), en.isDir ? h('span', { className: 'rdk-pill' }, t('files.dir')) : null),
    h('span', { className: 'rdk-muted rdk-small' }, en.isDir ? '—' : fmtBytes(en.size)),
    h('span', { className: 'rdk-row', style: { gap: 4, justifyContent: 'flex-end' } }, !en.isDir ? h(Button, { size: 'sm', variant: 'ghost', onClick: (e) => { e.stopPropagation(); openEntry(en) } }, t('files.preview')) : null))

  const listSection = h('section', { className: 'rdk-card', key: 'list' },
    h('form', { className: 'rdk-row', onSubmit: (e) => { e.preventDefault(); go(pathInput) } },
      h(Button, { size: 'sm', icon: I.ChevronUp, onClick: up, title: t('files.up'), type: 'button' }, t('files.up')),
      h('div', { className: 'rdk-grow' }, h('input', { className: 'rdk-input rdk-mono', value: pathInput, onChange: (e) => setPathInput(e.target.value), placeholder: t('files.pathPlaceholder'), 'aria-label': t('files.pathPlaceholder') })),
      h(Button, { type: 'submit', icon: I.Folder }, t('common.open')),
      h(Button, { type: 'button', icon: I.Refresh, onClick: () => go(pathInput) }, t('common.refresh'))),
    f.err ? h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'err' }, f.err)) : null,
    f.msg ? h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 8 } }, f.msg) : null,
    f.loading ? h('div', { className: 'rdk-row', style: { marginTop: 12, gap: 8 } }, h('span', { className: 'rdk-spin' }), t('common.loading'))
      : h('div', { style: { marginTop: 10 } },
        h('div', { className: 'rdk-file-row head' }, h('span', null, t('files.title')), h('span', null, t('files.size')), h('span', null, '')),
        !f.entries.length && !f.err ? h('div', { className: 'rdk-muted rdk-small', style: { padding: '16px 10px' } }, t('files.empty')) : f.entries.map(rowFor)))

  const previewSection = f.previewName ? h('section', { className: 'rdk-card', key: 'preview' },
    h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } },
      h('div', { className: 'rdk-h2 rdk-mono' }, f.previewName),
      h('div', { className: 'rdk-row', style: { gap: 6 } },
        h(Button, { size: 'sm', variant: 'ghost', onClick: () => { setEditor(null); store.setFiles(selected.id, { previewName: '', preview: null, previewTruncated: false }) } }, t('common.close')),
        h(Button, { size: 'sm', variant: 'ghost', icon: I.Download, onClick: () => store.setFiles(selected.id, { downloadPath: `/tmp/${f.previewName.split('/').pop()}` }) }, t('files.download')))),
    f.previewLoading ? h('div', { className: 'rdk-row', style: { gap: 8 } }, h('span', { className: 'rdk-spin' }), t('common.loading')) : h(React.Fragment, null,
      h('textarea', { className: 'rdk-area', style: { marginTop: 8, minHeight: 200, whiteSpace: 'pre', overflow: 'auto' }, spellCheck: false, readOnly: !!f.previewTruncated, value: editor && editor.path === f.previewName ? editor.content : (f.preview || ''), onChange: (e) => setEditor({ path: f.previewName, content: e.target.value }), onFocus: () => { if (!(editor && editor.path === f.previewName)) setEditor({ path: f.previewName, content: f.preview || '' }) }, 'aria-label': t('files.preview') + ' ' + f.previewName }),
      f.previewTruncated ? h('div', { className: 'rdk-small', style: { marginTop: 4, color: 'var(--rdk-warn)' } }, t('files.truncatedReadonly')) : null,
      h('div', { className: 'rdk-row', style: { marginTop: 8, justifyContent: 'flex-end' } }, h(Button, { variant: 'primary', disabled: !!f.busy || !!f.previewTruncated || !(editor && editor.path === f.previewName), onClick: onSave }, t('files.save'))))) : null

  const transferSection = h('section', { className: 'rdk-card', key: 'transfer' },
    h('div', { className: 'rdk-h2', style: { marginBottom: 10 } }, t('files.upload')),
    h('div', { className: 'rdk-row wrap' },
      h('div', { className: 'rdk-grow' }, h(Field, { label: t('files.upload.local') }, h('input', { className: 'rdk-input rdk-mono', placeholder: '/Users/…/model.hbm', value: f.uploadLocal, onChange: (e) => store.setFiles(selected.id, { uploadLocal: e.target.value }) }))),
      h('div', { className: 'rdk-grow' }, h(Field, { label: t('files.upload.remote') }, h('input', { className: 'rdk-input rdk-mono', placeholder: '/userdata/', value: f.uploadRemote, onChange: (e) => store.setFiles(selected.id, { uploadRemote: e.target.value }) }))),
      h(Button, { variant: 'primary', icon: I.Upload, disabled: !!f.busy, onClick: () => store.uploadBoardFile() }, f.busy ? t('common.busy') : t('files.transfer.start'))),
    f.downloadPath ? h('div', { className: 'rdk-row wrap', style: { marginTop: 12 } },
      h('div', { className: 'rdk-grow' }, h(Field, { label: t('files.download.path') }, h('input', { className: 'rdk-input rdk-mono', value: f.downloadPath, onChange: (e) => store.setFiles(selected.id, { downloadPath: e.target.value }) }))),
      h(Button, { icon: I.Download, disabled: !!f.busy, onClick: () => store.downloadBoardFile(f.previewName, f.downloadPath) }, t('files.download'))) : null)

  return h(React.Fragment, null, header, listSection, previewSection, transferSection)
}

/* ───────────── Develop ───────────── */
function DevelopTab({ snap, selected, selectedProfile, ask }) {
  const store = RDK_STORE, h = React.createElement, t = (k, vars) => RDKI18N.t(k, vars)
  const d = store.devFor(snap); const { Button, Alert, Pill, Empty, cls } = RDK_UI; const I = RDK_ICONS
  const online = selected && selected.state === 'online'
  const modes = [['tros', 'dev.mode.tros', 'dev.mode.tros.d', 'dev.prompt.tros'], ['bpu', 'dev.mode.bpu', 'dev.mode.bpu.d', 'dev.prompt.bpu'], ['log', 'dev.mode.log', 'dev.mode.log.d', 'dev.prompt.log'], ['wifi', 'dev.mode.wifi', 'dev.mode.wifi.d', 'dev.prompt.wifi']]
  const askMode = (prompt) => ask(prompt)
  return h(React.Fragment, null,
    h('div', null, h('h2', { className: 'rdk-title', style: { fontSize: 20 } }, t('dev.title')), h('p', { className: 'rdk-sub' }, t('dev.subtitle'))),
    !selected ? h(EmptyDevice, { icon: I.Code, title: t('agent.noDevice'), from: 'develop' }) : !online ? h(OfflineNotice, { name: selected.name }) : h(React.Fragment, null,
      h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2' }, t('dev.mode')), h('div', { className: 'rdk-modes', style: { marginTop: 10, gridTemplateColumns: 'repeat(4, minmax(0,1fr))' } }, modes.map(([id, tk, dk, pk]) => h('div', { key: id, style: { display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)' } }, h('strong', { style: { fontSize: 13 } }, t(tk)), h('span', { className: 'rdk-small rdk-muted rdk-grow', style: { lineHeight: 1.45 } }, t(dk)), h(Button, { size: 'sm', variant: 'primary', icon: I.Sparkle, onClick: () => askMode(t(pk)) }, t('dev.askDeepSeek')))))),
      h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-h2' }, t('dev.result'), ' · ', selected.name), d.loading ? h('span', { className: 'rdk-row rdk-small rdk-muted' }, h('span', { className: 'rdk-spin' }), d.action) : null),
        h('div', { className: 'rdk-row wrap', style: { marginTop: 10, gap: 6 } }, [['env', 'dev.ros.env'], ['topics', 'dev.ros.topics'], ['nodes', 'dev.ros.nodes'], ['hbm', 'dev.ros.hbm']].map(([a, lk]) => h(Button, { key: a, size: 'sm', icon: I.Play, disabled: !!d.loading, onClick: () => store.runDev(a) }, t(lk))), h(Button, { size: 'sm', icon: I.Play, disabled: !!d.loading, onClick: () => store.runDev('logs') }, t('dev.logs')), h(Button, { size: 'sm', icon: I.Play, disabled: !!d.loading, onClick: () => store.runDev('network') }, t('dev.network'))),
        d.err ? h('div', { style: { marginTop: 10 } }, h(Alert, { tone: 'err' }, d.err)) : null,
        d.result ? h('div', { style: { marginTop: 10 } }, h('div', { className: 'rdk-row wrap', style: { gap: 8, marginBottom: 6 } }, h(Pill, { tone: d.result.code === 0 ? 'ok' : 'warn' }, `exit ${d.result.code}`), h('span', { className: 'rdk-small rdk-muted' }, d.result.action || d.action), h('span', { className: 'rdk-small rdk-muted' }, t('dev.resultOf', { device: selected.name }))), h('pre', { className: 'rdk-pre' }, (d.result.stdout || '') + (d.result.stderr ? '\n' + d.result.stderr : ''))) : null,
        !d.result && !d.loading && !d.err ? h('p', { className: 'rdk-sub', style: { marginTop: 8 } }, t('dev.pickReadOnly')) : null),
      h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row' }, h(I.Sparkle, { size: 16, style: { color: 'var(--rdk-accent)' } }), h('div', { className: 'rdk-h2' }, t('dev.cards.tips.t'))), h('p', { className: 'rdk-sub', style: { marginTop: 6 } }, t('dev.cards.tips.d')), h('div', { className: 'rdk-grid2', style: { marginTop: 10 } }, h(Alert, { tone: 'info' }, h('strong', null, t('dev.cards.topics.t')), h('pre', { className: 'rdk-pre', style: { marginTop: 6, border: 'none', background: 'transparent', padding: 0 } }, t('dev.tips')))))))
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
