# RDK 工作台 1.1.0 使用手册

> 插件 `dsh-rdkstudio` 1.1.0，面向 DeepSeek Harness **0.3.0-rc.3**。1.1.0 起工作台**融入对话页**：不再有左侧栏入口或整页主面板；右侧栏卡片 + 输入框旁「开发板」芯片 + 右侧栏页签。

## 1. 安装、启用、停用

- **包**：`dsh-rdkstudio` 1.1.0，MIT。要求 DSH `0.3.0-rc.3`（`engines.dsh: ^0.3.0-rc.3`）；开发/测试需 Node ≥ 20.14。
- **安装**（任选其一）：
  - 本地目录：`dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio`，或 DSH Desktop **Plugins → Add plugin** 选目录，或让 DeepSeek 调 `plugin_manager install_bundle target: "/abs/path/to/dsh-rdkstudio"`；先在仓库里 `npm ci` 装好运行时依赖（ssh2、ws、jpeg-js）。
  - GitHub：`dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#<完整40位commit>"`。
  - npm（维护者发布后）：`dsh plugin --profile desktop add dsh-rdkstudio@1.1.0`（截至发布时 npm 仍未发布，见 README）。
- **启用**：装好后通常自动生效；若未激活：Plugins → 打开 **RDK Workbench** 开关，或 `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`。
- **成功后去哪里看**：在任意**对话页**打开右侧栏（对话页右上角 `Open right sidebar` / 布局按钮）。右侧栏「开始」页在内置的 Workspace files、New terminal、Browser 之后出现四张卡片：**RDK 烧录 / RDK 终端 / 板端文件 / RDK 桌面**；对话输入框的工具行左侧出现 **开发板** 芯片（未选设备时显示「选择开发板」）。新会话可用 11 个 `rdk_*` 工具。
- **升级源码后**：`node scripts/build-client.mjs` 重建 `client.js`，再在 Plugins 里把该行开关点一次（或 `plugin_manager set_plugin include:rdkstudio-workbench enabled:true`）热重载。`npm test` 跑 71 个用例。
- **从 1.0.0 升级**：1.1.0 去掉了左侧栏入口与七页签主面板；重新安装/重启 DSH 后刷新页面即可。Host 引擎、路由、工具与 `$DSH_HOME/rdkstudio/state.json` 已保存设备全部兼容，无需迁移。
- **停用**：Plugins → RDK Workbench → Off。卡片、芯片、浮层、`/api/rdkstudio/*` 路由与全部 `rdk_*` 工具立即消失；进行中的 SSH/VNC/shell 会话关闭；已保存设备保留。
- **卸载**：`plugin_manager remove_bundle target: "dsh-rdkstudio"`；要连凭据一起删，再删 `$DSH_HOME/rdkstudio/`。

## 2. 30 秒上手

1. 打开任意对话（或新会话），展开**右侧栏** → 「开始」页会看到四张 RDK 卡片。
2. 点输入框旁的 **开发板** 芯片 → **添加开发板**：填 IP / 主机名、端口、用户名、密码（官方镜像常见 `root` / `root`，改过就填实际值）。凭据只存本机。点 **添加并连接**：保存设备 → 连接 → 只读 SSH 体检，档案会出现在「开发板」菜单与「编辑」里（RDK S600 · Ubuntu 24.04.5 · Cortex-A78AE ×18 · 24 GB · TROS/ROS 2 Jazzy · x11vnc · `hrt_model_exec` …）。
3. 点卡片使用：**RDK 烧录** 走 TF 卡向导（先「仅试运行」）；**RDK 终端** 开 xterm shell；**板端文件** 浏览 SFTP；**RDK 桌面** 开 VNC（经 SSH 隧道）。或者在普通对话里直接说目标，让 DeepSeek 用 `rdk_*` 工具。
4. 若设备已保存但连接失败：表单里显示「已保存设备「X」，但连接失败：原因」+ **重试连接**（不会重复建设备）；也可在「开发板」菜单里 **编辑** 改密码/端口后 **重新连接**。

## 3. 对话页上的三样东西

- **右侧栏卡片 → 页签**：点卡片后页签开在**右侧栏内部**（左侧对话不被替换）；DSH 自带标签拖动、分栏、浮动、全屏、关闭都可用。每个 RDK 页签顶部有一条**设备条**（设备名、状态、快速重连、管理按钮）；无设备时显示「选择开发板」空态与 **添加开发板** 按钮。
- **开发板芯片**（输入框工具行左侧）：显示当前开发板与在线状态（圆点）或「选择开发板」。点击打开浮层菜单：设备列表（点一下设为当前）、连接/断开/重连、重新体检、**编辑设备**、**清除本机凭据**、**删除设备**、**添加开发板**，以及 **烧录… / 终端… / 板端文件… / 远程桌面…** 四个快捷入口（等价于点右侧栏卡片）。`Esc` 或点菜单外关闭。
- **整帧浮层**：设备表单、确认框（删除 / 清除凭据 / 烧录写入）、toast 渲染在页面顶层的 overlay 根上，不会被输入框或侧栏裁切。

## 4. 四个页签

### 4.1 RDK 烧录

不需要先选设备（本机动作）。四张介质卡：**TF / SD 卡**（RDK X3/X5，可在此执行）· **eMMC**（指引）· **S100 / S100P**（XBurn 指引）· **S600**（独立 XBurn 指引）。选指引卡后仍可填固件路径做只读检查。

TF 三步：
1. **选择镜像**：扫描到的 `.img / .img.xz / .img.gz`（下载、桌面、文档、`$DSH_HOME/rdkstudio/images` 及用 `rdk_flash addDir` 加过的目录），或输入绝对路径后 **检查**（格式、布局、板型提示）。点列表项选中。
2. **选择目标卡**：只列可移动磁盘（名称、设备节点、容量、总线、是否挂载）；内置盘不会作为目标出现。可 **刷新磁盘列表** / 弹出。
3. **确认并写入**：板型提示（自动 / X3 / X5 / S100 / S100P / S600）、回读校验（关 / 前 4 MB / 前 16 MB）、**仅试运行（不写入）**。试运行只需镜像：完整读取并解压、统计字节、更新进度、不碰磁盘。真实写入弹红色确认框，显示目标与容量，**必须输入目标磁盘 id**（如 `disk4`）后按钮才可用。

任务卡显示阶段、进度条、已写/总量、速度、ETA、结果或失败原因、可展开日志、取消按钮，完成且校验时显示「已验证前 N MB ✓」。护栏：拒绝内置盘；镜像名与板型提示不符拒绝（UI 不提供强制）；S 系列板（包括从镜像名自动推断的）拒绝 TF dd，改给 XBurn 指引；写原始设备需 DSH 主进程有权限（否则 `flash/needs-admin` 提示先用试运行）。

### 4.2 RDK 终端

页签顶部标签可多开，各自一个持久 SSH shell（独立 cwd、环境变量、前台进程）；切换设备/标签后终端保持。空态有 **新建终端**。提示：`source /opt/tros/jazzy/setup.bash`（以体检到的实际路径为准）。

### 4.3 板端文件

路径栏（输入路径 → 打开；上一级；刷新）。目录优先，点目录进入；文件点 **预览**。预览/编辑：文本框可改，**保存** 覆盖整文件；若预览被截断（>300 KB 读取上限），编辑器只读且保存禁用（提示 `只读预览`）。**上传**：本机绝对路径 + 板端路径 → 开始上传（进度与 toast）。**下载**：预览文件 → 填本机绝对目标路径 → 下载。

### 4.4 RDK 桌面（VNC）

先确保设备在线。填 **VNC 口令**（不是 SSH 密码；x11vnc `-passwd` 或桌面 VNC 服务的口令），可选画质 → **连接**。工作台经已有 SSH 连接做 `direct-tcpip` 隧道（依次试板端 127.0.0.1:5900–5905），协商 RFB 3.8/3.7/3.3，认证 None 或 VNCAUTH，JPEG 帧经插件 WebSocket 送到 canvas。

连接后工具条：分辨率/端口、画质滑块（15–95，实时重编码）、适应窗口 / 原始大小、只看不操作（屏蔽所有输入）、发送剪贴板文本、Ctrl+Alt+Del。画布上：左/右/中键、拖动、滚轮、键盘与 Ctrl+组合、粘贴（Ctrl/⌘+V → 板端 cut-text）。断开或出错后工具条与画布覆盖层都有 **重新连接**；口令留在内存。**检查板端环境** 列出 VNC/桌面程序、包、X11 socket、监听端口与登录会话——插件不会自行在板端装软件。

支持：RFB 3.3/3.7/3.8 · None/VNCAUTH · Raw / Hextile / ZRLE / CopyRect / DesktopSize。不支持：Tight/JPEG、VeNCrypt/TLS、多显示器。

## 5. 对 DeepSeek 说什么（提示词配方）

| 目标 | 一句话 |
|---|---|
| 接入 + 体检 | 「用 rdk_devices 列出设备；对当前设备 rdk_connect，然后 rdk_status 总结板型、系统、资源、TROS、VNC 与下一步。」 |
| 远程命令 | 「用 rdk_exec 在板子上 source 好 TROS 后列出 ros2 包与话题；有副作用的命令先给我看。」 |
| TROS 诊断 | 「用 rdk_ros env/topics/nodes/hbm 查一遍并解释；nodes 为空就如实说没有运行中的节点。」 |
| 看板端脚本 | 「列出 /root/studio_demo，读 detection_demo.py 并解释模型与参数。」 |
| 配置网络 | 「用 rdk_ros network 看当前地址；给出配置 Wi-Fi 的步骤，密码不要让我发在对话里。」 |
| 远程桌面 | 「rdk_vnc prepare 检查板端 VNC 环境；然后 start 并截图描述屏幕内容。」 |
| 预算烧录 | 「先用 rdk_guide 查 RDK X5 烧录要点；再 rdk_flash caps/targets/images 看本机情况；真实写入前必须让我确认目标盘。」 |
| 板端文件 | 「读 /root/demo.py；把 ~/Downloads/model.hbm 上传到 /userdata/。」 |

`rdk_*` 工具直接作用于「开发板」芯片当前选中的设备（也可传 `device` 参数指定 id/名称/IP）。在**对话输入框**里说即可；不用先打开某个页签。

## 6. 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| 右侧栏没有 RDK 卡片 | 确认插件行已启用（Plugins → RDK Workbench）；确认 DSH 版本 `0.3.0-rc.3`；在对话页（不是「新建会话」的空 hero 页）看右侧栏「开始」页；如果之前打开过其它页签，点右侧栏的 `+`（新标签）→ 回到「开始」页。 |
| 输入框旁没有「开发板」芯片 | 插件未启用或刚升级需重载；确认 DSH 为 0.3.0-rc.3；刷新页面。 |
| 点「远程桌面…」菜单项提示 no tab type registered | 1.1.0 早期构建的 bug（kind 写成 `rdk-desktop`）；升级到 1.1.0 正式包（kind 为 `rdk-vnc`）。 |
| 连接超时 | 板子没通电、IP 不对、不同网络；错误区分 超时 / 拒绝 / DNS / 认证失败。 |
| SSH 认证失败 | 用户名或密码不对。打开「开发板」菜单 → 编辑 → 重填。密码永不回显。 |
| 凭据未填写 | 「开发板」菜单 → 编辑 → 填密码或粘贴 PEM 私钥。 |
| 体检板型为 Generic Linux | 非常规镜像缺 DTB 信息；「开发板」菜单 → 编辑 → 手动板型，再体检覆盖。 |
| 烧录按钮灰 | 真实写入需镜像 + TF 目标都选中；先「检查」镜像确认格式受支持。试运行只需镜像。 |
| 写入报权限错误（flash/needs-admin） | DSH 进程无权写 `/dev/rX`；用有权限的方式运行 DSH，或先用「仅试运行」。 |
| 目标列表为空 | 未插读卡器/卡；或进程无磁盘枚举权限；重插后「刷新磁盘列表」。 |
| 写入校验失败 | 卡坏块或接触不良；换卡/读卡器重试。 |
| 远程桌面连不上 | 「检查板端环境」；板端安装并启动 VNC（如 `x11vnc -display :0 -forever -shared -passwd <口令> -rfbport 5900`），或让 DeepSeek 按镜像给命令。 |
| 远程桌面断线 | 工具条与覆盖层都有「重新连接」；口令保留在内存。 |
| 远程桌面提示口令错误 | VNC 口令与 SSH 密码不同（x11vnc `-passwd` 那个）。 |
| 远程桌面黑屏/卡顿 | 板端无显示器/无桌面会话；降画质；检查 X11 socket。 |
| 终端显示「终端组件加载失败」 | xterm 资源没取到（刚重载或未认证）；点重试或刷新页面。 |
| 页签顶部提示「实时连接已断开 / 正在重连」 | 插件 WebSocket 断开；自动退避重连，耗尽后点「重试连接」。 |
| 「开发板」菜单空白/被裁切 | 1.1.0 把菜单渲染在整帧浮层里，正常不会被裁；若出现请刷新页面。 |
| 烧录/生产使用前 | 读 `docs/VERIFICATION.md` 的「未验证」清单：真实写卡、X3/X5/S100/S100P 实板、XBurn/eMMC 实操需在对应硬件另行确认。 |

## 7. 数据、安全与隐私

- 设备记录（含 SSH 密码或私钥；VNC 口令不落盘）：`$DSH_HOME/rdkstudio/state.json`；目录 0700、文件 0600。状态文件损坏或不是对象时备份为 `state.json.corrupt-<时间>` 并以空状态启动。
- API/WebSocket 仅在 DSH 自己的鉴权下：`/api/rdkstudio/*` 需 owner 会话（未认证 401）；不额外监听端口；VNC 流量在 SSH 隧道里。
- 密码不会进入 HTTP 响应、WebSocket 消息、工具输出、烧录/验证报告；验证脚本只从环境变量读凭据。
- 「开发板」菜单可 **清除本机凭据**（单台）与 **清除全部凭据**；确认框会提示不可恢复。
- 停用插件立即释放 SSH 连接、VNC 会话、shell 与隧道；板端后台进程（如你手动启动的 x11vnc）由你管理。

## 8. 目录结构与维护

```
dsh-rdkstudio/
├─ index.js               Host 入口（/api/rdkstudio 路由/WS + 11 个工具注册）
├─ client.js              生成的浏览器 bundle（node scripts/build-client.mjs）
├─ src/client/*.js        前端源码：i18n / icons / styles / views / store / vnc-stream / terminals /
│                         views-rdk（右侧栏四视图 + 开发板芯片 + 菜单）/ overlays（设备表单/确认框/toast）/ client-main
├─ lib/                   Host 引擎：service、ssh、vnc、des、flash、boards、api、tools、seed-prompt、common、version
├─ vendor/                xterm.js 5.5 + addon-fit 0.10（MIT）
├─ locale/en.json, zh.json 插件展示元数据（标题、描述、detail 路径）
├─ docs/                  USAGE、CASES、VERIFICATION、DETAIL、product PRD、design、cases/、validation/（含 ui/ 截图）
├─ scripts/               build-client、run-tests、check-{syntax,css,contrast,secrets}、ui-verify、verify-install、
│                         run-cases、validate-sandbox、asar
├─ test/                  8 个测试文件共 71 个用例 + mock-vnc-server.mjs
└─ icon.svg, cordis.patch.yml, package.json, README*.md, LICENSE, CHANGELOG, RELEASING, …
```

- **改前端**：改 `src/client/*.js` → `node scripts/build-client.mjs` → Plugins 里重新启用该行（或 `set_plugin include:rdkstudio-workbench enabled:true`）热重载。
- **改 Host**：改 `lib/*.js` / `index.js`，`npm run check:syntax`，重新启用该行即重载；会断开当前 SSH/VNC/shell 会话（设备不丢）。
- **测试**：`npm test`（71 用例，Node 20/25）；`npm run check:syntax / check:tokens / check:contrast / check:secrets`；`npm run verify:ui`（隔离 DSH Web + 真浏览器，需 DSH CLI 与 agent-browser）；`npm run verify:install`（从 `npm pack` 产物在隔离 `$DSH_HOME` 装→用→卸）。
- **真板复验**（凭据只走环境变量）：`RDK_SANDBOX_PASSWORD=… RDK_SANDBOX_VNC_PASSWORD=… RDK_VALIDATE_VNC=1 node scripts/run-cases.mjs`；`RDK_SANDBOX_HOST`/`RDK_SANDBOX_PORT` 覆盖默认占位主机。
- 形态变更记录见 `CHANGELOG.md` 的 `[1.1.0]` 与 `docs/VERIFICATION.md` 的 1.1.0 节。
