// Client smoke test: load the generated bundle in a VM, materialize the DSH factory with a fake ctx,
// and server-render every tab of the real RdkPanel with representative state to catch runtime errors.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

function loadBundle(overrides = {}) {
  let registered = null
  const sandbox = {
    __ModuleLoader__: { load(def) { registered = def } },
    React, console, setTimeout, clearTimeout, URL, Blob: globalThis.Blob, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer, navigator: { language: 'zh-CN' }, location: { protocol: 'http:', href: 'http://localhost/' }, document: { baseURI: 'http://localhost/', getElementById: () => null, createElement: () => ({ set textContent(v) { this._t = v }, get textContent() { return this._t }, parentNode: null }), head: { appendChild() {}, removeChild() {} } },
    fetch: async () => { throw new Error('offline in test') }, ...overrides,
  }
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox, { filename: 'client.js' })
  assert.ok(registered, 'bundle registered a ModuleLoader factory')
  return { sandbox, registered }
}

function mount(overrides = {}, locale = 'zh-CN') {
  const { sandbox, registered } = loadBundle(overrides)
  const plugin = registered.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
  const regs = []
  const ctx = {
    locale: { getLocale: () => ({ active: locale }), subscribe: () => () => {} },
    connection: {},
    slots: { inject: (k, cb) => { cb(); return () => {} }, register: (o, C) => { regs.push({ opts: o, Comp: C }); return () => {} } },
    effect: (fn) => { fn(); return () => {} }, inject: () => {},
  }
  plugin.apply(ctx)
  const page = regs.find(r => r.opts && r.opts.name === 'main').Comp
  const icon = regs.find(r => r.opts && r.opts.name === 'sidebar.panellist').Comp
  return {
    sandbox, registered, plugin, regs, page, icon, ctx,
    store: sandbox.__RDK_STORE__, i18n: sandbox.__RDK_I18N__, ui: sandbox.__RDK_UI__,
    html: () => renderToStaticMarkup(React.createElement(page)),
  }
}

const clone = (o) => JSON.parse(JSON.stringify(o))

const sampleState = {
  version: '1.0.0', platform: 'darwin', arch: 'arm64', lastDeviceId: 'dev-1', models: [{ id: 'rdk-x5', label: 'RDK X5' }, { id: 'rdk-s100', label: 'RDK S100' }], settings: { imageDirs: [] }, jobs: [],
  vnc: [], host: { hostname: 'mac', release: '23.5.0' },
  storage: { stateFile: '/Users/x/.dsh/rdkstudio/state.json', dataDir: '/Users/x/.dsh/rdkstudio', mode: '0600', dirMode: '0700', secure: true, corruptBackup: null },
  devices: [{ id: 'dev-1', name: 'RDK X5 Lab', host: '192.168.1.23', port: 22, username: 'root', authMode: 'password', hasSecret: true, state: 'online', createdAt: '2026-12-19T00:00:00Z', lastError: '', lastErrorCode: null, connectedAt: '2026-12-19T05:00:00Z', credentialsMissing: false,
    profile: { boardId: 'rdk-x5', family: 'rdk-x', label: 'RDK X5', chipGuess: 'sun55iw3', arch: 'aarch64', uname: 'Linux rdk-x5 6.1.83 aarch64', osPretty: 'Ubuntu 22.04.3 LTS', osVersion: '22.04', modelRaw: 'RDK X5', hostname: 'rdk-x5', cores: '8', memory: '3900 MB', disk: { total: '29G', used: '8G', avail: '20G', pct: '29%' }, addresses: ['2: eth0 inet 192.168.1.23/24'], rosSetups: ['/opt/tros/humble/setup.bash'], vncBinaries: ['x11vnc'], tools: ['python3', 'gcc'], hbmTools: ['hrt_model_exec'], uptime: 'up 2 hours', probedAt: '2026-12-19T05:00:01Z' } },
    { id: 'dev-2', name: 'S100 board', host: '192.168.1.50', port: 22, username: 'root', authMode: 'password', hasSecret: false, state: 'offline', lastError: '', lastErrorCode: null, profile: null, credentialsMissing: true }],
}

test('bundle registers the expected module id and plugin shape', () => {
  const { registered } = loadBundle()
  assert.equal(registered.id, 'dsh-rdkstudio')
  const ctx = { locale: { getLocale: () => ({ active: 'zh-CN' }), subscribe: () => () => {} }, connection: {}, slots: { inject: () => () => {}, register: () => () => {} }, effect: (fn) => { fn(); return () => {} }, inject: () => {} }
  const plugin = registered.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
  assert.equal(typeof plugin.apply, 'function'); assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale', 'connection'])
  plugin.apply(ctx) // registers slots via ctx.slots.inject (our stub just returns disposer)
})

test('locale subscription calls RDKI18N.setLocale + RDK_STORE.setLocale, bumps localeRev and safely disposes', () => {
  function applyBundle(subscribeImpl) {
    const sandbox = { __ModuleLoader__: { load(def) { sandbox.__def = def } }, React, console, setTimeout, clearTimeout, URL, Blob: globalThis.Blob, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer, navigator: { language: 'zh-CN' }, location: { protocol: 'http:', href: 'http://localhost/' }, document: { baseURI: 'http://localhost/', getElementById: () => null, createElement: () => ({ parentNode: null }), head: { appendChild() {}, removeChild() {} } }, fetch: async () => { throw new Error('offline in test') } }
    sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox
    vm.createContext(sandbox)
    vm.runInContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox, { filename: 'client.js' })
    const plugin = sandbox.__def.factory(() => React)
    const callbacks = []
    const disposers = []
    const ctx = {
      locale: { getLocale: () => ({ active: 'zh-CN' }), subscribe: (cb) => { callbacks.push(cb); return subscribeImpl() } },
      connection: {}, slots: { inject: (k, cb) => { cb(); return () => {} }, register: () => () => {} },
      effect: (fn) => { const d = fn(); if (typeof d === 'function') disposers.push(d); return () => {} }, inject: () => {},
    }
    plugin.apply(ctx)
    return { sandbox, callbacks, disposers }
  }
  // disposer returned as a function
  let disposed = 0
  const a = applyBundle(() => () => { disposed++ })
  assert.equal(a.callbacks.length, 1, 'locale listener subscribed')
  const store = a.sandbox.__RDK_STORE__
  const before = store.getSnapshot().localeRev || 0
  let listenerCalls = 0
  const off = store.subscribe(() => { listenerCalls++ })
  a.callbacks[0]() // what DSH calls on language switch
  assert.equal(a.sandbox.__RDK_I18N__.setLocale() > 0, true)
  assert.equal(store.getSnapshot().localeRev, before + 1, 'RDK_STORE.setLocale bumps localeRev → subscribers re-render')
  assert.ok(listenerCalls >= 1)
  off()
  for (const d of a.disposers) d()
  assert.equal(disposed, 1, 'function disposer called')
  // disposer returned as an object ({dispose} or {unsubscribe}) must not throw or leak
  disposed = 0
  const b = applyBundle(() => ({ dispose() { disposed++ } }))
  for (const d of b.disposers) d()
  assert.equal(disposed, 1, 'object dispose() called')
  let unsubscribed = 0
  const c = applyBundle(() => ({ unsubscribe() { unsubscribed++ } }))
  for (const d of c.disposers) d()
  assert.equal(unsubscribed, 1, 'object unsubscribe() fallback called')
  // weird return values must be ignored safely
  const d = applyBundle(() => 'not-a-disposer')
  assert.doesNotThrow(() => { for (const fn of d.disposers) fn() })
})

test('every tab server-renders from representative state without throwing', () => {
  const { page, icon, html } = mount()
  // icon renders
  assert.match(renderToStaticMarkup(React.createElement(icon, { size: 18 })), /<svg/)
  const html0 = html()
  assert.match(html0, /RDK|工作台|Workbench/)
})

test('UI renders secrets never appear in DOM output (password field value empty, no secret echo)', () => {
  const { store, html, i18n } = mount({}, 'en')
  store.onState(clone(sampleState))
  store.set({ modal: { type: 'add', from: 'overview' } })
  let out = html()
  store.set({ modal: null })
  store.set({ tab: 'overview' })
  out += html()
  assert.equal(/type="password"[^>]*value="[^"]+"/.test(out), false)
  assert.equal(out.includes('super-secret'), false)
})

test('every tab renders representative live state (online device, flash job, VNC env, dev result) without throwing', () => {
  const { store, i18n, html } = mount()
  const state = clone(sampleState)
  state.jobs = [
    { id: 'flash-1', state: 'running', phase: 'writing', percent: 62.5, bytesDone: 1310720, bytesTotal: 2097152, speedBps: 23000000, etaSec: 3, image: '/Users/x/Downloads/rdk-x5-ubuntu.img.xz', target: { id: 'disk4', node: '/dev/disk4' }, board: 'rdk-x5', dryRun: false, startedAt: Date.now(), log: ['[05:00:00] Job started', '[05:00:01] writing'] },
    { id: 'flash-0', state: 'done', phase: 'done', percent: 100, bytesDone: 999, bytesTotal: 999, image: 'x.img.gz', target: { id: 'disk5' }, dryRun: true, startedAt: Date.now() - 5000, finishedAt: Date.now() - 1000, log: [] },
    { id: 'flash-2', state: 'done', phase: 'done', percent: 100, bytesDone: 4194304, bytesTotal: 4194304, image: null, target: { id: 'disk4' }, dryRun: false, verifiedBytes: 4194304, startedAt: Date.now() - 9000, finishedAt: Date.now() - 2000, log: ['done'] },
  ]
  state.vnc = [{ id: 'vnc-1', deviceId: 'dev-1', state: 'connected', width: 1280, height: 720, name: 'RDK-X5', port: 5900, quality: 70 }]
  store.onState(state)
  const renderHtml = html
  // overview
  let out = renderHtml()
  assert.ok(out.includes('RDK 工作台')); assert.ok(out.includes('RDK X5 Lab')); assert.ok(out.includes('把一块 RDK 开发板') || out.includes('交给'))
  assert.ok(out.includes('凭据只存本机') && out.includes('文件权限 0600 ✓'), 'storage/permission line on Overview')
  // devices
  store.set({ tab: 'devices' }); out = renderHtml(); assert.ok(out.includes('RDK X5 Lab')); assert.ok(out.includes('S100 board')); assert.ok(out.includes('sun55iw3') || out.includes('RDK X5'))
  assert.ok(out.includes('清除本机凭据'), 'device row offers clearing local credentials')
  // flash with running job + verified job + targets etc
  store.setSection('flash', { loaded: true, loading: false, caps: { modes: [{ id: 'tf', available: true }] }, mode: 'tf', targets: [{ id: 'disk4', node: '/dev/disk4', name: 'USB Card Reader', size: 31914983424, bus: 'USB', mounted: false, internal: false }, { id: 'disk0', node: '/dev/disk0', name: 'Apple SSD', size: 500277790720, bus: 'PCI', internal: true }], images: [{ path: '/Users/x/Downloads/rdk-x5-ubuntu22.img.xz', name: 'rdk-x5-ubuntu22.img.xz', size: 1234567890, format: 'xz', boardHint: 'rdk-x5', mtime: 1 }, { path: '/Users/x/Downloads/rdk-s100-fw.tar', name: 'rdk-s100-fw.tar', size: 5000, format: null, boardHint: 'rdk-s100', mtime: 0 }], image: { path: '/Users/x/Downloads/rdk-x5-ubuntu22.img.xz', name: 'rdk-x5-ubuntu22.img.xz', format: 'xz', compressedSize: 1234567890, layout: 'gpt' }, targetId: 'disk4' })
  store.set({ tab: 'flash' }); out = renderHtml(); assert.ok(out.includes('rdk-x5-ubuntu22.img.xz')); assert.ok(out.includes('USB Card Reader')); assert.ok(out.includes('flash-1')); assert.ok(out.includes('62.5') || out.includes('63') || out.includes('62%')); assert.ok(out.includes('Apple SSD')); assert.ok(out.includes('progressbar'))
  assert.ok(out.includes('已验证前 4.0 MB'), 'completed job shows verifiedBytes')
  assert.equal(/<span class="rdk-pill[^"]*"[^>]*>\s*<\/span>/.test(out), false, 'no empty visual pill (e.g. image without format)')
  // S-series guidance mode
  store.setSection('flash', { mode: 's100' }); out = renderHtml(); assert.ok(out.includes('XBurn'))
  // desktop (connected → canvas + support matrix) and disconnected/error → reconnect button
  store.set({ tab: 'desktop' }); out = renderHtml(); assert.ok(out.includes('canvas')); assert.ok(out.includes('VNC')); assert.ok(out.includes('支持 RFB 3.3/3.7/3.8'))
  store.setSection('vnc', { env: '@@bin\nx11vnc\n@@pkg\n@@sock\nX0\n@@listen\n@@disp\n', size: { width: 1280, height: 720 }, quality: 70 }); out = renderHtml(); assert.ok(out.includes('x11vnc'))
  store.onState({ ...clone(state), vnc: [{ id: 'vnc-1', deviceId: 'dev-1', state: 'error', error: 'handshake failed' }] })
  out = renderHtml(); assert.ok(out.includes('重新连接'), 'toolbar shows Reconnect after a VNC error')
  store.onState({ ...clone(state), vnc: [{ id: 'vnc-1', deviceId: 'dev-1', state: 'connected', width: 1280, height: 720, port: 5900 }] })
  // terminal (only the selected device tabs are rendered)
  store.set({ tab: 'terminal' })
  store.set({ shellTabs: [{ id: 'sh-a', deviceId: 'dev-1', title: 'A-shell' }, { id: 'sh-b', deviceId: 'dev-2', title: 'B-shell' }], activeShell: 'sh-a' })
  out = renderHtml(); assert.ok(out.includes('A-shell')); assert.ok(!out.includes('B-shell')); assert.ok(out.includes('新建终端'))
  // files (per-device cache + truncated readonly preview)
  store.set({ tab: 'files' }); store.setFiles('dev-1', { path: '/userdata', entries: [{ name: 'models', isDir: true, size: 4096 }, { name: 'demo.py', isDir: false, size: 2345 }], err: '', loading: false, msg: '', previewName: '', preview: null, previewTruncated: false, loadedForDevice: 'dev-1' })
  out = renderHtml(); assert.ok(out.includes('models')); assert.ok(out.includes('demo.py')); assert.ok(out.includes('2.3 KiB') || out.includes('2345'))
  store.setFiles('dev-1', { previewName: '/userdata/demo.py', preview: 'print(1)', previewTruncated: false }); out = renderHtml(); assert.ok(out.includes('textarea'))
  store.setFiles('dev-1', { previewName: '/userdata/big.log', preview: 'truncated', previewTruncated: true }); out = renderHtml()
  assert.ok(out.includes('只读预览'), 'truncated preview shows the read-only hint')
  assert.match(out, /<button[^>]*disabled=""[^>]*>保存<\/button>/, 'save is disabled for a truncated preview')
  // develop
  store.set({ tab: 'develop' }); store.setDev('dev-1', { loading: false, err: '', action: 'env', result: { deviceId: 'dev-1', action: 'env', code: 0, stdout: '/opt/tros/humble/setup.bash\n---\nROS_DISTRO=humble', stderr: '' } }); out = renderHtml()
  assert.ok(out.includes('ROS_DISTRO=humble')); assert.ok(out.includes('exit 0')); assert.ok(out.includes('结果属于 RDK X5 Lab'))
  // modal add: password reveal toggle + aria-label, host field, no prefilled password
  store.set({ modal: { type: 'add', from: 'overview' } }); out = renderHtml(); assert.ok(out.includes('role="dialog"')); assert.ok(out.includes('rdk-host')); assert.ok(out.includes('aria-label="显示密码"'), 'password reveal toggle present')
  assert.equal(/type="password"[^>]*value="[^"]+"/.test(out), false)
  // edit modal offers "clear local credentials"
  store.set({ modal: { type: 'edit', id: 'dev-1', host: '192.168.1.23', username: 'root', name: 'RDK X5 Lab', port: '22', password: '', privateKey: '', passphrase: '', modelOverride: '', hasSecret: true } }); out = renderHtml()
  assert.ok(out.includes('清除本机凭据')); assert.ok(out.includes('自动探测'))
  // flash confirm modal
  store.set({ modal: null }); store.setSection('flash', { confirm: true, confirmText: 'disk4', err: '' }); out = renderHtml(); assert.ok(out.includes('alertdialog')); assert.ok(out.includes('永久清空') || out.includes('permanently erases'))
  // english locale
  i18n._locale = () => 'en-US'; const outEn = renderHtml(); assert.ok(outEn.includes('Write to this TF card?')); assert.ok(outEn.includes('Cancel'))
  assert.equal(/[\u3400-\u9fff]/.test(outEn), false, 'English rendering must not contain Chinese text')
})

test('no-device Overview shows the 3-step onboarding (zh) and every feature tab offers an actionable "add device" button', () => {
  const { store, html } = mount()
  const empty = clone(sampleState); empty.devices = []; empty.lastDeviceId = null; empty.vnc = []; empty.jobs = []
  store.onState(empty)
  let out = html()
  assert.ok(out.includes('三步开始'))
  assert.ok(out.includes('添加并连接开发板'))
  assert.ok(out.includes('自动体检生成设备档案'))
  assert.ok(out.includes('交给 DeepSeek 或进入页签'))
  assert.ok(out.includes('去添加设备'), 'onboarding primary action')
  assert.ok(out.includes('先看烧录指引'), 'flash guide entry without a device')
  assert.ok(out.includes('完整健康检查'), 'quick assistant chips stay available')
  assert.equal(/<span class="rdk-pill[^"]*"[^>]*>\s*<\/span>/.test(out), false, 'no empty pill in the empty state')
  for (const tab of ['terminal', 'files', 'desktop', 'develop']) {
    store.set({ tab }); out = html()
    assert.ok(out.includes('去添加设备'), `${tab}: no-device empty state offers an add-device action`)
    assert.ok(out.includes('还没有连接开发板'), `${tab}: no-device hint shown`)
  }
  // Devices page empty state
  store.set({ tab: 'devices' }); out = html()
  assert.ok(out.includes('添加第一台 RDK 设备'))
  // First-run Overview in English too
  const m2 = mount({}, 'en-US'); m2.store.onState(clone(empty)); out = m2.html()
  assert.ok(out.includes('Start in three steps')); assert.ok(out.includes('Add and connect your board')); assert.ok(out.includes('Add a device'))
})

test('offline devices get actionable "back to Devices" buttons on terminal/files/desktop/develop', () => {
  const { store, html } = mount()
  const state = clone(sampleState)
  store.onState(state)
  store.set({ selectedId: 'dev-2' }) // offline device from sampleState
  for (const tab of ['terminal', 'files', 'desktop', 'develop']) {
    store.set({ tab }); const out = html()
    assert.ok(out.includes('回设备页重新连接'), `${tab}: offline state offers reconnect-on-Devices action`)
    assert.ok(out.includes('S100 board'), `${tab}: names the offline device`)
    assert.ok(out.includes('当前离线'), `${tab}: offline explanation`)
  }
  // The offline action navigates to the Devices tab.
  store.set({ tab: 'devices' }); assert.ok(html().includes('设备'))
})

test('WebSocket banner reflects reconnecting / gaveup / connecting states and exposes retry buttons', () => {
  const { store, html } = mount()
  store.onState(clone(sampleState))
  store.set({ ws: 'reconnecting', wsAttempt: 2 })
  let out = html()
  assert.ok(out.includes('正在重连'))
  assert.ok(out.includes('第 2 次'))
  assert.ok(out.includes('立即重试'))
  assert.ok(out.includes('ws.retryNow') === false)
  store.set({ ws: 'gaveup', wsAttempt: 6 }); out = html()
  assert.ok(out.includes('实时连接已断开'))
  assert.ok(out.includes('重试连接'))
  assert.ok(out.includes('检查 DSH 是否正在运行'))
  store.set({ ws: 'connecting' }); out = html()
  assert.ok(!out.includes('实时连接已断开'))
  assert.ok(!out.includes('立即重试'))
  store.set({ ws: 'open' }); out = html()
  assert.ok(!out.includes('正在重连'))
})

test('multi-device isolation: files / dev results / terminal tabs never leak from the previously selected device', async () => {
  const { store, html } = mount()
  const st = clone(sampleState)
  st.devices[1].state = 'online'
  st.devices[1].credentialsMissing = false
  st.lastDeviceId = 'dev-1'
  store.onState(st)
  store.setFiles('dev-1', { path: '/a', entries: [{ name: 'only-dev1.txt', isDir: false, size: 1 }], loadedForDevice: 'dev-1', loading: false, err: '', previewName: '' })
  store.setFiles('dev-2', { path: '/b', entries: [{ name: 'only-dev2.txt', isDir: false, size: 2 }], loadedForDevice: 'dev-2', loading: false, err: '', previewName: '' })
  store.setDev('dev-1', { action: 'env', loading: false, err: '', result: { deviceId: 'dev-1', action: 'env', code: 0, stdout: 'STDOUT-DEV1-ONLY', stderr: '' } })
  store.setDev('dev-2', { action: 'env', loading: false, err: '', result: { deviceId: 'dev-2', action: 'env', code: 0, stdout: 'STDOUT-DEV2-ONLY', stderr: '' } })
  store.set({ shellTabs: [{ id: 'sh-a', deviceId: 'dev-1', title: 'A-shell' }, { id: 'sh-b', deviceId: 'dev-2', title: 'B-shell' }], activeShell: 'sh-a' })
  // dev-1 selected
  store.set({ tab: 'files' }); let out = html()
  assert.ok(out.includes('only-dev1.txt')); assert.ok(!out.includes('only-dev2.txt'))
  store.set({ tab: 'develop' }); out = html()
  assert.ok(out.includes('STDOUT-DEV1-ONLY')); assert.ok(!out.includes('STDOUT-DEV2-ONLY')); assert.ok(out.includes('结果属于 RDK X5 Lab'))
  store.set({ tab: 'terminal' }); out = html()
  assert.ok(out.includes('A-shell')); assert.ok(!out.includes('B-shell'))
  // switch to dev-2 while its cached data is already present
  await store.selectDevice('dev-2')
  assert.equal(store.getSnapshot().selectedId, 'dev-2')
  assert.equal(store.getSnapshot().activeShell, 'sh-b', 'activeShell switches to the target device first tab')
  store.set({ tab: 'files' }); out = html()
  assert.ok(out.includes('only-dev2.txt')); assert.ok(!out.includes('only-dev1.txt'))
  assert.ok(out.includes('/b') || out.includes('only-dev2.txt'))
  store.set({ tab: 'develop' }); out = html()
  assert.ok(out.includes('STDOUT-DEV2-ONLY')); assert.ok(!out.includes('STDOUT-DEV1-ONLY')); assert.ok(out.includes('结果属于 S100 board'))
  store.set({ tab: 'terminal' }); out = html()
  assert.ok(out.includes('B-shell')); assert.ok(!out.includes('A-shell'))
  // switching back shows dev-1's cached entries again (not cleared)
  await store.selectDevice('dev-1')
  store.set({ tab: 'files' }); out = html()
  assert.ok(out.includes('only-dev1.txt')); assert.ok(!out.includes('only-dev2.txt'))
})

test('credentials/data card, insecure permissions, corrupt-state warning and lastErrorCode localization', () => {
  const { store, i18n, html } = mount()
  const st = clone(sampleState)
  store.onState(st); store.set({ tab: 'devices' })
  let out = html()
  assert.ok(out.includes('凭据只存本机'))
  assert.ok(out.includes('文件权限 0600 ✓'))
  assert.ok(out.includes('/Users/x/.dsh/rdkstudio/state.json'))
  // insecure permissions + corrupt backup warning
  store.onState({ ...clone(st), storage: { ...st.storage, mode: '0644', secure: false, corruptBackup: '/Users/x/.dsh/rdkstudio/state.json.corrupt-123' } })
  out = html()
  assert.ok(out.includes('过宽')); assert.ok(out.includes('状态文件曾损坏')); assert.ok(out.includes('state.json.corrupt-123'))
  // device error localized from lastErrorCode (not the raw server message)
  const stErr = clone(sampleState)
  stErr.devices[0].state = 'error'; stErr.devices[0].lastError = 'raw server message'; stErr.devices[0].lastErrorCode = 'ssh/auth-failed'
  store.onState(stErr); out = html()
  assert.ok(out.includes('SSH 认证失败')); assert.ok(!out.includes('raw server message'))
  i18n._locale = () => 'en-US'; out = html()
  assert.ok(out.includes('SSH authentication failed')); assert.equal(/[\u3400-\u9fff]/.test(out), false)
  i18n._locale = () => 'zh-CN'
  // without a code the server-provided (already localized) lastError is shown as-is
  const stRaw = clone(sampleState)
  stRaw.devices[0].state = 'error'; stRaw.devices[0].lastError = '自定义错误原因'; stRaw.devices[0].lastErrorCode = null
  store.onState(stRaw); out = html()
  assert.ok(out.includes('自定义错误原因'))
})

test('host/port validators and errorText helpers are exposed on RDK_UI', () => {
  const { ui, i18n } = mount()
  assert.equal(typeof ui.hostIssue, 'function'); assert.equal(typeof ui.portIssue, 'function'); assert.equal(typeof ui.errorText, 'function')
  assert.equal(ui.hostIssue(''), 'empty'); assert.equal(ui.hostIssue('   '), 'empty')
  for (const good of ['192.168.1.23', '10.0.0.1', 'rdk.local', 'rdk-x5', 'localhost', 'board_1'.replace('_', '-')]) assert.equal(ui.hostIssue(good), '', `valid host ${good}`)
  for (const bad of ['192.168.1.256', '1.2.3', 'bad host', 'a;b', 'a|b', '`id`', '$(id)', 'a<b', 'a>b', 'http://x', 'foo/bar', '1.2.3.4.5']) assert.equal(ui.hostIssue(bad), 'invalid', `invalid host ${bad}`)
  for (const good of ['1', '22', '65535']) assert.equal(ui.portIssue(good), '')
  for (const bad of ['', '0', '65536', 'abc', '22.5', '-1']) assert.equal(ui.portIssue(bad), 'invalid', `invalid port ${bad}`)
  assert.equal(ui.errorText({ code: 'ssh/refused', message: 'x' }), i18n.zh['errorText.ssh_refused'])
  assert.equal(ui.errorText({ message: 'plain' }), 'plain')
})

test('addDevice + connect failure keeps the saved device and exposes it on the thrown error (saved-but-failed flow)', async () => {
  const state = clone(sampleState)
  state.devices = []; state.lastDeviceId = null; state.vnc = []; state.jobs = []
  const calls = []
  const fetch = async (url, opts) => {
    const body = opts && opts.body ? JSON.parse(opts.body) : null
    calls.push({ url, method: opts && opts.method, body })
    const ok = (value) => ({ ok: true, status: 200, json: async () => ({ ok: true, value }) })
    if (url.endsWith('/devices') && opts && opts.method === 'POST') {
      const d = { id: 'dev-9', name: body.name || body.host, host: body.host, port: 22, username: body.username || 'root', authMode: 'password', hasSecret: !!body.password, state: 'offline', lastError: '', lastErrorCode: null, profile: null, credentialsMissing: false }
      state.devices = [d]; state.lastDeviceId = 'dev-9'
      return ok(d)
    }
    if (url.endsWith('/state')) return ok(clone(state))
    if (url.endsWith('/devices/connect')) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'ssh/auth-failed', message: 'Authentication failed' } }) }
    return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'rdk/not-found', message: 'nope' } }) }
  }
  const { store } = mount({ fetch })
  let err = null
  try { await store.addDevice({ host: '10.0.0.9', username: 'root', password: 'bad', port: 22, name: 'New board' }, true) } catch (e) { err = e }
  assert.ok(err, 'addDevice rejects when connect fails')
  assert.equal(err.code, 'ssh/auth-failed')
  assert.ok(err.device, 'the thrown error carries the already-saved device')
  assert.equal(err.device.id, 'dev-9')
  assert.equal(store.getSnapshot().state.devices.length, 1, 'device record is kept — retrying must not duplicate it')
  assert.equal(store.getSnapshot().selectedId, 'dev-9')
  const notices = store.getSnapshot().notices
  const last = notices[notices.length - 1]
  assert.ok(last && last.isErr, 'error notice queued')
  assert.match(last.text, /SSH 认证失败/, 'notice is localized via errorText')
  // A retry only calls connect on the saved id; no second POST /devices.
  const before = calls.filter(c => c.url.endsWith('/devices') && c.method === 'POST').length
  await store.connectDevice('dev-9').catch(() => {})
  const after = calls.filter(c => c.url.endsWith('/devices') && c.method === 'POST').length
  assert.equal(after, before, 'retry reuses the saved device instead of creating another')
})
