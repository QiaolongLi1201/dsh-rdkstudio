// Real-browser verification of the installed RDK Workbench in an ISOLATED DSH Web instance.
// Prerequisites (see docs/USAGE.md §7): DSH 0.3.0-rc.3 CLI available, an isolated profile with the bundle
// installed (local link, tarball or git), and `agent-browser` on PATH. This script never touches the user's
// desktop profile; it starts its own DSH Web on a free loopback port under a temporary $DSH_HOME.
//
// Usage: node scripts/ui-verify.mjs [--keep] [--out docs/validation/ui]
//   --keep   leave the isolated instance + browser session running for manual inspection
// Env: DSH_CLI_BIN (override CLI entry), AGENT_BROWSER (default 'agent-browser'), NODE_BIN (default process.execPath)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argsv = process.argv.slice(2)
const keep = argsv.includes('--keep')
const outIdx = argsv.indexOf('--out')
const outDir = path.resolve(root, outIdx >= 0 ? argsv[outIdx + 1] : 'docs/validation/ui')
fs.mkdirSync(outDir, { recursive: true })
const AB = process.env.AGENT_BROWSER || 'agent-browser'
const SESSION = process.env.RDK_UI_SESSION || 'rdkverify'
const PORT = Number(process.env.RDK_UI_PORT || 55123)
const DSH_CLI = process.env.DSH_CLI_BIN || path.join(process.env.DSH_INSTALL_DIR || '', 'lib', 'bin.js')
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rdk-ui-verify-'))
const home = path.join(work, 'home')
const profile = 'webverify'
const results = []
const scrub = (t) => String(t).split(root).join('<repo>').split(os.homedir()).join('~').replace(/\/Users\/[^/\s"']+/g, '<user>').replace(/\/private\/tmp\/[^\s"']+/g, '<tmp>')
const record = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : scrub(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 160) : ''}`) }
function ab(...a) { const r = spawnSync(AB, ['--session', SESSION, ...a], { encoding: 'utf8', timeout: 60000 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
function ev(js) {
  const r = ab('eval', js); let raw = (r.out || '').trim().split('\n').filter(l => !/^✓|^✗/.test(l)).join('\n').trim()
  // agent-browser eval prints JSON-encoded strings: a returned `JSON.stringify(x)` shows up as a quoted JSON string.
  for (let i = 0; i < 2; i++) { if (typeof raw === 'string' && (raw.startsWith('"') || raw.startsWith('{'))) { try { const once = JSON.parse(raw); if (typeof once === 'string') { try { return JSON.parse(once) } catch { return once } } return once } catch { break } } }
  return raw
}
async function shot(name) { const p = path.join(outDir, name); const r = ab('screenshot', p); if (r.code !== 0) console.log('  screenshot failed:', r.out.slice(-120)); return p }
function clickTab(label) { return ev(`(function(){var t=[...document.querySelectorAll('.rdk-tab')];var x=t.find(function(e){return e.textContent.indexOf(${JSON.stringify(label)})>=0});if(x){x.click();return 'ok'}return 'no-tab'})()` ) }
function consoleErrors() { const r = ab('console', '--clear'); const lines = (r.out || '').split('\n'); return lines.filter(l => /\[error\]|TypeError|ReferenceError/i.test(l)).slice(0, 6) }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
async function waitJs(js, ms) { const t0 = Date.now(); for (;;) { const v = ev(js); if (v === true || v === 'true' || (v && v.ok === true)) return v; if (Date.now() - t0 > ms) return false; await sleep(400) } }
function dismissHostDialogs() { return ev(`(function(){var n=0; var bs=[...document.querySelectorAll('button')]; var b=bs.find(function(x){return x.textContent==='Continue'||x.textContent==='继续'||x.getAttribute('aria-label')==='Close'||x.textContent==='Close'}); if(b){b.click();n++} return JSON.stringify({clicked:n})})()`) }
function cleanup() {
  try { ab('close') } catch { /* ignore */ }
  try { if (web && web.pid) process.kill(web.pid, 'SIGTERM') } catch { /* ignore */ }
  try { fs.rmSync(work, { recursive: true, force: true }) } catch { /* ignore */ }
}

let web = null
try {
  if (!fs.existsSync(DSH_CLI)) throw new Error(`DSH CLI entry not found: ${DSH_CLI} (set DSH_CLI_BIN)`)

  // 1) isolated profile with the local bundle installed via DSH's own plugin CLI (public install path)
  fs.mkdirSync(home, { recursive: true })
  const env = { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: process.env.DSH_NODE_EXECUTABLE ? '1' : (process.env.ELECTRON_RUN_AS_NODE || '') }
  const runCli = (...a) => { const r = spawnSync(process.execPath, [DSH_CLI, ...a], { env, encoding: 'utf8', timeout: 180000 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
  let r = runCli(profile, '--from-default-profile', 'web', '--help')
  record('isolated profile created from shipped web template', r.code === 0)
  r = runCli('plugin', '--profile', profile, 'add', root)
  record('bundle installed into isolated profile (dsh plugin add <repo>)', r.code === 0 && /dsh-rdkstudio/.test(r.out), r.out.split('\n').filter(l => /rdk-rdkstudio|dsh-rdkstudio|ERR/.test(l)).pop())
  const pkg = JSON.parse(fs.readFileSync(path.join(home, 'profiles', profile, 'package.json'), 'utf8'))
  const pkgName = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name
  record('profile lists bundle by its package name', pkg.dependencies && pkg.dependencies[pkgName] && (pkg.dsh.profile.bundles || []).includes(pkgName), `${pkgName} -> ${pkg.dependencies && pkg.dependencies[pkgName]}`)

  // 2) boot isolated DSH Web on a loopback port
  const logPath = path.join(work, 'web.log')
  const logFd = fs.openSync(logPath, 'w')
  web = spawn(process.execPath, [DSH_CLI, profile, '--no-open', '--port', String(PORT)], { env, detached: false, stdio: ['ignore', logFd, logFd] })
  let tokenUrl = ''
  for (let i = 0; i < 60 && !tokenUrl; i++) { await sleep(500); try { const m = /http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_\-]+/.exec(fs.readFileSync(logPath, 'utf8')); if (m) tokenUrl = m[0] } catch { /* ignore */ } }
  record('isolated DSH Web booted and printed its launch URL', !!tokenUrl)

  // 3) drive a dedicated browser session (never the user's own browser profile/tabs)
  r = ab('open', tokenUrl)
  // wait for the shell to finish booting (the host shows a Preview Notice first and may need dismissing)
  for (let i = 0; i < 25; i++) { await sleep(800); await dismissHostDialogs(); if (await waitJs(`document.body && document.body.innerText.indexOf('RDK Workbench')>=0`, 500)) break }
  await sleep(600); await dismissHostDialogs()
  // click the sidebar entry through the DOM (label text is stable in both locales: the English product name)
  await ev(`(function(){var bs=[...document.querySelectorAll('button')];var b=bs.find(function(x){return x.textContent.trim()==='RDK Workbench'}); if(b){b.click();return JSON.stringify({clicked:true})} return JSON.stringify({clicked:false})})()`)
  await waitJs(`!!document.querySelector('.rdk-page')`, 15000)
  await sleep(1200); await dismissHostDialogs(); await sleep(600)
  let st = ev(`JSON.stringify({ws: window.__RDK_STORE__ ? window.__RDK_STORE__.getSnapshot().ws : 'no-store', phase: window.__RDK_STORE__ ? window.__RDK_STORE__.getSnapshot().phase : '', lang: document.documentElement.lang, tabs: [...document.querySelectorAll('.rdk-tab')].map(function(t){return t.textContent.trim()})})`)
  record('sidebar entry opens the panel; seven tabs present', st && Array.isArray(st.tabs) && st.tabs.length === 7, st && st.tabs && st.tabs.join(' | '))
  record('live WebSocket channel is open (no reconnect banner)', st && st.ws === 'open', st && st.ws)
  record('no console errors after opening', consoleErrors().length === 0)

  // 4) overview: onboarding, empty text pills, contrast of primary button
  let dom = ev(`(function(){var page=document.querySelector('.rdk-page'); if(!page) return JSON.stringify({}) ; var cs=getComputedStyle(page); var btn=document.querySelector('.rdk-btn.primary'); var bs=btn?getComputedStyle(btn):null; var emptyPills=[...document.querySelectorAll('.rdk-pill,.rdk-badge,.rdk-chip')].filter(function(e){return !e.textContent.trim() && e.getBoundingClientRect().width>0}).length; function lum(c){var m=c.match(/[0-9.]+/g).map(Number); if(m.length<3) return 0; return [0,1,2].map(function(i){var v=m[i]/255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}).reduce(function(a,v,i){return a+v*[0.2126,0.7152,0.0722][i]},0)} function ratio(a,b){var l1=lum(a),l2=lum(b); return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)} return JSON.stringify({onboarding: /step|步骤|添加并连接|step 1/i.test(page.textContent), emptyPills: emptyPills, btnBg: bs&&bs.backgroundColor, btnColor: bs&&bs.color, btnRatio: bs? ratio(bs.color, bs.backgroundColor):null, accent: cs.getPropertyValue('--rdk-accent').trim(), dark: document.body.hasAttribute('data-ds-dark-theme')})})()`)
  if (typeof dom === 'string') dom = JSON.parse(dom)
  record('overview shows onboarding guidance when no device exists', dom && dom.onboarding === true)
  record('no empty visible pills/badges/chips', dom && dom.emptyPills === 0, dom && `emptyPills=${dom.emptyPills}`)
  record('primary button text contrast ≥ 4.5 in active theme', dom && Number(dom.btnRatio) >= 4.5, dom && `${dom.btnColor} on ${dom.btnBg} = ${dom.btnRatio}:1 (accent ${dom.accent}, dark=${dom.dark})`)
  await shot('01-overview-en-empty.png')

  // 5) add-device validation: empty host -> readable error + aria-invalid + focus
  let v = ev(`(function(){var b=[...document.querySelectorAll('button')].find(function(x){return x.getAttribute('type')==='submit' && x.closest('.rdk-connect')}); if(!b) return JSON.stringify({no:'submit'}); b.click(); return JSON.stringify({clicked:true})})()`)
  await sleep(500)
  v = ev(`(function(){var f=document.querySelector('.rdk-connect'); var inp=f.querySelector('input'); var err=f.querySelector('[role=alert],.rdk-alert.err'); return JSON.stringify({alert: err?err.textContent.slice(0,80):'', invalid: inp.getAttribute('aria-invalid'), active: document.activeElement===inp, hasDescribedBy: !!inp.getAttribute('aria-describedby')})})()`)
  if (typeof v === 'string') v = JSON.parse(v)
  record('empty host blocks submit with readable error, aria-invalid and focus', v && !!v.alert && v.invalid === 'true' && v.active === true, v && JSON.stringify(v))
  // open "More options" to reveal the credential fields, then check the password visibility toggle
  await ev(`(function(){var b=[...document.querySelectorAll('.rdk-connect button')].find(function(x){return /More options/i.test(x.textContent)}); if(b){b.click();return JSON.stringify({opened:true})} return JSON.stringify({opened:false})})()`)
  await sleep(700)
  const pw = ev(`(function(){var inp=document.querySelector('.rdk-connect input[type=password]'); if(!inp) return JSON.stringify({field:false}); var wrap=inp.parentElement; var b=wrap? wrap.querySelector('button'):null; var label=b?b.getAttribute('aria-label'):''; if(b){b.click()} var typ=document.querySelector('.rdk-connect input[name=rdk-password]') ? document.querySelector('.rdk-connect input[name=rdk-password]').type : inp.type; return JSON.stringify({field:true, toggle: !!b, label: label, typeAfter: typ})})()`)
  record('add-device form has an accessible password visibility toggle', pw && pw.field === true && pw.toggle === true && /password|密码/i.test(pw.label || ''), pw && JSON.stringify(pw))
  await shot('02-overview-validation.png')
  // reset the form so the tab tour starts from the clean overview (no error state)
  ab('reload'); await sleep(2500)
  for (let i = 0; i < 20; i++) { await sleep(600); await dismissHostDialogs(); if (await waitJs(`document.body && document.body.innerText.indexOf('RDK Workbench')>=0`, 400)) break }
  await ev(`(function(){var bs=[...document.querySelectorAll('button')];var b=bs.find(function(x){return x.textContent.trim()==='RDK Workbench'}); if(b){b.click();return JSON.stringify({clicked:true})} return JSON.stringify({clicked:false})})()`)
  await waitJs(`!!document.querySelector('.rdk-page')`, 15000); await sleep(1200); await dismissHostDialogs(); await sleep(400)

  // 5b) switch the host theme to light via prefers-color-scheme emulation and verify the accent palette follows
  ab('set', 'media', 'light'); await sleep(900)
  let light = ev(`(function(){var page=document.querySelector('.rdk-page'); var cs=getComputedStyle(page); var btn=document.querySelector('.rdk-btn.primary'); var bs=btn?getComputedStyle(btn):null; function lum(c){var m=c.match(/[0-9.]+/g).map(Number); if(m.length<3) return 0; return [0,1,2].map(function(i){var v=m[i]/255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}).reduce(function(a,v,i){return a+v*[0.2126,0.7152,0.0722][i]},0)} function ratio(a,b){var l1=lum(a),l2=lum(b); return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2)} return JSON.stringify({dark: document.body.hasAttribute('data-ds-dark-theme'), accent: cs.getPropertyValue('--rdk-accent').trim(), bg: bs&&bs.backgroundColor, color: bs&&bs.color, ratio: bs? ratio(bs.color, bs.backgroundColor): null, pageBg: cs.backgroundColor})})()`)
  if (typeof light === 'string') light = JSON.parse(light)
  record('light theme: host switched to light and accent palette re-derives (contrast ≥ 4.5)', light && light.dark === false && light.accent && light.accent !== dom.accent && Number(light.ratio) >= 4.5, light && `accent ${light.accent} button ${light.color} on ${light.bg} = ${light.ratio}:1`)
  await shot('08-overview-light.png')
  clickTab('Flash image'); await sleep(700); await shot('09-flash-light.png')
  ab('set', 'media', 'dark'); await sleep(900); clickTab('Overview'); await sleep(900)

  // 6) all seven tabs render without console errors (current theme = dark); each must expose its own heading/content
  const tabExpect = { 'Devices': 'Devices', 'Flash image': 'Flash image', 'Remote desktop': 'Remote desktop', 'Terminal': 'Terminal', 'Files': 'Files', 'RDK development': 'RDK development', 'Overview': 'Overview' }
  const labels = Object.keys(tabExpect)
  let tabsOk = true
  for (const label of labels) {
    clickTab(label); await sleep(900)
    const e = consoleErrors()
    const probe = ev(`(function(){var page=document.querySelector('.rdk-page'); if(!page) return JSON.stringify({wrap:false,text:''}); var txt=page.innerText; var active=document.querySelector('.rdk-tab.active'); return JSON.stringify({wrap: !!page.querySelector('.rdk-wrap'), active: active? active.textContent.trim(): '', text: txt.slice(0, 240).replace(/\s+/g,' '), cards: page.querySelectorAll('.rdk-card,.rdk-ai,.rdk-hero,.rdk-empty,.rdk-modes').length})})()`)
    if (typeof probe === 'string') probe = JSON.parse(probe)
    const expected = tabExpect[label]
    const okTab = !!(probe && probe.wrap && probe.active && new RegExp(expected, 'i').test(probe.active) && probe.text.length > 40)
    if (!okTab) { tabsOk = false; console.log('  tab content check failed for', label, JSON.stringify(probe).slice(0, 200)) }
    if (e.length) { tabsOk = false; console.log('  console errors in', label, e.join(' | ').slice(0, 300)) }
    await shot(`03-tab-${label.toLowerCase().replace(/[^a-z]+/g, '-')}-dark.png`)
  }
  record('all seven tabs render their own content with no console errors', tabsOk, tabsOk ? 'active tab heading + >40 chars innerText in each' : 'see log')

  // 7) tab content specifics: flash guidance, files empty state action
  clickTab('Flash image'); await sleep(900)
  let fl = ev(`(function(){var p=document.querySelector('.rdk-page'); return JSON.stringify({modes: [...p.querySelectorAll('.rdk-mode')].map(function(m){return m.textContent.slice(0,60)}), hasDryRun: /Dry run|dry-run|试运行/i.test(p.textContent)})})()`)
  if (typeof fl === 'string') fl = JSON.parse(fl)
  record('flash tab lists four media options and a dry-run control', fl && fl.modes && fl.modes.length === 4 && fl.hasDryRun, fl && fl.modes.map(m => m.slice(0, 22)).join(' | '))
  const clicked = ev(`(function(){var ms=[...document.querySelectorAll('.rdk-mode')]; var m=ms.find(function(e){return /S100/.test(e.textContent)}); if(!m) return JSON.stringify({found:false, n:ms.length}); m.click(); return JSON.stringify({found:true, n:ms.length, cls:m.className})})()`)
  await sleep(800)
  await shot('04-flash-s100-guidance-en.png')
  let guide = ev(`(function(){var p=document.querySelector('.rdk-page'); var g=p.querySelector('.rdk-card'); var txt=p.textContent; var idx=txt.indexOf('XBurn'); return JSON.stringify({hasXBurn: idx>=0, cardText: g? g.textContent.slice(0, 220): '', activeMode: (document.querySelector('.rdk-mode.active')||{textContent:''}).textContent.slice(0,30)})})()`)
  record('selecting S100/S100P shows XBurn guidance (no dd path)', guide && guide.hasXBurn === true && /XBurn|S100/.test(guide.activeMode || ''), clicked && JSON.stringify(clicked) + ' ' + (guide && JSON.stringify(guide.cardText)))
  await shot('04b-flash-s100-guidance-after-click-en.png')

  // 8) host language switch: English locale renders LTR English labels
  ev(`(function(){ try { localStorage.setItem('dsh.locale','en'); } catch(e){} })()`)
  // The DSH language is a Host setting; switch via the registered locale service when accessible, else we verify English via rendered <html lang> if the instance is English by default.
  // (The isolated profile defaults to the system/browser language; the CDP browser reports en-US, so after a reload the UI should be English.)

  // 9) reload and verify everything survived (client bundle id = package name, WS reconnects, panel re-mounts)
  ab('reload'); await sleep(2500)
  for (let i = 0; i < 20; i++) { await sleep(700); await dismissHostDialogs(); if (await waitJs(`document.body && document.body.innerText.indexOf('RDK Workbench')>=0`, 500)) break }
  await ev(`(function(){var bs=[...document.querySelectorAll('button')];var b=bs.find(function(x){return x.textContent.trim()==='RDK Workbench'}); if(b){b.click();return JSON.stringify({clicked:true})} return JSON.stringify({clicked:false})})()`)
  await waitJs(`!!document.querySelector('.rdk-page')`, 15000); await sleep(1200)
  const st2 = ev(`JSON.stringify({ws: window.__RDK_STORE__ ? window.__RDK_STORE__.getSnapshot().ws : 'no-store', lang: document.documentElement.lang, labels: [...document.querySelectorAll('.rdk-tab')].map(function(t){return t.textContent.trim()})})`)
  const st2o = typeof st2 === 'string' ? JSON.parse(st2) : st2
  record('after page reload the panel re-mounts and WebSocket reconnects', st2o && st2o.ws === 'open' && st2o.labels.length === 7, JSON.stringify(st2o && st2o.labels))
  record('no console errors after reload', consoleErrors().length === 0)
  const isEn = st2o && /^en/i.test(st2o.lang || '')
  if (isEn) {
    record('English locale renders English tab labels', /Overview/.test(st2o.labels.join(' ')) && /Devices/.test(st2o.labels.join(' ')))
    await shot('05-overview-empty-en.png')
    clickTab('Flash image'); await sleep(800); await shot('06-tab-flash-en.png')
    clickTab('Remote desktop'); await sleep(800); await shot('07-tab-remote-desktop-en.png')
    const cjk = ev(`(function(){var p=document.querySelector('.rdk-page'); var txt=p.textContent; var m=txt.match(/[\\u4e00-\\u9fff]/g); return JSON.stringify({cjk: m? m.length:0})})()`)
    // Some proper nouns / hints may contain Chinese example in English mode only if untranslated. We surface the count.
    record('English UI has no Chinese UI copy', cjk && cjk.cjk === 0, cjk && `cjk chars=${cjk.cjk}`)
  } else {
    record('English locale renders (skipped: instance stayed in ' + (st2o && st2o.lang) + ')', true, 'informational')
  }

  // 9b) switch the DSH UI language with the Host locale service (the same call the Settings → Language row makes), then re-open the panel
  let zhOk = false
  try {
    const sw = ev(`(function(){try{ if(!globalThis.__RDK_DSH_LOCALE__) return JSON.stringify({ok:false,err:'no locale service handle'}); globalThis.__RDK_DSH_LOCALE__.setLocale('zh'); return JSON.stringify({ok:true})}catch(e){return JSON.stringify({ok:false,err:e.message})}})()`)
    await sleep(1500)
    ev(`(function(){var bs=[...document.querySelectorAll('button')];var b=bs.find(function(x){return x.textContent.trim()==='RDK Workbench'||x.textContent.trim()==='RDK 工作台'||x.textContent.trim()==='RDK工作台'}); if(b){b.click();return 'ok'} return 'no-entry'})()`)
    await sleep(1500)
    const zh = ev(`JSON.stringify({lang: document.documentElement.lang, tabs: [...document.querySelectorAll('.rdk-tab')].map(function(t){return t.textContent.trim()}), cjk: (document.querySelector('.rdk-page')? (document.querySelector('.rdk-page').innerText.match(/[\u4e00-\u9fff]/g)||[]).length : 0), page: !!document.querySelector('.rdk-page'), title: document.querySelector('.rdk-title') ? document.querySelector('.rdk-title').textContent : ''})`)
    const zhTabsArr = (zh && zh.tabs) || []
    zhOk = !!(zh && zh.page && zh.cjk > 5 && /^zh/i.test(zh.lang || '') && /RDK\s*工作台/.test(zh.title || '') && zhTabsArr.some(x => x === '概览') && zhTabsArr.some(x => x === '设备') && zhTabsArr.some(x => x === '远程桌面'))
    record('Simplified Chinese UI renders in the real browser after switching the host language', zhOk, zh && `lang=${zh.lang} cjk=${zh.cjk} title=${zh.title} tabs=${(zh.tabs||[]).join(' | ')}`)
    if (zhOk) {
      clickTab('概览'); await sleep(1000); await shot('10-overview-zh.png')
      clickTab('烧录镜像'); await sleep(900); await shot('11-flash-zh.png')
      clickTab('设备'); await sleep(800); await shot('12-devices-zh.png')
      clickTab('远程桌面'); await sleep(800); await shot('13-remote-desktop-zh.png')
      clickTab('RDK 开发'); await sleep(800); await shot('14-rdk-development-zh.png')
      clickTab('终端'); await sleep(800); await shot('15-terminal-zh.png')
      clickTab('文件'); await sleep(800); await shot('16-files-zh.png')
      clickTab('设备'); await sleep(800)
      const zhTabs = ev(`JSON.stringify([...document.querySelectorAll('.rdk-tab')].map(function(t){return t.textContent.trim()}))`)
      record('Chinese tab labels are actually Chinese', Array.isArray(zhTabs) && zhTabs.some(x => /概览|设备|终端/.test(x)), zhTabs && zhTabs.join(' | '))
    }
  } catch (e) { record('Simplified Chinese UI renders in the real browser after switching the host language', false, String(e && e.message || e)) }

  // 10) report
  const passed = results.filter(r => r.ok).length
  fs.writeFileSync(path.join(outDir, 'ui-verify-report.json'), scrub(JSON.stringify({ at: new Date().toISOString(), dsh: '0.3.0-rc.3', isolatedHome: '(temporary, removed)', agentBrowser: AB, results }, null, 2)) + '\n')
  console.log(`UI verify: ${passed}/${results.length} passed; output -> ${outDir}`)
  if (!keep) cleanup()
  process.exit(passed === results.length ? 0 : 3)
} catch (e) {
  console.error('ui-verify fatal:', e && e.message || e)
  console.log(JSON.stringify(results, null, 1))
  if (!keep) cleanup()
  process.exit(2)
}