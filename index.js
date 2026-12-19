/**
 * RDK Workbench — Host entry for the dsh-rdkstudio bundle.
 *
 * - Owns one RdkService per active Cordis context (devices, flashing, VNC, shells)
 * - Registers the local HTTP API under /api/rdkstudio and a WebSocket upgrade
 *   route for live state, remote-desktop frames and shell streams
 * - Registers the rdk_* tools for the agent (agent and human share one engine)
 * - Everything is disposed through ctx.effect when the plugin is disabled.
 */
import { RdkService } from './lib/service.js'
import { createApiHandler, attachWebSocket, API_PREFIX } from './lib/api.js'
import { registerRdkTools, setAttachmentStore } from './lib/tools.js'
import { errMessage } from './lib/common.js'
import { PKG_NAME } from './lib/version.js'

export const name = 'rdkstudio'
export { PKG_NAME }
// Cordis inject is an array of required service names or a name→config map. `webServer` is required;
// `tools` is read optionally inside apply via ctx.inject(['tools'], ...).
export const inject = ['webServer']

export function apply(ctx, config = {}) {
  let service = null
  ctx.effect(() => {
    service = new RdkService({ allowFixtureTarget: !!config.allowFixtureTarget })
    const api = createApiHandler(service)

    const disposeApi = ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, auth: 'required', handler: (req, res) => api(req, res) })
    const disposeWs = ctx.webServer.registerUpgrade({ path: `${API_PREFIX}/ws`, auth: 'required', handler: attachWebSocket(null, service) })

    // Agent tools: same service instance as the UI routes. `attachments` is required by the base bundle; waiting
    // for it here guarantees rdk_vnc screenshot can attach the JPEG as a real image block for vision models.
    ctx.inject(['tools', 'attachments'], (toolCtx) => {
      const att = toolCtx.get && toolCtx.get('attachments')
      if (att && typeof att.saveImages === 'function') { setAttachmentStore(att); try { service.attachmentStore = att } catch { /* ignore */ } }
      const registered = registerRdkTools(toolCtx, service)
      toolCtx.effect(() => () => { setAttachmentStore(null); try { service.attachmentStore = null } catch { /* ignore */ } registered.dispose() }, 'rdkstudio: agent tools')
    })

    return () => {
      try { disposeApi && disposeApi() } catch (e) { console.warn('[rdkstudio] dispose api failed:', errMessage(e)) }
      try { disposeWs && disposeWs() } catch (e) { console.warn('[rdkstudio] dispose ws failed:', errMessage(e)) }
      try { service && service.dispose() } catch (e) { console.warn('[rdkstudio] dispose service failed:', errMessage(e)) }
      service = null
    }
  }, 'rdkstudio: workbench service')
}