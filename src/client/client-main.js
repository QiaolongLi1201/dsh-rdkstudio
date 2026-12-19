/* RDK Workbench — DSH Client module entry (v1.1 "in the conversation" layout).
 *
 * The plugin does NOT add a sidebar entry or replace the main panel any more. Everything lives where you already
 * work — the conversation page:
 *   • right-sidebar tab types (ctx.sidebarRightTabs.register):  rdk-flash / rdk-terminal / rdk-files / rdk-vnc
 *     each with a guide card on the right sidebar's Start page and a body in the `sidebar.right.pane.tab` seat;
 *   • a compact "board" chip in the composer tool row (`conversation.input.left`) to pick/connect/manage a board;
 *   • a frame-wide overlay root (`shell.overlay`) for device forms, confirmations and toasts.
 * The Host engine, `/api/rdkstudio/*` routes and the eleven rdk_* tools are unchanged.
 */
window.__ModuleLoader__.load({
  // __RDK_PKG_ID__ is replaced with package.json name by scripts/build-client.mjs
  id: '__RDK_PKG_ID__',
  factory(require) {
    // Hoisted bindings from the bundle outer scope (see scripts/build-client.mjs header).
    React = require('react')
    useState = React.useState; useEffect = React.useEffect; useRef = React.useRef; useCallback = React.useCallback; useMemo = React.useMemo; useSyncExternalStore = React.useSyncExternalStore
    // Replaced by scripts/build-client.mjs with the package.json name (single source of truth).
    const PKG_ID = '__RDK_PKG_ID__'
    const CSS = RDK_CSS
    const h = (...a) => React.createElement(...a)

    /** Small line icons for tab titles (the sidebar tab chip renders this next to the text). */
    function tabIcon(Icon) { return function RdkTabIcon({ size }) { return h(Icon, { size: size || 14 }) } }

    const TYPES = [
      { kind: 'rdk-flash', id: PKG_ID + '/flash', titleKey: 'tabTitle.flash', typeKey: 'sidebarType.flash', order: 40, icon: RDK_ICONS.Card, View: RDK_VIEWS.FlashView, guideTitle: 'sidebarType.flash', guideDesc: 'flash.paneHint' },
      { kind: 'rdk-terminal', id: PKG_ID + '/terminal', titleKey: 'tabTitle.terminal', typeKey: 'sidebarType.terminal', order: 41, icon: RDK_ICONS.Terminal, View: RDK_VIEWS.TermView, guideTitle: 'sidebarType.terminal', guideDesc: 'term.subtitle' },
      { kind: 'rdk-files', id: PKG_ID + '/files', titleKey: 'tabTitle.files', typeKey: 'sidebarType.files', order: 42, icon: RDK_ICONS.Folder, View: RDK_VIEWS.FilesView, guideTitle: 'sidebarType.files', guideDesc: 'files.paneHint' },
      { kind: 'rdk-vnc', id: PKG_ID + '/vnc', titleKey: 'tabTitle.desktop', typeKey: 'sidebarType.desktop', order: 43, icon: RDK_ICONS.Desktop, View: RDK_VIEWS.DesktopView, guideTitle: 'sidebarType.desktop', guideDesc: 'vnc.paneHint' }
    ]

    return {
      // `sidebarRight` / `sidebarRightTabs` come from @deepseek-ai/dsh-client-ui-sidebar-right (a base-bundle plugin).
      inject: ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        // ── shared plumbing (same as v1.0) ──
        if (typeof globalThis !== 'undefined') globalThis.__RDK_DSH_CONNECTION__ = ctx.connection
        if (typeof globalThis !== 'undefined') globalThis.__RDK_DSH_LOCALE__ = ctx.locale
        if (typeof globalThis !== 'undefined') globalThis.__RDK_DSH_SIDEBAR_RIGHT__ = ctx.sidebarRight
        RDKI18N._locale = () => { try { return ctx.locale.getLocale().active } catch { return 'zh' } }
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
        // Tab navigation bridge: the board chip / empty states open the right-sidebar tabs through the host controller.
        RDK_PANEL_EVENTS.sidebarRight = ctx.sidebarRight
        ctx.effect(() => () => { RDK_PANEL_EVENTS.sidebarRight = null }, 'rdkstudio: sidebar bridge')

        // Test/diagnostics hooks (read-mostly), used by the repository's browser verification.
        if (typeof globalThis !== 'undefined') {
          globalThis.__RDK_STORE__ = RDK_STORE; globalThis.__RDK_I18N__ = RDKI18N; globalThis.__RDK_UI__ = RDK_UI
          globalThis.__RDK_VIEWS__ = RDK_VIEWS; globalThis.__RDK_OVERLAYS__ = RDK_OVERLAYS
        }

        // ── right-sidebar tab types ──────────────────────────────────────────────────────────────
        for (const def of TYPES) {
          // v1.1: one tab per kind (not `multiple`): the four tabs are singletons in the session's right sidebar,
          // re-opening the same kind reveals the existing tab. Title follows the live locale.
          ctx.sidebarRightTabs.register({
            id: def.id,
            kind: def.kind,
            priority: 'extension',
            title: () => RDKI18N.t(def.titleKey),
            guide: [{
              id: 'open',
              order: def.order,
              title: () => RDKI18N.t(def.guideTitle),
              description: () => RDKI18N.t(def.guideDesc),
              icon: tabIcon(def.icon)
            }]
          })
          // Body: `useTabInfo()` is the framework hook object handed to the pane.tab component (same pattern as the
          // shipped terminal/files/browser types). The views read the store directly and stay mounted while visible.
          const View = def.View
          const Body = function RdkSidebarTabBody(props) {
            // `useTabInfo` is injected by the slot framework for pane.tab components; tolerate its absence in tests.
            const useTabInfo = props && props.useTabInfo
            const info = typeof useTabInfo === 'function' ? useTabInfo() : null
            return h('div', { className: 'rdk-tabroot', 'data-rdk-tabkind': def.kind, 'data-sidebar-tab': info && info.tab ? info.tab.id : undefined }, h(View, { tab: info && info.tab, sidebar: info && info.sidebar, panel: info && info.panel }))
          }
          ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: def.id, locale: 'rdkstudio' }, Body))
          // Title chip: icon + caption (falls back to the title captured at open time when not registered).
          const Title = function RdkSidebarTabTitle() { return h('span', { className: 'rdk-tabchip' }, h(def.icon, { size: 13 }), h('span', null, RDKI18N.t(def.titleKey))) }
          ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: def.id, locale: 'rdkstudio' }, Title))
        }

        // ── composer board chip ─────────────────────────────────────────────────────────────────
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({ name: 'conversation.input.left', id: 'rdkstudio-board', order: 40, locale: 'rdkstudio' }, RDK_VIEWS.BoardChip))

        // ── frame-wide overlays (device forms, confirmations, toasts) ────────────────────────────
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'rdkstudio-overlays', order: 60, locale: 'rdkstudio' }, RDK_OVERLAYS.RdkOverlays))

        // ── styles ───────────────────────────────────────────────────────────────────────────────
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