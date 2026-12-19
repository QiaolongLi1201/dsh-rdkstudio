/* RDK Workbench styles. Host theme tokens drive surfaces/text; the --rdk-* derived variables
 * (declared on .rdk-page below) provide contrast-safe brand/status colours for both DSH themes.
 * Dark theme markers (verified in DSH 0.3): body[data-ds-dark-theme], html[data-ds-theme-source]. */
const RDK_CSS = `
.rdk-page { height: 100%; width: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box;
  padding: calc(var(--dsh-frame-top-clearance, 0px) + 22px) clamp(18px, 3.6vw, 44px) 56px;
  color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5;
  --rdk-accent: #3762bc; --rdk-accent-strong: #2a52a3; --rdk-on-accent: #ffffff;
  --rdk-accent-soft: color-mix(in srgb, #3762bc 10%, transparent);
  --rdk-accent-border: color-mix(in srgb, #3762bc 36%, transparent);
  --rdk-success: #15803d; --rdk-warn: #b45309; --rdk-danger: #dc2626; --rdk-on-danger: #ffffff;
  --rdk-shadow: 0 1px 2px rgba(15,23,42,.08); }
body[data-ds-dark-theme] .rdk-page {
  --rdk-accent: #7aaaff; --rdk-accent-strong: #a9c8ff; --rdk-on-accent: #0f1115;
  --rdk-accent-soft: color-mix(in srgb, #7aaaff 14%, transparent);
  --rdk-accent-border: color-mix(in srgb, #7aaaff 42%, transparent);
  --rdk-success: #4ade80; --rdk-warn: #fbbf24; --rdk-danger: #f87171; --rdk-on-danger: #1a0b0b;
  --rdk-shadow: 0 1px 2px rgba(0,0,0,.4); }
@media (prefers-color-scheme: dark) {
  html[data-ds-theme-source="system"] .rdk-page, html:not([data-ds-theme-source]) .rdk-page {
    --rdk-accent: #7aaaff; --rdk-accent-strong: #a9c8ff; --rdk-on-accent: #0f1115;
    --rdk-accent-soft: color-mix(in srgb, #7aaaff 14%, transparent);
    --rdk-accent-border: color-mix(in srgb, #7aaaff 42%, transparent);
    --rdk-success: #4ade80; --rdk-warn: #fbbf24; --rdk-danger: #f87171; --rdk-on-danger: #1a0b0b;
    --rdk-shadow: 0 1px 2px rgba(0,0,0,.4); }
}
.rdk-page *, .rdk-page *::before, .rdk-page *::after { box-sizing: border-box; }
.rdk-wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.rdk-row { display: flex; align-items: center; gap: 10px; }
.rdk-row.wrap { flex-wrap: wrap; }
.rdk-grow { flex: 1 1 auto; min-width: 0; }
.rdk-muted { color: var(--dsw-alias-label-secondary); }
.rdk-small { font-size: 12px; }
.rdk-mono { font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 12px; }
.rdk-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.rdk-title { font-size: 24px; font-weight: 650; letter-spacing: -0.01em; margin: 0; }
.rdk-h2 { font-size: 15px; font-weight: 600; margin: 0; }
.rdk-sub { color: var(--dsw-alias-label-secondary); font-size: 13px; margin: 2px 0 0; }
.rdk-badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase;
  color: var(--rdk-accent); background: var(--rdk-accent-soft); border: 1px solid var(--rdk-accent-border); }
.rdk-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; padding: 18px; box-shadow: var(--rdk-shadow); }
.rdk-card.flat { background: var(--dsw-alias-bg-layer-2); }
.rdk-card.hoverable { transition: border-color .15s ease, transform .15s ease, box-shadow .15s ease; cursor: pointer; }
.rdk-card.hoverable:hover { border-color: color-mix(in srgb, var(--rdk-accent) 45%, var(--dsw-alias-border-l1)); }
.rdk-card.selected { border-color: var(--rdk-accent); box-shadow: 0 0 0 1px var(--rdk-accent) inset; }
.rdk-card h3 { margin: 0; font-size: 15px; font-weight: 600; }
.rdk-card p { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }

/* buttons */
.rdk-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-weight: 550; font-size: 13px; padding: 7px 14px; border-radius: 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; transition: background .12s ease, border-color .12s ease, opacity .12s ease; }
.rdk-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.rdk-btn:disabled { opacity: .48; cursor: default; }
.rdk-btn.primary { background: var(--rdk-accent); border-color: var(--rdk-accent); color: var(--rdk-on-accent); }
.rdk-btn.primary:hover:not(:disabled) { background: var(--rdk-accent-strong); border-color: var(--rdk-accent-strong); color: var(--rdk-on-accent); }
.rdk-btn.danger { color: var(--rdk-danger); border-color: color-mix(in srgb, var(--rdk-danger) 40%, var(--dsw-alias-border-l1)); background: transparent; }
.rdk-btn.danger:hover:not(:disabled) { background: color-mix(in srgb, var(--rdk-danger) 10%, transparent); border-color: var(--rdk-danger); }
.rdk-btn.danger.solid { background: var(--rdk-danger); color: var(--rdk-on-danger); border-color: var(--rdk-danger); }
.rdk-btn.danger.solid:hover:not(:disabled) { background: var(--rdk-danger); border-color: var(--rdk-danger); filter: brightness(.94); }
.rdk-btn.ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.rdk-btn.ghost:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.rdk-btn.sm { padding: 4px 10px; font-size: 12px; border-radius: 8px; }
.rdk-btn:focus-visible, .rdk-input:focus-visible, .rdk-select:focus-visible, .rdk-area:focus-visible, .rdk-tab:focus-visible, .rdk-chip:focus-visible, .rdk-cap:focus-visible, .rdk-mode:focus-visible, .rdk-item:focus-visible, .rdk-canvas:focus-visible { outline: 2px solid var(--rdk-accent); outline-offset: 2px; }

/* inputs */
.rdk-input, .rdk-select, .rdk-area { width: 100%; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; padding: 8px 11px; font: inherit; font-size: 13px; outline: none; }
.rdk-input:focus, .rdk-select:focus, .rdk-area:focus { border-color: var(--rdk-accent); box-shadow: 0 0 0 3px var(--rdk-accent-soft); }
.rdk-input[aria-invalid="true"] { border-color: var(--rdk-danger); }
.rdk-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .75; }
.rdk-area { font-family: var(--ds-font-family-code, ui-monospace, Menlo, monospace); font-size: 12px; resize: vertical; }
.rdk-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.rdk-field > label, .rdk-label { font-size: 12px; font-weight: 550; color: var(--dsw-alias-label-secondary); }
.rdk-field-err { color: var(--rdk-danger); }
.rdk-pwd { display: flex; align-items: center; gap: 6px; }
.rdk-pwd .rdk-input { flex: 1 1 auto; min-width: 0; width: auto; }

/* tabs */
.rdk-tabs { display: flex; gap: 4px; flex-wrap: wrap; padding: 4px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; align-self: flex-start; max-width: 100%; }
.rdk-tab { appearance: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; font-weight: 550; padding: 6px 13px; border-radius: 9px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.rdk-tab:hover { color: var(--dsw-alias-label-primary); }
.rdk-tab.active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: inset 0 -2px 0 var(--rdk-accent), 0 1px 2px rgba(0,0,0,.12); }
.rdk-tab .rdk-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--rdk-success); }

/* status dot */
.rdk-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: none; }
.rdk-dot.online { background: var(--rdk-success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--rdk-success) 18%, transparent); }
.rdk-dot.error { background: var(--rdk-danger); }
.rdk-dot.connecting { background: var(--rdk-warn); animation: rdkPulse 1.1s ease-in-out infinite; }
@keyframes rdkPulse { 50% { opacity: .35; } }
.rdk-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); font-size: 12px; color: var(--dsw-alias-label-primary); cursor: pointer; font-family: inherit; }
.rdk-chip:hover { border-color: var(--rdk-accent); }
.rdk-pill { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 550; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.rdk-pill.ok { color: var(--rdk-success); border-color: color-mix(in srgb, currentColor 35%, transparent); background: color-mix(in srgb, currentColor 10%, transparent); }
.rdk-pill.warn { color: var(--rdk-warn); border-color: color-mix(in srgb, currentColor 35%, transparent); background: color-mix(in srgb, currentColor 10%, transparent); }
.rdk-pill.err { color: var(--rdk-danger); border-color: color-mix(in srgb, currentColor 35%, transparent); background: color-mix(in srgb, currentColor 10%, transparent); }
.rdk-pill.accent { color: var(--rdk-accent); border-color: var(--rdk-accent-border); background: var(--rdk-accent-soft); }

/* hero */
.rdk-hero { position: relative; overflow: hidden; border-radius: 20px; padding: clamp(22px, 3.4vw, 38px); border: 1px solid var(--dsw-alias-border-l1);
  background:
    radial-gradient(120% 150% at 100% 0%, color-mix(in srgb, var(--rdk-accent-strong) 22%, transparent) 0%, transparent 56%),
    radial-gradient(90% 130% at 0% 100%, color-mix(in srgb, var(--rdk-success) 14%, transparent) 0%, transparent 52%),
    var(--dsw-alias-bg-layer-1); }
.rdk-hero h1 { margin: 12px 0 6px; font-size: clamp(24px, 3vw, 34px); line-height: 1.18; letter-spacing: -0.02em; font-weight: 700; max-width: 720px; }
.rdk-hero .rdk-lead { color: var(--dsw-alias-label-secondary); font-size: 14.5px; max-width: 640px; margin: 0; }
.rdk-hero-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); gap: 26px; align-items: end; margin-top: 22px; }
@media (max-width: 860px) { .rdk-hero-grid { grid-template-columns: 1fr; } .rdk-cap-grid { grid-template-columns: repeat(2, minmax(0,1fr)) !important; } }
@media (max-width: 560px) { .rdk-cap-grid { grid-template-columns: 1fr !important; } }
.rdk-connect { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.rdk-connect .rdk-row { align-items: flex-end; }
.rdk-stepper { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rdk-step { display: inline-flex; align-items: center; gap: 6px; }
.rdk-step b { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; font-size: 11px; background: var(--rdk-accent-soft); color: var(--rdk-accent); }

/* onboarding (first run, no device selected) */
.rdk-onboarding { border-radius: 16px; padding: 16px 18px; border: 1px solid var(--rdk-accent-border); background: var(--rdk-accent-soft); display: flex; flex-direction: column; gap: 12px; }
.rdk-onboarding-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 860px) { .rdk-onboarding-steps { grid-template-columns: 1fr; } }
.rdk-onboard-step { display: flex; gap: 10px; align-items: flex-start; padding: 12px; border-radius: 12px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.rdk-onboard-n { flex: none; width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; background: var(--rdk-accent-soft); color: var(--rdk-accent); }
.rdk-onboard-step strong { display: block; font-size: 13px; }
.rdk-onboard-step span.rdk-onboard-d { display: block; font-size: 12px; color: var(--dsw-alias-label-secondary); margin-top: 2px; line-height: 1.5; }

/* capability cards */
.rdk-cap-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.rdk-cap { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); cursor: pointer; text-align: left; font: inherit; color: inherit; transition: border-color .15s ease, transform .15s ease, background .15s ease; }
.rdk-cap:hover { border-color: var(--rdk-accent); background: var(--dsw-alias-bg-layer-2); transform: translateY(-1px); }
.rdk-cap .rdk-ic { width: 36px; height: 36px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center; color: var(--rdk-accent); background: var(--rdk-accent-soft); }
.rdk-cap strong { font-size: 14px; font-weight: 600; }
.rdk-cap span.rdk-desc { font-size: 12.5px; color: var(--dsw-alias-label-secondary); line-height: 1.5; flex: 1; }
.rdk-cap .rdk-go { font-size: 12px; font-weight: 600; color: var(--rdk-accent); display: inline-flex; align-items: center; gap: 4px; }

/* AI composer */
.rdk-ai { border-radius: 18px; padding: 18px; border: 1px solid var(--rdk-accent-border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--rdk-accent) 9%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1) 62%); display: flex; flex-direction: column; gap: 12px; }
.rdk-ai-head { display: flex; align-items: center; gap: 10px; }
.rdk-ai-avatar { width: 30px; height: 30px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: var(--rdk-on-accent); background: var(--rdk-accent); }
.rdk-ai-compose { display: flex; gap: 10px; align-items: flex-end; }
.rdk-ai-compose .rdk-area { background: var(--dsw-alias-bg-base); font-family: inherit; font-size: 13.5px; min-height: 62px; }
.rdk-quick { display: flex; flex-wrap: wrap; gap: 6px; }

/* grid & key/value */
.rdk-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 14px; }
@media (max-width: 800px) { .rdk-grid2 { grid-template-columns: 1fr; } }
.rdk-kv { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
.rdk-kv > div { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 9px 11px; min-width: 0; }
.rdk-kv .rdk-k { font-size: 11px; color: var(--dsw-alias-label-secondary); text-transform: uppercase; letter-spacing: .04em; font-weight: 600; }
.rdk-kv .rdk-v { font-size: 13px; margin-top: 2px; word-break: break-word; font-weight: 550; }
.rdk-kv .rdk-v.mono { font-family: var(--ds-font-family-code, ui-monospace, Menlo, monospace); font-size: 12px; font-weight: 450; }

/* pre / code */
.rdk-pre { background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 12px; font-family: var(--ds-font-family-code, ui-monospace, Menlo, monospace); font-size: 12px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; max-height: 420px; overflow: auto; margin: 0; }
.rdk-alert { border-radius: 10px; padding: 10px 12px; font-size: 13px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.rdk-alert.err { border-color: color-mix(in srgb, currentColor 40%, transparent); background: color-mix(in srgb, currentColor 9%, transparent); color: var(--rdk-danger); }
.rdk-alert.ok { border-color: color-mix(in srgb, currentColor 40%, transparent); background: color-mix(in srgb, currentColor 9%, transparent); color: var(--rdk-success); }
.rdk-alert.warn { border-color: color-mix(in srgb, currentColor 40%, transparent); background: color-mix(in srgb, currentColor 10%, transparent); color: var(--rdk-warn); }
.rdk-alert.info { border-color: var(--rdk-accent-border); background: var(--rdk-accent-soft); }
.rdk-alert .rdk-btn { color: var(--dsw-alias-label-primary); }
.rdk-alert .rdk-btn.primary { color: var(--rdk-on-accent); }
.rdk-alert .rdk-btn.danger { color: var(--rdk-danger); }
.rdk-alert .rdk-btn.danger.solid { color: var(--rdk-on-danger); }
.rdk-alert .rdk-muted, .rdk-alert .rdk-small { color: inherit; opacity: .9; }

/* device list */
.rdk-dev { display: flex; gap: 14px; align-items: center; padding: 14px 16px; }
.rdk-dev .rdk-dev-ic { width: 40px; height: 40px; border-radius: 12px; background: var(--dsw-alias-bg-layer-2); display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); flex: none; }
.rdk-dev.online .rdk-dev-ic { color: var(--rdk-success); background: color-mix(in srgb, var(--rdk-success) 12%, transparent); }
.rdk-activity { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.rdk-storage { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--dsw-alias-label-secondary); }

/* modal */
.rdk-mask { position: fixed; inset: 0; z-index: 1000; background: var(--dsw-alias-bg-mask-1, rgba(0,0,0,.5)); display: flex; align-items: center; justify-content: center; padding: 20px; }
.rdk-modal { width: min(560px, 100%); max-height: min(86vh, 820px); overflow: auto; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 18px; padding: 20px; box-shadow: 0 24px 64px rgba(0,0,0,.32); display: flex; flex-direction: column; gap: 14px; }
.rdk-modal.wide { width: min(880px, 100%); }
.rdk-modal-head { display: flex; align-items: flex-start; gap: 12px; }

/* flash */
.rdk-modes { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 10px; }
@media (max-width: 900px) { .rdk-modes { grid-template-columns: repeat(2, minmax(0,1fr)); } }
@media (max-width: 560px) { .rdk-modes { grid-template-columns: 1fr; } }
.rdk-mode { text-align: left; font: inherit; color: inherit; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 14px; padding: 14px; cursor: pointer; display: flex; flex-direction: column; gap: 6px; }
.rdk-mode.active { border-color: var(--rdk-accent); box-shadow: 0 0 0 1px var(--rdk-accent) inset; }
.rdk-mode strong { font-size: 13.5px; font-weight: 600; }
.rdk-mode .rdk-who { font-size: 11.5px; color: var(--rdk-accent); font-weight: 550; }
.rdk-mode .rdk-what { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.45; }
.rdk-list { display: flex; flex-direction: column; gap: 8px; }
.rdk-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); text-align: left; font: inherit; color: inherit; width: 100%; }
button.rdk-item { cursor: pointer; }
button.rdk-item:hover { border-color: color-mix(in srgb, var(--rdk-accent) 45%, var(--dsw-alias-border-l1)); }
.rdk-item.active { border-color: var(--rdk-accent); background: var(--rdk-accent-soft); }
.rdk-progress { height: 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.rdk-progress > i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--rdk-accent), var(--rdk-accent-strong)); transition: width .25s linear; }
.rdk-progress.indeterminate > i { width: 35% !important; animation: rdkIndet 1.1s ease-in-out infinite; }
@keyframes rdkIndet { from { transform: translateX(-100%); } to { transform: translateX(320%); } }

/* vnc */
.rdk-vnc-stage { position: relative; background: color-mix(in srgb, #000 72%, var(--dsw-alias-bg-base)); border-radius: 14px; border: 1px solid var(--dsw-alias-border-l2); min-height: 320px; height: min(62vh, 640px); display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 8px; }
.rdk-vnc-viewport { width: 100%; height: 100%; overflow: auto; display: flex; align-items: center; justify-content: center; }
.rdk-canvas { display: block; max-width: 100%; max-height: 100%; border-radius: 6px; outline: none; image-rendering: auto; user-select: none; touch-action: none; }
.rdk-canvas.actual { max-width: none; max-height: none; }
.rdk-vnc-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: var(--dsw-alias-label-primary); text-align: center; padding: 24px; }
.rdk-vnc-support { max-width: 560px; }
.rdk-range { width: 110px; accent-color: var(--rdk-accent); }
.rdk-sep { width: 1px; height: 20px; background: var(--dsw-alias-border-l1); margin: 0 4px; }

/* terminal */
.rdk-term-tabs { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.rdk-term-tab { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 9px 9px 0 0; font-size: 12px; border: 1px solid var(--dsw-alias-border-l1); border-bottom: none; background: var(--dsw-alias-bg-layer-2); cursor: pointer; font-family: inherit; color: var(--dsw-alias-label-secondary); }
.rdk-term-tab.active { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border-color: var(--dsw-alias-border-l2); }
.rdk-term-wrap { height: min(58vh, 600px); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-base); overflow: hidden; padding: 8px; }
.rdk-term-host { width: 100%; height: 100%; }
.rdk-term-host .xterm-viewport { background: transparent !important; }

/* files */
.rdk-file-row { display: grid; grid-template-columns: 1fr 110px 150px; gap: 8px; align-items: center; padding: 8px 10px; border-radius: 9px; border: 1px solid transparent; font-size: 13px; }
.rdk-file-row.dir { cursor: pointer; }
.rdk-file-row.dir:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.rdk-file-row.head { color: var(--dsw-alias-label-secondary); font-size: 11.5px; text-transform: uppercase; letter-spacing: .04em; font-weight: 600; }

/* dev */
.rdk-dev-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
@media (max-width: 760px) { .rdk-dev-grid { grid-template-columns: 1fr; } }
.rdk-mini-ic { color: var(--rdk-accent); flex: none; }
.rdk-toast { position: fixed; right: 24px; bottom: 24px; z-index: 1100; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 10px 14px; font-size: 13px; box-shadow: 0 12px 32px rgba(0,0,0,.25); max-width: 380px; }
.rdk-spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 25%, transparent); border-top-color: currentColor; animation: rdkSpin .8s linear infinite; display: inline-block; flex: none; }
@keyframes rdkSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .rdk-spin { animation: none; } .rdk-dot.connecting { animation: none; } .rdk-progress.indeterminate > i { animation: none; } .rdk-cap, .rdk-card.hoverable, .rdk-btn { transition: none; } }

/* ───────────────── v1.1: right-sidebar tab surfaces ─────────────────
 * The RDK tabs live inside DSH's right sidebar (≈ 380–480px wide, full height, its own scroll). The rdk-page
 * class is still the token carrier (light palette + dark overrides + prefers-color-scheme); inside the sidebar it
 * is only a transparent, full-height flex host (.rdk-tabroot) — surfaces come from the host tokens.
 */
.rdk-tabroot { height: 100%; min-height: 0; width: 100%; display: flex; flex-direction: column; overflow: hidden; }
.rdk-tabroot.rdk-page { padding: 0; background: transparent; overflow: hidden; }
.rdk-pane { height: 100%; min-height: 0; width: 100%; display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 14px; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; }
.rdk-pane.rdk-pane-fill { overflow-y: auto; }
.rdk-pane > * { flex: none; }
.rdk-pane .rdk-card { padding: 12px; border-radius: 12px; }
.rdk-pane .rdk-title { font-size: 17px; }
.rdk-pane .rdk-sub { margin: 2px 0 0; font-size: 12px; }
.rdk-pane .rdk-h2 { font-size: 13.5px; }
.rdk-pane .rdk-input, .rdk-pane .rdk-select { font-size: 13px; }
.rdk-pane .rdk-btn { white-space: nowrap; }
.rdk-pane .rdk-grid2 { gap: 10px; }
.rdk-pane .rdk-kv { grid-template-columns: 1fr; gap: 6px; }
.rdk-pane .rdk-file-row { grid-template-columns: 1fr 70px 76px; gap: 6px; padding: 6px 6px; font-size: 12.5px; }
.rdk-pane .rdk-item { padding: 8px 9px; gap: 8px; }
.rdk-pane .rdk-pre { max-height: 220px; font-size: 12px; }

.rdk-devbar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-height: 28px; }
.rdk-devbar .rdk-grow { flex: 1 1 auto; }
.rdk-cards2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rdk-cards2 .rdk-mode { padding: 10px !important; gap: 4px !important; }
.rdk-cards2 .rdk-mode strong { font-size: 13px; }
.rdk-cards2 .rdk-mode .rdk-who { font-size: 11.5px; }

/* terminal pane fills the available height */
.rdk-term-pane { overflow: hidden; }
.rdk-term-wrap.rdk-term-wrap-fill { flex: 1 1 auto; height: auto; min-height: 200px; }
.rdk-empty-inline { height: 100%; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--dsw-alias-label-secondary); }

/* VNC pane: the stage takes the remaining height of the sidebar tab */
.rdk-vnc-pane { overflow: hidden; }
.rdk-vnc-pane .rdk-vnc-stage.rdk-vnc-stage-fill { flex: 1 1 auto; height: auto; min-height: 220px; }
.rdk-vnc-pane .rdk-vnc-overlay { padding: 14px; gap: 8px; }
.rdk-vnc-pane .rdk-vnc-support { font-size: 11.5px; line-height: 1.45; }

/* composer chip (conversation.input.left) */
.rdk-chipwrap { display: inline-flex; align-items: center; }
.rdk-bchip { appearance: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12.5px; font-weight: 550; cursor: pointer; max-width: 200px; }
.rdk-bchip:hover { color: var(--dsw-alias-label-primary); border-color: var(--rdk-accent-border); }
.rdk-bchip.online { color: var(--dsw-alias-label-primary); }
.rdk-bchip:focus-visible { outline: 2px solid var(--rdk-accent); outline-offset: 1px; }
.rdk-bchip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; }
.rdk-bchip .rdk-dot { width: 7px; height: 7px; }

/* board menu + overlays: fixed-position layer teleported into the frame-wide overlay root */
.rdk-overlay { position: fixed; inset: 0; z-index: 2000; pointer-events: none; overflow: visible; padding: 0; height: auto; width: auto; background: transparent; }
.rdk-overlay > * { pointer-events: auto; }
.rdk-chipmenu { position: fixed; z-index: 2050; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; box-shadow: 0 12px 40px rgba(0,0,0,.28); padding: 10px; display: flex; flex-direction: column; gap: 8px; max-height: min(70vh, 520px); overflow-y: auto; box-sizing: border-box; font-size: 13px; line-height: 1.45; }
.rdk-chipmenu-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rdk-chipmenu .rdk-list { gap: 4px; }
.rdk-chipmenu .rdk-item { padding: 7px 8px; border-radius: 10px; }
.rdk-itembtn { appearance: none; border: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.rdk-itembtn:hover { color: var(--rdk-accent); }
.rdk-chipmenu .rdk-small { font-size: 11.5px; }
.rdk-modal { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.rdk-mask { position: fixed; inset: 0; z-index: 2000; }
.rdk-toast { position: fixed; z-index: 2100; }
.rdk-tabchip { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.rdk-tabchip > span { overflow: hidden; text-overflow: ellipsis; }

`
