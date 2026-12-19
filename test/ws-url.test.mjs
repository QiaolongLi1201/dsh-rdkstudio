// WS URL + reconnect state machine tests (P0-09): the bundle must open the leading-slash WS path and
// must reconnect with bounded backoff, stop after 6 failures, and reconnect immediately on manual retry.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import React from 'react'

const root = new URL('../', import.meta.url)
const storeSrc = fs.readFileSync(new URL('src/client/store.js', root), 'utf8')
const bundleSrc = fs.readFileSync(new URL('client.js', root), 'utf8')

test('store opens the WebSocket at the leading-slash /api/rdkstudio/ws path', () => {
  assert.match(storeSrc, /openWebSocket\('\/api\/rdkstudio\/ws'\)/)
  assert.equal(storeSrc.includes("openWebSocket('api/"), false)
  assert.equal(storeSrc.includes('openWebSocket("api/'), false)
  // Browser fallback must also resolve an absolute path, never a relative "api/..." one.
  assert.match(storeSrc, /new URL\('\/api\/rdkstudio\/ws', document\.baseURI\)/)
  assert.equal(/new URL\('api\/rdkstudio\/ws'/.test(storeSrc), false)
  assert.match(storeSrc, /function retrySocket\(\)/)
  assert.match(storeSrc, /wsAttempts >= MAX_WS_ATTEMPTS/)
  assert.match(storeSrc, /set\(\{ ws: 'gaveup'/)
  assert.match(bundleSrc, /openWebSocket\('\/api\/rdkstudio\/ws'\)/)
  assert.equal(bundleSrc.includes("openWebSocket('api/"), false)
})

test('client bundle registers id dsh-rdkstudio (no @local package id left)', () => {
  assert.equal(bundleSrc.includes('@local/dsh-rdkstudio'), false)
  assert.match(bundleSrc, /id: 'dsh-rdkstudio'/)
  assert.equal(bundleSrc.includes('__RDK_PKG_ID__'), false)
})

function loadBundleWithSocket() {
  let registered = null
  const sockets = []
  const timers = []
  let timerSeq = 0
  const sandbox = {
    __ModuleLoader__: { load(def) { registered = def } },
    React, console, URL, Blob: globalThis.Blob, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer,
    navigator: { language: 'zh-CN' }, location: { protocol: 'http:', href: 'http://localhost/' },
    document: { baseURI: 'http://localhost/', getElementById: () => null, createElement: () => ({ parentNode: null, style: {} }), head: { appendChild() {}, removeChild() {} } },
    fetch: async () => { throw new Error('offline in test') },
    setTimeout: (fn, ms) => { const id = ++timerSeq; timers.push({ id, fn, ms, cleared: false }); return id },
    clearTimeout: (id) => { const t = timers.find(x => x.id === id); if (t) t.cleared = true },
  }
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox
  vm.createContext(sandbox)
  vm.runInContext(bundleSrc, sandbox, { filename: 'client.js' })
  assert.ok(registered)
  function makeSocket() {
    const handlers = {}
    const sock = {
      readyState: 0, sent: [], closed: false, handlers,
      addEventListener(name, fn) { (handlers[name] = handlers[name] || []).push(fn) },
      send(data) { sock.sent.push(data) },
      close() { sock.closed = true; sock.readyState = 3 },
      emit(name, ev) { for (const fn of handlers[name] || []) fn(ev || {}) },
    }
    return sock
  }
  const plugin = registered.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
  const ctx = {
    locale: { getLocale: () => ({ active: 'zh-CN' }), subscribe: () => () => {} },
    connection: { openWebSocket(path) { const s = makeSocket(); s.path = path; sockets.push(s); return s } },
    // v1.1: the client injects the right-sidebar services of the host; ws-url tests only exercise the socket layer.
    sidebarRight: { openTab() {} }, sidebarRightTabs: { register: () => () => {} },
    slots: { inject: () => () => {}, register: () => () => {} },
    effect: (fn) => { fn(); return () => {} }, inject: () => {},
  }
  plugin.apply(ctx)
  // Simulate a mounted view: the store only reconnects while something is subscribed.
  sandbox.__RDK_STORE__.subscribe(() => {})
  const pending = () => timers.filter(t => !t.cleared && !t.ran)
  return { sandbox, store: sandbox.__RDK_STORE__, sockets, timers, pending, runTimer: (t) => { if (!t.cleared && !t.ran) { t.ran = true; t.fn() } } }
}

test('close → reconnecting with backoff → gaveup after 6 attempts → retrySocket reconnects immediately', () => {
  const { store, sockets, timers, pending, runTimer } = loadBundleWithSocket()
  store.connectSocket()
  assert.equal(sockets.length, 1)
  assert.equal(sockets[0].path, '/api/rdkstudio/ws')
  assert.equal(store.getSnapshot().ws, 'connecting')
  sockets[0].readyState = 1
  sockets[0].emit('open')
  assert.equal(store.getSnapshot().ws, 'open')
  assert.ok(sockets[0].sent.some(s => JSON.parse(s).type === 'subscribe'))

  // First close: reconnecting attempt 1 with 1s backoff, no immediate reconnect.
  sockets[0].readyState = 3
  sockets[0].emit('close')
  assert.equal(store.getSnapshot().ws, 'reconnecting')
  assert.equal(store.getSnapshot().wsAttempt, 1)
  assert.equal(sockets.length, 1)
  const t1 = pending().pop()
  assert.ok(t1, 'a reconnect timer was scheduled')
  assert.equal(t1.ms, 1000)
  runTimer(t1)
  assert.equal(sockets.length, 2)

  // Fail the next 6 connection attempts (no open). Backoff is capped at 10s and after 6 failures we give up.
  let attempt = 1
  for (let i = 0; i < 6; i++) {
    const sock = sockets[sockets.length - 1]
    sock.readyState = 3
    sock.emit('close')
    attempt++
    if (attempt > 6) {
      assert.equal(store.getSnapshot().ws, 'gaveup')
      break
    }
    assert.equal(store.getSnapshot().ws, 'reconnecting')
    assert.equal(store.getSnapshot().wsAttempt, attempt)
    const tnext = pending().pop()
    assert.ok(tnext, 'reconnect timer for attempt ' + attempt)
    assert.ok(tnext.ms <= 10000 && tnext.ms >= 1000)
    runTimer(tnext)
  }
  assert.equal(store.getSnapshot().ws, 'gaveup')
  assert.equal(store.getSnapshot().wsAttempt, 6)
  const socketCountAtGiveUp = sockets.length
  // No timer remains after giving up.
  assert.equal(pending().length, 0)

  // Manual retry resets the attempt counter and reconnects right away.
  store.retrySocket()
  assert.equal(sockets.length, socketCountAtGiveUp + 1)
  assert.equal(store.getSnapshot().ws, 'connecting')
  const fresh = sockets[sockets.length - 1]
  fresh.readyState = 1
  fresh.emit('open')
  assert.equal(store.getSnapshot().ws, 'open')
  assert.equal(store.getSnapshot().wsAttempt, 0)
})

test('disconnectSocket stops pending reconnect timers and does not reconnect', () => {
  const { store, sockets, timers, pending, runTimer } = loadBundleWithSocket()
  store.connectSocket()
  sockets[0].readyState = 1
  sockets[0].emit('open')
  sockets[0].readyState = 3
  sockets[0].emit('close')
  assert.equal(store.getSnapshot().ws, 'reconnecting')
  const queued = pending()
  assert.ok(queued.length >= 1)
  store.disconnectSocket()
  assert.equal(pending().length, 0)
  for (const t of queued) runTimer(t)
  assert.equal(sockets.length, 1)
})
