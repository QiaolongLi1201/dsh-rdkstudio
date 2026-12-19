# 安全策略 · Security Policy

## 支持的版本

| 版本 | 是否接受安全修复 |
|---|---|
| **1.1.x**（当前 `1.1.0`） | ✅ 是 |
| 1.0.x | ⚠️ 仅推荐升级到 1.1.x（1.1.0 为客户端布局改动，安全边界相同） |
| < 1.0（含本地原型 `@local/dsh-rdkstudio` 0.1.0） | ❌ 否，请升级到 1.1.x |

只对**最新发布的最小版本**提供安全修复；修复会以 PATCH 版本发布并在 [CHANGELOG.md](CHANGELOG.md) 的 `Security` 小节注明。

## 如何私下报告漏洞

**请不要为安全漏洞开公开 issue、PR 或讨论帖。** 请通过以下渠道之一私下联系维护者：

1. **首选**：GitHub Security Advisories — 打开仓库的 [Security → Report a vulnerability](https://github.com/QiaolongLi1201/dsh-rdkstudio/security/advisories/new)（Depends on GitHub Private Vulnerability Reporting 已在仓库 Settings 中开启）。
2. **备选**：发送邮件至 **qiaolong.li@d-robotics.cc**，主题以 `[dsh-rdkstudio security]` 开头。

请尽量包含：受影响的版本 / commit、问题类型与影响面、最小复现步骤（或 PoC）、必要的日志（**先脱敏**）。如果问题涉及已泄露的凭据，请只说明凭据类型与泄露位置，**不要把可用的真实密码、私钥或 token 发过来**。

### 响应时限

| 阶段 | 目标 |
|---|---|
| 确认收到 | **72 小时内** |
| 初步评估（严重性、影响范围、是否接受、预计修复时间） | **7 天内** |
| 修复与公告 | 视严重性而定；修复发布后会在 GitHub Security Advisory 与 [CHANGELOG.md](CHANGELOG.md) 中致谢（除非你希望匿名） |

如果 72 小时内没有收到确认，请通过备选渠道再发一次。在修复发布前，请不要公开披露细节。

## 安全模型（如实说明边界）

RDK Workbench 是一个运行在**用户本机 DSH 进程内**的插件，帮用户通过 SSH 管理自己的 RDK 开发板。它不提供多租户隔离，也不防御「已经控制了你本机 DSH 进程或操作系统账户的攻击者」。

### 凭据如何保存与使用

- SSH 密码、SSH 私钥、私钥 passphrase（若填写）只保存在本机 **`$DSH_HOME/rdkstudio/state.json`**（`DSH_HOME` 未设置时为 `~/.dsh`）。目录以 `0700` 创建，状态文件以原子写入方式落盘且权限为 **`0600`**（`lib/common.js` 的 `JsonStore.save()`；`lib/service.js` 以 `0700` 创建数据目录）。
- **VNC 口令不持久化**：只随当次 `vnc/start` 请求或 `rdk_vnc start` / `rdk_vnc screenshot`（如传了 `password`）参数传入，仅用于内存中的 RFB 握手。
- 凭据**不会**出现在：HTTP/WebSocket 响应（`publicDevice()` 只返回 `hasSecret` 布尔值和 `credentialsMissing`）、`rdk_*` 工具结果、日志、烧录/验证报告或生成的文档。面板的密码输入框不会回显已保存的值。
- 设备页提供「清除本机凭据 / 清除全部凭据」：设备记录保留，凭据从状态文件中移除，重连需重新输入。也可以直接删除 `$DSH_HOME/rdkstudio/` 目录彻底清除。
- **状态文件是明文 JSON（权限 0600）**，不是加密保险库：它的安全性依赖你的操作系统账户与磁盘加密。请不要把 `state.json` 同步到云盘、提交进仓库或发给别人。
- ⚠️ `rdk_devices add` 工具允许把 `password` 作为工具参数传入；这会经过模型上下文与会话记录。**优先让用户在 RDK 工作台面板里填写凭据**，除非用户明确自己提供；不要在对话里索要密码。

### 认证与网络暴露面

- 插件的 HTTP API（前缀 `/api/rdkstudio`）与 WebSocket（`/api/rdkstudio/ws`）**不监听新端口**，而是注册到 DSH 自己的 Web 服务器上，并声明 `auth: 'required'`：只接受经过 **DSH owner 会话与信任栅栏**（Host/Origin 校验）的请求；未认证的回环请求会得到 `401 unauthorized`。
- 终端页使用的 xterm 静态资源（`/api/rdkstudio/vendor/*`）同样挂在该前缀下，由 DSH 的认证保护。
- 插件**不发起**任何对外遥测、上报或云同步；唯一的出站连接是用户明确配置的设备 SSH 连接（以及经该连接建立的 `direct-tcpip` 隧道）。
- VNC 流量全程封装在设备已有的 SSH 连接里（`direct-tcpip`，优先连板端 `127.0.0.1:5900–5905`），不会在局域网或公网上新开 VNC 监听端口。

### 工具与界面是同一个引擎

11 个 `rdk_*` 工具与工作台 UI 调用**同一个 `RdkService` 实例**（同一设备列表、同一连接、同一状态文件）。因此给 DeepSeek 的工具权限，等价于让它在你的工作台里点按钮——它的边界就是你在会话里授权它做的事。工具的 `description` 要求智能体在执行有副作用的操作（板端命令、写文件、上传/下载、真实烧录）前先向用户说明并确认。模型/智能体本身的行为由 DSH 的权限与审批机制约束，属于本插件之外的范围。

### 板端执行与文件操作

- `rdk_exec`、`rdk_shell`、`rdk_files write/upload` 等通过 SSH 在板端以**配置的登录用户身份**执行（官方 RDK 镜像常见为 `root`，因此能力等同于该用户在该板上的 shell 权限）。命令不是沙箱化的：请只把设备凭据交给你信任的智能体与会话。
- `rdk_files upload` 从本机读取用户给出的路径、`download/write` 可写本机用户给出的路径——这是**用户授权的主机文件操作**，以 DSH 进程的系统用户权限执行。只对你自己拥有或明确授权访问的路径使用；不要把智能体引导到你不希望它读写的本机路径。`rdk_files read` 只返回前若干字节（大文件预览截断），截断的预览在 UI 中只读，防止误覆盖大文件。

### 烧录护栏

- 真实 TF 卡写入只针对用户显式选择的**可移动**目标；引擎拒绝内置磁盘，拒绝 S100/S100P/S600 走 `dd`（除非代码层显式 `force`，UI 不提供），并在镜像名称提示的板型与所选板型不符且未强制时拒绝。
- 写入前 UI 要求输入目标磁盘 id 确认；支持 `dryRun`（只读镜像并统计字节，不写盘）和可选的前 N MB 回读 sha256 校验。真实写入还需要 DSH 进程对原始设备节点有写权限——请只为可信任务提升权限，不要用 `sudo` 运行来历不明的脚本。
- S100/S100P/S600 XBurn 与 eMMC 流程**仅提供指引**，插件不内置、不调用厂商 XBurn 工具或固件。

## 已知限制与威胁模型之外（如实披露）

- **SSH 主机密钥未做 pin/校验**：当前 `lib/ssh.js` 直接使用 `ssh2` 的默认连接参数（`readyTimeout` / keepalive），**没有实现** `hostVerifier`、known_hosts 或指纹确认。这意味着在中间人可介入的网络里，攻击者若能劫持 DNS/ARP，理论上可冒充你的开发板。请只在可信局域网或你自己控制的网络（如 VPN、SSH 端口转发）中使用；如你所在环境需要严格的主机密钥校验，请在 issue 中提出或在 PR 中实现。
- **状态文件明文**：见上；不防御本机其他同权限用户或已拿到你账户的攻击者。
- **不是沙箱**：SSH 用户（常见为 `root`）可对板子做任何事；插件只约束「烧录」这一类高风险路径，不限制普通命令。
- **依赖与宿主**：安全边界也依赖 DSH 0.3.0-rc.3 自身的认证/隔离，以及 `ssh2`、`ws`、`jpeg-js` 等第三方库（见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)）。依赖漏洞请同样私下报告。
- **未验证的硬件路径**：物理 TF 写卡、X3/X5/S100/S100P 实板、S 系列 XBurn 与 eMMC 实机烧录、实体显示器上的 VNC 见 [docs/VERIFICATION.md](docs/VERIFICATION.md)；这些路径的测试覆盖有限，请勿在不可恢复的数据或生产设备上依赖未经你验证的行为。

## 公开 issue / PR 中的脱敏要求

- **不要**把以下内容放进公开 issue、PR、截图或日志：SSH 密码、私钥（`-----BEGIN ... PRIVATE KEY-----`）、passphrase、VNC 口令、npm / GitHub / API token、`.env` 内容、**固件与系统镜像**（`.img` / `.img.xz` / `.img.gz` / `.hbm`、厂商 XBurn 固件）、未脱敏的内网 IP / 域名 / hostname / 设备序列号。
- 用 `192.0.2.x`、`board.local`、`example.invalid` 之类的占位值替换真实地址；截图前遮住设备列表里的 IP、用户名与状态文件路径。
- 为定位问题提供日志时，只贴与问题相关的行，并先自行检查是否含凭据或私有地址。仓库的 `npm run check:secrets` 会扫描跟踪文件里的私钥、常见 token 形态与已知的私有沙箱标识，但它只是最后一道底线，不能替代你的自查。

## 对贡献者的安全要求

- 新的 `/api/rdkstudio/*` 路由或 WebSocket 必须继续挂在 DSH 的 owner 认证下（`auth: 'required'`），不得开放未认证路由或额外监听端口。
- 凭据不得进入响应、工具返回、日志、错误消息或测试快照；新增测试夹具使用明显的假值（如 `secret55`、`wrongpw`）。
- 涉及写盘、命令执行、文件路径、主机/端口校验的改动需要额外的测试与维护者 review；不得放宽烧录护栏。

---

*Last updated: 2026-12-19（与 `dsh-rdkstudio@1.1.0` 同步；1.1.0 仅改客户端布局，安全模型未变）。*