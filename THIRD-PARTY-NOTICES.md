# 第三方声明 · Third-Party Notices

**项目**：`dsh-rdkstudio`（RDK Workbench）1.0.0 — MIT，© 2026 Qiaolong Li
**范围**：本文件列出随包分发（vendored）的组件、npm 运行时依赖树与仅用于开发/测试的依赖，以及各自的版本、许可与要点。版本号以 `package-lock.json`（lockfileVersion 3）实际解析结果为准；`package.json` 中的 `^` 范围只是声明。

> 本项目**不修改**这些第三方库的源码，也不改变其许可。`vendor/` 与 `lib/assets/` 下是上游构建产物的原样拷贝（逐字节一致，见 `scripts/build-client.mjs` 与 `lib/assets/LICENSE`）。
> 完整许可原文：vendored 组件见本仓库 [`vendor/LICENSE`](vendor/LICENSE)（`lib/assets/LICENSE` 为同一文件）；npm 依赖的原文位于各自包的 `LICENSE` / `LICENSE.md` 文件（如 `node_modules/ssh2/LICENSE`，安装后可见，tarball 内不重复打包）。本文件是摘要与指引，如与原文冲突，以原文为准。

---

## 1. 随包 vendor 的前端组件（直接打进 npm tarball，位于 `lib/assets/`）

| 组件 | 版本 | 许可 | 版权 / 来源 | 在项目中的用途 |
|---|---|---|---|---|
| xterm.js（`@xterm/xterm` 构建产物 `xterm.js`、`xterm.css`） | 5.5.0 | MIT | © 2017–2019 The xterm.js authors；© 2014–2016 SourceLair Private Company；© 2012–2013 Christopher Jeffrey — <https://github.com/xtermjs/xterm.js> · <https://www.npmjs.com/package/@xterm/xterm> | 终端页签的终端模拟器；由 `lib/api.js` 通过 owner-only 路由 `/api/rdkstudio/vendor/*` 懒加载 |
| @xterm/addon-fit（`addon-fit.js`） | 0.10.0 | MIT | The xterm.js authors — <https://github.com/xtermjs/xterm.js/tree/master/addons/addon-fit> · <https://www.npmjs.com/package/@xterm/addon-fit> | 终端自适应容器尺寸 |

- **许可要点（MIT）**：允许使用、复制、修改、合并、发布、分发、再许可及销售；条件是保留版权声明与本许可声明；软件按「原样」提供，不带任何明示或默示担保，作者不对使用或其他行为产生的索赔负责。全文见 [`vendor/LICENSE`](vendor/LICENSE)。
- 说明：`vendor/LICENSE` 是 xterm.js 上游 `LICENSE` 的原文（同时覆盖 xterm.js 与同项目的 addon-fit）。本项目未改动 `vendor/xterm.js`、`vendor/xterm.css`、`vendor/addon-fit.js`；`lib/assets/*` 是构建时从 `vendor/` 拷贝的同一份字节。

---

## 2. npm 运行时依赖（`dependencies`，用户安装插件时由 npm 安装）

### 2.1 直接依赖

| 包 | 版本 | 许可 | 版权 / 来源 | 用途 |
|---|---|---|---|---|
| ssh2 | 1.17.0 | MIT | © Brian White — <https://github.com/mscdex/ssh2> · <https://www.npmjs.com/package/ssh2> | SSH / SFTP / `direct-tcpip` 隧道（设备连接、exec、交互 shell、SFTP、VNC over SSH） |
| ws | 8.23.4 | MIT | © 2011 Einar Otto Stangvik；© 2013 Arnout Kazemier and contributors；© 2016 Luigi Pinca and contributors — <https://github.com/websockets/ws> · <https://www.npmjs.com/package/ws> | `/api/rdkstudio/ws` WebSocket 服务与测试中的客户端 |
| jpeg-js | 0.4.4 | BSD-3-Clause | © 2014, Eugene Ware — <https://github.com/eugeneware/jpeg-js> · <https://www.npmjs.com/package/jpeg-js> | 纯 JS JPEG 编码（VNC 帧 → `rdk_vnc screenshot` / 桌面画布图像）；解码仅用于测试校验 |

### 2.2 传递依赖（由 ssh2 引入）

| 包 | 版本 | 许可 | 来源 | 说明 |
|---|---|---|---|---|
| asn1 | 0.2.6 | MIT | © 2011 Mark Cavage — <https://github.com/joyent/node-asn1> · <https://www.npmjs.com/package/asn1> | ssh2 的 ASN.1 解析；`safer-buffer` 为其依赖 |
| bcrypt-pbkdf | 1.0.2 | BSD-3-Clause | Joyent / OpenBSD 相关版权 — <https://github.com/joyent/node-bcrypt-pbkdf> · <https://www.npmjs.com/package/bcrypt-pbkdf> | ssh2 的私钥口令（passphrase）KDF；依赖 `tweetnacl`。其 `LICENSE` 含 Blowfish 部分（BSD-3-Clause 式）、bcrypt_pbkdf 与 JS 性能改进部分（均为 ISC 式 permisive 条款），npm 元数据标注为 `BSD-3-Clause` |
| safer-buffer | 2.1.2 | MIT | © 2018 Nikita Skovoroda — <https://github.com/ChALkeR/safer-buffer> · <https://www.npmjs.com/package/safer-buffer> | asn1 / bcrypt-pbkdf 的 Buffer 兼容层 |
| tweetnacl | 0.14.5 | Unlicense | TweetNaCl-js contributors — <https://github.com/dchest/tweetnacl-js> · <https://www.npmjs.com/package/tweetnacl> | bcrypt-pbkdf 的底层密码学原语 |

### 2.3 可选依赖（optionalDependencies，原生加速，安装失败不影响功能）

| 包 | 版本 | 许可 | 来源 | 说明 |
|---|---|---|---|---|
| cpu-features | 0.0.10 | MIT（npm registry 标注；作者 Brian White） | <https://github.com/mscdex/cpu-features> · <https://www.npmjs.com/package/cpu-features> | ssh2 的可选原生加速；需要编译环境，装不上会自动跳过。依赖 `buildcheck` 与 `nan` |
| nan | 2.30.0 | MIT | © 2018 NAN contributors — <https://github.com/nodejs/nan> · <https://www.npmjs.com/package/nan> | 原生模块头文件库（cpu-features 使用） |
| buildcheck | 0.0.7 | MIT（npm registry 元数据 `licenses: [{ type: "MIT" }]`） | <https://github.com/mscdex/buildcheck> · <https://www.npmjs.com/package/buildcheck> | cpu-features 的构建期依赖（可选传递依赖） |

- `ws` 在 `peerDependenciesMeta` 中把 `bufferutil`、`utf-8-validate` 标为可选 peer；本项目**未安装**它们，也不在本项目依赖树内。
- **许可要点**：
  - **MIT**：保留版权与许可声明即可用于任何目的；无担保。
  - **BSD-3-Clause**（jpeg-js、bcrypt-pbkdf）：允许源码与二进制再分发；须保留版权声明、条件列表与免责声明；未经书面许可不得用作者或贡献者名义为衍生产品背书；无担保。
  - **Unlicense**（tweetnacl）：公有领域贡献，无任何条件。
  - 各包完整条文见其 `node_modules/<包>/LICENSE`（或 `LICENSE.md`）；本仓库不内嵌这些原文。

---

## 3. 仅开发 / 测试依赖（`devDependencies`，不随包分发给使用者）

| 包 | 版本 | 许可 | 来源 | 用途 |
|---|---|---|---|---|
| react | 19.3.1 | MIT | <https://react.dev> · <https://github.com/facebook/react> · <https://www.npmjs.com/package/react> | 浏览器端 UI 运行时（由 DSH 宿主提供）；测试中用于把 `client.js` 的真实组件服务端渲染做冒烟检查 |
| react-dom | 19.3.1 | MIT | 同上 · <https://www.npmjs.com/package/react-dom> | 客户端渲染器（宿主提供）；测试中用 `react-dom/server` 的 `renderToStaticMarkup` |
| scheduler | 0.28.0 | MIT | 同上 · <https://www.npmjs.com/package/scheduler> | react-dom 的传递依赖 |

- 这三者只出现在 `devDependencies`，**不会**被 `npm install --omit=dev` 安装，也不在发布 tarball 中。浏览器 bundle `client.js` 不内嵌 React 代码，而是在运行时通过 DSH 模块加载器 `require('react')` 取得宿主提供的那一份。
- 许可要点同 MIT（保留版权与许可声明、无担保）。

---

## 4. 运行环境与外部工具（非本项目分发）

- **DeepSeek Harness（DSH）**：插件运行于用户自己的 DSH 中，DSH 本身不随本包分发。
- **x11vnc / Xvfb / xclock / xz / hstr / TROS / ROS 2 / `hrt_model_exec` 等**：只在用户的开发板或本机上按需调用或给出指引，本项目不包含、不修改、也不再分发它们；各自遵循其自身许可。
- **官方 RDK 镜像与厂商 XBurn 固件**：不属于本项目，也不会被插件下载或写入；S 系列与 eMMC 流程仅给出文字指引。

---

## 5. 维护约定

- 升级、新增或移除依赖时，请同步更新本文件、`package-lock.json`，并确保新许可与 MIT 兼容；Dependabot 的月度 PR 也适用这一要求（见 `.github/dependabot.yml`）。
- 如果你认为本项目的任何内容侵犯了你的版权，请通过 [SECURITY.md](SECURITY.md) 中的私下渠道或 issue 联系维护者，我们会尽快核实并处理。