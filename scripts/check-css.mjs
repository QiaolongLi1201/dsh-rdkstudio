// Static audit: every colour-bearing declaration in the client bundle must use a host theme token (or color-mix/transparent/inherit).
import fs from 'node:fs'
const src = fs.readFileSync('src/client/styles.js', 'utf8')
const decls = [...src.matchAll(/([a-z-]+)\s*:\s*([^;}{]+);/g)].map(m => [m[1], m[2].trim()])
const colorish = decls.filter(([k, v]) => /^color|background|border|box-shadow|fill|stroke|outline|text-shadow/.test(k) && !v.includes('var(--dsw') && !v.includes('var(--ds-') && !v.includes('var(--rdk-') && !/^(none|transparent|inherit|0|currentColor)$/.test(v))
const filtered = colorish.filter(([k, v]) => !(k === 'border' && v === 'none') && !(k === 'border-top' && v === 'none') && !(k === 'border-bottom' && v === 'none'))
console.log('declarations', decls.length, 'non-token colour-like:', filtered.length)
for (const f of filtered) console.log('  ', f[0] + ': ' + f[1])
// token names used vs Theme.listTokens
const allowed = new Set(['--dsw-alias-bg-base','--dsw-alias-bg-layer-1','--dsw-alias-bg-layer-2','--dsw-alias-bg-layer-3','--dsw-alias-bg-overlay','--dsw-alias-border-l1','--dsw-alias-border-l2','--dsw-alias-border-l3','--dsw-alias-brand-primary','--dsw-alias-label-primary','--dsw-alias-label-secondary','--dsw-alias-label-tertiary','--dsw-alias-label-primary-foreground','--dsw-alias-label-on-color','--dsw-alias-state-error-primary','--dsw-alias-state-idle-primary','--dsw-alias-state-success-primary','--dsw-alias-state-warn-primary','--dsw-alias-state-business-primary','--dsw-alias-bg-mask-1','--dsw-alias-interactive-bg-hover','--dsw-specific-sidebar-fill'])
const used = new Set([...src.matchAll(/var\((--[a-z0-9-]+)/g)].map(m => m[1]))
const ext = [...used].filter(u => !allowed.has(u) && !u.startsWith('--ds-') && !u.startsWith('--dsh-') && !u.startsWith('--rdk-') && !u.startsWith('--plugin-'))
console.log('tokens used:', used.size, 'non-theme/unknown:', ext.join(', ') || '(none)')
