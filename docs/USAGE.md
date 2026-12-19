# RDK 工作台 · 使用手册

> 面向使用者的操作指南：怎么装、怎么连板子、每一页怎么用、对 DeepSeek 说什么话、出问题看哪里。

## 1. 安装、启用、停用

- **位置**：包名 `dsh-rdkstudio`，版本 `1.0.0`，MIT 许可；源码在 `~/Desktop/dsh-rdkstudio`。
- **安装**（任选其一，要求 DSH `0.3.0-rc.3`）：
  - 本地目录：`dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio`，或在 DSH Desktop 的 **Plugins → Add plugin** 选择该目录，或让 DeepSeek 调 `plugin_manager install_bundle target="/abs/path/to/dsh-rdkstudio"`；
  - GitHub 公开后：`dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#<完整40位commit>"`；
  - npm 发布后（维护者登录并 `npm publish` 之后）：`dsh plugin --profile desktop add dsh-rdkstudio@1.0.0`；
  - tarball：`npm pack` 后把生成的 `.tgz` 解包目录用同样方式 `add`。
  - 安装前先在仓库里 `npm ci`（运行时依赖 ssh2/ws/jpeg-js 会装进包目录）。
- **启用**：安装后通常自动启用；若行未激活：打开 DSH → 左下角 **Plugins** → 找到 `RDK Workbench` 并开开关（或 `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`）。看到左侧栏多出 **RDK Workbench / RDK 工作台**（在 Plugins / Automation tasks 之后）即成功。
- **从 0.1.0 迁移**：旧版是 `@local/dsh-rdkstudio` 本地链接。先 `plugin_manager remove_bundle target: "@local/dsh-rdkstudio"`（或 Plugins 中移除），再按上面安装 `dsh-rdkstudio`；`$DSH_HOME/rdkstudio/state.json` 中的已保存设备保留。
- **停用**：关掉同一个开关。面板入口、`/api/rdkstudio` 路由与 11 个 `rdk_*` 工具立刻移除；已保存的设备保留在 `$DSH_HOME/rdkstudio/state.json`，重新启用即恢复。
- **升级源码后**：`node scripts/build-client.mjs` 重新生成 `client.js`（前端），然后在 Plugins 里把该行开关重新点一次（或 `plugin_manager set_plugin include:rdkstudio-workbench enabled:true`）即可热重载，无需重启 DSH。升级前可先跑 `npm test`（70 个用例）。
- **验证安装是否干净**：`npm run verify:install`（npm pack → 隔离 `$DSH_HOME` profile → 认证访问 API/WS → 卸载，18 项断言）；**真实浏览器验证**：`npm run verify:ui`（需 DSH 0.3.0-rc.3 CLI、agent-browser；会启动隔离 DSH Web 并截图，不触碰你的 desktop profile）。
- **要求**：DSH ≥ 0.3.0-rc.3（本机 0.3.0-rc.3）。依赖 `ssh2`、`ws`、`jpeg-js`（已随包安装）；`xz` 仅在做 `.img.xz` 烧录时需要（本机 `/opt/homebrew/bin/xz` 已有）。

## 2. 30 秒上手：把板子变成「AI 可读的设备」

1. 点左侧 **RDK 工作台** → 概览页顶部的「添加设备」表单。
2. 填 **开发板 IP / 主机名**（如 `192.168.1.50`、`rdk.local`，或经端口转发/堡垒机的 `<host>:<port>`）。端口/用户名/密码在「更多连接选项」里；官方 RDK 镜像默认 `root / root`（若改过请填实际密码）。SSH 私钥（PEM）也支持。
3. 点 **「连接并体检」**。工作台会：SSH 握手 → 验证可执行 `echo` → 自动跑一段**只读**探针 → 生成「设备档案」。
4. 概览页的 AI 指令框此时可选快捷目标（完整健康检查 / 检查 TROS·ROS 2 / 规划模型部署 / 查看并配置 Wi-Fi / 排查远程桌面），也可以自己写一句话 → 点 **「交给 DeepSeek」**。DSH 会打开一个新会话并把提示词预填进输入框，你按发送即可。
5. 或者在任意对话里直接说 **"使用 rdk_status 给当前设备做体检"**，DeepSeek 会调用同一把工具。

> 凭据只保存在本机 `$DSH_HOME/rdkstudio/state.json`（文件 0600、目录 0700）；不会出现在对话、工具返回、日志或任何生成的文档里。**不要把密码发到对话中**——在面板里填。

## 3. 逐页说明

### 3.1 概览 · Overview
- **连接并体检**：见上。
- **四张能力卡**：点任意卡进入对应页签（烧录镜像 / 设备 / 远程桌面 / RDK 开发）。
- **下一步，让 DeepSeek 来做**：5 个快捷目标 + 自由输入；`⌘/Ctrl+Enter` 发送。
- **设备档案**（已连接并体检过才显示）：板型、系统、内核、架构、内存、核心数、根分区、主机名、IP、ROS/TROS setup、VNC 组件、BPU/工具、运行时长、DTB model；「重新体检」可刷新。
- 右上角显示当前选中的设备；「添加设备」始终可用。

### 3.2 设备 · Devices
- 列表：名称、`user@host:port`、板型徽标、当前状态（在线/离线/连接中/失败原因）。
- 动作：**重新连接**（离线/失败时）、**重新体检**（在线时：只读探针）、**断开 SSH**、**设为当前**、**编辑设备**（改名、端口、密码/私钥、手动指定板型覆盖自动识别）、**移除**（只删本机记录）。
- 下方展示选中设备的完整档案。探针检测内容：`/etc/os-release`、`uname`、DTB model/compatible（判定 RDK X3/X5/S100/S100P/S600 或通用 Linux）、CPU、核数、内存、根分区、IP、Wi-Fi 设备、`/opt/tros/*` 与 `/opt/ros/*` setup（探测 ros2 实际可用性）、VNC/桌面程序与进程、`python3/gcc/g++/make/cmake`、`hrt_model_exec`、BPU remoteproc、`/etc/version` 等 RDK 版本文件、uptime。
- 板型识别规则：设备树/内核字符串含 `s600`→RDK S600；`s100p`→S100P；`s100`→S100；`x5`/`sun55iw3`→X5；`x3`/`sun8iw11`→X3；否则 Generic Linux。识别不完整时可在编辑设备里手动覆盖。

### 3.3 烧录镜像 · Flash
1. 顶部四张**介质对照卡**（点选查看）：**TF / SD 卡**（RDK X3/X5，可在此执行）；**eMMC**、**RDK S100 / S100P（XBurn）**、**RDK S600（独立 XBurn）**——后三者为**指引模式**，不会用 dd 误写，只读检查依然可用。
2. TF 模式三步：
   - **① 选择镜像**：列出在 `~/Downloads`、`~/Desktop`、`~/Documents`、`$DSH_HOME/rdkstudio/images` 以及你添加的目录里发现的 `.img / .img.xz / .img.gz`（名称、大小、格式、板型名提示）。也可在输入框填绝对路径点「检查」或回车：只读 inspect 给出格式、压缩/解压大小、布局（GPT / ext）、板型名提示与告警。点列表项选中镜像。
   - **② 选择 TF 卡**：列出**可移动**磁盘（macOS 用 `diskutil`，Linux 用 `lsblk`/sysfs）；显示名称、设备节点、容量、接口、是否已挂载。内置盘永不出现在可选目标中。动作：选为写入目标、弹出。
   - **③ 确认并写入**：目标板型（auto / X3 / X5 / S100 / S100P / S600）、回读校验（不校验 / 前 4 MB / 前 16 MB）、「仅试运行（不写入）」开关。
     - **试运行**：完整读取并解压镜像、统计字节、更新进度，不写任何磁盘；不需要选定目标卡。
     - **写入**：主按钮先打开红色确认弹窗，显示目标设备与容量、警告内容将永久清空，并要求**输入目标磁盘 id（如 `disk4`）**后确认按钮才可用。
3. **烧录任务**：每个 job 显示阶段、进度条、`% · 已写/总量`、速度、ETA（运行中）、结果或失败原因、可展开日志。运行中可取消。
4. **护栏**：拒绝内置盘；镜像文件名提示的板型与所选板型不符且未强制时拒绝；S 系列板型拒绝 TF dd 写入（除非代码层面显式 `force`，UI 不提供 force）；目标不存在报错。真实写入需要 DSH 进程对原始设备有写权限（见 §5）。
5. **S 系列的正确姿势**（依据官方手册）：S100/S100P 使用官方 XBurn 固件与 Type-C 专用流程；S600 使用独立 XBurn 工具与匹配固件，绝不沿用 S100 的工具/固件。本插件负责识别、检查固件文件、提醒与记录，不内置/调用 XBurn。

### 3.4 远程桌面 · Desktop（VNC）
- 前提：设备 SSH 在线；板端有运行中的 VNC 服务（典型：X11 桌面上的 `x11vnc -display :0 … -rfbport 5900`，或桌面环境自带 VNC）。本插件**不**自动给板子装 x11vnc——打开页面右侧/下方「检查板端环境」或让 DeepSeek 做 `rdk_vnc prepare`，会列出板上的 VNC/桌面程序、包、X11 sockets、5900–5905 监听、登录会话。
- **打开远程桌面**：填「VNC 口令」（不是 SSH 密码；x11vnc 用 `-passwd` 设置的那个）。工作台经已有 SSH 连接 `direct-tcpip` 隧道依次尝试板端 `127.0.0.1:5900–5905`，完成 RFB 3.8 握手（None 或 VNCAUTH），把帧缓冲解码后编码成 JPEG 经 WebSocket 推给画布。首次连接首帧通常 <1 s（warm-up 除外）。
- 连接后工具栏：分辨率 · 端口、画质滑块（15–95，拖动即时重编码）、适应窗口/原始大小、只看不操作（View only：屏蔽所有输入）、把文本发送到板端剪贴板、Ctrl+Alt+Del。
- 画布操作：左键/右键/中键点击、拖动、滚轮上下滚（映射 VNC 4/5 键）、键盘输入（特殊键与 Ctrl+字母组合映射到 X11 keysym）、粘贴（`Ctrl/⌘+V` 同步为板端剪贴板）。鼠标坐标按画布显示尺寸换算回 VNC 像素，与浏览器缩放无关。
- 断开桌面：结束 VNC 客户端并关闭隧道。VNC 密码只随请求传递、不持久化；每次打开需要再填。
- **让 AI 看屏/操作**：对 DeepSeek 说 *"截一张远程桌面的图，告诉我屏幕上是什么"* → `rdk_vnc screenshot` 返回 JPEG 尺寸、字节数与 base64；*"把鼠标移到 (x,y) 左键单击/双击/右键；输入 hello；按回车"* → `rdk_vnc mouse/key/type/clipboard`。使用鼠标键盘前它应先 screenshot 确认坐标。

### 3.5 终端 · Terminal
- 点「新建终端」→ 在设备上打开一个持久 SSH shell，在页面里用 **xterm.js** 交互（首次进入终端页时自动从本机插件路由加载 xterm 资源）。
- 多标签：每个终端一个独立 shell 会话，工作目录/环境变量/前台命令互不影响；切换标签保持 scrollback。
- 提示：`source /opt/tros/jazzy/setup.bash`（实际路径以体检出的 `rosSetups` 为准）。
- 同一设备也可由 DeepSeek 用 `rdk_shell open/input/read/resize/close` 驱动（无界面可读回输出）。

### 3.6 文件 · Files
- 顶部路径栏：输入板端路径回车或点「打开」；「上一级」；「刷新」。
- 列表：目录在前（点击进入）；文件可「预览」：纯文本类在下方编辑框显示，可直接改后点「保存」（覆盖写整个文件，注意大文件只读取前 300 KB，底部有提示）。
- **上传**：填本机文件绝对路径 + 板端目标路径（目录或文件），点「上传」；进度消息显示在卡片内和右下角。
- **下载**：在预览卡点「下载到本机」会预填 `/tmp/<文件名>`，改成你要的绝对路径后点「下载」。
- 只读浏览与下载不需要 sudo；写入 `/root`、`/etc`、`/userdata` 等由板端 SSH 用户权限决定（root 登录则均可写）。

### 3.7 RDK 开发 · Develop
- 四张**场景卡**，每张都直接交给 DeepSeek：TROS/ROS 2 开发、BPU 模型部署、日志与故障排查、网络/Wi-Fi。
- 「结果」卡可现场运行只读检查：`env`（TROS/ROS 2 环境）、`topics`、`nodes`、`hbm`（模型/BPU 检查）、查看日志（dmesg 尾部/journal 摘要）、网络状态（nmcli/ip/wifi 列表）。输出带 exit code 与耗时。
- 右侧/下方是 AI 原生提示与 ROS 2 常用命令速查。

## 4. 对 DeepSeek 说什么（提示词配方）

| 目标 | 一句话 |
|---|---|
| 接入 + 体检 | 「用 rdk_devices 列出设备；对 RDK S600 Sandbox 调 rdk_connect，然后 rdk_status 总结板型、系统、资源、TROS、VNC 与下一步。」 |
| 远程命令 | 「用 rdk_exec 在板子上 source 好 TROS 后列出 ros2 包与话题；`kill`/重定向等有副作用的命令先给我看命令。」 |
| TROS 诊断 | 「用 rdk_ros env/topics/nodes/hbm 查一遍，解释结果；注意 nodes 为空时要如实说没有运行中的节点。」 |
| 看板端脚本 | 「列出 /root/studio_demo，读 detection_demo.py 并解释它用的模型与参数。」 |
| 配置网络 | 「用 rdk_ros network 看当前地址；给出配置 Wi-Fi 的步骤，密码不要让我发在对话里。」 |
| 远程桌面 | 「rdk_vnc prepare 检查板端 VNC 环境；然后 start（口令我已在面板设置），截一张图描述屏幕内容。」 |
| 预算烧录 | 「先用 rdk_guide 查 RDK X5 烧录要点；再 rdk_flash caps/targets/images 看本机情况；真实写入前必须让我确认目标盘。」 |

提示词在 Workbench 的 AI 指令框或快捷按钮会自动生成（见 `lib/seed-prompt.js`）；你也可以在任何 DSH 会话里手写。

## 5. 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| 连接超时 | 板子没通电、IP 不对、电脑与板不在同一网络；Type-C 直连时用 USB 网卡分配的地址。错误消息会区分 超时 / 拒绝 / DNS / 认证失败。 |
| SSH 认证失败 | 用户名密码不对（官方镜像默认 root/root，或你改过的密码）。在 设备→编辑 里重填。脚本/模型永远不会回显密码。 |
| 凭据未填写 | 设备是从 `rdk_devices add` 之外的方式建立的、或编辑时清空了；在面板重新填密码或粘贴 PEM 私钥。 |
| 体检板型为 Generic Linux | 非常规镜像缺 DTB 信息；设备→编辑→「板型」手动选择，然后重新体检加盖覆盖标记。 |
| 烧录按钮灰 | 真实写入需同时选中镜像 + TF 卡目标；先「检查」镜像确认格式受支持。 |
| 写入报权限错误（flash/needs-admin） | DSH 进程是普通用户，无权写 `/dev/rX`。用管理员权限运行 DSH，或先「仅试运行」确认镜像与流程；不要用 sudo 跑整段未知脚本。 |
| 目标列表为空 | 未插读卡器/卡；或进程无磁盘枚举权限；重插后点「刷新磁盘列表」。 |
| 写入校验失败 | 卡有坏块或接触不良；换卡/换读卡器重试（稳定速度优先）。 |
| 远程桌面连不上 | 先「检查板端环境」：没有 VNC 程序/服务时，可在板端安装并启动 x11vnc（例如 `sudo apt-get install -y x11vnc`，再 `x11vnc -display :0 -forever -shared -passwd <口令> -rfbport 5900`）；或让 DeepSeek 根据当前镜像给出命令。 |
| 远程桌面断线后想重开 | 断开后工具栏和画布覆盖层都有「重新连接」按钮，VNC 口令保留在内存里，直接点即可。 |
| 购买/使用前想了解支持范围 | 远程桌面支持 RFB 3.3/3.7/3.8、None/VNCAUTH、Raw/Hextile/ZRLE/CopyRect/DesktopSize；不支持 Tight/JPEG、VeNCrypt/TLS、多显示器（界面覆盖层有同样说明）。 |
| 凭据存在哪里、权限是否安全 | 设备页/概览显示「凭据只存本机 · 文件权限 0600 ✓」，异常时显示 ⚠；设备行/编辑弹窗有「清除本机凭据」，设备页有「清除全部凭据」。状态文件损坏时会自动备份为 `state.json.corrupt-<时间>` 并在设备页提示，然后以空状态继续。 |
| 远程桌面提示口令错误 / 需要口令 | VNC 口令与 SSH 密码不同；它是 x11vnc `-passwd` 或桌面 VNC 服务设定的那个。填错会明确报「VNC authentication failed / wrong VNC password」。 |
| 远程桌面黑屏/卡顿 | 板端无显示器或桌面会话未启动；降低画质滑块；检查 `rdk_vnc prepare` 的 X11 socket/进程输出。 |
| 终端页显示「终端组件加载失败」 | xterm 资源路由没取到（插件刚重载中或不在已认证页面）；点「重试」或刷新页面、退出重进终端页即可。 |
| AI 交接只预填不自动发送 | 设计如此：新会话在输入框带好提示词，由你确认发送。若未创建会话，提示词会被复制到剪贴板并提示手动粘贴。 |
| 真实烧录/生产使用前 | 阅读 `docs/VERIFICATION.md` 的「未验证」清单；X3/X5 实体写卡与 S 系列 XBurn 需在相应硬件上另行确认。 |

## 6. 数据、安全与隐私

- 设备记录（含 SSH 密码或私钥、VNC 不需要持久化）：`$DSH_HOME/rdkstudio/state.json`；目录 0700、文件 0600。
- API/WebSocket 仅在 DSH 自己的鉴权通道下可用：`/api/rdkstudio/*` 需要 owner 会话（未认证 curl 得到 401）；不额外监听端口。VNC 流量全程在 SSH 隧道里。
- 密码不会进入：HTTP 响应、WebSocket 消息、工具输出、烧录/验证报告。`scripts/validate-sandbox.mjs` 与 `run-cases.mjs` 只在进程环境变量里读取凭据，报告经 `redact()` 脱敏后落盘。
- 停止插件立即释放 SSH 连接、VNC 会话、shell 进程与隧道；板端后台进程（例如你手动启动的 x11vnc）由你或板端自行管理。

## 7. 目录结构与维护

```
dsh-rdkstudio/
├─ index.js               Host 插件入口（webServer 路由/WS + 工具注册）
├─ client.js              生成的浏览器 bundle（node scripts/build-client.mjs）
├─ src/client/*.js        前端源码：i18n / icons / styles / views / store / vnc-stream / terminals / panel / client-main
├─ lib/                   Host 引擎：service（统一 API）、ssh、vnc、des（VNC 认证用 DES）、flash、boards、api、tools、seed-prompt、common
├─ vendor/                xterm.js 5.5、addon-fit 0.10（MIT，见 vendor/LICENSE）
├─ locale/en.json, zh.json 插件展示元数据（标题、描述、detail 文档路径）
├─ docs/                  CASES.md（案例集）、VERIFICATION.md（验证记录）、DETAIL*.md + preview.svg（插件详情图）、cases/、validation/（原始证据）
├─ scripts/               build-client.mjs、validate-sandbox.mjs、run-cases.mjs、check-css.mjs、audit-identifiers.cjs、asar.mjs
├─ test/                  5 个测试文件共 28 个用例 + mock-vnc-server.mjs
├─ icon.svg, cordis.patch.yml, package.json, README.md
```

- **改前端**：改 `src/client/*.js` → `node scripts/build-client.mjs` → Plugins 里重新启用该行（或 `plugin_manager set_plugin include:rdkstudio-workbench enabled:true`）热重载。
- **改 Host**：直接改 `lib/*.js` / `index.js`，语法 `node --check`，同样重新启用该行即重载；重载会断开当前 SSH/VNC/shell 会话（已保存设备不丢）。
- **跑测试**：`node --test test/vnc.test.mjs test/host.test.mjs test/api.test.mjs test/ssh-e2e.test.mjs test/client-smoke.test.mjs`（部分测试有定时器需 `--test-force-exit`）。
- **真板/沙箱复验**：
  ```bash
  RDK_SANDBOX_PASSWORD='…' RDK_SANDBOX_VNC_PASSWORD='…' RDK_VALIDATE_VNC=1 node scripts/run-cases.mjs
  ```
  报告写入 `docs/cases/cases-report.json` 与 `docs/cases/assets/`。不要把真实密码写进仓库文件。