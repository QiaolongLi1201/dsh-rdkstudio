/* views.js — presentational building blocks (plain functions returning React elements). All visible text goes through RDKI18N.t(). */
const RdkUI = (() => {
  // React is bound when the DSH lazy factory materializes.
  const h = (...args) => React.createElement(...args)
  const t = (k, vars) => RDKI18N.t(k, vars)
  const cls = (...a) => a.filter(Boolean).join(' ')
  const I = RDK_ICONS

  function StateDot({ state }) { return h('span', { className: cls('rdk-dot', state), 'aria-hidden': true }) }
  function Pill({ tone, children, title }) {
    // Never render an empty visual pill (e.g. an image entry without a format): it shows up as a blank rounded block.
    const list = Array.isArray(children) ? children : [children]
    const hasText = list.some(c => c !== null && c !== undefined && c !== false && c !== '' && !(Array.isArray(c) && !c.some(x => x !== null && x !== undefined && x !== '' && x !== false)))
    if (!hasText) return null
    return h('span', { className: cls('rdk-pill', tone), title }, children)
  }
  function Alert({ tone = 'info', children, role }) { return h('div', { className: cls('rdk-alert', tone), role: role || (tone === 'err' ? 'alert' : undefined) }, children) }
  function Button({ variant, size, icon, children, ...rest }) { return h('button', { type: 'button', className: cls('rdk-btn', variant, size), ...rest }, icon ? h(icon, { size: size === 'sm' ? 14 : 16 }) : null, children) }

  function Field({ label, hint, children, error, htmlFor, errorId }) {
    return h('div', { className: 'rdk-field' },
      label ? h('label', htmlFor ? { htmlFor } : null, label) : null,
      children,
      error ? h('span', { className: 'rdk-small rdk-field-err', id: errorId || undefined, role: 'alert' }, error) : null,
      hint ? h('span', { className: 'rdk-small rdk-muted' }, hint) : null)
  }

  /** Password input with a show/hide toggle. aria-label switches between form.showPassword / form.hidePassword. */
  function PasswordInput({ value, onChange, name, id, placeholder, autoComplete, 'aria-label': ariaLabel, 'aria-invalid': ariaInvalid, 'aria-describedby': ariaDescribedBy }) {
    const [show, setShow] = React.useState(false)
    return h('div', { className: 'rdk-pwd' },
      h('input', { className: 'rdk-input', type: show ? 'text' : 'password', name, id, value, onChange, placeholder, autoComplete: autoComplete || 'off', 'aria-label': ariaLabel, 'aria-invalid': ariaInvalid, 'aria-describedby': ariaDescribedBy }),
      h('button', { type: 'button', className: 'rdk-btn sm ghost', 'aria-label': show ? t('form.hidePassword') : t('form.showPassword'), 'aria-pressed': show, onClick: () => setShow(v => !v) }, show ? t('form.hidePassword') : t('form.showPassword')))
  }

  function KV({ items }) {
    return h('div', { className: 'rdk-kv' }, items.filter(x => x && x.value !== undefined && x.value !== null && x.value !== '').map((x, i) => h('div', { key: i }, h('div', { className: 'rdk-k' }, x.label), h('div', { className: cls('rdk-v', x.mono && 'mono') }, x.value))))
  }

  const fmtBytes = (n) => { n = Number(n) || 0; if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GiB'; if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MiB'; if (n >= 1024) return (n / 1024).toFixed(1) + ' KiB'; return n + ' B' }
  const fmtSpeed = (n) => (n ? fmtBytes(n) + '/s' : '—')
  const fmtTime = (s) => { if (s === null || s === undefined) return '—'; s = Math.round(s); if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`; return `${s}s` }

  /** Empty state with an optional action node (e.g. a primary button). */
  function Empty({ icon: Ic, title, hint, action }) { return h('div', { className: 'rdk-card flat', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '28px 18px', textAlign: 'center' } }, Ic ? h(Ic, { size: 26 }) : null, h('strong', null, title), hint ? h('span', { className: 'rdk-muted rdk-small' }, hint) : null, action ? h('div', { className: 'rdk-row', style: { marginTop: 4, gap: 8, justifyContent: 'center' } }, action) : null) }

  function TimeText({ iso }) {
    if (!iso) return null
    let s = iso
    try { const d = new Date(iso); s = isNaN(d) ? iso : d.toLocaleString(RDKI18N.localeTag(), { hour12: false }) } catch { /* ignore */ }
    return h('span', null, s)
  }

  /** Localized error text: stable error code first, err.message as fallback. */
  function errorText(e) { return RDKI18N.errorText(e) }

  /** Host validation: '' when valid; 'empty' for a blank value; 'invalid' for bad characters/shape. */
  function hostIssue(value) {
    const v = String(value === null || value === undefined ? '' : value).trim()
    if (!v) return 'empty'
    if (v.length > 253) return 'invalid'
    if (/[\s;|`$<>]/.test(v)) return 'invalid'
    const isDigitsDots = /^[0-9.]+$/.test(v)
    if (isDigitsDots) {
      const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v)
      if (!m) return 'invalid'
      for (let i = 1; i <= 4; i++) { const n = Number(m[i]); if (n > 255) return 'invalid' }
      return ''
    }
    // Relaxed hostname (single label allowed, e.g. localhost / rdk.local / rdk-x5).
    if (/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(v)) return ''
    return 'invalid'
  }
  /** Port validation: '' when valid, otherwise a non-empty problem string. */
  function portIssue(value) {
    const v = String(value === null || value === undefined ? '' : value).trim()
    if (!/^\d+$/.test(v)) return 'invalid'
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1 || n > 65535) return 'invalid'
    return ''
  }

  return { StateDot, Pill, Alert, Button, Field, PasswordInput, KV, fmtBytes, fmtSpeed, fmtTime, Empty, TimeText, cls, errorText, hostIssue, portIssue }
})()
