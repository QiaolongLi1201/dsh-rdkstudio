# 感谢贡献！请按下面几项填写，方便评审与回溯。

## 改动说明

<!-- 这个 PR 解决什么问题 / 增加什么能力？关联的 issue：Fixes #… / Closes #… -->

- 

## 改动类型

- [ ] `feat` 新功能（界面页签 / `rdk_*` 工具 / 主机引擎能力）
- [ ] `fix` 缺陷修复
- [ ] `docs` 文档（README / USAGE / VERIFICATION / CHANGELOG / 治理文件）
- [ ] `chore` 构建、CI、依赖、测试基础设施
- [ ] 破坏性变更（请在下方写明迁移方式与版本影响，见 `RELEASING.md` 的 SemVer 规则）

## 验证命令与结果

<!-- 粘真实输出或关键行，不要只写「已测试」。涉及界面的改动请附截图或说明是在哪个 DSH 版本 / 主题 / 语言下看的。 -->

| 命令 | 结果（通过/失败 + 关键输出） |
|---|---|
| `npm ci` | |
| `npm run check:syntax` | |
| `npm run check:tokens` | |
| `npm run check:secrets` | |
| `npm run check:client`（或 `node scripts/build-client.mjs && git diff --exit-code -- client.js`） | |
| `npm test` | tests __ / pass __ / fail __ |
| `npm run pack:check` | |
| 可选：`npm run verify:install` / `npm run verify:ui` / 真板复验 | |

## 是否影响凭据 / 安全

<!-- 触及 lib/common.js 的 state.json 读写、lib/api.js 路由、lib/tools.js 工具入参/返回、lib/ssh.js、lib/flash.js 的写盘护栏，或任何密码/私钥/口令处理路径时，必须逐项回答。 -->

- [ ] 本 PR **不**涉及凭据、认证、写盘、命令执行或文件上传/下载路径。
- [ ] 本 PR 涉及上述路径，已确认：
  - [ ] 密码 / 私钥 / passphrase / VNC 口令不会出现在 API/WS 响应、工具返回、日志或测试夹具以外的任何地方；
  - [ ] `/api/rdkstudio/*` 与 `/api/rdkstudio/ws` 仍挂在 DSH owner 认证（`auth: 'required'`）下，没有新开未认证路由或额外端口；
  - [ ] 新增/修改的 `rdk_*` 工具在成功与失败时都返回统一形状（`{ ok: true, … }` / `{ ok: false, error: { code, message } }`），失败不抛出未处理异常；
  - [ ] 没有放宽烧录护栏（内置盘拒绝、S 系列拒绝 dd、镜像/板型不匹配拒绝、显式确认）；
  - [ ] `npm run check:secrets` 0 命中，且新增的测试夹具都是明显的假值（如 `secret55`）。
- 安全模型或威胁面有变化？请同步更新 `SECURITY.md`。

## 文档更新

- [ ] 用户可见行为变化已更新 `docs/USAGE.md`（必要时 `README.md` / `README.zh-CN.md`）；
- [ ] 验证范围或「未验证 / 已知限制」有变化：已更新 `docs/VERIFICATION.md`，并保持与 `CHANGELOG.md`、README 的「已验证 / 未验证」陈述一致；
- [ ] 新增或修改 `rdk_*` 工具后，`lib/tools.js` 的描述/schema、`README.md` 工具表、`locale/*.json` 元数据保持同步；
- [ ] 第三方依赖或 vendored 文件变化：已更新 `THIRD-PARTY-NOTICES.md` 与 `vendor/LICENSE`（如涉及）；
- [ ] 以上均不适用（纯内部重构 / 测试），原因：<!-- 写明 -->

## 自检清单

- [ ] 我已运行 `npm ci && npm test` 并全部通过；
- [ ] 若改了 `src/client/*.js`，已运行 `node scripts/build-client.mjs` 并把重建后的 `client.js` 一并提交（CI 会检查 `git diff --exit-code -- client.js lib/assets`）；
- [ ] 提交信息符合 `CONTRIBUTING.md`（`feat:` / `fix:` / `docs:` / `chore:`，简体中文或英文 imperative 均可）；
- [ ] 遵循 `CODE_OF_CONDUCT.md` 的行为准则；
- [ ] 没有提交 `node_modules/`、`*.tgz`、`.env*`、`$DSH_HOME` 下的状态文件或任何真实凭据 / 固件 / 未脱敏的内网地址。