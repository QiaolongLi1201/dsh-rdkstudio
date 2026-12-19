/**
 * Model-facing rdk_* tools. All of them operate on the same RdkService used by
 * the Workbench UI. Tool criteria: explicit results, secrets never returned,
 * no silent destructive operations.
 *
 * Result contract (v1.0): every `execute` resolves to a plain object:
 *   success → { ok: true, ...result }
 *   failure → { ok: false, error: { code, message } }
 * Nothing throws out of `execute`: argument problems, unknown actions, missing
 * devices and transport errors are all captured and mapped to a stable code
 * (the error's own `code` when present, otherwise `rdk/error`).
 */
import { clampText, errMessage } from './common.js'
import { inspectImage } from './flash.js'
import { buildSeedPrompt } from './seed-prompt.js'

const text = (v) => [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }]
const ANY_OBJECT = { type: 'object', properties: {}, additionalProperties: true }
/**
 * Renders the canonical value as text (failures as JSON). The optional `image` hook may add real
 * multimodal content blocks — used by `rdk_vnc screenshot` so the model literally sees the JPEG
 * instead of a placeholder. `render` may return an array of blocks directly.
 */
const output = (render, image) => ({
  schema: ANY_OBJECT,
  render: (_args, value) => {
    const r = render ? render(value) : value
    let extra = []
    if (image) { try { extra = image(value) || [] } catch { /* image block is best-effort; the text still carries bytes/error */ } }
    if (Array.isArray(r)) return extra.length ? [...r, ...extra] : r
    return [...text(r), ...extra]
  },
})

/**
 * Host attachment store used to persist `rdk_vnc screenshot` JPEGs so the output renderer can attach a real
 * multimodal image block (`{type:'image', attachment}`). It is optional: without it the screenshot is text-only.
 * Resolution is lazy so a store that becomes available after this module was imported is still found.
 */
let attachmentStore = null
export function setAttachmentStore(store) { attachmentStore = store || null }
function getAttachmentStore(service) {
  if (attachmentStore && typeof attachmentStore.saveImages === 'function') return attachmentStore
  try { const s = service && service.attachmentStore; if (s && typeof s.saveImages === 'function') return s } catch { /* ignore */ }
  return null
}
const IMAGE_REF_KEY = 'imageAttachment'
function imageBlocksFor(value) {
  if (!value || value.ok === false) return []
  const ref = value[IMAGE_REF_KEY]
  return (ref && typeof ref === 'object' && typeof ref.attachmentId === 'string') ? [{ type: 'image', attachment: ref }] : []
}

/** Turn the author-facing property map into a strict object-rooted JSON Schema. */
function objectSchema(params = {}) {
  const properties = {}
  const required = []
  for (const [key, spec] of Object.entries(params)) {
    const { required: isRequired, ...schema } = spec
    properties[key] = schema
    if (isRequired) required.push(key)
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: true }
}

function codedError(code, message) {
  const e = new Error(message)
  e.code = code
  return e
}

/** Normalize any thrown value into the failure envelope. */
function toFailure(e) {
  const code = (e && typeof e === 'object' && typeof e.code === 'string' && e.code) ? e.code : 'rdk/error'
  return { ok: false, error: { code, message: errMessage(e) } }
}

const DEVICE_ARG = { type: 'string', description: '设备的 id、名称或 IP。可选：省略时使用当前选中的设备。' }

/** Public, secret-free description of a device for tool results. */
function describeDevice(d) {
  if (!d) return null
  const p = d.profile
  return {
    id: d.id, name: d.name, host: d.host, port: d.port || 22, username: d.username, authMode: d.authMode || 'password',
    hasSecret: !!d.hasSecret, credentialsMissing: !!d.credentialsMissing, state: d.state,
    lastError: d.lastError || '', lastErrorCode: d.lastErrorCode || '',
    board: p ? { boardId: p.boardId, family: p.family, label: p.label, chip: p.chipGuess, os: [p.osPretty, p.kernel || ''].filter(Boolean).join(' '), arch: p.arch, memory: p.memory } : null,
  }
}

export function registerRdkTools(ctx, service) {
  const tools = []
  const disposers = []
  /**
   * Register one tool. The definition is wrapped so that:
   *  - `parameters` is a proper object JSON Schema (type:'object', properties, required);
   *  - `execute` never throws and always returns the {ok:true,…}/{ok:false,error} envelope.
   */
  const register = (def) => {
    const wrapped = {
      name: def.name,
      description: def.description,
      parameters: objectSchema(def.parameters),
      output: def.output,
      async execute(args, exec) {
        const a = args && typeof args === 'object' ? args : {}
        try {
          const r = await def.execute(a, exec)
          if (r && typeof r === 'object' && r.ok === false) return r
          return { ok: true, ...(r && typeof r === 'object' ? r : { value: r }) }
        } catch (e) { return toFailure(e) }
      },
    }
    const dispose = ctx.tools.register(wrapped)
    tools.push(def.name)
    disposers.push(typeof dispose === 'function' ? dispose : () => {})
  }

  /** Resolve a device reference through the single service rule (id → name → host → lastDeviceId). */
  const resolveDevice = (ref) => {
    const dev = service.resolveDeviceRef(ref)
    if (!dev) throw codedError('rdk/device-not-found', ref ? `找不到设备 ${ref}。先调用 rdk_devices 查看设备列表，或让用户在 RDK 工作台面板中添加设备。` : '没有选中的设备。请在 RDK 工作台 → 设备 中添加/选择设备。')
    return dev
  }
  const unknownAction = (tool, action, allowed) => codedError('rdk/unknown-action', `${tool} 不支持 action=${JSON.stringify(action)}。可用：${allowed.join(' | ')}`)
  const requireArg = (cond, code, message) => { if (!cond) throw codedError(code, message) }
  /** The action must be one of the declared values; checked before touching devices or disk. */
  const requireAction = (tool, action, allowed) => { if (!allowed.includes(action)) throw unknownAction(tool, action, allowed) }

  register({
    name: 'rdk_guide',
    description: 'RDK 开发知识速查（全部为官方文档要点）。按板型返回「烧录镜像 / 连接设备 / 远程桌面 VNC / 进行 RDK 开发」四个主题的要点。在进行任何 RDK 操作前、对步骤不确定时先调用本工具，不要凭记忆编造命令。',
    parameters: {
      board: { type: 'string', description: '板型：rdk-x3, rdk-x5, rdk-s100, rdk-s100p, rdk-s600, rdk-x, rdk-s 或 unknown。', required: true },
      topic: { type: 'string', description: '主题：flash(烧录) | connect(连接) | vnc(远程桌面) | dev(开发) | all。默认 all。' },
    },
    output: output((v) => (v && v.ok === false ? JSON.stringify(v) : v.guidance)),
    async execute(args) {
      return service.guide(String(args.board || 'unknown'), args.topic || 'all')
    },
  })

  register({
    name: 'rdk_devices',
    description: '列出 RDK 工作台中的设备及其当前状态、板型档案（不返回任何密码/密钥），或对设备执行添加/移除/选择/探测。action: list（默认）| add | remove | select | probe。设备引用可用 id/名称/IP；省略 device 时使用当前选中的设备。添加设备时 host、port、username 以及 password 或 privateKey(+passphrase) 用于 SSH 登录；请让用户在 RDK 工作台面板里填写密码，不要在对话中索要密码，除非用户主动提供。',
    parameters: {
      action: { type: 'string', description: 'list | add | remove | select | probe', enum: ['list', 'add', 'remove', 'select', 'probe'] },
      device: DEVICE_ARG,
      host: { type: 'string', description: 'add 时必填：设备 IP 或主机名' },
      port: { type: 'number', description: 'add：SSH 端口，默认 22' },
      username: { type: 'string', description: 'SSH 用户名，默认 root' },
      password: { type: 'string', description: 'SSH 密码（RDK 官方镜像默认 root/root）。优先让用户在面板中填写，不要在对话中索要。' },
      privateKey: { type: 'string', description: 'add：PEM 格式 SSH 私钥（与 password 二选一；提供后使用密钥认证）' },
      passphrase: { type: 'string', description: 'add：私钥口令（私钥有加密口令时提供）' },
      name: { type: 'string', description: 'add：设备显示名（默认等于 host）' },
    },
    output: output(),
    async execute(args) {
      const action = args.action || 'list'
      requireAction('rdk_devices', action, ['list', 'add', 'remove', 'select', 'probe'])
      if (action === 'add') {
        const d = service.addDevice({ host: args.host, port: args.port, username: args.username, password: args.password, privateKey: args.privateKey, passphrase: args.passphrase, name: args.name })
        return { device: describeDevice(d) }
      }
      if (action === 'remove') { const dev = resolveDevice(args.device); const r = await service.removeDevice(dev.id); return { removed: r.removed, device: describeDevice(dev) } }
      if (action === 'select') { const dev = resolveDevice(args.device); service.selectDevice(dev.id); return { selected: dev.id, device: describeDevice(service.resolveDeviceRef(dev.id) || dev) } }
      if (action === 'probe') { const dev = resolveDevice(args.device); const profile = await service.probeDevice(dev.id); return { device: describeDevice(service.resolveDeviceRef(dev.id) || dev), profile } }
      const st = service.getState()
      return { devices: st.devices.map(describeDevice), selected: st.lastDeviceId || null }
    },
  })

  register({
    name: 'rdk_connect',
    description: '建立或断开到 RDK 开发板的 SSH 连接并做健康检查。action: connect（默认）| disconnect | status。连接需要设备已在工作台中配置凭据；凭据缺失时会明确报错，请让用户在面板中填写。失败时返回 { ok:false, error:{ code, message } }，code 为 ssh/auth-failed | ssh/timeout | ssh/refused | ssh/dns | ssh/connect-failed | ssh/closed 或 rdk/credentials-missing。',
    parameters: {
      action: { type: 'string', description: 'connect | disconnect | status', enum: ['connect', 'disconnect', 'status'] },
      device: DEVICE_ARG,
    },
    output: output(),
    async execute(args) {
      const action = args.action || 'connect'
      requireAction('rdk_connect', action, ['connect', 'disconnect', 'status'])
      const dev = resolveDevice(args.device)
      if (action === 'disconnect') {
        service.disconnectDevice(dev.id)
        return { connected: false, disconnected: dev.id, device: describeDevice(service.resolveDeviceRef(dev.id) || dev) }
      }
      if (action === 'status') {
        const cur = service.resolveDeviceRef(dev.id) || dev
        return { connected: cur.state === 'online', device: describeDevice(cur) }
      }
      try {
        const d = await service.connectDevice(dev.id)
        return { connected: true, device: describeDevice(d) }
      } catch (e) { return toFailure(e) }
    },
  })

  register({
    name: 'rdk_status',
    description: '读取 RDK 开发板的实时档案：探测板型（RDK X3/X5/S100/S100P/S600 或通用 Linux）、系统版本、内核、内存、根分区磁盘、IP、Wi-Fi 状态、ROS/TROS setup.bash、VNC/桌面组件、常用工具链。只读操作。返回可作为后续调试/烧录/部署依据的 profile。失败时返回 { ok:false, error:{ code, message } }。',
    parameters: { device: DEVICE_ARG },
    output: output(),
    async execute(args) {
      const dev = resolveDevice(args.device)
      const profile = await service.probeDevice(dev.id)
      return { device: describeDevice(service.resolveDeviceRef(dev.id) || dev), profile }
    },
  })

  register({
    name: 'rdk_exec',
    description: '在 RDK 开发板上通过 SSH 执行一条 shell 命令并返回 { exitCode, stdout, stderr, durationMs }。查看日志、检查 TROS/ROS 2 节点、运行 hrt_model_exec、编译等板端操作都用它。命令在非交互 shell 中运行（不继承用户在终端里的 cd/环境变量）；可传 cwd 先 cd，或传 sourceTros=true 自动 source 探测到的 TROS setup.bash。有副作用或破坏性的命令请先向用户说明。默认超时 30000ms，上限 300000ms；超时返回 error.code=ssh/timeout。',
    parameters: {
      device: DEVICE_ARG,
      command: { type: 'string', description: '要在开发板上执行的 shell 命令', required: true },
      timeoutMs: { type: 'number', description: '超时毫秒数，默认 30000' },
      cwd: { type: 'string', description: '可选：执行前 cd 到的目录' },
      sourceTros: { type: 'boolean', description: '可选：执行前自动 source 板上的 TROS/ROS setup.bash' },
    },
    output: output((v) => (v && v.ok === false ? JSON.stringify(v) : { exitCode: v.exitCode, stdout: v.stdout, stderr: v.stderr, durationMs: v.durationMs })),
    async execute(args) {
      requireArg(typeof args.command === 'string' && args.command.trim() !== '', 'rdk/invalid-command', 'rdk_exec 需要非空的 command 参数')
      const dev = resolveDevice(args.device)
      const r = await service.execDevice(dev.id, args.command, { timeoutMs: args.timeoutMs, cwd: args.cwd, sourceTros: args.sourceTros })
      return { exitCode: r.code, stdout: r.stdout, stderr: r.stderr, durationMs: r.durationMs }
    },
  })

  register({
    name: 'rdk_files',
    description: '在 RDK 开发板上浏览/读写文件（SFTP）。action: list | read | write | upload | download。list/read 读取板端路径；write 用 content 覆盖写入板端 path（整文件覆盖，先确认内容）；upload 把本机 localPath 上传到板端 path；download 把板端 path 下载到本机 localPath（本机已存在同名文件会被覆盖）。read/write 用于小文件；upload/download 用于大文件。',
    parameters: {
      action: { type: 'string', description: 'list | read | write | upload | download', enum: ['list', 'read', 'write', 'upload', 'download'], required: true },
      device: DEVICE_ARG,
      path: { type: 'string', description: '板端路径（list 的远程目录，或 read 的文件）' },
      content: { type: 'string', description: 'write 时写入的文本内容' },
      localPath: { type: 'string', description: 'upload/download 的本机路径' },
    },
    output: output(),
    async execute(args) {
      const a = args.action
      requireAction('rdk_files', a, ['list', 'read', 'write', 'upload', 'download'])
      const dev = resolveDevice(args.device)
      if (a === 'list') return service.listDir(dev.id, args.path || '/')
      if (a === 'read') { requireArg(args.path, 'files/path-required', 'read 需要 path'); return { path: args.path, ...(await service.readFile(dev.id, args.path)) } }
      if (a === 'write') {
        requireArg(args.path, 'files/path-required', 'write 需要 path')
        requireArg(typeof args.content === 'string', 'files/content-required', 'write 需要 content')
        return service.writeFile(dev.id, args.path, args.content)
      }
      if (a === 'upload') { requireArg(args.localPath, 'files/path-required', 'upload 需要 localPath'); requireArg(args.path, 'files/path-required', 'upload 需要 path（板端目标路径）'); return service.uploadFile(dev.id, args.localPath, args.path) }
      requireArg(args.path, 'files/path-required', 'download 需要 path（板端源路径）')
      requireArg(args.localPath, 'files/path-required', 'download 需要 localPath')
      return service.downloadFile(dev.id, args.path, args.localPath)
    },
  })

  register({
    name: 'rdk_vnc',
    description: '控制开发板的远程桌面（VNC）。仅支持 RFB 3.3/3.7/3.8、None/VNCAUTH 安全类型、Raw/Hextile/ZRLE/CopyRect/DesktopSize 编码；不支持 Tight/VeNCrypt（及 TLS/JPEG）。action: prepare（检查板端是否安装/运行了 x11vnc 或 VNC 服务及桌面环境，只读）| start（通过 SSH 隧道连接板端 5900-5905 上的 VNC 服务，密码是 VNC 口令，不是 SSH 密码；握手失败返回 error.code=rdk/vnc-error）| stop | screenshot（截取当前画质的一张 JPEG，返回 { jpeg(base64), width, height, quality, bytes }，便于你“看见”板端桌面）| mouse（相对坐标点击/移动/拖动；拖动用 drag_start → move… → drag_end）| key（输入按键，X11 keysym，例如 Return=0xff0d）| type（输入一段文本，仅 ASCII 可打印字符）| clipboard（同步文本到板端剪贴板）。使用鼠标/键盘前先 screenshot 确认画面与坐标；坐标是相对于当前远程桌面分辨率的 VNC 像素坐标。',
    parameters: {
      action: { type: 'string', required: true, enum: ['prepare', 'start', 'stop', 'screenshot', 'mouse', 'key', 'type', 'clipboard'], description: '要执行的动作' },
      device: DEVICE_ARG,
      password: { type: 'string', description: 'VNC 口令（start 时可能需要；也可由用户在面板中填写）' },
      quality: { type: 'number', description: 'JPEG 画质 15-95，默认 70（start 时生效）' },
      x: { type: 'number', description: 'mouse：VNC 像素 x' },
      y: { type: 'number', description: 'mouse：VNC 像素 y' },
      button: { type: 'string', description: 'mouse：move（仅移动）| left | right | middle | doubleclick | drag_start（按下并记录起点，配合 move）| drag_end（移动到终点并松开）', enum: ['move', 'left', 'right', 'middle', 'doubleclick', 'drag_start', 'drag_end'] },
      keysym: { type: 'number', description: 'key：X11 keysym，例如 0xff0d 回车、0x20 空格' },
      text: { type: 'string', description: 'type/clipboard：要输入的文本' },
      up: { type: 'boolean', description: 'key：true 表示松开按键，默认按下并松开' },
    },
    output: output((v) => {
      if (!v || v.ok === false) return JSON.stringify(v)
      if (!v.jpeg) return v
      const shown = { ...v, jpeg: v[IMAGE_REF_KEY] ? `<${v.bytes} bytes JPEG — attached as an image block for vision-capable models; base64 omitted from the text>` : `<${v.bytes} bytes JPEG — base64 omitted from the text renderer; no attachment store was available, use the canonical value to save the screenshot` }
      delete shown[IMAGE_REF_KEY]
      return shown
    }, (v) => imageBlocksFor(v)),
    async execute(args) {
      const a = args.action
      requireAction('rdk_vnc', a, ['prepare', 'start', 'stop', 'screenshot', 'mouse', 'key', 'type', 'clipboard'])
      const dev = resolveDevice(args.device)
      if (a === 'prepare') return service.vncPrepare(dev.id)
      if (a === 'start') {
        const v = await service.startVnc({ deviceId: dev.id, password: args.password, quality: args.quality })
        if (v && v.state === 'error') throw codedError('rdk/vnc-error', v.error || `VNC 会话启动失败（${v.deviceId || dev.id}）`)
        return { vnc: v }
      }
      if (a === 'stop') return { ...service.stopVnc(dev.id) }
      if (a === 'screenshot') {
        const shot = await service.vncScreenshot(dev.id, { quality: args.quality })
        // Persist the JPEG through the Host attachment store so the renderer can attach a real image block.
        const store = getAttachmentStore(service)
        if (store) {
          try {
            const [ref] = await store.saveImages([{ data: new Uint8Array(Buffer.from(shot.jpeg, 'base64')), mediaType: 'image/jpeg', name: `rdk-vnc-${dev.id}.jpg` }])
            // Plain JSON field (the Host snapshots tool values as lossless JSON — Symbol-keyed or non-enumerable
            // properties would make the whole tool result invalid). The renderer turns it into an image block.
            if (ref) shot[IMAGE_REF_KEY] = ref
          } catch { /* best effort: the screenshot is still returned as base64 in the canonical value */ }
        }
        return shot
      }
      const connected = () => {
        const s = service.vncSessions.get(dev.id)
        if (!s || s.state !== 'connected') throw codedError('vnc/not-connected', 'VNC 未连接。先调用 rdk_vnc start 并确认会话已连接。')
        return s
      }
      if (a === 'mouse') {
        const s = connected()
        const b = args.button || 'left'
        if (!['move', 'left', 'right', 'middle', 'doubleclick', 'drag_start', 'drag_end'].includes(b)) throw codedError('rdk/invalid-argument', 'button 必须是 move | left | right | middle | doubleclick | drag_start | drag_end')
        if (b !== 'drag_end' && b !== 'move' && b !== 'drag_start') { if (typeof args.x !== 'number' || typeof args.y !== 'number' || !Number.isFinite(args.x) || !Number.isFinite(args.y) || args.x < 0 || args.y < 0) throw codedError('rdk/invalid-argument', 'mouse 需要非负数值参数 x、y（VNC 像素坐标）') }
        if (args.x !== undefined && (typeof args.x !== 'number' || !Number.isFinite(args.x) || args.x < 0)) throw codedError('rdk/invalid-argument', 'x 必须是非负数字（VNC 像素坐标）')
        if (args.y !== undefined && (typeof args.y !== 'number' || !Number.isFinite(args.y) || args.y < 0)) throw codedError('rdk/invalid-argument', 'y 必须是非负数字（VNC 像素坐标）')
        const x = Math.round(Number(args.x) || 0), y = Math.round(Number(args.y) || 0)
        if (b === 'move') {
          if (s.drag) {
            // Drag in progress: interpolate the pressed pointer from the anchor to (x,y), keeping mask=1.
            const from = s.drag
            const steps = 4
            for (let i = 1; i < steps; i++) {
              const ix = Math.round(from.x + (x - from.x) * (i / steps))
              const iy = Math.round(from.y + (y - from.y) * (i / steps))
              s.vnc.sendPointer(1, ix, iy)
            }
            s.vnc.sendPointer(1, x, y)
          } else s.vnc.sendPointer(0, x, y)
        }
        else if (b === 'left') { s.vnc.sendPointer(1, x, y); await new Promise(r => setTimeout(r, 60)); s.vnc.sendPointer(0, x, y) }
        else if (b === 'right') { s.vnc.sendPointer(4, x, y); await new Promise(r => setTimeout(r, 60)); s.vnc.sendPointer(0, x, y) }
        else if (b === 'middle') { s.vnc.sendPointer(2, x, y); await new Promise(r => setTimeout(r, 60)); s.vnc.sendPointer(0, x, y) }
        else if (b === 'doubleclick') { for (let i = 0; i < 2; i++) { s.vnc.sendPointer(1, x, y); await new Promise(r => setTimeout(r, 40)); s.vnc.sendPointer(0, x, y); await new Promise(r => setTimeout(r, 80)) } }
        else if (b === 'drag_start') { s.drag = { x, y }; s.vnc.sendPointer(1, x, y) }
        else if (b === 'drag_end') {
          if (s.drag) {
            // Confirm the pressed anchor, move (still pressed) to the release point, then release.
            s.vnc.sendPointer(1, s.drag.x, s.drag.y)
            s.vnc.sendPointer(1, x, y)
            s.vnc.sendPointer(0, x, y)
          } else { s.vnc.sendPointer(1, x, y); await new Promise(r => setTimeout(r, 60)); s.vnc.sendPointer(0, x, y) }
          s.drag = null
        }
        else throw codedError('rdk/invalid-argument', `rdk_vnc mouse 不支持 button=${JSON.stringify(b)}`)
        return { action: 'mouse', button: b, x, y }
      }
      if (a === 'key') {
        const s = connected()
        if (typeof args.keysym !== 'number' || !Number.isFinite(args.keysym) || args.keysym < 0) throw codedError('rdk/invalid-argument', 'key 需要数值参数 keysym（X11 keysym，例如 Return=0xff0d、空格=0x20）')
        const ks = Number(args.keysym) >>> 0
        if (args.up === true) s.vnc.sendKey(ks, false)
        else if (args.up === false) s.vnc.sendKey(ks, true)
        else { s.vnc.sendKey(ks, true); await new Promise(r => setTimeout(r, 50)); s.vnc.sendKey(ks, false) }
        return { keysym: ks }
      }
      if (a === 'type' || a === 'clipboard') {
        const s = connected()
        const txt = String(args.text ?? '').slice(0, 4000)
        if (a === 'clipboard') { s.vnc.sendCutText(txt); return { sent: txt.length } }
        let typed = 0, skipped = 0
        for (const ch of txt) { const ks = charToKeysym(ch); if (!ks) { skipped++; continue } s.vnc.sendKey(ks, true); await new Promise(r => setTimeout(r, 25)); s.vnc.sendKey(ks, false); await new Promise(r => setTimeout(r, 20)); typed++ }
        return { typed, skipped }
      }
      // (unreachable: requireAction above rejects unknown actions)
    },
  })

  register({
    name: 'rdk_shell',
    description: '在开发板上打开/读写一个持久交互式 SSH shell 会话（用于需要保持状态的交互命令，如 top、ros2 topic echo、tish 等）。action: open | read | input | resize | close。open 返回 { id, deviceId }；read 返回自上次读取以来的新输出（已剥离部分 ANSI 控制序列），会话不存在时返回 error.code=rdk/shell-not-found；input 发送文本（可含 \\n、\\x03）；resize 调整行列；close 关闭会话。会话在插件禁用或设备断开时销毁。',
    parameters: {
      action: { type: 'string', required: true, enum: ['open', 'read', 'input', 'resize', 'close'], description: '要执行的动作' },
      device: DEVICE_ARG,
      id: { type: 'string', description: 'open 返回的 shell id（read/input/resize/close 必填）' },
      data: { type: 'string', description: 'input：发送到终端的字符串（可包含 \\n、\\x03 等控制字符）' },
      cols: { type: 'number', description: 'open/resize：列数，默认 140' },
      rows: { type: 'number', description: 'open/resize：行数，默认 36' },
    },
    output: output((v) => (v && v.ok === false ? JSON.stringify(v) : (v && v.data ? { ...v, data: clampText(v.data, 12000) } : v))),
    async execute(args) {
      const a = args.action
      requireAction('rdk_shell', a, ['open', 'read', 'input', 'resize', 'close'])
      if (a === 'open') { const dev = resolveDevice(args.device); return service.shellOpen(dev.id, args.cols || 140, args.rows || 36) }
      if (a === 'read') {
        requireArg(args.id, 'rdk/missing-id', 'rdk_shell read 需要 id（open 返回的 shell id）')
        const r = service.shellRead(args.id)
        if (!r) throw codedError('rdk/shell-not-found', `终端会话不存在或已关闭：${args.id}`)
        return r
      }
      if (a === 'input') {
        requireArg(args.id, 'rdk/missing-id', 'rdk_shell input 需要 id（open 返回的 shell id）')
        service.shellInput(args.id, args.data ?? '')
        return { id: args.id }
      }
      if (a === 'resize') {
        requireArg(args.id, 'rdk/missing-id', 'rdk_shell resize 需要 id（open 返回的 shell id）')
        return service.shellResize(args.id, args.cols || 140, args.rows || 36)
      }
      requireArg(args.id, 'rdk/missing-id', 'rdk_shell close 需要 id（open 返回的 shell id）')
      return service.shellClose(args.id)
    },
  })

  register({
    name: 'rdk_flash',
    description: 'RDK 镜像烧录工具。能力与边界：① RDK X3/X5 支持 TF/SD 卡镜像写入（.img/.img.xz/.img.gz），可先 dryRun 验证整条流水线，再真实写入 ② S100/S100P 是专用 XBurn 流程、S600 是独立 XBurn 手动烧录——本工具不内置这些二进制，只提供能力说明、镜像检查与步骤指引 ③ eMMC 仅提供指引。action: caps（当前平台可用烧录模式）| targets（可移动磁盘/TF 卡列表）| images（扫描到的主机镜像文件）| addDir（把额外镜像目录加入扫描：dir=目录路径）| inspect（检查某个镜像的格式/大小/布局）| start（开始烧录：image 路径 + targetId 目标设备；dryRun=true 只验证不写入；真实写入会清空目标盘，执行前必须先向用户确认目标盘与镜像，并使用 verifyBytes 做回读校验）| cancel（按 jobId 取消进行中的任务）| eject（按 targetId 安全弹出磁盘）。失败时返回 { ok:false, error:{ code, message } }。',
    parameters: {
      action: { type: 'string', required: true, enum: ['caps', 'targets', 'images', 'inspect', 'start', 'cancel', 'eject', 'addDir'], description: '要执行的动作' },
      image: { type: 'string', description: 'start/inspect：镜像文件的绝对路径' },
      targetId: { type: 'string', description: 'start/eject：目标磁盘 id（来自 targets，如 disk4）；真实写入前必须确认它是 TF 卡而不是本机硬盘' },
      board: { type: 'string', description: 'start：板型，默认 auto（从镜像文件名推断）；S 系列会得到 XBurn 指引而不是 dd 写入（error.code=flash/s-series-guard）' },
      dryRun: { type: 'boolean', description: 'start：true 时只验证（读镜像、解压、统计字节），不向磁盘写入任何数据' },
      verifyBytes: { type: 'number', description: 'start：写入完成后回读前 N 字节并比对 sha256，例如 4194304' },
      eject: { type: 'boolean', description: 'start：完成后弹出目标磁盘' },
      jobId: { type: 'string', description: 'cancel：烧录任务 id（start 返回的 job.id）' },
      dir: { type: 'string', description: 'addDir：把额外镜像目录加入扫描（该目录下的 .img/.img.xz/.img.gz 会出现在 images 结果中）' },
    },
    output: output(),
    async execute(args) {
      const a = args.action
      requireAction('rdk_flash', a, ['caps', 'targets', 'images', 'addDir', 'inspect', 'start', 'cancel', 'eject'])
      if (a === 'caps') return service.flashCaps()
      if (a === 'targets') return { targets: service.flashTargets() }
      if (a === 'images') return { images: service.flashImages() }
      if (a === 'addDir') {
        requireArg(typeof args.dir === 'string' && args.dir.trim() !== '', 'rdk/invalid-dir', 'addDir 需要 dir：要加入镜像扫描的目录路径')
        return { images: service.addImageDir(args.dir) }
      }
      if (a === 'inspect') {
        requireArg(typeof args.image === 'string' && args.image.trim() !== '', 'flash/image-required', 'inspect 需要 image：镜像文件的绝对路径')
        return inspectImage(args.image)
      }
      if (a === 'start') {
        requireArg(typeof args.image === 'string' && args.image.trim() !== '', 'flash/image-required', 'start 需要 image：镜像文件的绝对路径')
        const job = await service.flashStart({ image: args.image, board: args.board, targetId: args.targetId, dryRun: !!args.dryRun, verifyBytes: args.verifyBytes, eject: !!args.eject })
        return { job }
      }
      if (a === 'cancel') {
        requireArg(typeof args.jobId === 'string' && args.jobId.trim() !== '', 'rdk/missing-id', 'cancel 需要 jobId（start 返回的 job.id）')
        return { job: service.flashCancel(args.jobId) }
      }
      return service.flashEject(args.targetId)
    },
  })

  register({
    name: 'rdk_ros',
    description: 'RDK 开发辅助（只读）：探测板端 ROS/TROS 环境与 RDK 运行状态。action: env（setup.bash、ROS 发行版与 RMW 环境变量、ros2 命令是否存在）| topics（source 环境后列出 ros2 topic）| nodes（ros2 node list）| hbm（探测 hrt_model_exec、示例模型路径、BPU remoteproc）| logs（内核/启动日志摘要）| network（网络设备、地址、Wi-Fi 列表）。成功返回 { exitCode, stdout, stderr, durationMs }；需要板端已安装相应工具，否则返回明确错误（{ ok:false, error:{ code, message } }）。',
    parameters: {
      action: { type: 'string', required: true, enum: ['env', 'topics', 'nodes', 'hbm', 'logs', 'network'], description: '要执行的动作' },
      device: DEVICE_ARG,
      timeoutMs: { type: 'number', description: '超时毫秒数，默认 20000（topics/nodes 为 30000）' },
    },
    output: output((v) => (v && v.ok === false ? JSON.stringify(v) : { exitCode: v.exitCode, stdout: clampText(v.stdout, 16000), stderr: clampText(v.stderr, 4000), durationMs: v.durationMs })),
    async execute(args) {
      requireAction('rdk_ros', args.action, ['env', 'topics', 'nodes', 'hbm', 'logs', 'network'])
      const dev = resolveDevice(args.device)
      const r = await service.rosAction(dev.id, args.action, args.timeoutMs)
      return { action: args.action, exitCode: r.code, stdout: r.stdout, stderr: r.stderr, durationMs: r.durationMs }
    },
  })

  register({
    name: 'rdk_prompt_for_session',
    description: '为当前用户的 DeepSeek 会话生成一段可直接发送的 RDK 开发提示词（用于把面板里的目标交给 AI 执行）。action: status | setup | deploy | wifi | flash。成功返回 { ok:true, prompt }。',
    parameters: {
      action: { type: 'string', required: true, enum: ['status', 'setup', 'deploy', 'wifi', 'flash'], description: '要生成提示词的场景' },
      device: DEVICE_ARG,
      board: { type: 'string', description: 'flash 场景使用的板型名称，例如 RDK X5 / RDK S100' },
    },
    output: output((v) => (v && v.ok === false ? JSON.stringify(v) : v.prompt)),
    async execute(args) {
      const action = args.action
      requireArg(typeof action === 'string' && action !== '', 'rdk/invalid-argument', 'rdk_prompt_for_session 需要 action：status | setup | deploy | wifi | flash')
      requireAction('rdk_prompt_for_session', action, ['status', 'setup', 'deploy', 'wifi', 'flash'])
      const dev = args.device ? resolveDevice(args.device) : null
      return { prompt: buildSeedPrompt(action, dev, args.board) }
    },
  })

  return { names: tools, dispose: () => { for (const d of disposers.splice(0)) { try { d() } catch { /* ignore */ } } } }
}

function charToKeysym(ch) {
  const code = ch.codePointAt(0)
  if (code === 10 || code === 13) return 0xff0d
  if (code === 9) return 0xff09
  if (code === 8) return 0xff08
  if (code === 27) return 0xff1b
  if (code >= 0x20 && code <= 0x7e) return code
  return null
}
