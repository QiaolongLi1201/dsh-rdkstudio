// i18n completeness (P1-06): zh/en key parity, non-empty values, no inline isZh ternaries,
// localized error codes, locale helpers and the tool list in locale metadata.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const root = new URL('../', import.meta.url)
const i18nSrc = fs.readFileSync(new URL('src/client/i18n.js', root), 'utf8')

function loadI18n() {
  const ctx = {}
  vm.createContext(ctx)
  vm.runInContext(i18nSrc + '\nthis.__i18n = RdkI18n;', ctx, { filename: 'i18n.js' })
  return ctx.__i18n
}

test('zh and en dictionaries have identical key sets and no empty values', () => {
  const I = loadI18n()
  const zhKeys = Object.keys(I.zh), enKeys = Object.keys(I.en)
  assert.deepEqual(zhKeys.slice().sort(), enKeys.slice().sort(), 'zh/en key sets must be identical')
  assert.ok(zhKeys.length > 200, 'dictionary should stay substantial')
  for (const k of zhKeys) {
    assert.equal(typeof I.zh[k], 'string', `zh.${k} is a string`)
    assert.equal(typeof I.en[k], 'string', `en.${k} is a string`)
    assert.ok(I.zh[k].trim().length > 0, `zh.${k} must not be empty`)
    assert.ok(I.en[k].trim().length > 0, `en.${k} must not be empty`)
  }
  // English copy must not leak Chinese characters (error codes are localized to natural English).
  const cjk = /[\u3400-\u9fff]/
  const leaks = Object.entries(I.en).filter(([, v]) => cjk.test(v)).map(([k]) => k)
  assert.deepEqual(leaks, [], 'en dictionary must not contain CJK text')
})

test('no inline isZh() ternaries remain in client sources (i18n.js excepted)', () => {
  const dir = new URL('src/client/', root)
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'i18n.js')
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8')
    assert.equal(/isZh\(\)\s*\?/.test(src), false, `${f} still has an inline isZh() ? ternary`)
    assert.equal(/\bisZh\(\)/.test(src), false, `${f} should use RDKI18N.t()/localeTag() instead of isZh()`)
  }
})

test('every dictionary key is referenced somewhere in the client (dynamic prefixes whitelisted)', () => {
  const I = loadI18n()
  const dir = new URL('src/client/', root)
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'i18n.js')
  const haystack = files.map(f => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n')
  // errorText.* is looked up dynamically through codeKey(); quick.* titles are built as 'quick.' + k in OverviewTab.
  const whitelistPrefixes = ['errorText.', 'quick.']
  const unused = Object.keys(I.zh).filter(k => !haystack.includes(`'${k}'`) && !whitelistPrefixes.some(p => k.startsWith(p)))
  assert.deepEqual(unused, [], 'unused i18n keys should be removed or used: ' + unused.join(', '))
})

test('errorText maps every required error code to a localized message and falls back to err.message', () => {
  const I = loadI18n()
  const required = [
    'ssh/auth-failed', 'ssh/timeout', 'ssh/refused', 'ssh/dns', 'ssh/connect-failed', 'ssh/closed', 'ssh/exec-failed',
    'rdk/invalid-host', 'rdk/invalid-port', 'rdk/device-not-found', 'rdk/credentials-missing', 'rdk/shell-not-found',
    'flash/s-series-guard', 'flash/board-mismatch', 'flash/target-not-found', 'flash/internal-disk', 'flash/needs-admin', 'flash/verify-failed',
    'rdk/vnc-error',
    // codes added by the host error-code pass
    'flash/unsupported-format', 'flash/job-not-found', 'flash/eject-failed', 'flash/start-failed', 'rdk/invalid-dir', 'rdk/unknown-action', 'rdk/invalid-command', 'rdk/invalid-argument',
    'files/absolute-path-required', 'vnc/no-service', 'vnc/auth-failed', 'vnc/unsupported',
  ]
  I._locale = () => 'zh-CN'
  for (const code of required) {
    const key = 'errorText.' + code.replace(/[^a-zA-Z0-9]/g, '_')
    assert.equal(typeof I.zh[key], 'string', `zh ${key} missing for ${code}`)
    assert.equal(typeof I.en[key], 'string', `en ${key} missing for ${code}`)
    const zh = I.errorText({ code, message: 'fallback-message' })
    assert.notEqual(zh, 'fallback-message', `code ${code} must win over err.message`)
    assert.notEqual(zh, key)
    assert.ok(zh.trim().length > 0)
  }
  I._locale = () => 'en-US'
  const enAuth = I.errorText({ code: 'ssh/auth-failed', message: 'Authentication failed' })
  assert.match(enAuth, /authentication|password/i)
  assert.equal(/[\u3400-\u9fff]/.test(enAuth), false)
  // Unknown code / no code → err.message, String(err), or ''.
  assert.equal(I.errorText({ code: 'nope/unknown', message: 'raw server message' }), 'raw server message')
  assert.equal(I.errorText(new Error('plain error')), 'plain error')
  assert.equal(I.errorText('ssh/timeout'), I.en['errorText.ssh_timeout'])
  assert.equal(I.errorText(null), '')
  assert.equal(I.codeKey('ssh/auth-failed'), 'errorText.ssh_auth_failed')
  I._locale = () => 'zh-CN'
  // both documented key spellings resolve (non-alphanumerics → "_" and the slash-only alias form)
  assert.ok('errorText.ssh_auth_failed' in I.zh && 'errorText.ssh_auth-failed' in I.zh)
  assert.equal(I.errorText('ssh/auth-failed'), I.zh['errorText.ssh_auth_failed'])
  assert.equal(I.errorText('shell/not-found'), I.zh['errorText.shell_not_found'])
})

test('setLocale bumps a revision, localeTag switches zh-CN/en-US, t() interpolates variables', () => {
  const I = loadI18n()
  I._locale = () => 'zh-CN'
  assert.equal(I.localeTag(), 'zh-CN')
  assert.equal(typeof I.setLocale, 'function')
  const r0 = I._rev || 0
  assert.equal(I.setLocale(), r0 + 1)
  assert.equal(I.setLocale(), r0 + 2)
  assert.match(I.t('ws.reconnecting', { n: 3 }), /第 3 次/)
  I._locale = () => 'en-US'
  assert.equal(I.localeTag(), 'en-US')
  assert.match(I.t('ws.reconnecting', { n: 3 }), /attempt 3/)
  assert.match(I.t('flash.verified', { mb: '4.0' }), /4\.0 MB/)
  assert.equal(I.t('__missing.key__'), '__missing.key__')
})

test('locale metadata tool lists mention rdk_prompt_for_session in zh and en', () => {
  for (const name of ['zh.json', 'en.json']) {
    const raw = fs.readFileSync(new URL('locale/' + name, root), 'utf8')
    const meta = JSON.parse(raw).meta || {}
    const desc = [meta.description, meta.name, meta.title].filter(Boolean).join('\n')
    assert.ok(desc.includes('rdk_prompt_for_session'), `${name} meta.description should list rdk_prompt_for_session`)
  }
})
