# RDK 工作台 —— 面向 RDK X / S 系列的 AI 原生开发工作台

![RDK 工作台概览：开发板、SSH 隧道与远程桌面](preview.svg)

RDK 工作台把 DeepSeek Harness 变成一个可直接开发地瓜机器人 RDK 开发板的环境。它不是桌面软件的点菜单复刻：**你点击的工作台面板与 DeepSeek 在对话里调用的 `rdk_*` 工具，背后是同一个引擎**。

## 它给 DeepSeek Harness 增加了什么

- 左侧栏入口 **RDK Workbench / RDK 工作台**，以及一个含七个页签的主面板：
  **概览 · 设备 · 烧录镜像 · 远程桌面 · 终端 · 文件 · RDK 开发**。
- 十一个智能体工具：`rdk_guide`、`rdk_devices`、`rdk_connect`、`rdk_status`、`rdk_exec`、`rdk_files`、`rdk_vnc`、`rdk_shell`、`rdk_flash`、`rdk_ros`、`rdk_prompt_for_session`。
- DSH 自己已认证的本地 API `/api/rdkstudio/*`（REST + WebSocket）以及随包的 xterm.js 资源，仅通过 DSH 的路由准入提供。

## 怎么开始

1. 启用 **RDK Workbench**（行 `rdkstudio-workbench`）。左侧栏出现新入口，新会话获得 `rdk_*` 工具。
2. 打开 **RDK Workbench → 概览**，填开发板 IP / 主机名（端口、用户名、密码在「更多连接选项」），点 **连接并体检**。设备档案由只读 SSH 探针生成：板型（RDK X3/X5/S100/S100P/S600 或通用 Linux）、系统、内核、核数、内存、根分区、地址、ROS/TROS setup 脚本与 `ros2` 是否可用、VNC 程序、`hrt_model_exec`、RDK 版本、运行时长。
3. 直接在页签里继续，或在 **下一步，让 DeepSeek 来做** 输入目标（例如「检查 TROS / ROS 2」「规划模型部署」「排查远程桌面」）。DSH 打开新会话并预填提示词，按发送即可。

## 七个页签一句话

| 页签 | 能做什么 |
|---|---|
| 概览 | 连接并体检；无设备时三步引导；AI 目标输入框与快捷目标。 |
| 设备 | 每台设备的实时状态与操作：重新连接、编辑、移除、清除本机保存的凭据、重新体检；完整档案；状态文件权限检查。 |
| 烧录镜像 | RDK X3/X5 的 TF/SD 卡向导（`.img` / `.img.xz` / `.img.gz`、检查、试运行、输入磁盘 id 确认后写入、进度/速度/ETA/日志/取消、可选回读校验）。eMMC 与 S100/S100P/S600 XBurn 仅提供指引。 |
| 远程桌面 | 内置 RFB/VNC 客户端经设备 SSH 隧道直连：画质滑块、适应窗口/原始大小、只看不操作、剪贴板文本、Ctrl+Alt+Del、键鼠与拖动。RFB 3.3/3.7/3.8；None/VNCAUTH；Raw/Hextile/ZRLE/CopyRect/DesktopSize；不支持 Tight/JPEG 与 VeNCrypt/TLS。 |
| 终端 | xterm.js 多标签，接入持久 SSH shell。 |
| 文件 | SFTP 浏览、预览/编辑/保存（预览被截断时只读保护）、上传与下载。 |
| RDK 开发 | 场景卡把目标交给 DeepSeek；一键只读检查 env、topics、nodes、hbm、日志、网络。 |

## DeepSeek 能做什么

- 「使用 rdk_status 给当前设备做一次完整体检」→ 连接、探针、总结板卡。
- 「用 rdk_exec 在 source 好 TROS 的环境里列出 ros2 包和话题」→ `sourceTros:true`，返回退出码/stdout/stderr。
- 「用 rdk_ros env/topics/nodes/hbm 查一遍并解释」→ 只读诊断，ROS 2 命令自动 source TROS。
- 「rdk_vnc prepare 检查板端 VNC 环境，然后 start 并截图告诉我屏幕上有什么」→ screenshot 返回 base64 JPEG；mouse/key/clipboard/type 可用（拖动会发送插值中间 move）。
- 「用 rdk_flash 看看本机烧录模式和镜像，真实写入前先试运行给我看」→ `rdk_flash caps/targets/images/addDir/inspect/start{dryRun}/cancel/eject`。
- 「读一下 /root/demo.py，传一个文件到板端」→ `rdk_files list/read/write/upload/download`。

所有工具成功返回 `{ ok: true, … }`，失败返回 `{ ok: false, error: { code, message } }`；错误码稳定（`ssh/auth-failed`、`ssh/timeout`、`flash/s-series-guard` 等），界面按当前语言本地化。

## 安全与数据

- SSH 密码/私钥只存在本机 `$DSH_HOME/rdkstudio/state.json`（文件权限 `0600`，目录 `0700`），绝不出现在 API 返回、日志、工具结果或对话中；API 只暴露 `hasSecret`。设备页可**清除凭据**（单台或全部）。
- API 与 WebSocket 位于 DSH 的已认证路由下（需要 owner 会话；未认证请求得到 HTTP 401）。
- VNC 走 SSH `direct-tcpip` 隧道，优先板端 `127.0.0.1:5900–5905`；VNC 口令不持久化。
- 真实 TF 写入拒绝内置盘与 S 系列目标，镜像名与板型不符时告警，支持试运行，并要求输入目标磁盘 id 确认；需要 DSH 主进程对原始设备有写权限。
- 禁用插件立即移除侧栏入口、主面板、路由与全部工具并关闭 SSH/VNC/shell 会话；已保存设备保留。

## 兼容性与限制（v1.0.0）

- DeepSeek Harness `0.3.0-rc.3`（声明 `engines.dsh: ^0.3.0-rc.3`）；开发/测试需 Node `>=20.14`。
- 已验证：自动化测试（RFB mock、烧录引擎、API/WS、真实 `ssh2` 客户端↔服务端端到端含经隧道 VNC、工具契约、i18n、React SSR）；真实 RDK S600 沙箱板（SSH 接入与体检、带 TROS 的 exec、ROS 诊断、交互 shell、SFTP、经 SSH 隧道 VNC 1024×640 ZRLE + JPEG、YOLO11n BPU 推理并取回结果图、本机烧录试运行）；隔离 profile 的真实 DSH Web 界面（七个页签、暗/亮主题、中/英文）。
- 未验证：实体 TF 卡写入、板端 `.img.xz` 实跑、X3/X5/S100/S100P 实体板、S 系列 XBurn 与 eMMC（仅指引）、物理显示器的 VNC。完整记录与已知缺口见仓库 `docs/VERIFICATION.md`。