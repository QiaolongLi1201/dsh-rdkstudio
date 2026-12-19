// Real-browser verification of dsh-rdkstudio v1.1 ("in the conversation" layout) in an ISOLATED DSH Web instance.
//
// What it proves on a real DSH 0.3.0-rc.3 Web UI (Chrome for Testing via agent-browser), without touching the user's
// desktop profile:
//   • the plugin adds NO left-sidebar entry and does not replace the conversation page;
//   • the conversation page is still there, and its composer shows the RDK "Board" chip (conversation.input.left);
//   • the right sidebar's Start page lists the four RDK cards after the built-in ones (Workspace files, New terminal,
//     RDK flash, RDK terminal, Board files, RDK desktop);
//   • each card opens its tab inside the right sidebar (not a full page): RDK flash renders the wizard, the other
//     tabs render their empty/offline states with the board chip's device context; titles are icon + caption;
//   • the board chip opens its menu as an overlay (not clipped): add board → device form dialog in the frame-wide
//     overlay root; validation on empty host; password visibility toggle; Escape closes;
//   • dark + light themes re-derive the accent palette; English + real Simplified Chinese locale switch;
//   • after reload, tabs/layout restore and the chip still works; zero console errors throughout.
//
// Prerequisites: DSH 0.3.0-rc.3 CLI available (DSH_INSTALL_DIR/lib/bin.js, Electron Node), `agent-browser` on PATH.
// Usage: node scripts/ui-verify.mjs [--out docs/validation/ui]
// Env: NODE_BIN / DSH_CLI_BIN / AGENT_BROWSER / RDK_UI_SESSION / RDK_UI_PORT
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argsv = process.argv.slice(2)
const outIdx = argsv.indexOf('--out')
const outDir = path.resolve(root, outIdx >= 0 ? argsv[outIdx + 1] : 'docs/validation/ui')
fs.mkdirSync(outDir, { recursive: true })
const AB = process.env.AGENT_BROWSER || 'agent-browser'
const SESSION = process.env.RDK_UI_SESSION || 'rdkverify'
const LIGHT_SESSION = SESSION + '-light'
let CUR_SESSION = SESSION
const PORT = Number(process.env.RDK_UI_PORT || 55123)
const DSH_CLI = process.env.DSH_CLI_BIN || path.join(process.env.DSH_INSTALL_DIR || '', 'lib', 'bin.js')
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-ui-verify-'))
const home = path.join(work, 'home')
const profile = 'webverify'
const results = []
const scrub = (t) => String(t).split(root).join('<repo>').split(os.homedir()).join('~').replace(/\/Users\/[^/\s"']+/g, '<user>').replace(/\/private\/tmp\/[^\s"']+/g, '<tmp>')
const record = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : scrub(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + scrub(detail).slice(0, 160) : ''}`) }
function ab(...a) { const r = spawnSync(AB, ['--session', CUR_SESSION, ...a], { encoding: 'utf8', timeout: 60000 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
function ev(js) {
  const r = ab('eval', js); let raw = (r.out || '').trim().split('\n').filter(l => !/^✓|^✗/.test(l)).join('\n').trim()
  for (let i = 0; i < 2; i++) { if (typeof raw === 'string' && (raw.startsWith('"') || raw.startsWith('{'))) { try { const once = JSON.parse(raw); if (typeof once === 'string') { try { return JSON.parse(once) } catch { return once } } return once } catch { break } } }
  // `agent-browser eval` prints primitives as text; normalise booleans/numbers so `=== true` checks work.
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw)
  return raw
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
async function waitJs(js, ms) { const t0 = Date.now(); for (;;) { const v = ev(js); if (v === true || v === 'true' || (v && v.ok === true)) return v; if (Date.now() - t0 > ms) return false; await sleep(350) } }
function shot(name) { const p = path.join(outDir, name); try { const r = ab('screenshot', p); if (r.code !== 0) console.log('  screenshot failed:', r.out.slice(-120)) } catch { /* ignore */ } return p }
function consoleErrors() { try { const r = ab('console', '--clear'); const lines = (r.out || '').split('\n'); return lines.filter(l => /\[error\]|TypeError|ReferenceError|not found|Failed to fetch/i.test(l) && !/Get started|api key/i.test(l)).slice(0, 6) } catch { return [] } }
function cleanup() { try { ab('close') } catch { /* ignore */ } try { spawnSync(AB, ['--session', LIGHT_SESSION, 'close'], { encoding: 'utf8', timeout: 20000 }) } catch { /* ignore */ } try { if (web && web.pid) process.kill(web.pid, 'SIGTERM') } catch { /* ignore */ } try { fs.rmSync(work, { recursive: true, force: true }) } catch { /* ignore */ } }

let web = null
try {
  if (!fs.existsSync(DSH_CLI)) throw new Error(`DSH CLI entry not found: ${DSH_CLI} (set DSH_CLI_BIN)`)
  fs.mkdirSync(home, { recursive: true })
  const env = { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: process.env.DSH_NODE_EXECUTABLE ? '1' : (process.env.ELECTRON_RUN_AS_NODE || '') }
  const runCli = (...a) => { const r = spawnSync(process.execPath, [DSH_CLI, ...a], { env, encoding: 'utf8', timeout: 180000 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
  // 1) isolated profile from the shipped web template + bundle installed via the real plugin CLI
  let r = runCli(profile, '--from-default-profile', 'web', '--help')
  record('isolated profile created from shipped web template', r.code === 0)
  r = runCli('plugin', '--profile', profile, 'add', root)
  record('bundle installed into isolated profile (dsh plugin add <repo>)', r.code === 0 && /dsh-rdkstudio/.test(r.out), r.out.split('\n').filter(l => /dsh-rdkstudio|ERR/.test(l)).pop())
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const profPkg = JSON.parse(fs.readFileSync(path.join(home, 'profiles', profile, 'package.json'), 'utf8'))
  record('profile lists bundle by its package name', profPkg.dependencies && profPkg.dependencies[pkg.name] && (profPkg.dsh.profile.bundles || []).includes(pkg.name), `${pkg.name} -> ${profPkg.dependencies && profPkg.dependencies[pkg.name]}`)
  // client manifest must declare the right-sidebar plugin (the host service this client injects)
  record('client manifest injects the right-sidebar plugin', (pkg.dsh.client.inject || []).includes('@deepseek-ai/dsh-client-ui-sidebar-right') && !(pkg.dsh.client.inject || []).includes('@deepseek-ai/dsh-client-ui-sidebar'), (pkg.dsh.client.inject || []).join(', '))

  // 2) boot the isolated DSH Web
  const logPath = path.join(work, 'web.log'); const logFd = fs.openSync(logPath, 'w')
  web = spawn(process.execPath, [DSH_CLI, profile, '--no-open', '--port', String(PORT)], { env, stdio: ['ignore', logFd, logFd] })
  let tokenUrl = ''
  for (let i = 0; i < 60 && !tokenUrl; i++) { await sleep(500); try { const m = new RegExp(`http://127\\.0\\.0\\.1:${PORT}/\\?token=[A-Za-z0-9_\\-]+`).exec(fs.readFileSync(logPath, 'utf8')); if (m) tokenUrl = m[0] } catch { /* ignore */ } }
  record('isolated DSH Web booted and printed its launch URL', !!tokenUrl)

  // 3) open in a dedicated browser session and wait for the shell
  ab('open', tokenUrl); await sleep(3500)
  const dismissHost = () => ev(`(function(){var n=0; for (const d of [...document.querySelectorAll('[role=dialog]')]) { if (/Get started|开始使用|Sign in to your DeepSeek account|登录 DeepSeek 账号/i.test(d.innerText)) { var b=[...d.querySelectorAll('button')].find(function(x){return x.textContent==='Close'||x.getAttribute('aria-label')==='Close'}); if(b){b.click(); n++} } } var c=[...document.querySelectorAll('button')].find(function(x){return x.textContent==='Continue'}); if(c){c.click(); n++} return n})()`)
  for (let i = 0; i < 25; i++) { await sleep(700); dismissHost(); if (ev(`!!document.querySelector('[data-rdk-chip="board"]')`) === true) break }
  await sleep(800); dismissHost(); await sleep(500)
  record('conversation page still renders (hero / composer) and is not replaced', await waitJs(`!!document.querySelector('[data-rdk-chip="board"]') && /Into the Unknown|Describe what you want|New Session/i.test(document.body.innerText)`, 6000))
  record('no left-sidebar RDK entry was added', ev(`[...document.querySelectorAll('button')].every(function(b){return !/RDK Workbench|RDK 工作台/.test(b.textContent||'')})`) === true)
  record('composer shows the RDK board chip (conversation.input.left)', await waitJs(`(function(){var c=document.querySelector('[data-rdk-chip="board"]'); if(!c) return false; var r=c.getBoundingClientRect(); var comp=c.closest('[class*=composer], [class*=Composer], [class*=input], form')||c.parentElement; return r.width>40 && r.height>=20 && r.top>window.innerHeight*0.4 ? true : false})()`, 4000))
  const chipRect = ev(`(function(){var c=document.querySelector('[data-rdk-chip="board"]'); var r=c.getBoundingClientRect(); return JSON.stringify([Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)])})()`)
  record('board chip sits in the composer row (lower part of the page)', Array.isArray(chipRect) && chipRect[1] > 250 && chipRect[2] > 60, JSON.stringify(chipRect))
  await shot('01-conversation-with-chip-dark-en.png')

  // 4) open the right sidebar → Start page cards (builtin + RDK)
  const openRight = () => ev(`(function(){var b=[...document.querySelectorAll('button')].find(function(x){return (x.getAttribute('aria-label')||'')==='Open right sidebar'}); if(b){b.click(); return true} return false})()`)
  await openRight(); await sleep(1200)
  let cards = ev(`(function(){return JSON.stringify([...document.querySelectorAll('[data-sidebar-right-guide-entry]')].map(function(e){return e.getAttribute('data-sidebar-right-guide-entry')}))})()`)
  if (!Array.isArray(cards) || !cards.length) { await openRight(); await sleep(1200); cards = ev(`(function(){return JSON.stringify([...document.querySelectorAll('[data-sidebar-right-guide-entry]')].map(function(e){return e.getAttribute('data-sidebar-right-guide-entry')}))})()`) }
  const cardLabels = ev(`(function(){return JSON.stringify([...document.querySelectorAll('[data-sidebar-right-guide-entry]')].map(function(e){return e.getAttribute('data-sidebar-right-guide-entry')+'='+e.textContent.trim().replace(/\\s+/g,' ').slice(0,24)}))})()`)
  record('right-sidebar Start page lists builtin cards followed by the four RDK cards', Array.isArray(cards) && cards.length === 6 && cards[0] === 'files' && cards[1] === 'terminal' && cards.slice(2).join(',') === 'rdk-flash,rdk-terminal,rdk-files,rdk-vnc', (cardLabels || []).join(' | '))
  await shot('02-start-page-rdk-cards-dark-en.png')

  // 5) open RDK flash: renders inside the right sidebar (not a full-page replacement)
  const clickCard = (kind) => ev(`(function(){var e=document.querySelector('[data-sidebar-right-guide-entry="${kind}"]'); if(!e) return 'missing'; e.click(); return 'clicked'})()`)
  let c = await clickCard('rdk-flash'); await sleep(1500)
  let st = ev(`(function(){var v=document.querySelector('[data-rdk-view="flash"]'); var root=document.querySelector('.rdk-tabroot'); var conv=document.querySelector('[data-rdk-chip="board"]'); return JSON.stringify({view: !!v, kind: root? root.getAttribute('data-rdk-tabkind'):null, convStill: !!conv, text: v? v.innerText.replace(/\\s+/g,' ').slice(0,600):'', rect: root? (function(){var r=root.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})():null})})()`)
  record('RDK flash card opens its tab body inside the right sidebar; conversation stays visible', st && st.view === true && st.kind === 'rdk-flash' && st.convStill === true && st.rect && st.rect[0] > 600 && st.rect[2] < 700, st && `rect=${JSON.stringify(st.rect)} text=${(st.text || '').slice(0, 80)}`)
  record('flash tab shows the medium matrix (4 modes) + dry-run control', st && /TF \/ SD card/.test(st.text) && /eMMC/.test(st.text) && /S100 \/ S100P/.test(st.text) && /S600/.test(st.text) && ev(`/Dry run/.test(document.querySelector('[data-rdk-view="flash"]').innerText)`) === true, st && (st.text || '').slice(0, 220))
  // S100 guidance
  ev(`(function(){var m=[...document.querySelectorAll('[data-rdk-view="flash"] .rdk-mode')].find(function(e){return /S100/.test(e.textContent)}); if(m) m.click()})()`); await sleep(700)
  record('selecting S100/S100P shows XBurn guidance (not a dd path)', ev(`(function(){var v=document.querySelector('[data-rdk-view="flash"]'); return /XBurn/.test(v.innerText) && /flashing guidance/.test(v.innerText)})()`) === true)
  ev(`(function(){var m=[...document.querySelectorAll('[data-rdk-view="flash"] .rdk-mode')].find(function(e){return /TF \\/ SD/.test(e.textContent)}); if(m) m.click()})()`); await sleep(500)
  record('tab title chip shows icon + label', ev(`(function(){var t=[...document.querySelectorAll('[data-dockkit-tab]')].find(function(e){return /RDK flash/.test(e.textContent)}); return !!t && !!t.querySelector('svg')})()`) === true, ev(`(function(){return JSON.stringify([...document.querySelectorAll('[data-dockkit-tab]')].map(function(e){return e.textContent.trim().replace(/\\s+/g,' ')}))})()`))
  await shot('03-rdk-flash-tab-in-sidebar-dark-en.png')

  // 6) board chip → overlay menu → add board modal (frame-wide overlay, not clipped)
  await dismissHost()
  ev(`(function(){var b=document.querySelector('[data-rdk-chip="board"] button'); b.click(); return 'ok'})()`)
  let menu = false
  for (let i = 0; i < 12 && !menu; i++) { await sleep(250); menu = ev(`!!document.querySelector('[data-rdk-menu="board"]')`) === true }
  const mrect = ev(`(function(){var m=document.querySelector('[data-rdk-menu="board"]'); if(!m) return 'null'; var r=m.getBoundingClientRect(); return JSON.stringify({rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)], insideViewport: r.top>=0 && r.left>=0 && r.bottom<=window.innerHeight+1 && r.right<=window.innerWidth+1, text: m.innerText.replace(/\\s+/g,' ').slice(0,400)})})()`)
  record('board chip opens its menu as an overlay inside the viewport', menu && mrect && mrect.insideViewport === true, mrect && JSON.stringify(mrect.rect))
  record('menu offers the four RDK tabs + add board', mrect && /Add board/.test(mrect.text) && /Flash…/.test(mrect.text) && /Terminal…/.test(mrect.text) && /Board files…/.test(mrect.text) && /Remote desktop…/.test(mrect.text), mrect && mrect.text)
  await shot('04-board-chip-menu-overlay-dark-en.png')
  // open the Add board dialog from the menu
  ev(`(function(){var m=document.querySelector('[data-rdk-menu="board"]'); var b=[...m.querySelectorAll('button')].find(function(x){return /Add board/.test(x.textContent)}); if(b) b.click(); return 'ok'})()`)
  let modal = null
  for (let i = 0; i < 16 && !modal; i++) { await sleep(250); modal = ev(`(function(){var m=document.querySelector('[data-rdk-overlay] .rdk-modal'); if(!m) return null; var r=m.getBoundingClientRect(); return JSON.stringify({role:m.getAttribute('role'), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)], inside: r.left>=0 && r.top>=0 && r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1, text:m.innerText.replace(/\\s+/g,' ').slice(0,100)})})()`) }
  record('Add board opens the device form as a frame-wide dialog (not clipped by the composer)', modal && modal.role === 'dialog' && modal.inside === true && /Add RDK device/.test(modal.text || ''), modal && JSON.stringify(modal.rect))
  await shot('05-add-board-dialog-overlay-dark-en.png')
  // empty-host validation: error, aria-invalid, focus
  ev(`(function(){var m=document.querySelector('.rdk-modal'); var b=[...m.querySelectorAll('button[type=submit]')].find(function(x){return /Add & connect/.test(x.textContent)}); if(b) b.click(); return 'ok'})()`); await sleep(600)
  let val = ev(`(function(){var m=document.querySelector('.rdk-modal'); var inp=m.querySelector('#rdk-form-host'); var err=m.querySelector('.rdk-field-err'); return JSON.stringify({err: err? err.textContent: '', invalid: inp.getAttribute('aria-invalid'), active: document.activeElement===inp, described: !!inp.getAttribute('aria-describedby')})})()`)
  record('empty host blocks submit with a readable error, aria-invalid and focus on the field', val && val.err.length > 0 && /host|IP/i.test(val.err) && val.invalid === 'true' && val.active === true, JSON.stringify(val))
  // password visibility toggle
  let pw = ev(`(function(){var m=document.querySelector('.rdk-modal'); var b=[...m.querySelectorAll('button')].find(function(x){return /password/i.test(x.getAttribute('aria-label')||'')}); if(!b) return JSON.stringify({field:false}); var before=m.querySelector('input[name=rdk-password]').type; b.click(); return JSON.stringify({field:true, label:b.getAttribute('aria-label'), before: before})})()`)
  await sleep(250)
  pw.typeAfter = ev(`(function(){var m=document.querySelector('.rdk-modal'); return m.querySelector('input[name=rdk-password]').type})()`)
  record('device form has an accessible password visibility toggle that switches input type', pw && pw.field === true && pw.before === 'password' && pw.typeAfter === 'text' && /password/i.test(pw.label || ''), JSON.stringify(pw))
  await shot('06-add-board-validation-dark-en.png')
  // Escape closes the dialog
  ab('press', 'Escape'); await sleep(500)
  record('Escape closes the device dialog', ev(`!document.querySelector('[data-rdk-overlay] .rdk-modal')`) === true)

  // 7) open the other three RDK tabs from the right-sidebar add (+) or via the chip menu; check in-sidebar empty states + titles
  const openKindViaMenu = async (label) => {
    dismissHost()
    ev(`(function(){var c=document.querySelector('[data-rdk-chip="board"]'); if(!c) return; var b=c.querySelector('button'); b.click()})()`)
    for (let i = 0; i < 12; i++) { await sleep(200); if (ev(`!!document.querySelector('[data-rdk-menu="board"]')`) === true) break }
    return ev(`(function(){var m=document.querySelector('[data-rdk-menu="board"]'); var b=[...m.querySelectorAll('button')].find(function(x){return x.textContent.indexOf(${JSON.stringify(label)})>=0}); if(b){b.click(); return 'clicked'} return 'missing'})()`)
  }
  for (const [kind, label, needle] of [['terminal', 'Terminal…', 'No board connected yet'], ['files', 'Board files…', 'No board connected yet'], ['desktop', 'Remote desktop…', 'No board connected yet']]) {
    const o = await openKindViaMenu(label); await sleep(1200)
    const s = ev(`(function(){var v=document.querySelector('[data-rdk-view="${kind}"]'); var root=document.querySelector('.rdk-tabroot[data-rdk-tabkind="rdk-${kind}"]'); return JSON.stringify({open: !!v, conv: !!document.querySelector('[data-rdk-chip="board"]'), text: v? v.innerText.replace(/\\s+/g,' ').slice(0,160):''})})()`)
    record(`"${label}" opens the RDK ${kind} tab in the sidebar with an actionable empty state`, o === 'clicked' && s && s.open === true && s.conv === true && s.text.indexOf(needle) >= 0 && /Add a device|Add board/.test(s.text), `clicked=${JSON.stringify(o)} open=${s && s.open} conv=${s && s.conv} text=${(s && s.text || '').slice(0, 160)}`)
    await shot(`07-rdk-${kind}-tab-empty-dark-en.png`)
  }
  record('no console errors after the tour', consoleErrors().length === 0)

  // (light theme is verified in a separate browser session launched with --color-scheme light, see step 12)

  // 9) reload: layout restores, chip still present, right sidebar still shows the RDK tabs
  ab('reload'); await sleep(3000)
  for (let i = 0; i < 25; i++) { await sleep(600); dismissHost(); if (ev(`!!document.querySelector('[data-rdk-chip="board"]')`) === true) break }
  await sleep(1000); dismissHost()
  if (!(ev(`!!document.querySelector('[data-sidebar-right-guide-entry], [data-rdk-view]')`) === true)) { await openRight(); await sleep(1200) }
  const afterReload = ev(`JSON.stringify({chip: !!document.querySelector('[data-rdk-chip="board"]'), views: [...document.querySelectorAll('[data-rdk-view]')].map(function(v){return v.getAttribute('data-rdk-view')}), tabs: [...document.querySelectorAll('[data-dockkit-tab]')].map(function(t){return t.textContent.trim().replace(/\\s+/g,' ').slice(0,24)}), cards: [...document.querySelectorAll('[data-sidebar-right-guide-entry]')].map(function(e){return e.getAttribute('data-sidebar-right-guide-entry')})})`)
  record('after reload the conversation, chip and right-sidebar layout restore', afterReload && afterReload.chip === true && (afterReload.tabs.length > 0 || afterReload.cards.length === 6), JSON.stringify(afterReload))
  record('no console errors after reload', consoleErrors().length === 0)

  // 10) real Simplified Chinese: switch the host locale through the locale service (same call as Settings → Language)
  const sw = ev(`(function(){try{ if(!globalThis.__RDK_DSH_LOCALE__) return JSON.stringify({ok:false,err:'no locale service handle'}); globalThis.__RDK_DSH_LOCALE__.setLocale('zh'); return JSON.stringify({ok:true})}catch(e){return JSON.stringify({ok:false,err:e.message})}})()`)
  await sleep(1500)
  const zh = ev(`JSON.stringify({lang: document.documentElement.lang, chip: document.querySelector('[data-rdk-chip="board"]') ? document.querySelector('[data-rdk-chip="board"]').innerText.trim().slice(0,20) : '', cardText: [...document.querySelectorAll('[data-sidebar-right-guide-entry="rdk-flash"], [data-sidebar-right-guide-entry="rdk-vnc"]')].map(function(e){return e.textContent.trim().slice(0,16)}), cjk: document.querySelector('[data-rdk-chip="board"]') ? (document.querySelector('[data-rdk-overlay]').innerText.match(/[\\u4e00-\\u9fff]/g)||[]).length : 0})`)
  // ensure the right sidebar is showing either cards or a tab
  const zhTabs = ev(`JSON.stringify([...document.querySelectorAll('[data-dockkit-tab]')].map(function(t){return t.textContent.trim().replace(/\\s+/g,' ').slice(0,20)}))`)
  record('Simplified Chinese: host locale switch re-renders the RDK chip + sidebar tab titles in Chinese', zh && /^zh/i.test(zh.lang || '') && (zh.cjk > 0 || (Array.isArray(zhTabs) && zhTabs.some(x => /[\u4e00-\u9fff]/.test(x)))), `lang=${zh && zh.lang} chip="${zh && zh.chip}" cjkInOverlay=${zh && zh.cjk} tabs=${JSON.stringify(zhTabs)} cards=${JSON.stringify(zh && zh.cardText)}`)
  await shot('09-zh-after-locale-switch.png')
  // open the RDK flash tab (if not open) in Chinese for a dedicated screenshot
  if (!(ev(`!!document.querySelector('[data-rdk-view="flash"]')`) === true)) {
    await ev(`(function(){var t=[...document.querySelectorAll('[data-dockkit-tab]')].find(function(x){return /flash|烧录/.test(x.textContent)}); if(t){t.click(); return 'tab'} var b=[...document.querySelectorAll('button')].find(function(x){return (x.getAttribute('aria-label')||'')==='Open right sidebar'}); if(b){b.click(); return 'open'} return 'none'})()`)
    await sleep(1000)
    const hasCard = ev(`!!document.querySelector('[data-sidebar-right-guide-entry="rdk-flash"]')`) === true
    if (hasCard) { await clickCard('rdk-flash'); await sleep(1200) }
  }
  if (ev(`!!document.querySelector('[data-rdk-view="flash"]')`) === true) {
    await shot('10-rdk-flash-zh.png')
    const zhFlash = ev(`document.querySelector('[data-rdk-view="flash"]').innerText.replace(/\\s+/g,' ').slice(0,160)`)
    record('Chinese flash tab renders Chinese copy inside the sidebar', /[\u4e00-\u9fff]/.test(zhFlash || ''), (zhFlash || '').slice(0, 80))
  }

  // 12) light theme: a fresh agent-browser session launched with --color-scheme light opens the same DSH URL;
  //     the host must render light and the RDK palette must re-derive (accent #3762bc, white text on it).
  try {
    CUR_SESSION = LIGHT_SESSION
    spawnSync(AB, ['--color-scheme', 'light', '--session', LIGHT_SESSION, 'open', tokenUrl], { encoding: 'utf8', timeout: 60000 })
    await sleep(3500)
    for (let i = 0; i < 25; i++) { await sleep(700); await dismissHost(); if (ev(`!!document.querySelector('[data-rdk-chip="board"]')`) === true) break }
    await sleep(800); await dismissHost()
    // the host locale preference is shared: the zh switch from step 10 carried over — set this fresh session back to English
    ev(`(function(){try{ if(globalThis.__RDK_DSH_LOCALE__) globalThis.__RDK_DSH_LOCALE__.setLocale('en') }catch(e){} return 'ok'})()`); await sleep(900); await dismissHost(); await sleep(500)
    const ls = ev(`(function(){var page=document.querySelector('[data-rdk-overlay]') || document.querySelector('[data-rdk-chip="board"]'); var cs=getComputedStyle(page); var chip=document.querySelector('[data-rdk-chip="board"]'); var btn=chip ? chip.querySelector('button') : null; var bs=btn?getComputedStyle(btn):null; function lum(c){var m=c.match(/[0-9.]+/g).map(Number); return [0,1,2].map(function(i){var v=m[i]/255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}).reduce(function(a,v,i){return a+v*[0.2126,0.7152,0.0722][i]},0)} function ratio(a,b){var l1=lum(a),l2=lum(b); return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)} return JSON.stringify({dark: document.body.hasAttribute('data-ds-dark-theme'), src: document.documentElement.getAttribute('data-ds-theme-source'), accent: cs.getPropertyValue('--rdk-accent').trim(), btnBg: bs&&bs.backgroundColor, btnFg: bs&&bs.color, ratio: bs? ratio(bs.color, bs.backgroundColor): null})})()`)
    record('light theme (browser launched with --color-scheme light): host renders light and the RDK accent palette re-derives', ls && ls.dark === false && ls.accent === '#3762bc' && Number(ls.ratio) >= 4.5, ls && `src=${ls.src} accent=${ls.accent} chip ${ls.btnFg} on ${ls.btnBg} = ${ls.ratio}:1`)
    // open the board menu for a light-theme screenshot (dismiss any host dialog that appeared meanwhile)
    await dismissHost()
    ev(`(function(){var c=document.querySelector('[data-rdk-chip="board"] button'); if(c) c.click(); return 'ok'})()`); await sleep(900); await dismissHost(); await sleep(300)
    await shot('08-board-menu-light-en.png')
    record('no console errors in the light session', consoleErrors().length === 0)
    try { ab('close') } catch { /* ignore */ }
  } catch (e) { record('light theme check in a fresh light browser session', false, String(e && e.message || e)) }
  CUR_SESSION = SESSION

  // 11) report
  const passed = results.filter(x => x.ok).length
  fs.writeFileSync(path.join(outDir, 'ui-verify-report.json'), scrub(JSON.stringify({ at: new Date().toISOString(), dsh: '0.3.0-rc.3', layout: 'v1.1 in-the-conversation (right sidebar tabs + composer chip + overlays)', isolatedHome: '(temporary, removed)', agentBrowser: AB, results }, null, 2)) + '\n')
  console.log(`UI verify: ${passed}/${results.length} passed; output -> ${outDir}`)
  cleanup()
  process.exit(passed === results.length ? 0 : 3)
} catch (e) {
  console.error('ui-verify fatal:', e && e.message || e)
  console.log(JSON.stringify(results, null, 1))
  cleanup()
  process.exit(2)
}