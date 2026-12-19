# 发布流程 · Releasing `dsh-rdkstudio`

面向维护者（当前：Qiaolong Li）。本文写明版本语义、发布前检查清单与 v1.0.0 的实际发布步骤；每个命令都可以在仓库根直接照做。发布物 = GitHub 标签/Release + （需要 `npm login` 的）npm registry 包。

- 版本与变更记录：[CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 风格）
- 包名 `dsh-rdkstudio` · 许可 MIT · 仓库 `QiaolongLi1201/dsh-rdkstudio`（`main` 分支）
- 唯一版本来源：`package.json` 的 `version`（`lib/version.js` 读取它；`package-lock.json` 与 git 标签 `vX.Y.Z` 必须与之一致）

---

## 1. 语义化版本（SemVer）对本插件的含义

版本号 `MAJOR.MINOR.PATCH`，标签写作 `vX.Y.Z`（不带前缀地写在 `package.json`）。

| 变更 | 版本位 | 本插件中的判定标准 |
|---|---|---|
| **MAJOR** | `X` | 对使用者不兼容：`engines.dsh` 兼容范围或 `engines.node` 要求提升到不再支持旧版本；`cordis.patch.yml` 的行 id / 包名变化；既有 `rdk_*` 工具被移除、改名或参数/返回形状不兼容；`/api/rdkstudio/*` 路由或 WS 协议不兼容；状态文件 `$DSH_HOME/rdkstudio/state.json` 格式不向后兼容；需要用户手动迁移步骤。**DSH `engines.dsh` 不兼容变更（如只支持新 DSH 版本）＝ MAJOR。** |
| **MINOR** | `Y` | 向后兼容的新能力：新增页签/界面流程、新增 `rdk_*` 工具或 action、新增只读诊断/烧录能力、新增可选的参数或返回字段、新增 i18n 语言；`engines.dsh` 兼容范围**放宽**（支持更多 DSH 版本）通常是 MINOR。 |
| **PATCH** | `Z` | 向后兼容的修复：bug、文案/翻译修正、文档、依赖的安全升级（不改变对外契约）、测试/CI 改进、主题与对比度修复、探测脚本对既有板型的兼容修补。 |

补充规则：

- `1.0.0` 之前的 `0.x` 不承诺兼容；`0.1.0` 是本地原型（`@local/dsh-rdkstudio`），未公开发布、未打标签。
- 预发布用 `1.1.0-rc.1` 这类后缀，标签写 `v1.1.0-rc.1`，并**不要**把它设为 npm 的 `latest`。
- 破坏性变更即使伴随新功能也只升 MAJOR；一个版本里混有多种变更时取最高位。
- `engines.dsh` 目前是 `^0.3.0-rc.3`，只在 DSH `0.3.0-rc.3` 上实测。DSH 发布新的不兼容版本时：先在 PR 里适配并扩大/调整 `engines.dsh` → 若因此不再支持旧的 `0.3.0-rc.3`，按 **MAJOR** 处理并在 `CHANGELOG.md` 的 `Changed` 写明迁移方式。
- `engines.node` 当前 `>=20.14`（`scripts/run-tests.mjs` 只在支持的版本上加 `--test-force-exit`；Node 20 不会展开带引号的测试 glob）。
- 依赖升级由 Dependabot 月度提 PR；合并前按第 2 节检查，PATCH 即可，涉及许可变化时同步 `THIRD-PARTY-NOTICES.md`。

---

## 2. 发布前检查清单

在 `main` 上、`git status` 干净时执行；全部通过才可打标签。与 `package.json` 的 `scripts` 一一对应：

| # | 命令 | 期望 | 说明 |
|---|---|---|---|
| 1 | `npm ci` | exit 0 | 从 `package-lock.json` 干净安装；lockfile 的 `name`/`version`/`engines` 必须与 `package.json` 一致（`npm install --package-lock-only` 可同步） |
| 2 | `npm run check:syntax` | `checked N files, 0 with syntax errors` | `node --experimental-vm-modules scripts/check-syntax.mjs`，单进程检查 `index.js`、`lib/`、`src/`、`scripts/` 等全部 JS 源码 |
| 3 | `npm run check:tokens` | `non-theme/unknown: (none)` | `scripts/check-css.mjs` 审计 `src/client/styles.js` 的颜色仅用宿主 token 或 `--rdk-*` 派生变量 |
| 4 | `node scripts/check-contrast.mjs` | `contrast check passed for light + dark --rdk-* palette` | 亮/暗两套配色 WCAG 对比度（正文 ≥ 4.5:1）；改了 `styles.js` 必跑 |
| 5 | `npm run check:secrets` | `scanned N files, 0 potential secret/environment findings` | 扫描跟踪文件里的私钥、常见 token 形态、私有沙箱标识；**0 命中是硬门槛** |
| 6 | `npm test` | 全部通过、exit 0 | `node scripts/run-tests.mjs`：枚举 `test/*.test.mjs` 跑 Node 内置测试运行器；不需要 RDK 板或凭据。用例数与明细记录到 `docs/VERIFICATION.md`，不要手写臆测 |
| 7 | `npm run check:client` | `git diff --exit-code -- client.js` 无输出、exit 0 | 等价于 `node scripts/build-client.mjs && git diff --exit-code -- client.js`；若 `vendor/` 或构建脚本有改，同时确认 `git diff --exit-code -- lib/assets` 为空，生成物必须与提交内容一致 |
| 8 | `npm run pack:check` | tarball 清单符合预期 | `npm pack --dry-run`：含 `index.js`、`client.js`、`lib/`（含 `lib/assets/*`）、`cordis.patch.yml`、`locale/*.json`、`README*.md`、`LICENSE`、`THIRD-PARTY-NOTICES.md`、`CHANGELOG.md`、`docs/DETAIL*.md`、`docs/USAGE*.md`、`icon.svg`、`package.json`；**不含** `node_modules/`、`test/`、`docs/product/`、`docs/design/`、`.env*`、`*.tgz`、任何凭据或临时文件 |
| 9 | 可选：`npm run verify:install` | exit 0 | 干净安装验证：`npm pack` → 在隔离的 `$DSH_HOME` 中安装并启用、断言未认证 401 / owner 认证 API 与 WS 可用 / 卸载干净（18 项断言，`docs/validation/install-verify-report.json`）。需要本机 DSH；**脚本由 W4 负责，目前尚未就绪，若 `scripts/verify-install.mjs` 不存在则跳过并在验证记录中注明** |
| 10 | 可选：`npm run verify:ui` | exit 0 | 真实浏览器验证（隔离 profile 的 DSH Web + 浏览器自动化；22 项断言 + 23 张截图，`docs/validation/ui/`）。需要 DSH 0.3.0-rc.3 CLI 与 `agent-browser`；CI（Ubuntu 无 DSH/浏览器）不跑这两项 |

另外人工核对：

- [ ] `CHANGELOG.md` 的 `[Unreleased]` 已整理为新的 `[X.Y.Z] - YYYY-MM-DD` 段（日期为发布当天），并写清该版本的**验证范围**（`Verified`）与**未验证 / 已知限制**。
- [ ] `README.md` / `README.zh-CN.md`、`docs/VERIFICATION.md`、`CHANGELOG.md` 三处对「已验证 / 未验证」的说法一致（同一版本、同一组事实）；文档里不出现未验证的数字或夸大表述。
- [ ] `docs/cases/`、`docs/validation/` 的证据已脱敏（`npm run check:secrets` 0 命中；无真实内网域名 / IP / hostname / 凭据）。
- [ ] `package.json` 的 `name`、`version`、`license`、`author`、`repository`、`homepage`、`bugs`、`engines`、`files` 正确；`cordis.patch.yml` 的 `name`、Client bundle id、`package.json.name` 三者相等；`package-lock.json` 的 `name`/`version`/`engines` 与 `package.json` 一致。
- [ ] 若依赖或 vendored 组件有变：`THIRD-PARTY-NOTICES.md` 与 `package-lock.json` 同步。
- [ ] npm 登录状态：`npm whoami` 返回维护者账号。**当前开发机上未登录（`npm whoami` → `E401 Unauthorized`），所以 npm 发布是「已准备、待登录」的维护者动作**。
- [ ] GitHub CLI 已登录且有仓库权限：`gh auth status`。（发布后状态：`gh` 已登录为 `QiaolongLi1201`，public 仓库 `QiaolongLi1201/dsh-rdkstudio` 已存在，`origin` 已配置，`main` 与 `v1.0.0` 已推送，CI run `50483220285` 四档 Node 全绿；见第 3 节第 1 步。）
- [ ] 打标签前在最终 commit 上再跑一遍第 2–8 项（或确认 CI 在该 commit 全绿）。

---

## 3. 发布步骤（以 v1.0.0 为例）

> 顺序：先本地绿灯 → 建/推仓库 → 打标签 → GitHub Release → npm 发布 → 发布后验证与记录。**GitHub Release 不依赖 npm 发布**：若 npm 尚未登录，可以先完成 GitHub 侧并如实声明「尚未发布到 npm」。

### 3.1 准备：仓库、commit 与标签

```bash
# 在仓库根，main 分支，工作区干净、所有检查通过
git status                       # 应为 clean
git remote -v                    # 没有 remote 时先添加
gh repo create QiaolongLi1201/dsh-rdkstudio --public --source=. --remote=origin --push
# 已有远端时：git push -u origin main

# 确认将要发布的 commit
git rev-parse HEAD               # 记下完整 40 位 SHA，用于 Release notes 与 README 的 git spec pin
```

在仓库 Settings 中确认：Issues 开启、Private Vulnerability Reporting 开启（`SECURITY.md` 的首选渠道）、`main` 分支保护要求 CI 通过。

### 3.2 打标签并推送

```bash
# 注解标签，名称必须是 v 前缀的 SemVer
git tag -a v1.0.0 -m "dsh-rdkstudio v1.0.0 — RDK Workbench 首个公开发布"
git push origin v1.0.0           # 或 git push origin main --follow-tags
```

### 3.3 从 CHANGELOG 生成 Release notes 并创建 GitHub Release

Release notes 取自 `CHANGELOG.md` 的 `[1.0.0] - 2026-12-19` 段（到下一个 `## [` 之前）；用脚本抽取可避免手改走样：

```bash
# 抽取当前版本段到临时文件（不放进仓库；RELEASE_NOTES 可按需改到 .git/ 下）
awk '/^## \[1\.0\.0\]/{flag=1;next}/^## \[/{flag=0}flag' CHANGELOG.md > /tmp/rdkstudio-1.0.0-notes.md
# 在开头加一行指向 CHANGELOG 的说明
{ echo '> 完整变更记录见 [CHANGELOG.md](CHANGELOG.md)。本 Release 对应 npm 包 `dsh-rdkstudio@1.0.0` 与 git 标签 `v1.0.0`。'; echo; cat /tmp/rdkstudio-1.0.0-notes.md; } > /tmp/rdkstudio-1.0.0-release.md

gh release create v1.0.0 --title "dsh-rdkstudio v1.0.0 — RDK Workbench" --notes-file /tmp/rdkstudio-1.0.0-release.md
# 可选：同时附上 tarball 与 sha256（先 npm pack 生成 .tgz，再把它作为 asset 上传）
# gh release create v1.0.0 --title "…" --notes-file /tmp/rdkstudio-1.0.0-release.md dsh-rdkstudio-1.0.0.tgz
# gh release upload v1.0.0 dsh-rdkstudio-1.0.0.tgz --clobber   # 已创建后补传
```

（如果为本次发布创建的是预发布版本，用 `--prerelease`；正式版不要加。）

### 3.4 发布到 npm registry（需要维护者凭据）

前提：`npm whoami` 返回你的 npm 账号（首次先 `npm login`，或配置带 `publish` 权限的 granular token；**不要把 token 写进仓库、脚本或 CI 日志**）。

```bash
npm whoami                                   # 必须成功；当前开发机上为 E401
npm pack --dry-run                           # 再看一眼清单（与第 2 节 #8 相同）
npm publish --access public                  # 首次发布；若 2FA 要求 OTP 会提示输入
# 可选但推荐：把 registry 可发布的 tarball 留一份并计算校验和
#   npm pack  →  dsh-rdkstudio-1.0.0.tgz ；shasum -a 256 dsh-rdkstudio-1.0.0.tgz
```

- `package.json` 无 `private: true`，`name` 为 `dsh-rdkstudio`，`license` 为 `MIT`，`access public` 适用于无 scope 包（首次发布必须显式或默认 public）。
- `prepublishOnly` 未配置；**发布前必须手动跑完第 2 节清单**（尤其 `npm run check:client` 与 `npm test`）。
- 如果 `npm publish` 失败且原因只是 `E401` / `EOTP` / `ENEEDAUTH`，说明未登录或凭据不足：GitHub Release 已完成的情况下，在 `README` / `docs/VERIFICATION.md` 中如实写「尚未发布到 npm」，不要声称已发布。

### 3.5 发布后验证

```bash
npm view dsh-rdkstudio@1.0.0 version dist.tarball dist.shasum   # 应返回 1.0.0 与 tarball 信息
curl -s https://registry.npmjs.org/dsh-rdkstudio/1.0.0 | head -c 300
dsh plugin --profile <隔离 profile> add dsh-rdkstudio@1.0.0      # 用 registry 包名走一遍安装
node scripts/verify-install.mjs                                  # 若脚本已就绪：隔离 DSH_HOME 中的安装/启用/卸载
gh release view v1.0.0 --web                                     # 确认 Release 页面与 notes 正常
gh run list --workflow ci.yml --limit 5                          # 确认该 commit 的 CI 全绿
```

把结果写入记录并回填文档：

1. `docs/VERIFICATION.md`：CI 运行链接与绿色结果（已记录于 §9）、npm 发布后的 `npm view` 输出、`verify:install` 结果（含 commit SHA 与版本号）；首次 Actions 运行链接写入其中。
2. `README.md` / `README.zh-CN.md`：把 npm 安装段从「发布后」改为已发布，并更新 git spec pin（全 40 位 commit）为本次标签指向的 commit。
3. 若本次发布顺带补做了真板/浏览器复验，更新 `docs/VERIFICATION.md` 与 `docs/CASES.md` 的证据。
4. `CHANGELOG.md` 的 `[X.Y.Z]` 段保持与实际发布一致；在 `Unreleased` 中留空待下一版本。

---

## 4. 回滚、弃用（deprecate）与 yank

发布不可变：**已发布的 npm 版本号与已推送的标签不要删除重发同名版本**（npm 允许在 72 小时内 `npm unpublish`，但会破坏已钉版本的安装；GitHub 标签重写会破坏 git spec pin 的可复现性）。按情形处理：

| 情形 | 做法 |
|---|---|
| npm 包内容有缺陷但未造成安全问题 | **尽快发新的 PATCH**（`1.0.1`）修复；在 `CHANGELOG.md` 写明，并在 npm 上 `npm deprecate dsh-rdkstudio@1.0.0 "use 1.0.1"` 提示仍在用旧版的人。GitHub 上也发布对应 Release。 |
| 已发布版本有严重问题（可用性/安全）且新 PATCH 来不及 | 先 `npm deprecate dsh-rdkstudio@1.0.0 "broken: upgrade to 1.0.1"` 把旧版标为弃用，再发修复版；若用户已安装，在 SECURITY/CHANGELOG 中说明影响与缓解办法。 |
| GitHub Release notes 有误 | `gh release edit v1.0.0 --notes-file <更正后的 notes>`；**不移动标签**。 |
| 标签打错 commit（尚未发布到 npm、Release 尚未广泛传播） | 在 GitHub 删除 Release 与标签（`gh release delete v1.0.0 --yes`、`git push origin :refs/tags/v1.0.0`、`git tag -d v1.0.0`），修正后重新打同一个版本标签；若已发 npm，改发下一个 PATCH，不重发。 |
| 极端的 npm yank（敏感信息/凭据意外打进 tarball） | **先按 `SECURITY.md` 私下处理并轮换已暴露的凭据**；再 `npm unpublish dsh-rdkstudio@1.0.0`（72 小时内可整包撤回；超过 72 小时通常只能 `npm deprecate`，或联系 npm support 说明敏感信息），同时 `gh release delete v1.0.0`、`git push origin :refs/tags/v1.0.0`，发修复版本；在 `CHANGELOG.md` 与 SECURITY/Advisory 中记录。yank 是最后手段：它会让依赖该版本的下游安装失败。 |
| 某版本依赖了有漏洞的第三方库 | 升级依赖发 PATCH；安全通告按 `SECURITY.md` 的私下渠道处理，发布后在 `CHANGELOG.md` 的 `Security` 小节注明。 |

发布前把第 2 节清单跑满，是避免 yank 的唯一可靠办法。

---

## 5. 版本记录模板

发布时把 `CHANGELOG.md` 的 `[Unreleased]` 替换为：

```markdown
## [X.Y.Z] - YYYY-MM-DD

### Added / Changed / Fixed / Security / Verification / Not verified
- …
```

并在文末维护比较链接（`[X.Y.Z]: https://github.com/QiaolongLi1201/dsh-rdkstudio/compare/vPREV...vX.Y.Z`）。`0.1.0` 为本地原型，未打标签。

---

*相关文档：[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) · [docs/VERIFICATION.md](docs/VERIFICATION.md)*