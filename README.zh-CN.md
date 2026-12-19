# RDK Workbench · `dsh-rdkstudio`

**面向地瓜机器人（D-Robotics）RDK 开发板的 AI 原生工作台，以 DeepSeek Harness（DSH）插件形式交付。**
它把开发板接入、系统镜像烧录、VNC 远程桌面、终端、文件与 ROS/TROS 开发放在一个地方——并把**同一套能力**作为工具交给 DeepSeek：你可以点界面，也可以直接说目标。

**版本** 1.1.0 · **许可** [MIT](LICENSE) · **要求** DeepSeek Harness `0.3.0-rc.3`（声明 `engines.dsh: ^0.3.0-rc.3`）· 开发环境 Node `>=20.14`。

> **1.1.0 形态**：RDK 工作台现在**融入对话页** —— 不再是一个独立应用：没有左侧栏入口、不替换主面板。右侧栏「开始」页卡片 + 输入框旁的「开发板」芯片 + 右侧栏页签；Host 引擎、路由与 11 个 `rdk_*` 工具不变。

> 本文件为中文版首页；逐项操作说明见 [docs/USAGE.md](docs/USAGE.md)。以下各节为中文摘要，完整细节与英文版 [README.md](README.md) 等价。

## 为什么做它

传统 RDK Studio 式工具是给人点菜单的桌面软件。RDK 工作台保留有用的部分（设备管理、烧录向导、远程桌面、终端、文件、RDK 开发辅助），但把**智能体当成一等用户**：

- **一个引擎，两个调用方**：工作台里每个按钮调用的 Host 服务与 `rdk_*` 智能体工具是同一套。DeepSeek 可以在会话里接入板子、体检、执行命令、截取桌面、取回文件；你也可以在工作台里看着并接手。
- **为真板而生**：板型、系统、内核、内存、磁盘、ROS/TROS 环境、VNC 组件、BPU 工具链经 SSH 自动探测，覆盖 RDK X3 / X5 / S100 / S100P / S600 与通用 Linux 主机。
- **关键处有护栏**：真实 TF 写卡拒绝内置盘与 S 系列板卡，支持试运行与可选回读校验；S 系列 XBurn 与 eMMC 只给指引、绝不静默 `dd`。写入前必须输入目标磁盘 id 确认。
- **凭据留在本机**：SSH 密码/私钥只存在 `$DSH_HOME/rdkstudio/state.json`（权限 0600），不会出现在对话、工具结果、日志或 API 响应里。界面与 API 走 DSH 自己的已认证 `/api/rdkstudio` 路由。

## 你会得到什么（1.1.0 —— 融入对话页）

你仍然待在普通的 DSH 对话页里。插件只在它上面加了三样小东西：

1. **右侧栏卡片 + 页签**：打开右侧栏后，「开始」页在内置的 Workspace files / New terminal / Browser 之后多出：

   | 卡片 | 打开后在这个右侧栏里做什么 |
   |---|---|
   | **RDK flash / 烧录镜像** | TF/SD 烧录向导：介质矩阵（**TF/SD 可执行** · eMMC 指引 · **S100/S100P XBurn** 指引 · **S600 XBurn** 指引）；① 扫描/选镜像 + 只读检查（格式、布局、板型提示）→ ② 可移动目标卡列表 → ③ 板型提示、回读校验、**试运行**或输入磁盘 id 确认后真实写入，实时进度/速度/ETA/日志/取消，完成后显示已校验字节数。 |
   | **RDK terminal / 终端** | xterm.js 交互式终端，接入板端持久 SSH shell（按设备、可多标签）。 |
   | **Board files / 板端文件** | SFTP 浏览：路径栏、目录、预览/编辑/保存（预览被截断时只读）、上传本机→板端、下载板端→本机。 |
   | **RDK desktop / 远程桌面** | 内置 RFB/VNC 客户端，经设备 SSH 连接 `direct-tcpip` 隧道直连（不新增端口）：VNC 口令、画质滑块、适应窗口/原始大小、只看不操作、剪贴板文本、Ctrl+Alt+Del、键鼠；板端 VNC 环境检查。RFB 3.3/3.7/3.8 · None/VNCAUTH · Raw/Hextile/ZRLE/CopyRect/DesktopSize（不支持 Tight/JPEG、VeNCrypt/TLS、多显示器）。 |

   页签打开在**右侧栏内部**（拖动/浮动/全屏用 DSH 自带控件），左侧对话仍然可见。四张 RDK 卡片排在内置卡片之后，默认「开始」页仍以内置的文件/终端/浏览器为先，RDK 是增量。

2. **输入框旁的「开发板」芯片**：对话输入框工具行左侧的 `选择开发板`（有设备时显示设备名）芯片。点开是一个浮层菜单：切换当前开发板、连接/断开/重连、重新体检、**编辑**（名称、端口、用户名、密码/私钥、手动板型）、**清除本机凭据**、移除、**添加开发板**（带密码显隐、校验、已保存但连接失败的重试），以及打开四个 RDK 页签的快捷入口。菜单渲染在整帧的 overlay 根上，不会被输入框裁切。

3. **整帧浮层**：设备表单、确认框（移除 / 清除凭据 / 烧录写入）与 toast 在 shell 的 overlay 座位里，不在页签内部。

以上共享同一份设备状态：在芯片里选的开发板会同步到所有 RDK 页签（页签顶部显示设备、状态与快速重连）；离线设备显示重新连接而不是一个死界面。烧录不需要先选设备（本机动作，照常可用）；另外三个页签在无设备时显示「选择开发板」空态与添加按钮。

**1.1.0 去掉了什么**：左侧栏的 **RDK Workbench / RDK 工作台** 入口与七页签整页主面板（概览 / 设备 / 烧录 / 远程桌面 / 终端 / 文件 / RDK 开发），以及面板内的 AI 输入框。概览里的设备与凭据管理合并进「开发板」芯片，体检档案在菜单与「编辑」里看；「让 DeepSeek 来做」就是普通对话输入框 + `rdk_*` 工具。Host 引擎、`/api/rdkstudio/*` 路由、WebSocket 协议、11 个工具与已保存设备**完全不变**。

### DeepSeek 的十一个 `rdk_*` 工具

成功返回 `{ ok: true, … }`，失败返回 `{ ok: false, error: { code, message } }`；启用插件时注册，停用时撤销。完整参数表见 [README.md](README.md) 的 *DeepSeek tools* 表与 [docs/USAGE.md](docs/USAGE.md#4-对-deepseek-说什么提示词配方)。

| 工具 | 用途 |
|---|---|
| `rdk_guide` | 按板型族与主题取官方手册要点（flash / connect / vnc / dev / all）。 |
| `rdk_devices` | `list` / `add`（host、port、username、password 或 privateKey、name）/ `select` / `remove` / `probe`；设备引用可用 id、名称或 IP。 |
| `rdk_connect` | `connect` / `disconnect` / `status`；错误分类 `ssh/auth-failed|timeout|refused|dns|connect-failed`。 |
| `rdk_status` | 只读全量探针 → 设备档案。 |
| `rdk_exec` | SSH 执行单条命令：`timeoutMs`、`cwd`、`sourceTros:true`（source 板端 TROS setup）；返回退出码/stdout/stderr。 |
| `rdk_files` | `list` / `read` / `write` / `upload` / `download`（SFTP）。 |
| `rdk_vnc` | `prepare` / `start` / `stop` / `screenshot`（返回 base64 JPEG）/ `mouse`（move、left、right、middle、doubleclick、drag_start→move→drag_end，拖动会发送插值的中间移动）/ `key` / `type` / `clipboard`。 |
| `rdk_shell` | `open` / `read` / `input` / `resize` / `close` 持久交互 shell。 |
| `rdk_flash` | `caps` / `targets` / `images` / `inspect` / `addDir` / `start`（dry-run 或真实；`verifyBytes`、`board`、`eject`）/ `cancel` / `eject`；S 系列 TF dd 写入被拒并给 XBurn 指引。 |
| `rdk_ros` | `env` / `topics` / `nodes` / `hbm` / `logs` / `network` 只读诊断。 |
| `rdk_prompt_for_session` | 生成可直接发送的目标提示词（status / setup / deploy / wifi / flash）。 |

**示例说法**：「用 rdk_status 给当前设备做一次完整体检」「用 rdk_ros env/topics/nodes/hbm 查一遍并解释」「rdk_vnc prepare 检查板端 VNC 环境，然后 start 并截图告诉我屏幕上是什么」「用 rdk_exec 在 source 好 TROS 的环境里列出 ros2 包和话题」「用 rdk_flash 看看本机烧录模式/镜像，真实写入前先试运行给我看」。也可以点面板里的 AI 指令框和快捷 chips 自动生成。

## 安装

**要求**：DSH Desktop 或 Web 版本 **`0.3.0-rc.3`**（`engines.dsh: ^0.3.0-rc.3`，其他版本会被插件管理器以 `incompatible-version` 拒绝）；能通过 SSH 访问开发板（默认 22，可改端口）。运行时依赖 `ssh2`、`ws`、`jpeg-js` 已在 `package.json` 声明，无需全局安装。

### A. 从本地目录或 tarball（现在就能用）

```bash
git clone https://github.com/QiaolongLi1201/dsh-rdkstudio.git
cd dsh-rdkstudio
npm ci
```

然后任选其一：
- **DSH 应用里**：Plugins → **Add plugin** → 选择本地目录 `/abs/path/to/dsh-rdkstudio`；
- **命令行**：`dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio`；
- **让智能体调用**：`plugin_manager` 工具 `action: "install_bundle"`, `target: "/abs/path/to/dsh-rdkstudio"`。

若安装完成但行未激活：Plugins 里打开 **RDK Workbench** 开关（或 `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`）。成功后，在任意对话页打开**右侧栏**：它的「开始」页显示 RDK 烧录 / RDK 终端 / 板端文件 / RDK 桌面四张卡片，输入框旁出现「开发板」芯片，新会话可用十一个 `rdk_*` 工具；数据在 `$DSH_HOME/rdkstudio/`（默认 `~/.dsh/rdkstudio/state.json`）。

> **从 0.1.0（旧本地链接 `@local/dsh-rdkstudio`）迁移**：先移除旧 bundle（`plugin_manager remove_bundle target: "@local/dsh-rdkstudio"` 或 Plugins 里移除），再按上面安装 `dsh-rdkstudio`。已保存设备保留（同一数据目录）。

### B. 从 GitHub（仓库已公开）

```bash
dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#825733b4fd2d5c3c85dd7d463a8bd017e9ef4be7"
```

（这是 v1.1.0 的发布代码提交；`v1.1.0` 标签只比它多一个文档提交；Release 页面：https://github.com/QiaolongLi1201/dsh-rdkstudio/releases ）

或在 DSH Desktop：Plugins → Add plugin → 粘贴同样的 `git+https://…` spec。生产用户不要依赖 `link:` 本地开发目录。

### C. 从 npm（包已就绪；发布需维护者登录）

包名 `dsh-rdkstudio`、版本 `1.1.0`。维护者发布后：`dsh plugin --profile desktop add dsh-rdkstudio@1.1.0`。在本机 `npm whoami` 未登录之前不会声称已发布到 npm（目前 `npm view dsh-rdkstudio` 为 404）。维护者步骤见 [RELEASING.md](RELEASING.md)。

### 启用 / 停用 / 卸载

- **停用**：Plugins → RDK Workbench → Off。RDK 卡片、开发板芯片、浮层、`/api/rdkstudio/*` 路由与全部 `rdk_*` 工具立即移除；进行中的 SSH/VNC/shell 会话被关闭；已保存设备保留。
- **卸载**：`plugin_manager remove_bundle target: "dsh-rdkstudio"`（或 Plugins → Remove）。要彻底删除已保存凭据再删 `$DSH_HOME/rdkstudio/`。

## 30 秒上手

1. 打开任意对话（或新会话），展开**右侧栏**（对话页右上角 `Open right sidebar`）。「开始」页在内置卡片之后会看到 **RDK flash / 烧录镜像**、**RDK terminal / 终端**、**Board files / 板端文件**、**RDK desktop / 远程桌面**。
2. 点输入框旁的**开发板**芯片 → **添加开发板**：填 IP / 主机名、端口、用户名、密码（官方镜像常见 `root` / `root`，改过填实际值）。凭据只保存在本机。点「添加并连接」：保存并连接，然后只读 SSH 探针填出档案（RDK S600 · Ubuntu 24.04.5 · Cortex-A78AE ×18 · 24 GB · TROS/ROS 2 Jazzy · x11vnc · `hrt_model_exec` …）。
3. 选卡片使用：**RDK flash** 烧 TF 卡（先试运行）、**RDK terminal** 开终端、**Board files** 浏览板端文件、**RDK desktop** 开 VNC（经 SSH 隧道）。或者直接在普通对话输入框说目标，让 DeepSeek 用 `rdk_*` 工具（如「用 rdk_status 给当前设备做一次完整体检」）。

逐项操作见 [docs/USAGE.md](docs/USAGE.md)（中文）与 [docs/USAGE.en.md](docs/USAGE.en.md)（英文）。

## 已验证状态（如实，按版本）

- **自动化测试**：`npm test`，**71 个用例**在 Node 25 与 Node 20.20 均 71/71 通过。覆盖：RFB/VNC 客户端协议（None/VNCAUTH、Raw/Hextile/整连接持久 zlib 流的 ZRLE/CopyRect/DesktopSize、像素级断言、JPEG）、烧录引擎（试运行、gzip 镜像写 fixture 并回读 sha256——含非块对齐校验长度、取消即停写、S 系列含从镜像名自动推断的拒绝规则）、板型推断、损坏/恶意形状状态文件恢复、设备凭据卫生、`updateDevice` 端口与重复添加凭据语义、并发连接合并、HTTP API + WebSocket 实时事件、**真实 ssh2 客户端↔服务端端到端**（含经隧道 VNC、WS 的 JPEG 帧、指针/按键）、十一个工具契约（JSON Schema 参数、成功/失败信封、拖动插值、addDir、截图经附件库成为**真实图像块**交给模型）、i18n 字典一致性、各页签 React 服务端渲染冒烟。
- **真板验证（RDK S600 沙箱：Ubuntu 24.04.5、TROS/ROS 2 Jazzy、x11vnc 0.9.16）**：最终代码上重跑 `validate-sandbox.mjs` **21/21 步**（含 20 个验证步骤与总结项）与 `run-cases.mjs` **8/8 案例**通过（接入与体检识别 `rdk-s600`、`rdk_exec`+TROS、`rdk_ros`、交互 shell、SFTP 读写与 256 KiB 往返一致、经 SSH 隧道 VNC 1024×640 ZRLE+JPEG 截图、YOLO11n BPU `4.8 ms/frame` 并取回带框图、合成 `.img.gz` 试运行）。真板暴露并修复了 6 个 mock 未发现的问题（Jazzy 识别、SFTP 目录属性、`/usr/hobot/bin`、ZRLE 整连接持久 zlib 流、异步 ZRLE 收尾竞态、x11vnc 首帧延迟）。
- **真实浏览器验证（隔离 profile 的 DSH Web 0.3.0-rc.3 + 浏览器自动化，1.1.0 对话页布局）**：`npm run verify:ui` → **30/30** 通过：对话页未被替换、没有左侧栏 RDK 入口；输入框旁出现开发板芯片，浮层菜单完整落在视口内；右侧栏「开始」页 6 张卡片顺序正确（2 内置 + 4 RDK）；四张卡片各自在**右侧栏内部**打开页签（烧录：4 介质矩阵、试运行、S100 XBurn 指引；终端/文件/桌面：可操作的无设备空态）；添加设备对话框空主机校验（aria-invalid + 焦点）、密码显隐、Esc 关闭；新开 `--color-scheme light` 浏览器会话下亮色强调色重取（白字 on `#3762bc` = 5.78:1；暗色 8.12:1）；刷新后恢复右侧栏页签；经宿主 locale 切**简体中文**真实渲染（选择开发板、RDK 烧录/RDK 终端/板端文件）；英文 0 CJK；0 console error。12 张截图在 `docs/validation/ui/`。
- **干净环境安装验证**：`npm run verify:install` → **18/18**：`npm pack`（36 项，236.9 kB）→ 解包 → 安装运行时依赖 → `dsh plugin --profile <tmp> add <解包目录>` → 启动隔离 DSH Web → 未认证 GET/WS 均 401 → owner 认证后 200/WS 推 state、版本 1.0.0 → 卸载干净。
- **独立代码审查（两轮）**：只读 reviewer 第一轮给出「不通过」（文档未提交；默认 `board:"auto"` 可绕过 S 系列保护；PRD 一行仍含真实沙箱域名；截图 base64 被文本渲染器丢弃；`updateDevice` 忽略 `port`；重复添加忽略新密码；标为中文的截图实为英文；非块对齐 `verifyBytes` 误报校验失败）。全部修复后第二轮又发现两处阻断并已修复：① 截图附件引用曾用 Symbol 属性携带，而 DSH 的 lossless-JSON 快照会拒绝任何 Symbol 自有键（真实工具调用会失败）→ 改为普通字符串字段 `imageAttachment`，并用从 DSH 0.3.0-rc.3 应用包中取出的真实 `dsh-util-values` 模块验证快照通过、渲染得到 `{type:'image', attachment}` 图像块；② 真实板 hostname 与端口仍残留在 7 个跟踪文件且扫描器模式未覆盖 → 全部改为占位符并扩充扫描器（回归测试在运行时构造违禁样本，证明能被抓出）。回归测试现 **71 个**（Node 25 与 Node 20.20 均全过），证据重新生成；详见 `docs/VERIFICATION.md` §7–§8。
- **未验证 / 边界**：未做**实体 TF 卡**写入（仅普通文件 fixture 与合成 `.img.gz` 试运行；真实写入需 DSH 进程有原始设备权限）；`.img.xz` 未在最近真板验证中实跑；无 **X3/X5/S100/S100P 实板**（证据来自 S600 沙箱与 mock）；S100/S100P/S600 的 XBurn 与 eMMC 仅指引（不内置/不执行厂商二进制）；沙箱 VNC 画面来自验证用 Xvfb+xclock（无物理显示器），输入字节级断言来自 mock，真板仅验证输入后会话保持连接且持续收帧；浏览器自动化未在真实画布上交互式绘制终端/VNC；SSH 主机密钥首次连接未做校验（见 SECURITY.md）；浏览器自动化未在真实画布上交互式绘制终端/VNC；SSH 主机密钥首次连接未做校验（见 SECURITY.md）；**npm 发布**尚未执行（`npm view dsh-rdkstudio` 仍为 404，需维护者 `npm login` 后 `npm publish`）；GitHub 仓库与 `v1.0.0` Release 已上线，**GitHub Actions 首次运行**（Node 20/22/24/25 四档）已在 main 上全部通过；VNC 不支持 Tight/JPEG、VeNCrypt/TLS、多显示器；DSH 插件 API 基于 `0.3.0-rc.3`，新版本可能需要适配。

## 安全与隐私

见 [SECURITY.md](SECURITY.md)：凭据只在 `$DSH_HOME/rdkstudio/state.json`（0600）；响应只给 `hasSecret`；插件 HTTP/WS 路由只允许 DSH owner 认证（未认证 401）；VNC 走 SSH 隧道；写板/写盘类工具提示先向用户确认副作用。请勿在 issue 里贴密码、私钥、固件或内网地址。

## 贡献、行为准则、发布

[CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [RELEASING.md](RELEASING.md) · [CHANGELOG.md](CHANGELOG.md)。`npm ci && npm test` 起步；改 `src/client/*.js` 后 `node scripts/build-client.mjs` 重建 `client.js`，构建须幂等。

## 第三方

随包 vendor：xterm.js 5.5.0 + @xterm/addon-fit 0.10.0（MIT，见 `vendor/LICENSE`）；运行时依赖 ssh2 (MIT)、ws (MIT)、jpeg-js (BSD-3-Clause)；仅开发时 React 19 (MIT)。完整清单：[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 许可

[MIT](LICENSE) © 2026 Qiaolong Li
