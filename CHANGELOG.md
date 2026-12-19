# Changelog

All notable changes to **dsh-rdkstudio** (RDK Workbench, a DeepSeek Harness plugin) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/). Version numbers are explained for this plugin in [RELEASING.md](RELEASING.md).

## [1.1.0] - 2026-12-19

**布局重做：工作台从「独立全屏面板」改为「融入 DSH 对话页」**。用户反馈 1.0.0 把整个主区域换成七页签工作台、与日常对话割裂，而 DSH 的对话页本身已经有右侧栏 / 终端 / 文件入口。1.1.0 不再新增应用级入口，而是把 RDK 能力放进对话页里：

### Changed（布局，Breaking for UI only）

- **移除** 左侧栏 `RDK Workbench` 入口、`main` 七页签整页主面板，以及面板内的 AI 输入框/概览/设备/开发页签。
- **新增** 右侧栏四个 tab 类型（`ctx.sidebarRightTabs.register` + `sidebar.right.pane.tab` 槽位）：`rdk-flash`、`rdk-terminal`、`rdk-files`、`rdk-vnc`；「开始」页在 Workspace files / New terminal / Browser 之后多出四张卡片（order 40–43），点开在**右侧栏内部**打开页签（DSH 自带的拖动、分栏、浮动、全屏、关闭照常可用），左侧对话保持可见。
- **新增** 对话输入框工具行左侧的「开发板」芯片（`conversation.input.left`）：显示当前开发板/状态，点开为浮层菜单——设备切换、连接/断开/重连、重新体检、编辑、清除本机凭据、移除、添加开发板，以及四个页签的快捷入口；菜单在整帧 overlay 根里渲染，不会被输入框裁切。
- **新增** 整帧 overlay 根（`shell.overlay`）：设备表单（添加/编辑）、移除 / 清除凭据 / 烧录写入确认框、toast，以及开发板菜单。
- 所有 RDK 页签顶部有设备条（设备名/状态/重连/管理）；无设备或离线时给出可操作空态；WebSocket 状态横幅（重连/放弃/加载错误）显示在页签内。
- 编辑器/终端/VNC 视图改为紧凑的右侧栏布局（≈380–480px），样式仍使用 `--rdk-*` 派生色板与宿主 token（亮/暗主题、中/英文）。
- `package.json` 的 `dsh.client.inject` 改为 `dsh-client-connection` + `dsh-client-ui-sidebar-right`；Client 模块 `inject` 增加 `sidebarRight`、`sidebarRightTabs`。
- **不变**：Host 引擎（`lib/`）、`/api/rdkstudio/*` 路由、WebSocket 协议、11 个 `rdk_*` 工具、状态文件与已保存设备、凭据规则、烧录护栏、VNC 能力范围。

### Fixed

- 1.1.0 开发中发现的「远程桌面…」菜单项 tab kind 写错（`rdk-desktop` → 正确为 `rdk-vnc`）——菜单与页签 kind 统一由 `TAB_KINDS` 单一映射生成，并加测试。
- i18n 文案里仍指向旧「概览 / 设备页 / 顶部按钮」的提示改为指向「开发板」芯片/菜单；清理了随旧页签下线的 100+ 个 i18n 键（zh/en 各 361 键，键集完全一致、无未使用键）。
- 设备表单占位符（`hero.ipPlaceholder` 等）在清理后缺失的问题已修复。

### Added

- `docs/validation/ui/` 重新生成：v1.1.0 对话页布局的 30 项真实浏览器断言与 12 张截图（Start 卡片、页签内视图、芯片菜单、设备表单/校验/Esc、亮/暗主题、中/英）。
- `scripts/ui-verify.mjs` 重写为「对话页内」验证（不再查找左侧栏入口/主面板）；亮色主题改在 `--color-scheme light` 的新浏览器会话中验证。
- `test/client-smoke.test.mjs` 重写为 12 个针对右侧栏 tab 类型/槽位/视图/芯片/菜单/overlay 的 SSR 断言（含 `TAB_KINDS` 契约、多设备隔离、离线空态、WS 横幅、密钥不回显）。
- `docs/DETAIL*.md`、`docs/USAGE*.md`、README 双语改为 1.1.0 形态；`docs/VERIFICATION.md` 增加 1.1.0 验证节。

### Verification（1.1.0）

- `npm test`：**71 / 71**（Node 25.9.0 与 Node 20.20.2）；`check:syntax` 0 错、`check:tokens` 0 unknown、`check:contrast` 亮/暗通过、`check:secrets` 0 命中。
- `npm run verify:ui`：**30 / 30**（隔离 DSH Web 0.3.0-rc.3 + agent-browser）：对话页未被替换；无左侧栏 RDK 入口；输入框旁芯片存在；Start 页 6 张卡片（内置 2 + RDK 4）；四个页签在右侧栏内渲染；芯片菜单不裁切；添加开发板校验/密码显隐/Esc；四页签空态可操作；亮/暗强调色重取；刷新后布局恢复；真实简体中文切换；0 console error。
- `npm run verify:install`：18 / 18（`npm pack` → 隔离 `$DSH_HOME` 安装 → 认证 API/WS → 卸载）。
- 真板验证（RDK S600 沙箱，1.0.0 时的引擎，1.1.0 未改 Host）：21/21 步、8/8 案例（保留在 `docs/VERIFICATION.md`）。
- 未验证：与 1.0.0 相同（实体 TF 写卡、X3/X5/S100/S100P 实板、XBurn/eMMC 实操、物理显示器 VNC、浏览器内交互式终端/VNC 画布、SSH 主机密钥校验）。

## [1.0.0] - 2026-12-19

首个公开发布版本。包名由本地原型 `@local/dsh-rdkstudio` 更名为 **`dsh-rdkstudio@1.0.0`**，以 **MIT** 许可发布；`package.json` 为包名与版本号的唯一来源（Host 入口、Client bundle id、`cordis.patch.yml` 与 `/api/rdkstudio` 服务版本都由它派生）。数据目录不变（`$DSH_HOME/rdkstudio/state.json`），从 0.1.0 本地链接迁移时已保存设备会保留。

### Added

- **开源治理与发布物料**：`LICENSE`（MIT）、`THIRD-PARTY-NOTICES.md`（vendored xterm.js / addon-fit、ssh2 及其依赖树、ws、jpeg-js、dev-only React）、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md`（Contributor Covenant v2.1）、`RELEASING.md`、`.github/ISSUE_TEMPLATE/`（Bug / 功能建议 / 安装与兼容问题，关闭空白 issue）、`.github/PULL_REQUEST_TEMPLATE.md`、`.github/dependabot.yml`、`.editorconfig`。
- **CI**（`.github/workflows/ci.yml`）：Ubuntu + Node `20.x` / `22.x` / `24.x` / `25.x` 矩阵，运行 `npm ci`、`check:syntax`、`check:tokens`、`check:secrets`、`npm test`、重建 `client.js` 并校验无漂移、`npm pack --dry-run`；不依赖 RDK 板、DSH 安装或任何模型/网络凭据。
- **可复现的测试入口** `scripts/run-tests.mjs`：自行枚举 `test/*.test.mjs`，只在支持 `--test-force-exit` 的 Node 版本上加该参数（Node 20 的 `--test` 不展开带引号的 glob，此前的写法在 Node 20 上会 `Could not find`）。`engines.node` 相应调整为 `>=20.14`。
- **静态检查脚本**：`scripts/check-syntax.mjs`（单进程 VM 语法检查全部 JS 源码）、`scripts/check-css.mjs`（主题 token 审计，`check:tokens`）、`scripts/check-secrets.mjs`（私钥 / 常见 token 形态 / 私有环境标识扫描，`check:secrets`）、`scripts/check-contrast.mjs`（亮/暗两套 `--rdk-*` 配色 WCAG 对比度计算）。
- **界面（7 个页签）**：概览 Overview、设备 Devices、烧录镜像 Flash、远程桌面 Desktop（VNC）、终端 Terminal、文件 Files、RDK 开发 Develop。新增首次使用引导（无设备时的三步 onboarding 与各页空态指引）、表单即时校验与错误恢复（离线/连接失败可重试、已保存但连接失败提示）、错误横幅的  /  语义。
- **凭据与存储透明度**：设备页显示状态文件位置与权限状态（过宽时告警），提供「清除本机凭据 / 清除全部凭据」（设备记录保留，重连需重新填写）；状态文件损坏时备份为 `state.json.corrupt-<时间戳>` 并恢复为空状态。
- **多设备状态隔离**：文件列表/预览/上传下载进度与开发页检查结果按设备分别保存（`files.byDevice` / `dev.byDevice`），切换设备不会串数据，过期响应按请求序号丢弃；终端标签携带所属设备。
- **WebSocket 断线恢复**：有界指数退避重连（最多 6 次），耗尽后界面显示「实时连接已断开 · 重试连接」横幅，可手动重置并立即重连；重连成功后自动重新附着已打开的 VNC 会话。
- **i18n 完整化**：zh / en 字典键集合一致、无空值；面向用户的错误按稳定错误码（`errorText.<code>`）本地化；移除内联 `isZh() ? … : …`；新增 `test/i18n.test.mjs` 与 `test/ws-url.test.mjs` 等回归测试。
- **工具契约与测试**：新增工具契约测试（11 个 `rdk_*` 工具的 schema、成功/失败返回形状）与主机恢复类用例；测试覆盖以 `docs/VERIFICATION.md` 为准。

### Changed

- 包名/插件标识：`@local/dsh-rdkstudio` → `dsh-rdkstudio`；`cordis.patch.yml` 的行 id 仍为 `rdkstudio-workbench`，`name` 为 `dsh-rdkstudio`。`package.json` 去除 `private`，补全 `license`、`author`、`repository`、`homepage`、`bugs`。
- 版本号单一来源：`lib/version.js` 读取 `package.json`；移除旧的重复版本常量。
- **主题色彩体系**：在 `.rdk-page` 上定义自有派生变量 `--rdk-accent / --rdk-accent-strong / --rdk-on-accent / --rdk-accent-soft / --rdk-accent-border` 等，按 DSH 宿主实际主题标记（`html[data-ds-theme-source]`、`body[data-ds-dark-theme]`）与 `prefers-color-scheme` 切换；弹窗/Toast 改用宿主 `bg-layer-1`，不再用灰色 overlay 作底色。
- 工具返回统一为 `{ ok: true, … }` / `{ ok: false, error: { code, message } }`；工具描述与 README 工具矩阵、`locale/*.json` 元数据同步（7 页签 · 11 工具，含 `rdk_prompt_for_session`）。
- `rdk_vnc mouse` 的 `drag_start → move → drag_end` 连续拖拽插值移动；`rdk_flash` 枚举与描述对齐（`addDir`）；`rdk_devices add` 支持 `port`、`privateKey`、`passphrase`、`name`。
- 文档重写/补齐：英文 `README.md` 与中文 `README.zh-CN.md`、`docs/USAGE.md`（与 `docs/USAGE.en.md`）、`docs/DETAIL.md` / `docs/DETAIL.zh.md`、`docs/VERIFICATION.md`；`docs/cases/`、`docs/validation/` 的验证环境标识脱敏为示例占位值。

### Fixed

以下缺陷由**真实浏览器渲染验证**（DSH Web，隔离 profile + 浏览器自动化）与真板复验发现并修复，mock / SSR 阶段未能暴露：

- **暗色主题下主按钮与徽标对比度不足 / 白字白底**：DSH 暗色主题里 `--dsw-alias-brand-primary` 接近白色，不能作为按钮底色配白字；改用派生强调色与 `--rdk-on-accent` 前景色（亮/暗两套配色由 `scripts/check-contrast.mjs` 计算校验）。
- **WebSocket 路径缺少前导 `/`**：传给 `ctx.connection.openWebSocket` 的路径曾为相对形式，导致实时通道静默失败；已改为 `/api/rdkstudio/ws`（浏览器回退路径同样使用绝对路径），并配合断线重连与手动重试。
- **locale 订阅回调**：订阅回调调用了不存在的 `RDKI18N.setLocale()`；改为同步 `_locale` 并触发 store 重渲染。
- **表单校验与错误恢复**：主机名/IP 与端口即时校验、错误提示与焦点/`aria-invalid` 关联；连接失败后保留设备记录并给出可重试的错误态，不残留半成品状态。
- 终端页签在切换设备 / 重新挂载时的可见性与宿主重挂载问题；VNC「只看不操作」的输入屏蔽；文件预览被截断时改为只读以防误覆盖。
- 真板（RDK S600 沙箱）上发现并修复的协议与探针缺陷（详见 `docs/VERIFICATION.md` 与 `docs/CASES.md`）：ROS 2 **Jazzy** 环境探测与 `rdk_ros env`；SFTP 目录判定改用 POSIX `attrs.mode`；`hrt_model_exec` 位于 `/usr/hobot/bin`；**ZRLE 每条连接使用持久 zlib 流**（真实 x11vnc 增量帧不再报 `incorrect header check`）；**异步 ZRLE 完成与 `rectsLeft` 的竞态**；x11vnc 首帧延迟时 `rdk_vnc screenshot` 的重发等待。

### Security

- 凭据只存本机 `$DSH_HOME/rdkstudio/state.json`（文件 `0600`，目录 `0700`，原子写入），API/工具返回只暴露 `hasSecret` 布尔值；VNC 口令不持久化。
- `/api/rdkstudio/*` 与 `/api/rdkstudio/ws` 继续挂在 DSH 的 owner 认证与信任栅栏下（`auth: 'required'`，未认证请求 401），不新增监听端口；VNC 经 SSH `direct-tcpip` 隧道。
- 烧录护栏保持不变：拒绝内置盘、拒绝 S 系列板卡 `dd`、镜像/板型不符拒绝、写入前输入目标磁盘 id 确认、支持 `dryRun` 与可选回读 sha256 校验。
- 新增 `SECURITY.md`（支持 1.0.x、私下报告渠道与响应时限、安全模型与已知限制）与 `npm run check:secrets` 发布卫生扫描。
- **说明**：SSH 连接目前未做主机密钥 pin / `hostVerifier`（见 `SECURITY.md` 的已知限制）；请只在可信网络中使用。

### Verification（截至 2026-12-19）

- **自动化测试**：`npm test`（`node scripts/run-tests.mjs`）在当前代码上通过；用例计数与各套件明细以 [docs/VERIFICATION.md](docs/VERIFICATION.md) 与 CI 日志为准，本文件不写死数字。测试完全在本地运行（mock RFB 服务器、真实 ssh2 客户端 ↔ ssh2 服务端、回环 HTTP + WebSocket、React 服务端渲染），无需开发板或网络凭据。
- **真实 RDK S600 沙箱板**（Ubuntu 24.04.5、TROS/ROS 2 Jazzy、`hrt_model_exec`、x11vnc 0.9.16）：`scripts/validate-sandbox.mjs` **20/20** 步通过；`scripts/run-cases.mjs` **8/8** 案例通过（接入与体检、`rdk_exec`、`rdk_ros` 诊断、持久交互 shell、SFTP 读写/上传下载、经 SSH 隧道的真实 VNC 会话与 JPEG 截图、板端 YOLO11n BPU 推理并取回结果图、本机侧合成 `.img.gz` 的烧录 dry-run）。原始证据与脱敏说明见 `docs/VERIFICATION.md`、`docs/CASES.md`。
- **真实浏览器**：在隔离 profile 的 DSH Web 中用浏览器自动化验证 7 个页签的实际渲染与内容（暗色+英文、亮色、真实简体中文）、校验与导览、WebSocket 重连等，共 22/22 断言通过；截图与断言记录见 `docs/VERIFICATION.md` 及其引用的 `docs/validation/ui/`。
- **环境**：开发与验证机为 macOS 14.5 arm64、DSH `0.3.0-rc.3` Desktop；Node 25.x 用于日常开发；`scripts/run-tests.mjs` 在 Node 20 上的行为见 `docs/VERIFICATION.md`。

### Not verified / Known limitations（如实声明）

- **物理 TF 卡真实写入未验证**：仅在临时目录的普通文件 fixture 与合成的 `.img.gz` dry-run 上走通同一条流；真实写卡需要 DSH 进程对原始设备节点有写权限。`.img.xz` 解压路径未在最后一轮真板验证中实跑（`xz` 可用性由 `rdk_flash caps` 报告）。
- **RDK X3 / X5 / S100 / S100P 实板未验证**：真板证据来自 RDK S600 沙箱 + 协议级 mock。**S100/S100P/S600 的 XBurn 烧录与 eMMC 烧录为指引模式**，没有执行实机烧录，也不内置/调用厂商 XBurn 工具或固件。
- **实体显示器上的 VNC 未验证**：沙箱里的画面来自验证时启动的 Xvfb + xclock；指针/按键字节级到达 RFB 服务端的断言来自 mock，真板上只观察到「输入后会话保持连接、帧持续到达」。
- **VNC 能力边界**：仅支持 RFB 3.3/3.7/3.8 + None/VNCAUTH + Raw/Hextile/ZRLE/CopyRect/DesktopSize；不支持 Tight/JPEG 编码、VeNCrypt/TLS、多显示器。
- **SSH 主机密钥未校验**（无 `hostVerifier` / known_hosts）。
- **npm registry 发布尚未执行**：`dsh-rdkstudio` 在 npm 上尚不存在（`npm view` 404）；发布需要维护者 `npm login` / token，见 `RELEASING.md`。**GitHub 仓库、`v1.0.0` Release 与首次 Actions 运行在发布后均已实际发生**：仓库 `https://github.com/QiaolongLi1201/dsh-rdkstudio`（public）、Release `v1.0.0`（tag 指向 `35a5fe4…`）、CI run `50483220285` 在 Node 20/22/24/25 四档全部 success（见 `docs/VERIFICATION.md` §9）。
- DSH 插件 API 以 `0.3.0-rc.3` 为准；更新版本的 DSH 可能需要适配（按 `RELEASING.md` 的 SemVer 规则，`engines.dsh` 不兼容变更视为 MAJOR）。

## [0.1.0] - 2026-12-19

本地原型（桌面 profile 以 `@local/dsh-rdkstudio` 链接安装，未公开发布），是 1.0.0 的基础。

### Added

- **SSH 设备接入与体检**：密码或 PEM 私钥认证，自动探测板型（RDK X3 / X5 / S100 / S100P / S600 / 通用 Linux）、OS、内核、内存、磁盘、ROS/TROS 环境、VNC 组件、`hrt_model_exec` 等 BPU 工具。
- **主机引擎**：`rdk_exec` 非交互命令（超时、可选 `sourceTros`）、`rdk_shell` 持久交互 shell、`rdk_files` SFTP 浏览/读写/上传/下载、`rdk_vnc` 经 SSH 隧道的 RFB 客户端（None/VNCAUTH；Raw/Hextile/ZRLE/CopyRect/DesktopSize；JPEG 截图）。
- **烧录**：TF/SD 卡镜像检查、可移动目标枚举、dry-run 与真实写入试行（含护栏与可选的 sha256 回读校验）；eMMC 与 S 系列仅指引。
- **工作台界面**：概览/设备/烧录/远程桌面/终端（vendored xterm.js 5.5.0 + addon-fit 0.10.0）/文件/RDK 开发 7 个页签；「交给 DeepSeek」把目标写入新会话草稿。
- **11 个 `rdk_*` 智能体工具**：`rdk_guide`、`rdk_devices`、`rdk_connect`、`rdk_status`、`rdk_exec`、`rdk_files`、`rdk_vnc`、`rdk_shell`、`rdk_flash`、`rdk_ros`、`rdk_prompt_for_session`，与界面共用同一个 `RdkService`。
- **测试**：28 个自动化用例（RFB 协议、主机引擎、HTTP/WS API、真实 ssh2 端到端、React SSR 冒烟）。
- **真板验证**：在 RDK S600 沙箱上 20/20 步、8/8 案例通过，并借此修复了 Jazzy 探测、SFTP 目录属性、`/usr/hobot/bin`、ZRLE 持久 zlib 流、异步 ZRLE 竞态、x11vnc 首帧延迟等缺陷。

### Known limitations of 0.1.0

- 未验证项与 1.0.0 相同（物理 TF 写卡、X3/X5/S100 实板、XBurn / eMMC 实机烧录、实体显示器 VNC）；0.1.0 的界面视觉/主题只经过 SSR 冒烟与静态审计，未经真实浏览器观察——这部分在 1.0.0 中由真实浏览器验证补上并修复了相应缺陷。

[1.0.0]: https://github.com/QiaolongLi1201/dsh-rdkstudio/compare/v0.1.0...v1.0.0
<!-- 0.1.0 为本地原型，未打标签；后续版本发布后在此追加比较链接。 -->