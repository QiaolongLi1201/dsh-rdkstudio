// Client smoke test (v1.1 "in the conversation" layout): load the generated bundle in a VM, materialize the DSH
// factory with a fake host ctx, and server-render every right-sidebar tab body, the composer chip, the board menu
// and the overlay root with representative state to catch runtime errors and regressions.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

function contextDoc() {
  return {
    baseURI: 'http://localhost/', getElementById() { return null },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, removeEventListener() {}, contains() { return false } } },
    head: { appendChild() {} }, addEventListener() {}, removeEventListener() {}, querySelector() { return null },
  }
}

function loadBundle(overrides = {}) {
  let registered = null
  const sandbox = {
    __ModuleLoader__: { load(def) { registered = def } },
    React, console, setTimeout, clearTimeout, URL: globalThis.URL, Blob: globalThis.Blob, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer,
    MouseEvent: globalThis.MouseEvent || class MouseEvent { constructor(t, o) { this.type = t; Object.assign(this, o) } },
    navigator: { language: 'zh-CN' }, location: { protocol: 'http:', href: 'http://localhost/' }, document: contextDoc(),
    fetch: async () => { throw new Error('offline in test') }, ...overrides,
  }
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox, { filename: 'client.js' })
  assert.ok(registered, 'bundle registered a ModuleLoader factory')
  return { sandbox, registered }
}

const clone = (o) => JSON.parse(JSON.stringify(o))
const dummyInfo = () => ({ useTabInfo: () => ({ tab: { id: 'tab-1', kind: 'x', title: 'T' }, sidebar: { expanded: true, fullscreen: false }, panel: { id: 'pane-1', isFloating: false } }) })

function mount(overrides = {}, locale = 'zh-CN') {
  const { sandbox, registered } = loadBundle(overrides)
  const plugin = registered.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
  const regs = []
  const types = []
  const opened = []
  const ctx = {
    locale: { getLocale: () => ({ active: locale }), subscribe: () => () => {} },
    connection: {},
    sidebarRight: { openTab(kind, opts) { opened.push({ kind, opts }); return true } },
    sidebarRightTabs: { register(def) { types.push(def); return () => {} } },
    slots: { inject: (k, cb) => { cb(); return () => {} }, register: (o, C) => { regs.push({ opts: o, Comp: C }); return () => {} } },
    effect: (fn) => { fn(); return () => {} }, inject: () => {},
  }
  plugin.apply(ctx)
  const body = (kind) => regs.find(r => r.opts && r.opts.name === 'sidebar.right.pane.tab' && (r.opts.key === 'dsh-rdkstudio/' + kind || (kind === '' )))?.Comp
  const byKey = (name, key) => regs.find(r => r.opts && r.opts.name === name && r.opts.key === key)
  const byId = (name, id) => regs.find(r => r.opts && r.opts.name === name && r.opts.id === id)
  const render = (comp, props) => renderToStaticMarkup(React.createElement(comp, props || {}))
  return {
    sandbox, registered, plugin, regs, types, opened, ctx,
    store: sandbox.__RDK_STORE__, i18n: sandbox.__RDK_I18N__, ui: sandbox.__RDK_UI__, views: sandbox.__RDK_VIEWS__,
    body, byKey, byId, render,
    view: (kind) => render(body(kind), dummyInfo()),
    title: (kind) => render(byKey('sidebar.right.pane.tab.title', 'dsh-rdkstudio/' + kind).Comp, {}),
    chip: () => render(byId('conversation.input.left', 'rdkstudio-board').Comp, {}),
    overlay: () => render(byId('shell.overlay', 'rdkstudio-overlays').Comp, {}),
    html: () => render(byId('shell.overlay', 'rdkstudio-overlays').Comp, {}),
  }
}

const sampleState = {
  version: '1.1.0', platform: 'darwin', arch: 'arm64', lastDeviceId: 'dev-1', models: [{ id: 'rdk-x5', label: 'RDK X5' }, { id: 'rdk-s100', label: 'RDK S100' }], settings: { imageDirs: [] }, jobs: [],
  vnc: [], host: { hostname: 'mac', release: '23.5.0' },
  storage: { stateFile: '/Users/x/.dsh/rdkstudio/state.json', dataDir: '/Users/x/.dsh/rdkstudio', mode: '0600', dirMode: '0700', secure: true, corruptBackup: null },
  devices: [
    { id: 'dev-1', name: 'RDK X5 Lab', host: '192.168.1.23', port: 22, username: 'root', authMode: 'password', hasSecret: true, state: 'online', createdAt: '2026-12-19T00:00:00Z', lastError: '', lastErrorCode: null, connectedAt: '2026-12-19T00:00:01Z', modelOverride: null,
      profile: { boardId: 'rdk-x5', family: 'rdk-x', label: 'RDK X5', chipGuess: 'sun55iw3', arch: 'aarch64', uname: 'Linux rdk-x5 6.1.83 aarch64', osPretty: 'Ubuntu 22.04.3 LTS', osVersion: '22.04', modelRaw: 'RDK X5', hostname: 'rdk-x5', cores: '8', memory: '8 GB', disk: { total: '32G', pct: '40%' }, addresses: ['eth0 192.168.1.23/24'], rosSetups: ['/opt/tros/humble/setup.bash'], vncBinaries: ['x11vnc'], detectedTools: ['/usr/hobot/bin/hrt_model_exec'], tools: ['x11vnc'], uptime: 'up 1 day', hbmTools: ['hrt_model_exec'] } },
    { id: 'dev-2', name: 'S100 board', host: '192.168.1.50', port: 22, username: 'root', authMode: 'password', hasSecret: false, state: 'offline', lastError: '', lastErrorCode: null, profile: null, credentialsMissing: true }
  ],
}

test('bundle registers module id, injects the right-sidebar services, and contributes four tab types + chip + overlay (no sidebar entry / main panel)', () => {
  const { registered } = loadBundle()
  assert.equal(registered.id, 'dsh-rdkstudio')
  const plugin = registered.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'])
  const m = mount()
  assert.deepEqual(m.types.map(t => t.kind), ['rdk-flash', 'rdk-terminal', 'rdk-files', 'rdk-vnc'], 'four tab kinds')
  assert.deepEqual(m.types.map(t => t.id), ['dsh-rdkstudio/flash', 'dsh-rdkstudio/terminal', 'dsh-rdkstudio/files', 'dsh-rdkstudio/vnc'])
  for (const t of m.types) {
    assert.equal(t.priority, 'extension')
    assert.equal(typeof t.title, 'function'); assert.ok(t.title().length > 0)
    assert.equal(t.guide.length, 1); assert.equal(t.guide[0].id, 'open'); assert.equal(typeof t.guide[0].order, 'number')
    assert.equal(typeof t.guide[0].title, 'function'); assert.equal(typeof t.guide[0].description, 'function'); assert.equal(typeof t.guide[0].icon, 'function')
  }
  assert.deepEqual(m.types.map(t => t.guide[0].order), [40, 41, 42, 43], 'RDK cards come after the built-in Start cards (files 10, terminal 20, browser 30)')
  const names = m.regs.map(r => r.opts.name)
  assert.equal(names.filter(n => n === 'sidebar.right.pane.tab').length, 4)
  assert.equal(names.filter(n => n === 'sidebar.right.pane.tab.title').length, 4)
  assert.equal(names.includes('conversation.input.left'), true)
  assert.equal(names.includes('shell.overlay'), true)
  assert.equal(names.includes('sidebar.panellist'), false, 'no left-sidebar entry any more')
  assert.equal(names.includes('main'), false, 'the main panel is no longer replaced')
  // guide card icon renders
  assert.match(renderToStaticMarkup(React.createElement(m.types[0].guide[0].icon, { size: 22 })), /<svg/)
})

test('locale subscription calls RDKI18N.setLocale + RDK_STORE.setLocale, bumps localeRev and safely disposes', () => {
  function applyBundle(subscribeImpl) {
    const sandbox = { __ModuleLoader__: { load(def) { sandbox.__def = def } }, React, console, setTimeout, clearTimeout, URL: globalThis.URL, Blob: globalThis.Blob, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer, navigator: { language: 'zh-CN' }, location: { protocol: 'http:', href: 'http://localhost/' }, document: contextDoc(), fetch: async () => { throw new Error('offline') } }
    sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox
    vm.createContext(sandbox)
    vm.runInContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox, { filename: 'client.js' })
    const plugin = sandbox.__def.factory(() => React)
    const callbacks = []
    const disposers = []
    const ctx = {
      locale: { getLocale: () => ({ active: 'zh-CN' }), subscribe: (cb) => { callbacks.push(cb); return subscribeImpl() } },
      connection: {}, sidebarRight: { openTab() {} }, sidebarRightTabs: { register: () => () => {} },
      slots: { inject: (k, cb) => { cb(); return () => {} }, register: () => () => {} },
      effect: (fn) => { const d = fn(); if (typeof d === 'function') disposers.push(d); return () => {} }, inject: () => {},
    }
    plugin.apply(ctx)
    return { sandbox, callbacks, disposers }
  }
  let disposed = 0
  const a = applyBundle(() => () => { disposed++ })
  assert.equal(a.callbacks.length, 1, 'locale listener subscribed')
  const store = a.sandbox.__RDK_STORE__
  const before = store.getSnapshot().localeRev || 0
  let listenerCalls = 0
  const off = store.subscribe(() => { listenerCalls++ })
  a.callbacks[0]()
  assert.equal(a.sandbox.__RDK_I18N__.setLocale() > 0, true)
  assert.equal(store.getSnapshot().localeRev, before + 1, 'RDK_STORE.setLocale bumps localeRev → subscribers re-render')
  assert.ok(listenerCalls >= 1); off()
  for (const d of a.disposers) d()
  assert.equal(disposed, 1, 'function disposer called')
  disposed = 0
  const b = applyBundle(() => ({ dispose() { disposed++ } }))
  for (const d of b.disposers) d(); assert.equal(disposed, 1, 'object dispose() called')
  let unsubscribed = 0
  const c = applyBundle(() => ({ unsubscribe() { unsubscribed++ } }))
  for (const d of c.disposers) d(); assert.equal(unsubscribed, 1, 'object unsubscribe() called')
  const d = applyBundle(() => 'not-a-disposer')
  assert.doesNotThrow(() => { for (const fn of d.disposers) fn() })
})

test('tab bodies, titles, chip and overlay server-render from representative live state without throwing', () => {
  const m = mount()
  const { store } = m
  // empty first-run state
  const empty = clone(sampleState); empty.devices = []; empty.lastDeviceId = null
  store.onState(empty)
  assert.match(m.chip(), /rdk-bchip/); assert.ok(m.chip().includes('选择开发板'))
  for (const kind of ['flash', 'terminal', 'files', 'vnc']) {
    const out = m.view(kind)
    assert.ok(out.includes('rdk-tabroot'), kind + ' body has the sidebar root class')
    if (kind !== 'flash') { assert.ok(out.includes('去添加设备') || out.includes('还没有连接开发板'), kind + ': no-device empty state offers an action') }
    const title = m.title(kind); assert.ok(title.includes('rdk-tabchip') && /<svg/.test(title), kind + ': title chip has icon + text')
  }
  assert.ok(m.view('flash').includes('烧录镜像'), 'flash works without a device (local action)')
  // online device + running job + verified job
  const state = clone(sampleState)
  state.jobs = [
    { id: 'flash-1', state: 'running', phase: 'writing', percent: 62.5, bytesDone: 1310720, bytesTotal: 2097152, speedBps: 23000000, etaSec: 3, image: '/Users/x/Downloads/rdk-x5-ubuntu.img.xz', target: { id: 'disk4', node: '/dev/disk4' }, dryRun: false, startedAt: Date.now() - 5000, log: ['writing 62%'] },
    { id: 'flash-2', state: 'done', phase: 'done', percent: 100, bytesDone: 4194304, bytesTotal: 4194304, image: null, target: { id: 'disk4' }, dryRun: false, verifiedBytes: 4194304, startedAt: Date.now() - 9000, finishedAt: Date.now() - 2000, log: [] },
  ]
  state.vnc = [{ id: 'vnc-1', deviceId: 'dev-1', state: 'connected', width: 1280, height: 720, name: 'RDK-X5', port: 5900, quality: 70 }]
  store.onState(state)
  store.setSection('flash', { loaded: true, loading: false, caps: { modes: [{ id: 'tf', available: true }] }, mode: 'tf', targets: [{ id: 'disk4', node: '/dev/disk4', name: 'USB Card Reader', size: 31 * 1024 * 1024 * 1024, bus: 'USB', removable: true, internal: false }], images: [{ path: '/Users/x/Downloads/rdk-x5-ubuntu22.img.xz', name: 'rdk-x5-ubuntu22.img.xz', format: 'xz', size: 900 * 1024 * 1024, boardHint: 'rdk-x5' }], image: { path: '/Users/x/Downloads/rdk-x5-ubuntu22.img.xz', name: 'rdk-x5-ubuntu22.img.xz', format: 'xz', size: 900 * 1024 * 1024, boardHint: 'rdk-x5' }, targetId: 'disk4', board: 'rdk-x5', dryRun: false, verifyMb: 4, inspect: null, inspectError: '', inspectPath: '', busy: false, err: '' })
  let out = m.view('flash')
  assert.ok(out.includes('烧录镜像')); assert.ok(out.includes('RDK X5 Lab'), 'device bar shows the selected board')
  assert.ok(out.includes('rdk-x5-ubuntu22.img.xz')); assert.ok(out.includes('USB Card Reader')); assert.ok(out.includes('flash-1')); assert.ok(out.includes('writing 62%'))
  assert.ok(out.includes('已验证前 4.0 MB'), 'completed job shows verifiedBytes')
  assert.equal(/<span class="rdk-pill[^"]*"[^>]*>\s*<\/span>/.test(out), false, 'no empty visual pill')
  store.setSection('flash', { mode: 's100' }); out = m.view('flash'); assert.ok(out.includes('XBurn'), 'S100/S100P guidance in the sidebar tab')
  // remote desktop: connected → canvas + support matrix; error → reconnect
  out = m.view('vnc'); assert.ok(out.includes('canvas')); assert.ok(out.includes('远程桌面')); assert.ok(out.includes('支持 RFB 3.3/3.7/3.8'))
  store.setSection('vnc', { env: '@@bin\nx11vnc\n@@pkg\n@@sock\nX0\n@@listen\n@@disp\n', size: { width: 1280, height: 720 }, quality: 70 }); out = m.view('vnc'); assert.ok(out.includes('x11vnc'))
  store.onState({ ...clone(state), vnc: [{ id: 'vnc-1', deviceId: 'dev-1', state: 'error', error: 'handshake failed' }] })
  out = m.view('vnc'); assert.ok(out.includes('重新连接'), 'toolbar shows Reconnect after a VNC error')
  store.onState(clone(state))
  // terminal: only the selected device's shells are listed
  store.set({ shellTabs: [{ id: 'sh-a', deviceId: 'dev-1', title: 'A-shell' }, { id: 'sh-b', deviceId: 'dev-2', title: 'B-shell' }], activeShell: 'sh-a' })
  out = m.view('terminal'); assert.ok(out.includes('A-shell')); assert.ok(!out.includes('B-shell')); assert.ok(out.includes('新建终端'))
  // files: per-device cache + truncated readonly preview
  store.setFiles('dev-1', { path: '/userdata', entries: [{ name: 'models', isDir: true, size: 4096 }, { name: 'demo.py', isDir: false, size: 2345 }], err: '', loading: false, msg: '', loadedForDevice: 'dev-1', previewName: '', preview: null, previewTruncated: false, uploadLocal: '', uploadRemote: '', downloadPath: '', busy: false })
  out = m.view('files'); assert.ok(out.includes('models')); assert.ok(out.includes('demo.py')); assert.ok(out.includes('2.3 KiB') || out.includes('2345')); assert.ok(out.includes('文件'))
  store.setFiles('dev-1', { previewName: '/userdata/demo.py', preview: 'print(1)', previewTruncated: false }); out = m.view('files'); assert.ok(out.includes('textarea'))
  store.setFiles('dev-1', { previewName: '/userdata/big.log', preview: 'truncated', previewTruncated: true }); out = m.view('files')
  assert.ok(out.includes('只读预览'), 'truncated preview shows the read-only hint')
  assert.match(out, /<button[^>]*disabled=""[^>]*>保存<\/button>/, 'save is disabled for a truncated preview')
  // english locale for the whole set
  m.i18n._locale = () => 'en-US'
  for (const kind of ['flash', 'terminal', 'files', 'vnc']) {
    const en = m.view(kind); assert.equal(/[\u3400-\u9fff]/.test(en), false, `${kind} English rendering must not contain Chinese text`)
  }
  assert.equal(/[\u3400-\u9fff]/.test(m.chip() + m.overlay()), false, 'chip and overlay in English have no CJK')
  assert.ok(m.types[0].guide[0].title().length > 0)
})

test('secrets never appear in DOM output (password inputs are empty on open, no secret echo)', () => {
  const m = mount({}, 'en')
  m.store.onState(clone(sampleState))
  m.store.set({ modal: { type: 'add', from: 'chip' } })
  let out = m.overlay()
  assert.equal(/type="password"[^>]*value="[^"]+"/.test(out), false)
  assert.equal(out.includes('super-secret'), false)
  m.store.set({ modal: { type: 'edit', id: 'dev-1', host: '192.168.1.23', username: 'root', name: 'RDK X5 Lab', port: '22', password: '', privateKey: '', passphrase: '', modelOverride: '', hasSecret: true } })
  out = m.overlay()
  assert.ok(out.includes('Clear local credentials'), 'edit modal offers clearing local credentials'); assert.ok(out.includes('Auto-detect'))
  m.store.set({ modal: null })
  for (const kind of ['flash', 'terminal', 'files', 'vnc']) assert.equal(m.view(kind).includes('super-secret'), false)
})

test('offline device: every board tab shows the offline state with a reconnect action instead of a dead surface', () => {
  const m = mount()
  m.store.onState(clone(sampleState))
  m.store.set({ selectedId: 'dev-2' }) // offline device
  for (const kind of ['terminal', 'files', 'vnc']) {
    const out = m.view(kind)
    assert.ok(out.includes('S100 board 当前不在线'), `${kind}: names the offline board`)
    assert.ok(out.includes('重新连接'), `${kind}: offers reconnect`)
  }
  // flash is a local action and stays usable with an offline board selected
  assert.ok(m.view('flash').includes('烧录镜像'))
})

test('WebSocket state banner (Caret) appears inside tab bodies for reconnecting / gaveup / connecting / open', () => {
  const m = mount()
  m.store.onState(clone(sampleState))
  m.store.set({ ws: 'reconnecting', wsAttempt: 2 })
  let out = m.view('flash')
  assert.ok(out.includes('正在重连')); assert.ok(out.includes('第 2 次')); assert.ok(out.includes('立即重试')); assert.ok(out.includes('ws.retryNow') === false)
  m.store.set({ ws: 'gaveup', wsAttempt: 6 }); out = m.view('terminal')
  assert.ok(out.includes('实时连接已断开')); assert.ok(out.includes('重试连接')); assert.ok(out.includes('检查 DSH 是否正在运行'))
  m.store.set({ ws: 'connecting' }); out = m.view('files')
  assert.ok(!out.includes('实时连接已断开')); assert.ok(!out.includes('立即重试'))
  m.store.set({ ws: 'open' }); out = m.view('flash')
  assert.ok(!out.includes('正在重连'))
})

test('multi-device isolation: files / terminal tabs never leak from the previously selected device', async () => {
  const m = mount()
  const st = clone(sampleState); st.devices[1].state = 'online'; st.devices[1].credentialsMissing = false; st.lastDeviceId = 'dev-1'
  m.store.onState(st)
  m.store.setFiles('dev-1', { path: '/a', entries: [{ name: 'only-dev1.txt', isDir: false, size: 1 }], loadedForDevice: 'dev-1', loading: false, err: '', previewName: '' })
  m.store.setFiles('dev-2', { path: '/b', entries: [{ name: 'only-dev2.txt', isDir: false, size: 2 }], loadedForDevice: 'dev-2', loading: false, err: '', previewName: '' })
  m.store.set({ shellTabs: [{ id: 'sh-a', deviceId: 'dev-1', title: 'A-shell' }, { id: 'sh-b', deviceId: 'dev-2', title: 'B-shell' }], activeShell: 'sh-a' })
  let out = m.view('files'); assert.ok(out.includes('only-dev1.txt')); assert.ok(!out.includes('only-dev2.txt'))
  out = m.view('terminal'); assert.ok(out.includes('A-shell')); assert.ok(!out.includes('B-shell'))
  await m.store.selectDevice('dev-2')
  assert.equal(m.store.getSnapshot().selectedId, 'dev-2')
  assert.equal(m.store.getSnapshot().activeShell, 'sh-b', 'activeShell switches to the target device first tab')
  out = m.view('files'); assert.ok(out.includes('only-dev2.txt')); assert.ok(!out.includes('only-dev1.txt'))
  out = m.view('terminal'); assert.ok(out.includes('B-shell')); assert.ok(!out.includes('A-shell'))
  await m.store.selectDevice('dev-1')
  out = m.view('files'); assert.ok(out.includes('only-dev1.txt')); assert.ok(!out.includes('only-dev2.txt'))
})

test('board chip menu (overlay): lists devices, opens the right-sidebar tabs through the host controller, closes on Escape/outside click', () => {
  const m = mount()
  m.store.onState(clone(sampleState))
  m.store.set({ chipMenu: { open: true, rect: { left: 100, top: 300, bottom: 328 } } })
  const out = m.overlay()
  assert.ok(out.includes('data-rdk-menu="board"')); assert.ok(out.includes('RDK X5 Lab')); assert.ok(out.includes('S100 board')); assert.ok(out.includes('添加开发板')); assert.ok(out.includes('烧录…')); assert.ok(out.includes('终端…')); assert.ok(out.includes('板端文件…')); assert.ok(out.includes('远程桌面…'))
  // opening a tab from the menu goes through the host sidebarRight controller with the RDK kind
  for (const label of ['烧录…', '终端…', '板端文件…', '远程桌面…', '添加开发板']) assert.ok(out.includes(label), 'menu offers ' + label)
  // simulate the menu button handler directly: find the menu component and click via React handler is not possible in SSR;
  // call the exported helper the menu uses.
  for (const [menuKind, tabKind] of [['flash', 'rdk-flash'], ['terminal', 'rdk-terminal'], ['files', 'rdk-files'], ['desktop', 'rdk-vnc']]) assert.equal(m.views.TAB_KINDS[menuKind], tabKind, 'board-menu button maps to a registered tab kind: ' + menuKind)
  assert.equal(m.store.openSidebarTab('rdk-flash'), true)
  assert.deepEqual(m.opened.map(o => o.kind), ['rdk-flash'])
  // state-driven close (what Escape / outside click do)
  m.store.set({ chipMenu: null }); assert.equal(m.overlay().includes('data-rdk-menu="board"'), false)
  // without the host controller the helper reports a problem instead of throwing
  m.ctx.sidebarRight.openTab = undefined
  assert.equal(m.store.openSidebarTab('rdk-vnc'), false)
})

test('overlay modals: add / edit device forms, remove, clear-secret, clear-all and the flash confirm dialog render in the frame-wide root', () => {
  const m = mount()
  const st = clone(sampleState); m.store.onState(st)
  m.store.set({ modal: { type: 'add', from: 'chip' } }); let out = m.overlay()
  assert.ok(out.includes('role="dialog"')); assert.ok(out.includes('rdk-host')); assert.ok(out.includes('aria-label="显示密码"'))
  m.store.set({ modal: { type: 'remove', id: 'dev-1', name: 'RDK X5 Lab' } }); out = m.overlay(); assert.ok(out.includes('移除'))
  m.store.set({ modal: { type: 'clear-secret', id: 'dev-1', name: 'RDK X5 Lab' } }); out = m.overlay(); assert.ok(out.includes('alertdialog')); assert.ok(out.includes('清除'))
  m.store.set({ modal: { type: 'clear-all-secrets' } }); out = m.overlay(); assert.ok(out.includes('alertdialog'))
  m.store.set({ modal: null }); m.store.setSection('flash', { targets: [{ id: 'disk4', node: '/dev/disk4', name: 'USB Card Reader', size: 31 * 1024 * 1024 * 1024, bus: 'USB', removable: true, internal: false }], image: { name: 'rdk-x5-ubuntu22.img.xz', path: '/x/rdk-x5-ubuntu22.img.xz' }, targetId: 'disk4', confirm: true, confirmText: 'disk4', err: '' })
  out = m.overlay(); assert.ok(out.includes('alertdialog')); assert.ok(out.includes('永久清空') || out.includes('永久清除') || out.includes('清空'))
  m.i18n._locale = () => 'en-US'; out = m.overlay(); assert.ok(out.includes('Write to this TF card?')); assert.ok(out.includes('Cancel')); assert.equal(/[\u3400-\u9fff]/.test(out), false, 'English overlay has no Chinese')
})

test('errorText + chip/menu copy is localized from stable codes (board menu edit hint, reconnect copy)', () => {
  const m = mount()
  const st = clone(sampleState)
  st.devices[0].state = 'error'; st.devices[0].lastError = 'raw server message'; st.devices[0].lastErrorCode = 'ssh/auth-failed'
  m.store.onState(st)
  m.store.set({ chipMenu: { open: true, rect: { left: 100, top: 300, bottom: 328 } } })
  // The error text is shown by the views via errorText({code,lastError}) — check that localized mapping directly...
  const shown = m.ui.errorText({ code: st.devices[0].lastErrorCode, message: st.devices[0].lastError })
  assert.ok(shown.includes('SSH 认证失败')); assert.ok(!shown.includes('raw server message'))
  // ...and that a view surfaces it for an errored selected board (the VNC/terminal device bar shows the state).
  let out = m.view('terminal'); assert.ok(out.includes('连接失败'), 'device bar shows the errored state'); assert.ok(out.includes('重新连接'))
  m.i18n._locale = () => 'en-US'; assert.ok(m.ui.errorText({ code: st.devices[0].lastErrorCode, message: 'raw server message' }).includes('SSH authentication failed'))
  out = m.overlay(); assert.equal(/[\u3400-\u9fff]/.test(out), false, 'overlay has no Chinese in English mode')
  m.i18n._locale = () => 'zh-CN'
  const stRaw = clone(sampleState); stRaw.devices[0].state = 'error'; stRaw.devices[0].lastError = '自定义错误原因'; stRaw.devices[0].lastErrorCode = null
  m.store.onState(stRaw)
  // without a code the server-provided (already localized) lastError is shown as-is; with a code the dictionary wins
  assert.equal(m.ui.errorText({ code: null, message: stRaw.devices[0].lastError }), '自定义错误原因')
  assert.equal(m.ui.errorText({ code: 'ssh/auth-failed', message: '自定义错误原因' }), m.i18n.zh['errorText.ssh_auth_failed'])
})

test('host/port validators and errorText helpers are exposed on RDK_UI', () => {
  const { ui, i18n } = mount()
  assert.equal(typeof ui.hostIssue, 'function'); assert.equal(typeof ui.portIssue, 'function'); assert.equal(typeof ui.errorText, 'function')
  assert.equal(ui.hostIssue(''), 'empty'); assert.equal(ui.hostIssue('   '), 'empty')
  for (const good of ['192.168.1.23', '10.0.0.1', 'rdk.local', 'rdk-x5', 'localhost', 'board-1']) assert.equal(ui.hostIssue(good), '', `valid host ${good}`)
  for (const bad of ['192.168.1.256', '1.2.3', 'bad host', 'a;b', 'a|b', '`id`', '$(id)', 'a<b', 'a>b', 'http://x', 'foo/bar', '1.2.3.4.5']) assert.equal(ui.hostIssue(bad), 'invalid', `invalid host ${bad}`)
  for (const good of ['1', '22', '65535']) assert.equal(ui.portIssue(good), '')
  for (const bad of ['', '0', '65536', 'abc', '22.5', '-1']) assert.equal(ui.portIssue(bad), 'invalid', `invalid port ${bad}`)
  assert.equal(ui.errorText({ code: 'ssh/refused', message: 'x' }), i18n.zh['errorText.ssh_refused'])
  assert.equal(ui.errorText({ message: 'plain' }), 'plain')
})

test('addDevice + connect failure keeps the saved device and exposes it on the thrown error (saved-but-failed flow)', async () => {
  const state = clone(sampleState); state.devices = []; state.lastDeviceId = null; state.vnc = []; state.jobs = []
  const calls = []
  const fetch = async (url, opts) => {
    const body = opts && opts.body ? JSON.parse(opts.body) : null
    calls.push({ url, method: opts && opts.method, body })
    const ok = (value) => ({ ok: true, status: 200, json: async () => ({ ok: true, value }) })
    if (url.endsWith('/devices') && opts && opts.method === 'POST') {
      const d = { id: 'dev-9', name: body.name || body.host, host: body.host, port: 22, username: body.username || 'root', authMode: 'password', hasSecret: !!body.password, state: 'offline', lastError: '' }
      state.devices = [d]; state.lastDeviceId = 'dev-9'
      return ok(d)
    }
    if (url.endsWith('/state')) return ok(clone(state))
    if (url.endsWith('/devices/connect')) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'ssh/auth-failed', message: 'Authentication failed' } }) }
    return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'rdk/not-found', message: 'nope' } }) }
  }
  const m = mount({ fetch })
  let err = null
  try { await m.store.addDevice({ host: '10.0.0.9', username: 'root', password: 'bad', port: 22, name: 'New board' }, true) } catch (e) { err = e }
  assert.ok(err, 'addDevice rejects when connect fails'); assert.equal(err.code, 'ssh/auth-failed'); assert.ok(err.device); assert.equal(err.device.id, 'dev-9')
  assert.equal(m.store.getSnapshot().state.devices.length, 1, 'device record is kept — retrying must not duplicate it'); assert.equal(m.store.getSnapshot().selectedId, 'dev-9')
  const notices = m.store.getSnapshot().notices; const last = notices[notices.length - 1]
  assert.ok(last && last.isErr, 'error notice queued'); assert.match(last.text, /SSH 认证失败/, 'notice is localized via errorText')
  const before = calls.filter(c => c.url.endsWith('/devices') && c.method === 'POST').length
  await m.store.connectDevice('dev-9').catch(() => {})
  const after = calls.filter(c => c.url.endsWith('/devices') && c.method === 'POST').length
  assert.equal(after, before, 'retry reuses the saved device instead of creating another')
})