/* RDK Workbench — DSH Client module entry.
 * Registers a sidebar entry (global panel) and the main panel, exposes the DSH connection to RDK_VNC_STREAM,
 * and installs the xterm vendor assets lazily when the Terminal tab is used.
 */
const RDK_APP_BRIDGE = (() => {
  // Filled by RDK_PANEL_EVENTS.askDeepSeek (set in index.js apply via ctx.uiWorkspace).
  return { askDeepSeek: null }
})()

window.__ModuleLoader__.load({
  // __RDK_PKG_ID__ is replaced with package.json name by scripts/build-client.mjs
  id: '__RDK_PKG_ID__',
  factory(require) {
    // Hoisted bindings from the bundle outer scope (see scripts/build-client.mjs header).
    React = require('react')
    useState = React.useState; useEffect = React.useEffect; useRef = React.useRef; useCallback = React.useCallback; useMemo = React.useMemo; useSyncExternalStore = React.useSyncExternalStore
    const RDK_PANEL_ID = 'rdkstudio'
    const CSS = RDK_CSS

    function RdkIcon({ size }) {
      const s = size || 18
      // Original mark: a stylised radar + chip hinting at board + AI spark.
      return React.createElement('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        React.createElement('rect', { x: 3.2, y: 3.2, width: 17.6, height: 17.6, rx: 5.4, stroke: 'currentColor', strokeWidth: 1.7 }),
        React.createElement('path', { d: 'M12 7.4l1.15 2.8 2.8 1.15-2.8 1.15L12 15.3l-1.15-2.8-2.8-1.15 2.8-1.15L12 7.4z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
        React.createElement('circle', { cx: 16.4, cy: 16.4, r: 1.35, fill: 'currentColor' }))
    }

    function RdkPage() { return React.createElement(RdkPanel) }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        globalThis.__RDK_DSH_CONNECTION__ = ctx.connection
        // Same-page handles used by the browser verification (and power users' snippets): the locale service so a
        // language can be switched exactly as the Settings → Language row does, and read-only diagnostics.
        if (typeof globalThis !== 'undefined') globalThis.__RDK_DSH_LOCALE__ = ctx.locale
        RDKI18N._locale = () => { try { return ctx.locale.getLocale().active } catch { return 'zh' } }
        // Integrate with DSH's language switch: refresh our strings on locale changes.
        ctx.effect(() => {
          let un
          try { un = ctx.locale.subscribe(() => { RDKI18N.setLocale(); RDK_STORE.setLocale() }) } catch { un = undefined }
          return () => {
            try {
              if (typeof un === 'function') un()
              else if (un && typeof un.dispose === 'function') un.dispose()
              else if (un && typeof un.unsubscribe === 'function') un.unsubscribe()
            } catch { /* ignore */ }
          }
        }, 'rdkstudio: locale listener')
        // Bridge: hand a goal to DeepSeek by starting a DSH session in the workspace with the prompt prefilled.
        try {
          ctx.inject(['uiWorkspace', 'workspaces'], (ui) => {
            RDK_PANEL_EVENTS.askDeepSeek = async (prompt) => {
              const list = ui.workspaces.list.getSnapshot()
              const ws = (list.items || [])[0]
              const workspaceId = ws ? ws.workspaceId : undefined
              if (workspaceId === undefined && (!list.items || !list.items.length)) return false
              ui.uiWorkspace.startSession(workspaceId, { prompt, whenDraftExists: 'append' })
              return true
            }
          })
        } catch (e) { console.warn('[rdkstudio] uiWorkspace bridge unavailable', e) }
        globalThis.__RDK_ASK_DEEPSEEK__ = (prompt) => RDK_STORE.askDeepSeek(prompt)
        // Test/diagnostics hook (read-mostly): lets the bundle self-test drive real state into every tab.
        if (typeof globalThis !== 'undefined') { globalThis.__RDK_STORE__ = RDK_STORE; globalThis.__RDK_I18N__ = RDKI18N; globalThis.__RDK_UI__ = RDK_UI }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: RDK_PANEL_ID, order: 15, label: () => RDKI18N.t('panel.title'), locale: 'rdkstudio' }, RdkIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: RDK_PANEL_ID, locale: 'rdkstudio' }, RdkPage))

        // Inline the workbench styles once for the plugin lifetime.
        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          let el = document.getElementById('rdkstudio-style')
          if (!el) { el = document.createElement('style'); el.id = 'rdkstudio-style'; el.textContent = CSS; document.head.appendChild(el) }
          return () => { try { el.parentNode && el.parentNode.removeChild(el) } catch { /* ignore */ } }
        }, 'rdkstudio: styles')
      },
    }
  },
})