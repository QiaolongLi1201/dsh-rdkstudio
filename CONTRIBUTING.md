# 贡献指南 · Contributing to dsh-rdkstudio

感谢愿意改进 RDK Workbench！这是一个 **DeepSeek Harness（DSH）插件**：浏览器端 UI 与 11 个 `rdk_*` 智能体工具共用同一个 Host 服务（`lib/service.js`）。无论你是修一个界面文案、补一个工具、还是跑通一次真板验证，下面这份指南都适用。

- 行为准则：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)（参与即表示同意遵守）
- 安全漏洞：**不要开公开 issue**，见 [SECURITY.md](SECURITY.md)
- 版本与发布流程：[RELEASING.md](RELEASING.md)
- 使用与排障：[docs/USAGE.md](docs/USAGE.md) · [docs/VERIFICATION.md](docs/VERIFICATION.md)

---

## 1. 环境要求

| 项 | 要求 | 说明 |
|---|---|---|
| Node.js | **≥ 20.14**（`engines.node`） | 20.14+/22.x/24.x/25.x 均被 CI 覆盖；20.12–20.13 不支持 `--test-force-exit`，已不再作为支持范围 |
| npm | 随 Node 自带（9+） | `package-lock.json` 为 lockfileVersion 3，CI 用 `npm ci` |
| 操作系统 | 开发：macOS / Linux / WSL 均可 | CI 在 `ubuntu-latest` 上跑；Windows 原生不是官方测试路径（脚本以 POSIX shell 为主） |
| DSH | **0.3.0-rc.3**（`engines.dsh: ^0.3.0-rc.3`） | 仅做单元/构建/打包时**不需要**安装 DSH；要观察真实插件加载、侧栏入口和工具注册时，才需要本机有 DSH Desktop 或 Web |

> 不需要 RDK 开发板、不需要模型密钥、不需要网络凭据：`npm ci && npm test` 全部在本地 mock/回环上完成（真实 ssh2 客户端 ↔ ssh2 服务端、mock RFB 服务器、临时 HTTP+WS 服务器、React SSR）。

## 2. 5 分钟上手

```bash
git clone https://github.com/QiaolongLi1201/dsh-rdkstudio.git
cd dsh-rdkstudio
npm ci                      # 安装 ssh2 / ws / jpeg-js 与 devDependencies（react、react-dom）
npm test                    # 单元 + 集成 + mock 协议 + SSR 冒烟（见 docs/VERIFICATION.md 的当前计数）
npm run build               # 仅当你要改 src/client/*.js 时：重建 client.js 与 lib/assets/
```

`npm test` 入口是 `node scripts/run-tests.mjs`：它自己枚举 `test/*.test.mjs` 再调用 Node 内置测试运行器（Node 20 不会展开带引号的 glob；脚本只在支持时加 `--test-force-exit`）。跑单个文件：`node scripts/run-tests.mjs test/vnc.test.mjs`。

在本机 DSH 中试装（可选）：

```bash
dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio
# 或在 DSH 里用 plugin_manager install_bundle(target="/abs/path/to/dsh-rdkstudio")
# 启用行 include:rdkstudio-workbench（Plugins 开关），侧栏出现 RDK 工作台
```

启用后如果改了 Host 或 client，在 Plugins 里把该行关一次再开即可热重载；重载会断开当前 SSH/VNC/shell 会话，但已保存设备保留在 `$DSH_HOME/rdkstudio/state.json`。

## 3. 仓库结构与写入边界

```
index.js                  Host 入口：注册 /api/rdkstudio 路由、WS upgrade、rdk_* 工具（inject ['webServer']）
client.js                 ⚠ 生成物：由 scripts/build-client.mjs 从 src/client/*.js 拼接，不要手改
src/client/*.js           手写前端源码（纯 JS + React.createElement，无 JSX、无编译）
  i18n.js icons.js styles.js views.js store.js vnc-stream.js terminals.js panel.js client-main.js
lib/*.js                  Host 引擎：service（统一 API）、ssh、vnc、des、flash、boards、api、tools、seed-prompt、version、common
vendor/                   xterm.js 5.5.0 / addon-fit 0.10.0 上游构建产物（原样）
lib/assets/               构建时从 vendor/ 拷贝的副本（随包分发）
locale/{zh,en}.json       插件元数据（标题、描述、详情文档路径）
scripts/                  构建、测试入口、静态检查、真板验证脚本
test/                     node:test 套件（* .test.mjs）与 mock-vnc-server.mjs
docs/                     USAGE / VERIFICATION / CASES / DETAIL*（公开文档）；product/、design/ 是内部需求与设计记录
.github/                  CI、issue / PR 模板、dependabot
```

**改前端**：只改 `src/client/*.js` → 运行 `node scripts/build-client.mjs`（或 `npm run build`）→ 把重新生成的 `client.js`（以及若 vendor 有变时的 `lib/assets/`）**一起提交**。CI 会重跑构建并 `git diff --exit-code -- client.js lib/assets`，生成物与源码不同步的 PR 会被拒绝。

**改 Host**：直接编辑 `lib/*.js` / `index.js`，用 `npm run check:syntax` 与 `npm test` 回归。工具 schema 在 `lib/tools.js`，改它时同步 `README.md` 的工具表、`locale/*.json` 元数据与相关测试。

**不要提交**：`node_modules/`、`*.tgz`、`.env*`、`$DSH_HOME` 状态文件、真实凭据、固件/镜像、未脱敏的内网地址与 hostname。`.gitignore` 已覆盖常见项，但请自查 `npm run check:secrets`。

## 4. 代码风格

没有 ESLint/Prettier，也没有打包器或转译步骤；风格靠约定 + review：

- **纯 JavaScript ESM**（`"type": "module"`），浏览器源码由 `scripts/build-client.mjs` 按固定顺序拼成单个经典脚本 `client.js`，注册到 `window.__ModuleLoader__.load({ id, factory })`。
- **无分号**（ASI 风格）、**单引号**字符串、2 空格缩进、文件末尾换行、UTF-8 / LF（见 `.editorconfig`）。`vendor/` 与 `lib/assets/` 是上游压缩产物，**不要格式化或手改**。
- React 只用 `React.createElement`（可 `const h = React.createElement`），不使用 JSX；不引入构建器、TypeScript 或新框架。客户端依赖必须由 DSH 宿主提供（当前只有 `react`），不要往 `client.js` 里打包第三方库。
- 颜色只允许使用宿主主题 token（`--dsw-alias-*`）或自有派生变量 `--rdk-*`（定义在 `.rdk-page` 上，并按 DSH 明/暗主题切换）；不要写裸色值。`npm run check:tokens`（`scripts/check-css.mjs`）会审计；`scripts/check-contrast.mjs` 计算亮/暗两套配色对比度（正文 ≥ 4.5:1）。
- i18n：所有面向用户的文案进入 `src/client/i18n.js` 的 zh/en 字典，两侧键集合必须一致、不得留内联 `isZh() ? … : …`；服务端错误带稳定 `code`，客户端用 `errorText.<code>` 映射。`test/i18n.test.mjs` 会检查。
- Host 侧：错误对象保留 `code`（如 `ssh/auth-failed`、`rdk/invalid-host`、`flash/needs-admin`）；`rdk_*` 工具统一返回 `{ ok: true, … }` 或 `{ ok: false, error: { code, message } }`，不要抛出未处理异常。
- 注释解释「为什么」；面向用户的文案与主要文档以中文为主，代码标识符与 commit 用英文。
- 安全相关：密码/私钥/passphrase/VNC 口令不进日志、进响应、进工具返回；写盘护栏（内置盘拒绝、S 系列拒绝 dd、镜像/板型不匹配拒绝）不得放宽。

## 5. 提交信息约定

Conventional-ish 前缀 + 简体中文或英文 imperative 均可：

```
feat: 为 rdk_vnc 增加拖拽插值移动
fix(client): 修正暗色主题主按钮对比度
docs: 补充 SECURITY.md 与 issue 模板
chore(ci): 在 Node 20/22/24/25 上运行 npm test
chore(deps): 升级 ws
```

- 可用类型：`feat`（用户可见的新能力：界面 / `rdk_*` 工具 / 引擎）、`fix`（缺陷）、`docs`、`chore`（构建、CI、依赖、测试基础设施）、`refactor`、`test`、`perf`。可选 scope 如 `(client)`、`(host)`、`(vnc)`、`(flash)`、`(i18n)`、`(ci)`、`(docs)`。
- 第一行写清「做了什么」，不超过约 72 个字符；正文说明动机、取舍与验证方式（贴关键输出）。
- 破坏性变更在正文写 `BREAKING CHANGE:` 并说明迁移；版本影响按 [RELEASING.md](RELEASING.md)。
- 一个 PR 聚焦一件事；`client.js` 重建与 `src/client` 改动放在同一提交，方便回滚。

## 6. 分支与 review 流程

1. 从 `main` 切分支：`feat/<短名>`、`fix/<短名>`、`docs/<短名>` 或 `chore/<短名>`。
2. 本地跑完第 7 节的检查清单，推送分支，向 `main` 开 Pull Request，按模板填写改动说明、验证结果、安全影响、文档更新。
3. CI（`.github/workflows/ci.yml`）在 Node 20/22/24/25 上执行：`npm ci` → `check:syntax` → `check:tokens` → `check:secrets` → `npm test` → 重建 `client.js` 并 `git diff --exit-code` → `npm pack --dry-run`。**CI 必须全绿才能合并**。
4. 至少一位维护者 review 通过后，以 **squash merge** 合入 `main`（保持线性历史与清晰的提交标题）。涉及凭据、路由、烧录护栏、`lib/ssh.js`、`lib/api.js`、`lib/tools.js` 的改动需要维护者明确确认。
5. 维护者（或获得授权的贡献者）按 [RELEASING.md](RELEASING.md) 打标签并发布。外部贡献者提交 PR 即表示同意以 MIT 许可发布其贡献。
6. 首次贡献者：可以直接从带 `good first issue` 的 issue 入手，或先开 issue 对齐方案，避免大改后被要求重来。

## 7. PR 检查清单（提交前逐项确认）

- [ ] `npm ci` 成功（没有改动 `package-lock.json` 而不自洽）。
- [ ] `npm test` 全部通过（`npm test` 会打印 tests/pass/fail 计数；不要修改手写计数，更新 `docs/VERIFICATION.md` 时写实际运行结果）。
- [ ] 改了 `src/client/*.js`：已 `node scripts/build-client.mjs` 并提交重建后的 `client.js`；`npm run check:client` 通过。
- [ ] `npm run check:syntax` 通过（检查 `index.js`、`lib/`、`src/`、`scripts/` 等所有 JS 源码；`node --check` 不够用时用它）。
- [ ] `npm run check:tokens` 通过，且 `node scripts/check-contrast.mjs` 通过（改了 `styles.js` 时必须）。
- [ ] `npm run check:secrets` 0 命中；没有引入真实凭据、内网地址、固件或本机私有路径。
- [ ] `npm pack --dry-run` 的清单里没有 `node_modules/`、测试临时文件、`.env` 或凭据；包含 `LICENSE`、`THIRD-PARTY-NOTICES.md`、`CHANGELOG.md`、`vendor/LICENSE`（经由 `lib/assets/LICENSE`）、`client.js`、`lib/assets/*`。
- [ ] 用户可见变化：同步 `docs/USAGE.md`（必要时 `README.md` / `README.zh-CN.md`）、`CHANGELOG.md` 的 `Unreleased` 段；`rdk_*` 工具变化同步 `lib/tools.js` 描述、README 工具表与 `locale/*.json`。
- [ ] 验证范围变化：同步 `docs/VERIFICATION.md`，且 README / CHANGELOG / VERIFICATION 三处对「已验证 / 未验证」的说法保持一致；新增数字（测试数、对比度等）必须来自实际运行。
- [ ] 安全影响：按 PR 模板的「凭据 / 安全」一节如实回答。
- [ ] 依赖变化：更新 `THIRD-PARTY-NOTICES.md` 与 `package-lock.json`，确认新许可与 MIT 兼容。
- [ ] 提交信息符合约定；没有把无关重构混进本 PR。

可选的发布前验证（见 [RELEASING.md](RELEASING.md)）：`npm run verify:install`（在隔离 `$DSH_HOME` 中从 tarball 走一遍安装/启用/卸载，需要本机 DSH）、`npm run verify:ui`（真实浏览器冒烟，需要 DSH 与自动化环境）、`npm run check:client`、`npm run pack:check`。

## 8. 报告 Bug 需要带什么

请使用 issue 模板（[Bug 报告](.github/ISSUE_TEMPLATE/bug_report.yml) / [功能建议](.github/ISSUE_TEMPLATE/feature_request.yml) / [安装与兼容问题](.github/ISSUE_TEMPLATE/install_help.yml)），至少带上：

1. **DSH 版本与形态**（Desktop / Web / CLI，`dsh --version`）；
2. **操作系统与版本**（运行 DSH 的那台电脑）以及（从源码运行时）Node 版本；
3. **插件版本**（`dsh-rdkstudio` 的 version）与安装方式（本地目录 / tarball / git spec / npm）；
4. **涉及的 `rdk_*` 工具名与 action**（如 `rdk_vnc screenshot`、`rdk_exec`）或界面页签与按钮；
5. **复现步骤**：从启用插件开始的编号步骤；期望结果 vs 实际结果；
6. **已脱敏的日志 / 截图 / 工具返回**（失败时通常是 `{ ok: false, error: { code, message } }`）。

**绝对不要附上**：密码、私钥（PEM/OpenSSH）、passphrase、VNC 口令、npm/GitHub token、固件或系统镜像（`.img` / `.img.xz` / `.img.gz` / `.hbm` / XBurn 固件）、未脱敏的内网 IP / hostname。请把地址替换为 `192.0.2.10`、`board.local` 这类示例值。安全漏洞按 [SECURITY.md](SECURITY.md) 私下报告。

## 9. 开发提示与常见坑

- **Node 20 与测试 glob**：Node 20 的 `--test` 不展开带引号的 glob，且 20.14 之前没有 `--test-force-exit`。不要绕过 `scripts/run-tests.mjs` 改成 `node --test "test/*.test.mjs"`；直接运行 `npm test` 或 `node scripts/run-tests.mjs`。
- **不要在测试里写真实设备**：SSH/exec/shell/VNC 的回归都用 `test/ssh-e2e.test.mjs` 里的真实 ssh2 客户端 ↔ 服务端与 `test/mock-vnc-server.mjs`；真板脚本（`scripts/validate-sandbox.mjs`、`scripts/run-cases.mjs`）只在环境变量里读凭据，绝不能把真实密码写进仓库。
- **真实写盘的测试**只允许写到临时目录里的普通文件 fixture；不要在任何测试或脚本里向真实块设备或 `/dev/rX` 写入。
- **i18n 文案**：新增键必须同时加到 zh 与 en，且不得留空值；`test/i18n.test.mjs` 会断言两侧键集合相等。
- **`client.js` 是生成物**：不要直接改它；改了 `src/client` 后忘记重建，`npm test` 与 `check:client` 都会失败。
- **文档中不要写死未验证的数字**：测试计数以 `docs/VERIFICATION.md` 与实际 `npm test` 输出为准；验证范围未扩展时不要写「已验证」。
- **内部文档**：`docs/product/` 与 `docs/design/` 是 1.0.0 的内部需求/设计记录，不随 npm 包发布；公开文档面向使用者与贡献者。

谢谢你的贡献！🚀