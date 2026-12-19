# RDK Workbench · `dsh-rdkstudio`

**An AI-native workbench for D-Robotics RDK boards, delivered as a DeepSeek Harness (DSH) plugin.**
It brings board bring-up, image flashing, a VNC remote desktop, a terminal, files and ROS/TROS development into one place — and gives DeepSeek the *same* tools the UI uses, so you can either click, or just describe the goal.

> English | [简体中文](README.zh-CN.md)

**Version** 1.0.0 · **License** [MIT](LICENSE) · **Requires** DeepSeek Harness `0.3.0-rc.3` (declared `engines.dsh: ^0.3.0-rc.3`) · Node `>=20.14` for development.

---

## Why

RDK Studio-style tools are traditionally menu-driven desktops built for humans. RDK Workbench keeps the useful parts (device management, flashing wizard, remote desktop, terminal, files, RDK development helpers) but makes the **agent the first-class user**:

- **One engine, two callers.** Every button in the workbench calls the same Host service as the `rdk_*` agent tools. DeepSeek can attach a board to your session, health-check it, run commands, screenshot the desktop and fetch files; you can watch and continue in the workbench.
- **Built for real boards, not a demo.** Board model, OS, kernel, memory, disk, ROS/TROS setups, VNC tooling, BPU helpers are discovered automatically over SSH, for RDK X3 / X5 / S100 / S100P / S600 and generic Linux hosts.
- **Safety where it matters.** Real TF writes refuse internal disks and S-series boards, support dry runs and optional read-back verification; the S-series XBurn and eMMC flows are guidance-only and never silently `dd`. Flashing is always confirmed by typing the target disk id.
- **Credentials stay local.** SSH passwords/keys live only in `$DSH_HOME/rdkstudio/state.json` (mode `0600`) on your machine and never appear in chat, tool results, logs or the API. The UI and API are served under DSH's own authenticated `/api/rdkstudio` routes.

## What you get

A sidebar entry **RDK Workbench** (安装/启用后出现在左侧栏，功能名「RDK 工作台」) opening a panel with seven tabs:

| Tab | What it does |
|---|---|
| **Overview / 概览** | One-form “Add device → Connect & inspect”. Three-step onboarding when no device exists. A "Next step — let DeepSeek do it" composer with quick goals (full health check, check TROS/ROS 2, plan model deployment, check Wi-Fi, troubleshoot remote desktop). Shows the inspected device profile. |
| **Devices / 设备** | Saved devices with live state (online / connecting / offline / error + reason), reconnect, edit, remove, **clear credentials stored on this machine**, inspect again; full device profile (board, chip guess, OS, kernel, arch, cores, memory, root disk, hostname, addresses, ROS/TROS setup scripts & `ros2` availability, VNC binaries, `hrt_model_exec`/BPU helpers, RDK release, uptime, raw DTB model). Shows state-file permission status. |
| **Flash image / 烧录镜像** | Medium matrix: **TF/SD card** (RDK X3/X5, executable here) · eMMC (guidance) · **S100/S100P XBurn** (guidance) · **S600 standalone XBurn** (guidance). TF wizard: ① choose image (scanned `.img` / `.img.xz` / `.img.gz` or absolute path, read-only inspect for format/layout/board hint) → ② choose a **removable** target → ③ board hint / read-back verification size / **dry run** / write with type-the-target-id confirmation. Live progress, speed, ETA, log, cancel; completed jobs show verified bytes. |
| **Remote desktop / 远程桌面** | Built-in RFB (VNC) client tunneled through the device's SSH connection (`direct-tcpip`, tries board-local `127.0.0.1:5900–5905`; no extra exposed port). VNC password (not the SSH password), quality slider 15–95, fit / actual size, view-only, send clipboard text, Ctrl+Alt+Del, keyboard & mouse (buttons, wheel, drag), board VNC environment check. Supports RFB 3.3/3.7/3.8, security None and VNCAUTH, encodings Raw / Hextile / ZRLE / CopyRect / DesktopSize. Not supported: Tight/JPEG encodings, VeNCrypt/TLS. |
| **Terminal / 终端** | xterm.js (vendored, loaded lazily from the owner-only plugin route) attached to a persistent SSH shell per tab. Multiple tabs, independent state; deep-links with TROS hint. |
| **Files / 文件** | SFTP browse, preview/edit/save text files (read-only protection when a preview was truncated), upload local → board with progress events, download board → local. |
| **RDK development / RDK 开发** | Scenario cards that hand the goal to DeepSeek (TROS/ROS 2, BPU model deployment, logs & troubleshooting, network/Wi-Fi) plus one-click read-only checks: `env`, `topics`, `nodes`, `hbm`, logs, network. |

### DeepSeek tools (`rdk_*`, eleven)

All tools return `{ ok: true, … }` on success and `{ ok: false, error: { code, message } }` on failure. They are registered while the plugin is enabled and removed when it is disabled.

| Tool | Purpose |
|---|---|
| `rdk_guide` | Official-manual knowledge card by board family and topic (`flash` / `connect` / `vnc` / `dev` / `all`). |
| `rdk_devices` | `list` / `add` (host, port, username, password or privateKey, name) / `select` / `remove` / `probe`. Device references accept id, name or host. |
| `rdk_connect` | `connect` / `disconnect` / `status`. Friendly classified errors (`ssh/auth-failed`, `ssh/timeout`, `ssh/refused`, `ssh/dns`, `ssh/connect-failed`). |
| `rdk_status` | Full read-only probe → device profile. |
| `rdk_exec` | Run one shell command over SSH with `timeoutMs`, optional `cwd`, optional `sourceTros: true` (sources the board's TROS setup). Returns exit code, stdout, stderr. |
| `rdk_files` | `list` / `read` / `write` / `upload` / `download` over SFTP. |
| `rdk_vnc` | `prepare` / `start` / `stop` / `screenshot` (returns base64 JPEG for vision) / `mouse` (move, left, right, middle, doubleclick, drag_start → move → drag_end with interpolated pointer moves) / `key` / `type` / `clipboard`. |
| `rdk_shell` | `open` / `read` / `input` / `resize` / `close` — persistent interactive shell for `top`, `ros2 topic echo`, etc. |
| `rdk_flash` | `caps` / `targets` / `images` / `inspect` / `addDir` / `start` (dry-run or real; `verifyBytes`, `board`, `eject`) / `cancel` / `eject`. S-series boards are refused for TF dd writes and get XBurn guidance instead. |
| `rdk_ros` | `env` / `topics` / `nodes` / `hbm` / `logs` / `network` — read-only diagnostics with TROS sourced where relevant. |
| `rdk_prompt_for_session` | Build a ready-to-send goal prompt for the current session (`status` / `setup` / `deploy` / `wifi` / `flash`). |

Example things you can say to DeepSeek in a DSH session with this plugin enabled:

- “用 rdk_devices 列出设备；对当前设备 rdk_connect，然后 rdk_status 总结板型、系统、资源、TROS、VNC 与下一步。”
- “用 rdk_exec 在板子上 source 好 TROS 后列出 ros2 包和话题。”
- “用 rdk_ros env/topics/nodes/hbm 查一遍并解释结果。”
- “rdk_vnc prepare 检查板端 VNC 环境，然后 start 并截图告诉我屏幕上有什么。”
- “用 rdk_flash 看看本机有哪些烧录模式和镜像；真实写入前先 dryRun 给我看。”
- Use the **RDK Workbench** panel's AI composer / quick-goal chips to generate these prompts automatically.

## Install

### Prerequisites

- DeepSeek Harness Desktop or Web, version **`0.3.0-rc.3`** (the plugin declares `engines.dsh: ^0.3.0-rc.3`; other DSH versions are refused by the plugin manager with `incompatible-version`).
- Network access to your RDK board via SSH (port 22 by default, any port supported). No npm packages need to be installed globally: runtime dependencies (`ssh2`, `ws`, `jpeg-js`) are declared in `package.json`.

### A. From a local checkout or tarball (works today)

```bash
git clone https://github.com/QiaolongLi1201/dsh-rdkstudio.git
cd dsh-rdkstudio
npm ci            # installs ssh2, ws, jpeg-js and dev/test deps
```

Then either:

- **In the DSH app**: Plugins → **Add plugin** → choose the local directory `/abs/path/to/dsh-rdkstudio`; or
- **With the CLI**:

```bash
dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio
```

or with an agent: call the `plugin_manager` tool with `action: "install_bundle"`, `target: "/abs/path/to/dsh-rdkstudio"`.

If the bundle is installed but its row is not active, enable it from **Plugins** (turn on `RDK Workbench` / row `rdkstudio-workbench`), or `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`.

After a successful enable the sidebar shows **RDK Workbench** (RDK 工作台) and the eleven `rdk_*` tools are registered for new sessions. Data lives in `$DSH_HOME/rdkstudio/` (default `~/.dsh/rdkstudio/state.json`).

> **Replacing 0.1.0 (local `@local/dsh-rdkstudio` link)**: remove the old bundle (`plugin_manager remove_bundle target: "@local/dsh-rdkstudio"` or from Plugins), then install `dsh-rdkstudio` as above. Saved devices in `$DSH_HOME/rdkstudio/state.json` are kept (same directory).

### B. From GitHub (public repository — live)

Pin a full commit so the install is reproducible (this is the v1.0.0 release commit):

```bash
dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#35a5fe4f8d22c67faa43d8324c4c55c47013a32d"
```

or in DSH Desktop: Plugins → Add plugin → paste the same `git+https://…` spec. (Local development directories use `link:` and are not for end users.) Releases: [github.com/QiaolongLi1201/dsh-rdkstudio/releases](https://github.com/QiaolongLi1201/dsh-rdkstudio/releases).

### C. From npm (package prepared; publish requires a maintainer login)

The package is named `dsh-rdkstudio` and versioned `1.0.0`. After a maintainer publishes it:

```bash
dsh plugin --profile desktop add dsh-rdkstudio@1.0.0
```

Until then `npm view dsh-rdkstudio` returns 404 — this README does not claim an npm release that has not happened. Maintainers: see [RELEASING.md](RELEASING.md).

### Enable / disable / uninstall

- **Disable**: Plugins → RDK Workbench → Off. Sidebar entry, panel, `/api/rdkstudio/*` routes and all `rdk_*` tools disappear immediately; in-flight SSH/VNC/shell sessions are closed; saved devices stay.
- **Uninstall**: `plugin_manager remove_bundle target: "dsh-rdkstudio"` (or Plugins → Remove). Delete `$DSH_HOME/rdkstudio/` if you also want to erase saved credentials.

## 30-second start

1. Open **RDK Workbench** in the sidebar → **Overview**.
2. Enter your board's IP / hostname (and port/user/password under *More options*; official RDK images commonly use `root` / `root` — change it if you did). Credentials are stored only on this machine.
3. Click **Connect & inspect**. You get a device profile like: RDK S600 · Ubuntu 24.04.5 · Cortex-A78AE ×18 · 24 GB · TROS/ROS 2 Jazzy · x11vnc · `hrt_model_exec` …
4. Type a goal in **Next step — let DeepSeek do it** (or click a chip such as *Check TROS / ROS 2*) → a new DSH session opens with the prompt in the composer; press **Send**. Or continue by clicking the tabs (Devices / Flash image / Remote desktop / Terminal / Files / RDK development).

See [docs/USAGE.md](docs/USAGE.md) (中文) for every control, prompt recipes and troubleshooting. An English usage guide is at [docs/USAGE.en.md](docs/USAGE.en.md) when present; otherwise the Chinese manual is the reference.

## Verified status (honest, per release)

Full record: [docs/VERIFICATION.md](docs/VERIFICATION.md); real-board cases: [docs/CASES.md](docs/CASES.md).

**Automated tests** (`npm test`, **71 tests** on Node 25 and Node 20.20): RFB/VNC client against a protocol-level mock (auth None/VNCAUTH, Raw/Hextile/ZRLE with one persistent zlib stream per connection/CopyRect/DesktopSize, pixel-exact checks, JPEG); flashing engine (dry-run, gzip image write to a fixture with read-back sha256 verification — including misaligned verification lengths — cancel stops writing, guards incl. S-series auto-detected from the image name); board-profile inference; corrupt/hostile state-file recovery; device registry secret hygiene; `updateDevice`/duplicate-add credential semantics; in-flight SSH connect coalescing; HTTP API + WebSocket live events; a **real `ssh2` client ↔ `ssh2` server end-to-end** path including a VNC session tunneled through SSH, JPEG frames over the WebSocket and pointer/key input; tool-contract tests for all eleven `rdk_*` tools (JSON-Schema parameters, success/failure envelope, drag interpolation, `addDir`, screenshot rendered as a **real image block** through the Host attachment store); i18n dictionary checks; React server-render smoke of every tab.

**Real board (RDK S600 sandbox, Ubuntu 24.04.5, TROS/ROS 2 Jazzy, x11vnc 0.9.16)**: on the final engine code `validate-sandbox.mjs` **21/21 steps** and `run-cases.mjs` **8/8 cases** passed — SSH onboarding and auto-probe → `rdk-s600`; `rdk_exec` with TROS sourced; `rdk_ros` env/topics/nodes/hbm; interactive shell; SFTP list/read/write/upload/download; **VNC over the SSH tunnel** to real x11vnc (1024×640, ZRLE, JPEG screenshot); YOLO11n on the BPU (`4.8 ms/frame`, 5 objects) with the annotated result image retrieved via SFTP; and a local flashing dry run of a synthetic `.img.gz`. Real-board testing exposed and fixed six defects that mocks had missed (Jazzy detection, SFTP directory attributes, `/usr/hobot/bin` model tool, ZRLE uses one persistent zlib stream per connection, async ZRLE completion race, x11vnc first-frame delay).

**Real browser (DSH Web 0.3.0-rc.3, isolated profile + browser automation)**: `npm run verify:ui` → **22/22** assertions on the release commit. Seven tabs each assert their own content in dark theme + English; **light theme** is switched through `prefers-color-scheme` emulation and the accent palette re-derives (white on `#3762bc` = 5.78:1); **Simplified Chinese** is switched through the host locale service and is actually rendered (`lang=zh-CN`, title `RDK 工作台`, tabs 概览/设备/烧录镜像/远程桌面/终端/文件/RDK 开发, 0 CJK in English mode); onboarding, empty-host validation (aria-invalid + focus), password visibility toggle, S100 XBurn guidance, reload → WebSocket reconnect, zero console errors. 23 screenshots in `docs/validation/ui/`. Findings from the first real-browser pass, fixed before release: dark-theme contrast (DSH's `--dsw-alias-brand-primary` is near-white in dark mode) → derived accent palette following the host theme; the WebSocket URL passed to `ctx.connection.openWebSocket` needed a leading `/`; the locale subscription called a non-existent method; form validation, empty states, onboarding and error recovery were added.

**Clean-environment install**: `npm run verify:install` → **18/18** — `npm pack` (36 entries, 240 kB), unpack, install runtime deps, `dsh plugin --profile <tmp> add <unpacked tarball>`, boot isolated DSH Web, unauthenticated `GET /api/rdkstudio/state` → 401, token-authenticated → 200 `{ok:true, value:{version:"1.0.0", storage.secure:true}}`, flash caps + vendored xterm for the owner only, unauthenticated WS → 401, owner WS opens and pushes state, `dsh plugin remove` uninstalls cleanly. Report: `docs/validation/install-verify-report.json`.

**Independent code review (two rounds)**: the first read-only pass returned *not pass* on an earlier tree (uncommitted docs; S-series guard reachable through default `board:"auto"`; real sandbox identifiers left in a tracked PRD line; screenshot image bytes discarded by the text renderer; `updateDevice` ignoring `port`; duplicate add ignoring a rotated password; mislabelled Chinese screenshots; misaligned `verifyBytes` false failure). After fixing those, a second pass caught two more blockers, now fixed: ① the screenshot attachment ref travelled on a Symbol-keyed property, which DSH's lossless-JSON value snapshot rejects (a real tool call would fail) → now a plain string field `imageAttachment`, validated against the real `dsh-util-values` module extracted from the DSH 0.3.0-rc.3 app (snapshot passes; renderer produces a `{type:'image', attachment}` block), covered by a test that asserts no Symbol own keys and a JSON round-trip; ② the real board hostname/port was still present in seven tracked files and the scanner did not cover it → replaced by placeholders and the scanner extended with a self-test that builds forbidden samples at runtime. **71** tests pass on Node 25 and Node 20.20; details in `docs/VERIFICATION.md` §7–§8.

**Not verified / limits (do not assume):**

- No **physical TF card** write was performed (only a regular-file fixture and a synthetic `.img.gz` dry run); the DSH process needs permission on the raw device node for real writes. `.img.xz` decompression was not executed in the last real-board pass (`xz` binary availability is reported by `rdk_flash caps`).
- No **physical X3/X5/S100/S100P board**: evidence comes from the RDK S600 sandbox plus mocks. S100/S100P/S600 XBurn flashing and eMMC are guidance-only — no vendor binaries are bundled or executed.
- The sandbox VNC picture came from an Xvfb + xclock display started for validation (no physical monitor); input delivery is asserted byte-exactly against the mock RFB server, on the real board only "session stays connected and frames keep flowing after input" was observed (xclock under Xvfb ignores clicks).
- **npm registry publication** has not happened: `npm view dsh-rdkstudio` returns 404 until a maintainer logs in and runs `npm publish` (see RELEASING.md). The GitHub repository and the `v1.0.0` Release are live; the **first GitHub Actions run** on `main` passed all four Node legs (20/22/24/25) — see the repository's Actions page and `docs/VERIFICATION.md` §9.
- VNC does not support Tight/JPEG encodings, VeNCrypt/TLS or multi-monitor; the eMMC path never writes. The automated browser pass does not interactively paint a live terminal or VNC canvas (those are covered at engine/SSR/page level). SSH host keys are not pinned on first connection (see SECURITY.md).
- DSH plugin APIs are those of `0.3.0-rc.3`; a newer DSH release may require an update of this plugin (see `RELEASING.md`).

## Documentation

- [docs/USAGE.md](docs/USAGE.md) — 使用手册（中文）：安装启用、30 秒上手、逐页说明、对 DeepSeek 的提示词配方、故障排查、数据与隐私、目录与维护
- [docs/USAGE.en.md](docs/USAGE.en.md) — English usage manual (when present; otherwise the Chinese manual is authoritative)
- [docs/CASES.md](docs/CASES.md) — 8 real-board cases with evidence and images (sanitised environment identifiers)
- [docs/VERIFICATION.md](docs/VERIFICATION.md) — full verification record: automated suites, mock-protocol E2E, live DSH inspection, real-board validation, real-browser UI validation, known gaps
- [docs/product/v1.0-prd.md](docs/product/v1.0-prd.md) — v1.0.0 product requirements (P0/P1/P2, acceptance criteria, release checklist)
- [docs/design/v1.0-design.md](docs/design/v1.0-design.md) — v1.0.0 technical design (scope decisions, architecture, test matrix)
- Plugin detail pages inside DSH: [docs/DETAIL.md](docs/DETAIL.md) / [docs/DETAIL.zh.md](docs/DETAIL.zh.md)

## Security & privacy

See [SECURITY.md](SECURITY.md). In short: credentials never leave `$DSH_HOME/rdkstudio/state.json`; responses contain only `hasSecret`; the plugin's HTTP/WebSocket routes are admitted only by DSH's owner authentication (unauthenticated requests get 401); VNC is carried inside the SSH tunnel; tools that write to the board or to disk (commands, flash, upload/write) are told to ask you before side effects. Please never paste passwords, private keys or private board addresses into issues.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [RELEASING.md](RELEASING.md). `npm ci && npm test` is the entry point; `node scripts/build-client.mjs` regenerates `client.js` from `src/client/*.js` and the build must be idempotent.

## Third-party

Vendored xterm.js 5.5.0 + @xterm/addon-fit 0.10.0 (MIT, see `vendor/LICENSE`); runtime deps ssh2 (MIT), ws (MIT), jpeg-js (BSD-3-Clause); dev-only React 19 (MIT). Full list: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

[MIT](LICENSE) © 2026 Qiaolong Li