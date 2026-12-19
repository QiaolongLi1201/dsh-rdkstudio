/* RDK Workbench — right-sidebar tab views (no JSX; h() calls).
 *
 * The plugin no longer owns a full-page panel: it contributes four tab types to DSH's right sidebar
 * (Flash image, Terminal, Board files, Remote desktop) plus a board chip in the composer. These views are
 * rendered *inside* the sidebar's tab bodies, so they are compact (≈ 380–480px wide), scroll internally and
 * must not assume a full-width page.
 */
const RDK_VIEWS = (() => {
  const h = (...a) => React.createElement(...a)
  const t = (k, vars) => RDKI18N.t(k, vars)
  const I = RDK_ICONS
  /** Tab kinds accepted by the host sidebarRight controller (single source used by the board menu). */
  const TAB_KINDS = { flash: 'rdk-flash', terminal: 'rdk-terminal', files: 'rdk-files', desktop: 'rdk-vnc' }

  function focusDomId(id) { try { if (typeof document !== 'undefined' && document && typeof document.getElementById === 'function') { const el = document.getElementById(id); if (el && typeof el.focus === 'function') el.focus() } } catch { /* ignore */ } }

  /** Small shared building blocks. */
  function Caret({ snap }) {
    if (!snap) return null
    const { StateDot, Button, cls } = RDK_UI
    const selected = snap._selected
    if (snap.ws === 'reconnecting' || snap.ws === 'closed' || snap.ws === 'error') {
      return h('div', { className: 'rdk-alert warn rdk-row wrap', role: 'status', style: { justifyContent: 'space-between', gap: 8 } },
        h('span', { className: 'rdk-row', style: { gap: 8, minWidth: 0 } }, h('span', { className: 'rdk-spin' }), h('span', { className: 'rdk-small' }, t('ws.reconnecting', { n: snap.wsAttempt || 1 }))),
        h(Button, { size: 'sm', onClick: () => RDK_STORE.retrySocket() }, t('ws.retryNow')))
    }
    if (snap.ws === 'gaveup') {
      return h('div', { className: 'rdk-alert err rdk-row wrap', role: 'alert', style: { justifyContent: 'space-between', gap: 8 } },
        h('span', { className: 'rdk-small' }, h('strong', null, t('ws.gaveUp')), ' · ', t('ws.gaveUpHint')),
        h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, onClick: () => RDK_STORE.retrySocket() }, t('ws.retryConnect')))
    }
    if (snap.phase === 'error') {
      return h('div', { className: 'rdk-alert err rdk-row wrap', role: 'alert', style: { justifyContent: 'space-between', gap: 8 } },
        h('span', { className: 'rdk-small' }, t('error.load'), ' ', snap.error || ''),
        h(Button, { size: 'sm', onClick: () => { RDK_STORE.loadState().then(() => RDK_STORE.connectSocket()).catch(() => {}) } }, t('error.retry')))
    }
    if (!selected) {
      return h('div', { className: 'rdk-alert info rdk-row wrap', style: { justifyContent: 'space-between', gap: 8 } },
        h('span', { className: 'rdk-small' }, t('chip.noDevice')),
        h(Button, { size: 'sm', variant: 'primary', icon: I.Plus, onClick: () => RDK_STORE.set({ modal: { type: 'add', from: 'sidebar' } }) }, t('chip.add')))
    }
    return null
  }

  /** The device strip at the top of every sidebar tab: which board this tab acts on + a quick switch. */
  function DeviceBar({ snap, selected }) {
    if (!selected) return null
    const { StateDot, Pill, cls } = RDK_UI
    const state = selected.state
    const label = state === 'online' ? t('devices.state.online') : state === 'connecting' ? t('devices.state.connecting') : state === 'error' ? t('devices.state.error') : t('devices.state.offline')
    return h('div', { className: 'rdk-devbar', role: 'status' },
      h('span', { className: cls('rdk-pill', state === 'online' ? 'ok' : state === 'error' ? 'err' : '') }, h(StateDot, { state }), selected.name || selected.host),
      selected.profile ? h(Pill, { tone: 'accent' }, selected.profile.label || selected.profile.boardId) : null,
      h('span', { className: 'rdk-small rdk-muted' }, label),
      h('span', { className: 'rdk-grow' }),
      state === 'online' ? null : h('button', { type: 'button', className: 'rdk-btn sm ghost', onClick: () => { RDK_STORE.connectDevice(selected.id).catch(() => {}) } }, t('devices.reconnect')),
      h('button', { type: 'button', className: 'rdk-btn sm ghost', title: t('chip.manage'), 'aria-label': t('chip.manage'), onClick: () => RDK_STORE.set({ modal: { type: 'deviceMenu', id: selected.id } }) }, h(I.Board, { size: 14 })))
  }

  /** A full-tab state: nothing to act on yet (no device) or the device is not online. */
  function EmptyState({ snap, selected, icon, titleKey, addKey, view }) {
    const { Button, Empty } = RDK_UI
    const viewAttr = view ? { 'data-rdk-view': view } : {}
    if (!selected) {
      return h('div', { className: 'rdk-pane', ...viewAttr },
        h(Caret, { snap }),
        h(Empty, { icon, title: t(titleKey), hint: t('empty.noDeviceHint'), action: h(Button, { variant: 'primary', icon: I.Plus, onClick: () => RDK_STORE.set({ modal: { type: 'add', from: 'sidebar' } }) }, t('empty.goAdd')) }))
    }
    return h('div', { className: 'rdk-pane', ...viewAttr },
      h(Caret, { snap: { ...snap, _selected: selected } }),
      h(DeviceBar, { snap, selected }),
      h('div', { className: 'rdk-card flat', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '22px 14px', textAlign: 'center' } },
        h('span', { 'aria-hidden': 'true', style: { color: 'var(--rdk-accent)' } }, h(icon, { size: 26 })),
        h('strong', null, t('empty.offlineTitle', { name: selected.name || selected.host })),
        h('span', { className: 'rdk-small rdk-muted' }, t('empty.offlineHint', { name: selected.name || '' })),
        h(Button, { variant: 'primary', icon: I.Power, disabled: selected.state === 'connecting', onClick: () => { RDK_STORE.connectDevice(selected.id).catch(() => {}) } }, selected.state === 'connecting' ? t('hero.connecting') : t('devices.reconnect'))))
  }

  const paneScroll = (children) => h('div', { className: 'rdk-pane rdk-pane-fill' }, children)

  /* ───────────── Flash image ───────────── */
  function ImageInfo({ info }) {
    const { Alert, Pill } = RDK_UI
    return h('div', null, h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
      h(Pill, { tone: 'accent' }, info.name || info.path), h(Pill, null, t('flash.image.format') + ': ' + info.format),
      info.layout !== 'unknown' ? h(Pill, { tone: 'ok' }, t('flash.image.layout') + ': ' + info.layout) : h(Pill, { tone: 'warn' }, t('flash.image.layout') + ': ' + t('common.unknown')),
      h(Pill, null, t('flash.image.compressed') + ': ' + RDK_UI.fmtBytes(info.compressedSize)), info.bytes && info.bytes !== info.compressedSize ? h(Pill, null, t('flash.image.bytes') + ': ' + RDK_UI.fmtBytes(info.bytes)) : null,
      info.boardHint ? h(Pill, { tone: 'accent' }, t('flash.image.hint') + ': ' + info.boardHint) : null),
      info.gptMeta ? h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 4 } }, info.gptMeta) : null,
      info.warning ? h('div', { style: { marginTop: 6 } }, h(Alert, { tone: 'warn' }, info.warning)) : null)
  }

  function FlashJob({ job, stateText }) {
    const { Button, Pill, fmtBytes, fmtSpeed, fmtTime, cls } = RDK_UI
    const running = job.state === 'running'
    const tone = job.state === 'done' ? (job.dryRun ? 'accent' : 'ok') : job.state === 'error' ? 'err' : job.state === 'running' ? 'accent' : ''
    const imageName = String(job.image === null || job.image === undefined ? '' : (typeof job.image === 'object' ? (job.image.name || job.image.path || '') : job.image)).split('/').pop()
    const verified = job.state === 'done' && job.verifiedBytes !== null && job.verifiedBytes !== undefined
    return h('div', { className: 'rdk-item', style: { flexDirection: 'column', alignItems: 'stretch', gap: 8, cursor: 'default' } },
      h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-row', style: { gap: 8, flexWrap: 'wrap' } }, h('strong', { className: 'rdk-mono' }, job.id), h(Pill, { tone }, stateText), job.dryRun ? h(Pill, { tone: 'warn' }, 'DRY-RUN') : null, verified ? h(Pill, { tone: 'ok' }, t('flash.verified', { mb: (Number(job.verifiedBytes) / 1048576).toFixed(1) })) : null, h('span', { className: 'rdk-small rdk-muted' }, imageName)), running ? h(Button, { size: 'sm', variant: 'danger', icon: I.Stop, onClick: () => RDK_STORE.cancelFlash(job.id) }, t('flash.job.cancel')) : null),
      h('div', { className: cls('rdk-progress', running && job.bytesTotal === 0 && 'indeterminate'), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(job.percent || 0) }, h('i', { style: { width: `${running && job.bytesTotal === 0 ? 35 : Math.max(0, Math.min(100, job.percent || 0))}%` } })),
      h('div', { className: 'rdk-small rdk-muted rdk-row wrap', style: { gap: 12 } },
        h('span', null, `${Math.round(job.percent || 0)}% · ${fmtBytes(job.bytesDone)} / ${fmtBytes(job.bytesTotal)}`), h('span', null, `${t('flash.job.speed')} ${fmtSpeed(job.speedBps)}`), running ? h('span', null, `${t('flash.job.eta')} ${fmtTime(job.etaSec)}`) : null, h('span', null, `${t('flash.job.phase')}: ${job.phase}`)),
      job.error ? h('div', { className: 'rdk-small', style: { color: 'var(--rdk-danger)', whiteSpace: 'pre-wrap' } }, RDK_UI.errorText({ code: job.errorCode, message: job.error })) : null,
      job.log && job.log.length ? h('details', null, h('summary', { className: 'rdk-small rdk-muted', style: { cursor: 'pointer' } }, t('flash.job.log')), h('pre', { className: 'rdk-pre', style: { marginTop: 6, maxHeight: 160 } }, job.log.join('\n'))) : null)
  }

  function FlashView({ tab }) {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const { Button, Alert, Pill, Field, Empty, cls } = RDK_UI
    const f = snap.flash
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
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
    const doInspect = async () => { const p = (inspectPath || '').trim(); if (!p) return; RDK_STORE.setSection('flash', { inspectError: '', inspect: null }); try { const r = await RDK_STORE.api('flash/inspect', { path: p }); RDK_STORE.setSection('flash', { inspect: r, image: r.readable ? r : f.image }) } catch (e) { RDK_STORE.setSection('flash', { inspectError: RDK_UI.errorText(e) }) } }

    return h('div', { className: 'rdk-pane rdk-pane-fill', 'data-rdk-view': 'flash' },
      h(Caret, { snap: { ...snap, _selected: selected } }),
      selected ? h(DeviceBar, { snap, selected }) : null,
      h('div', { className: 'rdk-row', style: { justifyContent: 'space-between', gap: 8 } },
        h('div', { style: { minWidth: 0 } }, h('div', { className: 'rdk-h2' }, t('flash.title')), h('div', { className: 'rdk-small rdk-muted' }, t('flash.paneHint'))),
        h('button', { type: 'button', className: 'rdk-btn sm ghost', title: t('common.refresh'), 'aria-label': t('common.refresh'), onClick: () => RDK_STORE.refreshFlash() }, h(I.Refresh, { size: 14 }))),
      h('div', { className: 'rdk-cards2', role: 'group', 'aria-label': t('flash.title') }, modes.map(([id, ic, tk, wk, dk, avail]) => h('button', { key: id, type: 'button', className: cls('rdk-mode', mode === id && 'active'), 'aria-pressed': mode === id, onClick: () => RDK_STORE.setSection('flash', { mode: id, err: '' }) }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h(ic, { size: 18 }), h('span', { className: cls('rdk-pill', avail ? 'ok' : 'warn') }, avail ? (caps && caps.modes[0] && caps.modes[0].available ? t('flash.available') : t('flash.guideOnly')) : t('flash.guideOnly'))), h('strong', null, t(tk)), h('span', { className: 'rdk-who' }, t(wk))))),
      !caps && f.loading ? h('div', { className: 'rdk-card', style: { display: 'flex', gap: 10, alignItems: 'center' } }, h('span', { className: 'rdk-spin' }), t('common.loading')) : null,
      f.err ? h(Alert, { tone: 'err' }, f.err) : null,
      mode !== 'tf' ? h('section', { className: 'rdk-card' },
        h('div', { className: 'rdk-row' }, h(I.Info, { size: 16 }), h('h3', null, t('flash.guide.title', { board: mode === 's100' ? 'RDK S100 / S100P' : mode === 's600' ? 'RDK S600' : 'eMMC' }))),
        h('p', { style: { whiteSpace: 'pre-wrap', marginTop: 8 } }, guideText()),
        h('p', { className: 'rdk-small rdk-muted' }, t('flash.image.inspectHint')),
        h('div', { className: 'rdk-row', style: { marginTop: 8 } }, h('div', { className: 'rdk-grow' }, h('input', { className: 'rdk-input', placeholder: t('flash.image.pathPlaceholder'), value: inspectPath, onChange: (e) => RDK_STORE.setSection('flash', { inspectPath: e.target.value }) })), h(Button, { size: 'sm', onClick: doInspect }, t('flash.image.inspect'))),
        f.inspect ? h('div', { style: { marginTop: 10 } }, h(ImageInfo, { info: f.inspect })) : null, f.inspectError ? h(Alert, { tone: 'err', children: f.inspectError }) : null)
        : h(React.Fragment, null,
          h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2' }, '① ', t('flash.step.image')), h('p', { className: 'rdk-sub' }, t('flash.images.found')),
            h('div', { className: 'rdk-row wrap', style: { marginTop: 8 } }, h('div', { className: 'rdk-grow', style: { minWidth: 160 } }, h('input', { className: 'rdk-input', name: 'rdk-image-path', autoComplete: 'off', placeholder: t('flash.image.pathPlaceholder'), value: inspectPath, onChange: (e) => RDK_STORE.setSection('flash', { inspectPath: e.target.value }), onKeyDown: (e) => { if (e.key === 'Enter') doInspect() } })), h(Button, { size: 'sm', icon: I.Eye, onClick: doInspect }, t('flash.image.inspect')), h(Button, { size: 'sm', variant: 'ghost', icon: I.Refresh, onClick: () => RDK_STORE.refreshImages() }, t('common.refresh'))),
            f.inspectError ? h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'err', children: f.inspectError })) : null,
            f.inspect ? h('div', { style: { marginTop: 10 } }, h(ImageInfo, { info: f.inspect })) : null,
            f.images.length ? h('div', { className: 'rdk-list', style: { marginTop: 10, maxHeight: 190, overflow: 'auto' } }, f.images.map(img => { const active = f.image && ((typeof f.image === 'string' ? f.image : f.image.path) === img.path); return h('button', { key: img.path, type: 'button', className: cls('rdk-item', active && 'active'), onClick: () => RDK_STORE.setSection('flash', { image: img, inspect: img, inspectPath: img.path, err: '', board: img.boardHint || f.board }) }, h(I.Image, { size: 16 }), h('div', { className: 'rdk-grow', style: { minWidth: 0 } }, h('div', { style: { fontWeight: 550, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, img.name), h('div', { className: 'rdk-small rdk-muted rdk-mono', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, img.path)), h(Pill, null, img.format), h(Pill, null, fmtBytes2(img.size)), img.boardHint ? h(Pill, { tone: 'accent' }, img.boardHint) : null, active ? h(I.Check, { size: 15 }) : null) })) : (!f.loading ? h('div', { style: { marginTop: 8 } }, h('span', { className: 'rdk-small rdk-muted' }, t('flash.images.none'))) : null)),
          h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-h2' }, '② ', t('flash.step.target')), h(Button, { size: 'sm', variant: 'ghost', icon: I.Refresh, onClick: () => RDK_STORE.refreshTargets() }, t('flash.targets.refresh'))),
            !f.targets.length ? h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'warn' }, t('flash.targets.none'))) : h('div', { className: 'rdk-list', style: { marginTop: 8 } }, f.targets.map(tg => h('div', { key: tg.id, className: cls('rdk-item', f.targetId === tg.id && 'active'), role: 'group' }, h(I.Card, { size: 18 }), h('div', { className: 'rdk-grow', style: { minWidth: 0 } }, h('div', { style: { fontWeight: 550 } }, `${tg.name} `, h('span', { className: 'rdk-mono rdk-muted' }, tg.node)), h('div', { className: 'rdk-small rdk-muted' }, `${t('flash.target.size')}: ${fmtBytes2(tg.size)} · ${t('flash.target.bus')}: ${tg.bus}${tg.mounted ? ' · ' + t('flash.target.mounted') : ''}${tg.internal ? ' · ⚠ ' + t('flash.target.systemRisk') : ''}`)), h(Button, { size: 'sm', variant: f.targetId === tg.id ? 'primary' : undefined, onClick: () => RDK_STORE.setSection('flash', { targetId: tg.id, err: '' }), 'aria-pressed': f.targetId === tg.id }, f.targetId === tg.id ? t('flash.target.chosen') : t('flash.target.choose')), h(Button, { size: 'sm', variant: 'ghost', onClick: () => RDK_STORE.ejectFlash(tg.id) }, t('flash.target.eject')))))),
          h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2' }, '③ ', t('flash.step.write')),
            h('div', { className: 'rdk-grid2', style: { marginTop: 8 } },
              h(Field, { label: t('flash.board.label') }, h('select', { className: 'rdk-select', value: f.board, onChange: (e) => RDK_STORE.setSection('flash', { board: e.target.value }) }, boardOptions.map(([v, l]) => h('option', { key: v, value: v }, l)))),
              h(Field, { label: t('flash.verify') }, h('select', { className: 'rdk-select', value: String(f.verifyMb), onChange: (e) => RDK_STORE.setSection('flash', { verifyMb: Number(e.target.value) }), disabled: f.dryRun }, [['0', t('flash.verify.off')], ['4', t('flash.verify.mb', { n: 4 })], ['16', t('flash.verify.mb', { n: 16 })]].map(([v, l]) => h('option', { key: v, value: v }, l))))),
            h('label', { className: 'rdk-row', style: { marginTop: 10, cursor: 'pointer', gap: 8 } }, h('input', { type: 'checkbox', checked: !!f.dryRun, onChange: (e) => RDK_STORE.setSection('flash', { dryRun: e.target.checked, err: '' }) }), h('span', { style: { fontWeight: 550 } }, t('flash.dryRun')), h('span', { className: 'rdk-small rdk-muted' }, t('flash.dryRun.hint'))),
            f.image ? h('div', { className: 'rdk-small', style: { marginTop: 8 } }, h('span', { className: 'rdk-muted' }, t('flash.currentImage')), h('span', { className: 'rdk-mono' }, typeof f.image === 'string' ? f.image : f.image.name), '  ·  ', h('span', { className: 'rdk-muted' }, t('flash.currentTarget')), h('span', { className: 'rdk-mono' }, f.targetId || '—')) : null,
            h('div', { className: 'rdk-row', style: { marginTop: 12, justifyContent: 'flex-end' } },
              f.dryRun ? h(Button, { variant: 'primary', icon: I.Play, disabled: !!f.busy, onClick: () => RDK_STORE.startFlash(true) }, t('flash.start')) : h(Button, { variant: 'danger solid', icon: I.Card, disabled: !!f.busy || !f.image || !f.targetId, onClick: () => RDK_STORE.setSection('flash', { confirm: true, confirmText: '', err: '' }) }, t('flash.start.real'))),
            f.dryRun === false ? h('p', { className: 'rdk-small rdk-muted', style: { marginTop: 8 } }, t('flash.needAdmin')) : null),
          snap.state && snap.state.jobs && snap.state.jobs.length ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-h2', style: { marginBottom: 8 } }, t('flash.jobs')), h('div', { className: 'rdk-list' }, snap.state.jobs.slice().reverse().map(j => h(FlashJob, { key: j.id, job: j, stateText: jobStateText(j) })))) : null))
  }
  const fmtBytes2 = (n) => RDK_UI.fmtBytes(n)

  /* ───────────── Terminal ───────────── */
  function TermView({ tab }) {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const { Button, cls } = RDK_UI
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
    if (!selected) return h(EmptyState, { snap, selected: null, icon: I.Terminal, titleKey: 'term.noDevice', view: 'terminal' })
    const tabs = (snap.shellTabs || []).filter(tb => tb.deviceId === selected.id)
    const active = tabs.find(x => x.id === snap.activeShell) || tabs[0] || null
    if (selected.state !== 'online') return h(EmptyState, { snap, selected, icon: I.Terminal, titleKey: 'term.noDevice', view: 'terminal' })
    const openTerm = () => { RDK_STORE.openShell(selected.id).then(() => { requestAnimationFrame(() => { const s = RDK_STORE.getSnapshot(); if (s.activeShell) RDK_TERMINALS.fit(s.activeShell) }) }).catch(() => {}) }
    return h('div', { className: 'rdk-pane rdk-term-pane', 'data-rdk-view': 'terminal' },
      h(Caret, { snap }),
      h(DeviceBar, { snap, selected }),
      h('div', { className: 'rdk-row wrap', style: { justifyContent: 'space-between', gap: 6 } },
        h('div', { className: 'rdk-term-tabs', role: 'tablist', 'aria-label': t('term.title') }, tabs.map(tb => h('div', { key: tb.id, className: cls('rdk-term-tab', active && active.id === tb.id && 'active'), role: 'tab', 'aria-selected': !!(active && active.id === tb.id) },
          h('button', { type: 'button', onClick: () => RDK_STORE.setActiveShell(tb.id), style: { appearance: 'none', border: 'none', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', padding: 0 } }, h(I.Terminal, { size: 12, style: { verticalAlign: '-2px', marginRight: 4 } }), tb.title),
          h('button', { type: 'button', 'aria-label': t('term.close') + ' ' + tb.title, title: t('term.close'), onClick: (e) => { e.stopPropagation(); RDK_STORE.closeShell(tb.id) }, style: { appearance: 'none', border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '0 2px', display: 'inline-flex' } }, h(I.X, { size: 11 }))))),
        h(Button, { size: 'sm', variant: 'primary', icon: I.Plus, onClick: openTerm }, t('term.new'))),
      h('div', { className: 'rdk-term-wrap rdk-term-wrap-fill' }, tabs.length ? tabs.map(tb => h('div', { key: tb.id, className: 'rdk-term-host', 'aria-label': tb.title, 'aria-hidden': !(active && active.id === tb.id), style: { display: active && active.id === tb.id ? 'block' : 'none' }, ref: (el) => { if (el) RDK_TERMINALS.mount(tb.id, el) } })) : h('div', { className: 'rdk-empty-inline' }, h(I.Terminal, { size: 26 }), h('span', { className: 'rdk-small rdk-muted' }, t('term.subtitle')), h(Button, { size: 'sm', variant: 'primary', icon: I.Plus, onClick: openTerm }, t('term.new')))),
      h('p', { className: 'rdk-small rdk-muted', style: { margin: 0 } }, t('term.toolsHint')))
  }

  /* ───────────── Files (SFTP) ───────────── */
  function FilesView({ tab }) {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const { Button, Alert, Field, cls } = RDK_UI
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
    const f = RDK_STORE.filesFor(snap)
    const online = !!(selected && selected.state === 'online')
    const [pathInput, setPathInput] = React.useState(f.path || '/')
    React.useEffect(() => { setPathInput(f.path || '/') }, [f.path, snap.selectedId])
    React.useEffect(() => {
      if (!online || !selected) return
      const cur = RDK_STORE.getSnapshot().files.byDevice[selected.id]
      if (cur && (cur.loading || cur.loadedForDevice === selected.id)) return
      RDK_STORE.listFiles((cur && cur.path) || '/')
    }, [online, selected && selected.id])
    const [editor, setEditor] = React.useState(null)
    React.useEffect(() => { setEditor(null) }, [snap.selectedId])
    if (!selected) return h(EmptyState, { snap, selected: null, icon: I.Folder, titleKey: 'term.noDevice', view: 'files' })
    if (!online) return h(EmptyState, { snap, selected, icon: I.Folder, titleKey: 'term.noDevice', view: 'files' })
    const go = (p) => { const v = (p || '/').trim() || '/'; RDK_STORE.listFiles(v) }
    const up = () => { const p = (f.path || '/').replace(/\/+$/, ''); const i = p.lastIndexOf('/'); go(i <= 0 ? '/' : p.slice(0, i)) }
    const openEntry = (en) => { if (en.isDir) go((f.path === '/' ? '/' : f.path + '/') + en.name); else RDK_STORE.readBoardFile((f.path === '/' ? '/' : f.path + '/') + en.name) }
    const onSave = async () => { if (!selected || f.previewTruncated) return; const ok = await RDK_STORE.saveBoardFile(editor.path, editor.content); if (ok) { RDK_STORE.readBoardFile(editor.path); setEditor(null) } }
    const rowFor = (en) => h('div', { key: en.name, className: cls('rdk-file-row', en.isDir && 'dir'), onClick: en.isDir ? () => openEntry(en) : undefined, onDoubleClick: !en.isDir ? () => openEntry(en) : undefined, role: en.isDir ? 'button' : undefined, tabIndex: en.isDir ? 0 : undefined, onKeyDown: en.isDir ? (e) => { if (e.key === 'Enter') openEntry(en) } : undefined },
      h('span', { className: 'rdk-row', style: { gap: 6, minWidth: 0 } }, en.isDir ? h(I.Folder, { size: 15 }) : h(I.File, { size: 15 }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: en.name }, en.name)),
      h('span', { className: 'rdk-muted rdk-small' }, en.isDir ? '—' : RDK_UI.fmtBytes(en.size)),
      h('span', { className: 'rdk-row', style: { gap: 4, justifyContent: 'flex-end' } }, !en.isDir ? h(Button, { size: 'sm', variant: 'ghost', onClick: (e) => { e.stopPropagation(); openEntry(en) } }, t('files.preview')) : null))
    return h('div', { className: 'rdk-pane rdk-pane-fill', 'data-rdk-view': 'files' },
      h(Caret, { snap }),
      h(DeviceBar, { snap, selected }),
      h('section', { className: 'rdk-card' },
        h('form', { className: 'rdk-row wrap', style: { gap: 6 }, onSubmit: (e) => { e.preventDefault(); go(pathInput) } },
          h(Button, { size: 'sm', icon: I.ChevronUp, onClick: up, title: t('files.up'), type: 'button' }, t('files.up')),
          h('div', { className: 'rdk-grow', style: { minWidth: 120 } }, h('input', { className: 'rdk-input rdk-mono', value: pathInput, onChange: (e) => setPathInput(e.target.value), placeholder: t('files.pathPlaceholder'), 'aria-label': t('files.pathPlaceholder') })),
          h(Button, { type: 'submit', size: 'sm', icon: I.Folder }, t('common.open')),
          h(Button, { type: 'button', size: 'sm', icon: I.Refresh, onClick: () => go(pathInput), title: t('common.refresh'), 'aria-label': t('common.refresh') })),
        f.err ? h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'err' }, f.err)) : null,
        f.msg ? h('div', { className: 'rdk-small rdk-muted', style: { marginTop: 6 } }, f.msg) : null,
        f.loading ? h('div', { className: 'rdk-row', style: { marginTop: 10, gap: 8 } }, h('span', { className: 'rdk-spin' }), t('common.loading'))
          : h('div', { style: { marginTop: 6 } },
            h('div', { className: 'rdk-file-row head' }, h('span', null, t('files.title')), h('span', null, t('files.size')), h('span', null, '')),
            !f.entries.length && !f.err ? h('div', { className: 'rdk-muted rdk-small', style: { padding: '12px 8px' } }, t('files.empty')) : f.entries.map(rowFor))),
      f.previewName ? h('section', { className: 'rdk-card' },
        h('div', { className: 'rdk-row', style: { justifyContent: 'space-between', gap: 6 } },
          h('div', { className: 'rdk-h2 rdk-mono', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } }, f.previewName),
          h('div', { className: 'rdk-row', style: { gap: 4 } },
            h(Button, { size: 'sm', variant: 'ghost', onClick: () => { setEditor(null); RDK_STORE.setFiles(selected.id, { previewName: '', preview: null, previewTruncated: false }) } }, t('common.close')),
            h(Button, { size: 'sm', variant: 'ghost', icon: I.Download, onClick: () => RDK_STORE.setFiles(selected.id, { downloadPath: `/tmp/${f.previewName.split('/').pop()}` }) }, t('files.download')))),
        f.previewLoading ? h('div', { className: 'rdk-row', style: { gap: 8 } }, h('span', { className: 'rdk-spin' }), t('common.loading')) : h(React.Fragment, null,
          h('textarea', { className: 'rdk-area', style: { marginTop: 8, minHeight: 150, maxHeight: 320, whiteSpace: 'pre', overflow: 'auto' }, spellCheck: false, readOnly: !!f.previewTruncated, value: editor && editor.path === f.previewName ? editor.content : (f.preview || ''), onChange: (e) => setEditor({ path: f.previewName, content: e.target.value }), onFocus: () => { if (!(editor && editor.path === f.previewName)) setEditor({ path: f.previewName, content: f.preview || '' }) }, 'aria-label': t('files.preview') + ' ' + f.previewName }),
          f.previewTruncated ? h('div', { className: 'rdk-small', style: { marginTop: 4, color: 'var(--rdk-warn)' } }, t('files.truncatedReadonly')) : null,
          h('div', { className: 'rdk-row', style: { marginTop: 8, justifyContent: 'flex-end' } }, h(Button, { size: 'sm', variant: 'primary', disabled: !!f.busy || !!f.previewTruncated || !(editor && editor.path === f.previewName), onClick: onSave }, t('files.save'))))) : null,
      h('section', { className: 'rdk-card' },
        h('div', { className: 'rdk-h2', style: { marginBottom: 8 } }, t('files.upload')),
        h('div', { className: 'rdk-row wrap', style: { gap: 8 } },
          h('div', { className: 'rdk-grow', style: { minWidth: 150 } }, h(Field, { label: t('files.upload.local') }, h('input', { className: 'rdk-input rdk-mono', placeholder: '~/Downloads/model.hbm', value: f.uploadLocal, onChange: (e) => RDK_STORE.setFiles(selected.id, { uploadLocal: e.target.value }) }))),
          h('div', { className: 'rdk-grow', style: { minWidth: 130 } }, h(Field, { label: t('files.upload.remote') }, h('input', { className: 'rdk-input rdk-mono', placeholder: '/userdata/', value: f.uploadRemote, onChange: (e) => RDK_STORE.setFiles(selected.id, { uploadRemote: e.target.value }) })))),
        h('div', { className: 'rdk-row', style: { marginTop: 8, justifyContent: 'flex-end' } }, h(Button, { size: 'sm', variant: 'primary', icon: I.Upload, disabled: !!f.busy, onClick: () => RDK_STORE.uploadBoardFile() }, f.busy ? t('common.busy') : t('files.transfer.start'))),
        f.downloadPath ? h('div', { className: 'rdk-row wrap', style: { marginTop: 10, gap: 8 } },
          h('div', { className: 'rdk-grow', style: { minWidth: 150 } }, h(Field, { label: t('files.download.path') }, h('input', { className: 'rdk-input rdk-mono', value: f.downloadPath, onChange: (e) => RDK_STORE.setFiles(selected.id, { downloadPath: e.target.value }) }))),
          h(Button, { size: 'sm', icon: I.Download, disabled: !!f.busy, onClick: () => RDK_STORE.downloadBoardFile(f.previewName, f.downloadPath) }, t('files.download'))) : null))
  }

  /* ───────────── Remote desktop (VNC over SSH tunnel) ───────────── */
  function keysymFromEvent(e) {
    const key = e.key
    const special = { Enter: 0xff0d, Backspace: 0xff08, Tab: 0xff09, Escape: 0xff1b, Delete: 0xffff, Home: 0xff50, End: 0xff57, PageUp: 0xff55, PageDown: 0xff56, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53, ArrowDown: 0xff54, Insert: 0xff63, F1: 0xffbe, F2: 0xffbf, F3: 0xffc0, F4: 0xffc1, F5: 0xffc2, F6: 0xffc3, F7: 0xffc4, F8: 0xffc5, F9: 0xffc6, F10: 0xffc7, F11: 0xffc8, F12: 0xffc9, Shift: 0xffe1, Control: 0xffe3, Alt: 0xffe9, Meta: 0xffe7, CapsLock: 0xffe5 }
    if (special[key] !== undefined) return special[key]
    if (e.ctrlKey && key.length === 1) { const c = key.toUpperCase().charCodeAt(0); if (c >= 64 && c <= 95) return c - 64 }
    if (key.length === 1) return key.codePointAt(0)
    return 0
  }

  function DesktopView({ tab }) {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const { Button, Alert, Field, cls } = RDK_UI
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
    const v = snap.vnc
    const vncServer = snap.state && (snap.state.vnc || []).find(x => x.deviceId === snap.selectedId)
    const connected = !!(vncServer && vncServer.state === 'connected')
    const errored = !!(v.error || v.lastDisconnect || (vncServer && (vncServer.state === 'error' || vncServer.state === 'closed')))
    const canvasRef = React.useRef(null)
    React.useEffect(() => { RDK_VNC_STREAM.setCanvas(canvasRef.current); return () => RDK_VNC_STREAM.setCanvas(null) }, [connected, selected && selected.id])
    if (!selected) return h(EmptyState, { snap, selected: null, icon: I.Desktop, titleKey: 'vnc.noDevice', view: 'desktop' })
    if (selected.state !== 'online') return h(EmptyState, { snap, selected, icon: I.Desktop, titleKey: 'vnc.noDevice', view: 'desktop' })
    const onPointer = (e) => {
      if (!connected) return
      const { x, y } = RDK_VNC_STREAM.toRemote(e)
      if (e.type === 'pointerdown') { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ } RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: e.button === 2 ? 4 : e.button === 1 ? 2 : 1 }) }
      else if (e.type === 'pointerup') { RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: 0 }) }
      else if (e.type === 'pointermove') { const buttons = e.buttons || 0; RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: buttons ? ((buttons & 1) ? 1 : (buttons & 2) ? 2 : 4) : 0 }) }
      else if (e.type === 'contextmenu') { e.preventDefault() }
      else if (e.type === 'wheel') { e.preventDefault(); const b = e.deltaY < 0 ? 8 : 16; RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: b }); setTimeout(() => RDK_VNC_STREAM.sendInput({ type: 'pointer', x, y, mask: 0 }), 40) }
    }
    const keyEvent = (down) => (e) => { if (!connected) return; const ks = keysymFromEvent(e); if (!ks) return; e.preventDefault(); RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down }) }
    const [clip, setClip] = React.useState('')
    const envLines = (v.env || '').split('\n'); const env = {}; let cur = null; for (const line of envLines) { const m = /^@@(\w+)$/.exec(line.trim()); if (m) { cur = m[1]; env[cur] = []; continue } if (cur && line.trim()) env[cur].push(line.trim()) }
    return h('div', { className: 'rdk-pane rdk-vnc-pane', 'data-rdk-view': 'desktop' },
      h(Caret, { snap }),
      h(DeviceBar, { snap, selected }),
      h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
        h('div', { className: 'rdk-grow', style: { minWidth: 130 } }, h(Field, { label: t('vnc.password') }, h('input', { className: 'rdk-input', type: 'password', autoComplete: 'off', placeholder: t('vnc.passwordPlaceholder'), value: v.password, onChange: (e) => RDK_STORE.setSection('vnc', { password: e.target.value }), 'aria-label': t('vnc.password') }))),
        connected ? h(Button, { size: 'sm', variant: 'danger', icon: I.X, onClick: () => RDK_STORE.vncStop() }, t('vnc.disconnect')) : h(Button, { size: 'sm', variant: 'primary', icon: I.Desktop, disabled: !!v.connecting, onClick: () => RDK_STORE.vncStart() }, v.connecting ? h('span', { className: 'rdk-spin' }) : null, v.connecting ? t('vnc.connecting') : (errored ? t('vnc.reconnect') : t('vnc.connect'))),
        h(Button, { size: 'sm', icon: I.Radar, disabled: !!v.envLoading, onClick: () => RDK_STORE.vncPrepare() }, v.envLoading ? t('common.loading') : t('vnc.prepare'))),
      v.error ? h('div', null, h(Alert, { tone: 'err' }, v.error, /password|口令/i.test(v.error) ? ' ' + t('vnc.needPassword') : '')) : null,
      v.lastDisconnect && !v.error && !connected ? h(Alert, { tone: 'warn' }, t('vnc.closed')) : null,
      connected ? h('div', { className: 'rdk-row wrap', style: { gap: 8 } },
        v.size ? h('span', { className: 'rdk-row', style: { gap: 5 } }, h(I.Image, { size: 13 }), h('span', { className: 'rdk-small' }, `${v.size.width} × ${v.size.height}${vncServer.port ? ' · :' + vncServer.port : ''}`)) : null,
        h('label', { className: 'rdk-row rdk-small', style: { gap: 5 } }, t('vnc.quality'), h('input', { className: 'rdk-range', type: 'range', min: 15, max: 95, step: 5, value: v.quality, onChange: (e) => RDK_STORE.vncQuality(Number(e.target.value)), 'aria-label': t('vnc.quality') })),
        h(Button, { size: 'sm', onClick: () => RDK_STORE.setSection('vnc', { fit: !v.fit }) }, v.fit ? t('vnc.scale100') : t('vnc.fit')),
        h('label', { className: 'rdk-row rdk-small', style: { gap: 5, cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: !!v.viewOnly, onChange: (e) => RDK_STORE.vncViewOnly(e.target.checked) }), t('vnc.viewOnly'))) : null,
      h('div', { className: 'rdk-vnc-stage rdk-vnc-stage-fill' },
        h('div', { className: 'rdk-vnc-viewport' },
          h('canvas', { ref: canvasRef, className: cls('rdk-canvas', !v.fit && 'actual'), tabIndex: 0, 'aria-label': t('vnc.title') + ' canvas', style: { display: connected ? 'block' : 'none', cursor: v.viewOnly ? 'default' : 'crosshair' }, onPointerDown: onPointer, onPointerUp: onPointer, onPointerMove: onPointer, onContextMenu: onPointer, onWheel: onPointer, onKeyDown: keyEvent(true), onKeyUp: keyEvent(false), onPaste: (e) => { const txt = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; if (txt) { e.preventDefault(); RDK_VNC_STREAM.sendInput({ type: 'cut', text: txt }) } } })),
        !connected ? h('div', { className: 'rdk-vnc-overlay' }, v.connecting ? h(React.Fragment, null, h('span', { className: 'rdk-spin' }), h('span', null, t('vnc.connecting'))) : h(React.Fragment, null, h(I.Desktop, { size: 26 }), h('strong', null, errored ? t('vnc.error') : t('vnc.connect')), errored ? h(Button, { size: 'sm', variant: 'primary', icon: I.Refresh, disabled: !!v.connecting, onClick: () => RDK_STORE.vncStart() }, t('vnc.reconnect')) : null, h('span', { className: 'rdk-small rdk-muted' }, t('vnc.aiHint')), h('span', { className: 'rdk-small rdk-muted rdk-vnc-support' }, t('vnc.support')))) : null),
      connected ? h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
        h('div', { className: 'rdk-row', style: { gap: 4 } }, h('input', { className: 'rdk-input', style: { width: 130, padding: '4px 8px' }, placeholder: t('vnc.clipboardPlaceholder'), value: clip, onChange: (e) => setClip(e.target.value), 'aria-label': t('vnc.sendClipboard'), disabled: !!v.viewOnly }), h(Button, { size: 'sm', disabled: !clip || !!v.viewOnly, onClick: () => { RDK_VNC_STREAM.sendInput({ type: 'cut', text: clip }); setClip('') } }, t('vnc.sendClipboard'))),
        h(Button, { size: 'sm', disabled: !!v.viewOnly, onClick: () => { for (const ks of [0xffe3, 0xffe9, 0xff63]) RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: true }); for (const ks of [0xff63, 0xffe9, 0xffe3]) RDK_VNC_STREAM.sendInput({ type: 'key', keysym: ks, down: false }) } }, t('vnc.ctrlAltDel'))) : null,
      h('p', { className: 'rdk-small rdk-muted', style: { margin: 0 } }, t('vnc.support')),
      v.env ? h('section', { className: 'rdk-card' }, h('div', { className: 'rdk-row', style: { justifyContent: 'space-between' } }, h('div', { className: 'rdk-h2' }, t('vnc.prepare')), h(Button, { size: 'sm', variant: 'ghost', icon: I.Refresh, onClick: () => RDK_STORE.vncPrepare() }, t('common.refresh'))),
        h('div', { className: 'rdk-kv', style: { marginTop: 8 } }, [['bin', 'vnc.env.bin'], ['pkg', 'vnc.env.pkg'], ['sock', 'vnc.env.sock'], ['listen', 'vnc.env.listen'], ['disp', 'vnc.env.disp']].map(([k, lk]) => h('div', { key: k }, h('div', { className: 'rdk-k' }, t(lk)), h('div', { className: 'rdk-v rdk-mono', style: { whiteSpace: 'pre-wrap' } }, (env[k] && env[k].length ? env[k].join('\n') : t('vnc.env.none')))))),
        h('div', { style: { marginTop: 8 } }, h(Alert, { tone: 'info' }, t('vnc.env.tip')))) : null)
  }

  /* ───────────── Composer chip (conversation.input.left) + its menu (shell.overlay) ───────────── */
  function BoardChip() {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
    const { StateDot, cls } = RDK_UI
    const open = !!(snap.chipMenu && snap.chipMenu.open)
    const state = selected ? selected.state : 'offline'
    const toggle = (e) => {
      if (open) { RDK_STORE.set({ chipMenu: null }); return }
      const r = e.currentTarget.getBoundingClientRect()
      RDK_STORE.set({ chipMenu: { open: true, rect: { left: r.left, top: r.top, bottom: r.bottom } } })
    }
    return h('span', { className: 'rdk-chipwrap', 'data-rdk-chip': 'board' },
      h('button', { type: 'button', className: cls('rdk-bchip', selected && state === 'online' && 'online'), 'aria-haspopup': 'dialog', 'aria-expanded': open, title: t('chip.title'), onClick: toggle },
        h(StateDot, { state }), selected ? h('span', { className: 'rdk-bchip-name' }, selected.name || selected.host) : h('span', null, t('chip.noDevice')),
        h(I.ChevronRight, { size: 12 })))
  }

  /** The board menu: rendered in the frame-wide overlay root so it is never clipped by the composer. */
  function BoardMenu() {
    const snap = React.useSyncExternalStore(RDK_STORE.subscribe, RDK_STORE.getSnapshot, RDK_STORE.getSnapshot)
    const menu = snap.chipMenu
    const ref = React.useRef(null)
    React.useEffect(() => {
      if (!menu || !menu.open) return
      const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) RDK_STORE.set({ chipMenu: null }) }
      const onKey = (e) => { if (e.key === 'Escape') RDK_STORE.set({ chipMenu: null }) }
      const onResize = () => RDK_STORE.set({ chipMenu: null })
      document.addEventListener('mousedown', onDoc, true); document.addEventListener('keydown', onKey); window.addEventListener('resize', onResize)
      return () => { document.removeEventListener('mousedown', onDoc, true); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize) }
    }, [menu && menu.open])
    if (!menu || !menu.open) return null
    const devices = snap.state ? snap.state.devices : []
    const selected = devices.find(d => d.id === snap.selectedId) || null
    const { StateDot, Pill, Button, cls } = RDK_UI
    const close = () => RDK_STORE.set({ chipMenu: null })
    // Anchor: above the chip when there is room, else below. Clamp to the viewport width (menu is 340px wide).
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800
    const width = Math.min(340, vw - 16)
    const left = Math.max(8, Math.min((menu.rect && menu.rect.left) || 8, vw - width - 8))
    const below = (menu.rect && menu.rect.bottom) || 0
    const above = vh - ((menu.rect && menu.rect.top) || 0) + 8
    const style = vh - below > 300 && above < 300 ? { left, top: below + 6, width } : { left, bottom: above, width }
    const openTab = (kind) => { close(); try { RDK_PANEL_EVENTS.sidebarRight.openTab(kind) } catch (e) { RDK_STORE.pushNotice(RDKI18N.errorText(e), true) } }
    return h('div', { className: 'rdk-chipmenu', role: 'dialog', 'aria-label': t('chip.title'), ref, style, 'data-rdk-menu': 'board' },
      h('div', { className: 'rdk-chipmenu-head' }, h('strong', null, t('chip.title')), h('button', { type: 'button', className: 'rdk-btn sm ghost', 'aria-label': t('common.close'), onClick: close }, h(I.X, { size: 13 }))),
      devices.length ? h('div', { className: 'rdk-list' }, devices.map(d => {
        const st = d.state === 'online' ? t('devices.state.online') : d.state === 'connecting' ? t('devices.state.connecting') : d.state === 'error' ? t('devices.state.error') : t('devices.state.offline')
        return h('div', { key: d.id, className: cls('rdk-item', selected && selected.id === d.id && 'active'), role: 'group', 'aria-label': d.name },
          h(StateDot, { state: d.state }),
          h('button', { type: 'button', className: 'rdk-grow rdk-itembtn', style: { minWidth: 0 } , onClick: () => { RDK_STORE.selectDevice(d.id).catch(() => {}); close() } },
            h('div', { style: { fontWeight: 550, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } }, d.name || d.host, d.profile ? h(Pill, { tone: 'accent' }, d.profile.label || d.profile.boardId) : null, selected && selected.id === d.id ? h(Pill, { tone: 'ok' }, t('devices.selected')) : null),
            h('div', { className: 'rdk-small rdk-muted rdk-mono' }, `${d.username || 'root'}@${d.host}:${d.port || 22} · ${st}`)),
          h(Button, { size: 'sm', variant: d.state === 'online' ? undefined : 'primary', icon: I.Power, onClick: () => { if (d.state === 'online') RDK_STORE.disconnectDevice(d.id); else RDK_STORE.connectDevice(d.id).catch(() => {}) } }, d.state === 'online' ? t('devices.disconnect') : t('devices.reconnect')))
      })) : h('div', { className: 'rdk-small rdk-muted', style: { padding: '4px 2px' } }, t('devices.empty')),
      selected ? h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
        h(Button, { size: 'sm', icon: I.Board, onClick: () => { close(); RDK_STORE.set({ modal: { type: 'edit', id: selected.id, host: selected.host, username: selected.username, name: selected.name, port: String(selected.port || 22), password: '', privateKey: '', passphrase: '', modelOverride: selected.modelOverride || '', hasSecret: !!selected.hasSecret } }) } }, t('edit.title')),
        selected.state === 'online' ? h(Button, { size: 'sm', icon: I.Refresh, disabled: !!snap.profileBusy, onClick: () => { close(); RDK_STORE.probeDevice(selected.id).catch(() => {}) } }, snap.profileBusy ? t('common.loading') : t('devices.probe')) : null,
        selected.hasSecret ? h(Button, { size: 'sm', variant: 'ghost', icon: I.Key, onClick: () => { close(); RDK_STORE.set({ modal: { type: 'clear-secret', id: selected.id, name: selected.name } }) } }, t('storage.clearDevice')) : null,
        h(Button, { size: 'sm', variant: 'ghost', icon: I.Trash, onClick: () => { close(); RDK_STORE.set({ modal: { type: 'remove', id: selected.id, name: selected.name } }) } }, t('common.delete'))) : null,
      h('div', { className: 'rdk-row wrap', style: { gap: 6 } },
        h(Button, { size: 'sm', variant: 'primary', icon: I.Plus, onClick: () => { close(); RDK_STORE.set({ modal: { type: 'add', from: 'chip' } }) } }, t('chip.add')),
        h(Button, { size: 'sm', icon: I.Card, onClick: () => openTab(TAB_KINDS.flash) }, t('chip.openFlash')),
        h(Button, { size: 'sm', icon: I.Terminal, onClick: () => openTab(TAB_KINDS.terminal) }, t('chip.openTerminal')),
        h(Button, { size: 'sm', icon: I.Folder, onClick: () => openTab(TAB_KINDS.files) }, t('chip.openFiles')),
        h(Button, { size: 'sm', icon: I.Desktop, onClick: () => openTab(TAB_KINDS.desktop) }, t('chip.openDesktop'))),
      h('div', { className: 'rdk-small rdk-muted' }, t('chip.hint')))
  }
  return { FlashView, TermView, FilesView, DesktopView, BoardChip, BoardMenu, Caret, DeviceBar, EmptyState, TAB_KINDS }
})()