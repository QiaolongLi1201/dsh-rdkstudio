# RDK Workbench · `dsh-rdkstudio`

**An AI-native workbench for D-Robotics RDK boards, delivered as a DeepSeek Harness (DSH) plugin.**
It brings board bring-up, image flashing, a VNC remote desktop, a terminal, files and ROS/TROS development into one place — and gives DeepSeek the *same* tools the UI uses, so you can either click, or just describe the goal.

> English | [简体中文](README.zh-CN.md)

**Version** 1.1.0 · **License** [MIT](LICENSE) · **Requires** DeepSeek Harness `0.3.0-rc.3` (declared `engines.dsh: ^0.3.0-rc.3`) · Node `>=20.14` for development.

> **1.1.0 layout**: RDK Workbench now lives *inside the conversation page* — no separate app, no left-sidebar entry, no replaced main panel. Right-sidebar Start cards, composer Board chip and in-sidebar tabs; the Host engine, routes and eleven `rdk_*` tools are unchanged.

---

## Why

RDK Studio-style tools are traditionally menu-driven desktops built for humans. RDK Workbench keeps the useful parts (device management, flashing wizard, remote desktop, terminal, files, RDK development helpers) but makes the **agent the first-class user**:

- **One engine, two callers.** Every button in the workbench calls the same Host service as the `rdk_*` agent tools. DeepSeek can attach a board to your session, health-check it, run commands, screenshot the desktop and fetch files; you can watch and continue in the workbench.
- **Built for real boards, not a demo.** Board model, OS, kernel, memory, disk, ROS/TROS setups, VNC tooling, BPU helpers are discovered automatically over SSH, for RDK X3 / X5 / S100 / S100P / S600 and generic Linux hosts.
- **Safety where it matters.** Real TF writes refuse internal disks and S-series boards, support dry runs and optional read-back verification; the S-series XBurn and eMMC flows are guidance-only and never silently `dd`. Flashing is always confirmed by typing the target disk id.
- **Credentials stay local.** SSH passwords/keys live only in `$DSH_HOME/rdkstudio/state.json` (mode `0600`) on your machine and never appear in chat, tool results, logs or the API. The UI and API are served under DSH's own authenticated `/api/rdkstudio` routes.

## What you get (1.1.0 — in the conversation)

You stay in the normal DSH conversation page. The plugin adds three small things to it:

1. **Right-sidebar cards + tabs** — with the right sidebar open, the Start page lists (after the built-in Workspace files / New terminal / Browser cards):

   | Card | What opens in the right sidebar |
   |---|---|
   | **RDK flash** | The TF/SD flashing wizard: medium matrix (**TF/SD** executable · eMMC guidance · **S100/S100P XBurn** guidance · **S600 XBurn** guidance), ① image scan/pick + read-only inspect (format, layout, board hint) → ② removable target list → ③ board hint, read-back verification, **dry run** or type-the-disk-id confirmed write, live progress/speed/ETA/log/cancel, verified-bytes badge on completion. |
   | **RDK terminal** | Interactive xterm.js shell over the board's persistent SSH shell (per device; multiple tabs). |
   | **Board files** | SFTP browser: path bar, directories, preview/edit/save (read-only when a preview was truncated), upload local → board, download board → local. |
   | **RDK desktop** | Built-in RFB/VNC client tunneled through the board's SSH connection (no extra port): VNC password, quality slider, fit/actual, view-only, clipboard text, Ctrl+Alt+Del, keyboard & mouse; board VNC environment check. RFB 3.3/3.7/3.8 · None/VNCAUTH · Raw/Hextile/ZRLE/CopyRect/DesktopSize (no Tight/JPEG, no VeNCrypt/TLS, no multi-monitor). |

   The tabs open **inside** the right sidebar (drag/float/fullscreen by DSH's own controls), the conversation stays visible on the left. The four cards sit after the built-in ones so the default Start page still leads with files/terminal/browser; the RDK cards are additive.

2. **Board chip in the composer** — a compact `Choose a board` / device-name chip at the left of the composer tool row. Click it for an overlay menu: pick the current board, connect/disconnect/reconnect, inspect again, **edit** (name, port, username, password/key, board override), **clear credentials stored on this machine**, remove, **add a board** (same validated form with password visibility toggle, saved-but-connection-failed retry), and shortcuts to open the four RDK tabs. The menu is rendered in the frame-wide overlay root, so it is never clipped by the composer.

3. **Frame-wide overlays** — device forms, confirmations (remove / clear credentials / flash write) and toasts render in the shell's overlay seat, not inside a tab.

Device state is shared by all of the above: choosing a board in the chip updates every RDK tab (the tab's top strip shows the board, its state and a quick reconnect); an offline board shows a reconnect action instead of a dead surface. Flash stays available without a board (it is a local action); the other three tabs show a "choose a board" empty state with an add action.

**What was removed in 1.1.0**: the left-sidebar **RDK Workbench** entry and the seven-tab full-page panel (Overview / Devices / Flash / Remote desktop / Terminal / Files / RDK development), plus the in-panel AI composer. Overview content moved to the board chip (devices, credentials, profile), and "let DeepSeek do it" is now simply the normal chat composer with the `rdk_*` tools. The Host engine, `/api/rdkstudio/*` routes, WebSocket protocol, 11 tools and saved devices are unchanged.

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
- Or just say it in the chat composer: the board chip already selects the board, and the `rdk_*` tools act on it.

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

After a successful enable, open the **right sidebar** on a conversation page: its Start page shows the four RDK cards (RDK flash · RDK terminal · Board files · RDK desktop), the composer shows the **Board** chip, and the eleven `rdk_*` tools are registered for new sessions. Data lives in `$DSH_HOME/rdkstudio/` (default `~/.dsh/rdkstudio/state.json`).

> **Replacing 0.1.0 (local `@local/dsh-rdkstudio` link)**: remove the old bundle (`plugin_manager remove_bundle target: "@local/dsh-rdkstudio"` or from Plugins), then install `dsh-rdkstudio` as above. Saved devices in `$DSH_HOME/rdkstudio/state.json` are kept (same directory).

### B. From GitHub (public repository — live)

Pin a full commit so the install is reproducible (this is the v1.1.0 release code commit; the `v1.1.0` tag adds one documentation-only commit):

```bash
dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#825733b4fd2d5c3c85dd7d463a8bd017e9ef4be7"
```

or in DSH Desktop: Plugins → Add plugin → paste the same `git+https://…` spec. (Local development directories use `link:` and are not for end users.) Releases: [github.com/QiaolongLi1201/dsh-rdkstudio/releases](https://github.com/QiaolongLi1201/dsh-rdkstudio/releases).

### C. From npm (package prepared; publish requires a maintainer login)

The package is named `dsh-rdkstudio` and versioned `1.1.0`. After a maintainer publishes it:

```bash
dsh plugin --profile desktop add dsh-rdkstudio@1.1.0
```

Until then `npm view dsh-rdkstudio` returns 404 — this README does not claim an npm release that has not happened. Maintainers: see [RELEASING.md](RELEASING.md).

### Enable / disable / uninstall

- **Disable**: Plugins → RDK Workbench → Off. The RDK cards, board chip, overlays, `/api/rdkstudio/*` routes and all `rdk_*` tools disappear immediately; in-flight SSH/VNC/shell sessions are closed; saved devices stay.
- **Uninstall**: `plugin_manager remove_bundle target: "dsh-rdkstudio"` (or Plugins → Remove). Delete `$DSH_HOME/rdkstudio/` if you also want to erase saved credentials.

## 30-second start

1. Open any conversation (or a New Session) and expand the **right sidebar** (`Open right sidebar` in the conversation header). On its **Start** page you will see **RDK flash**, **RDK terminal**, **Board files** and **RDK desktop** below the built-in cards.
2. Click the **Board** chip in the composer → **Add board**. Enter your board's IP / hostname, port, user and password (official RDK images commonly use `root` / `root` — use the actual one). Credentials are stored only on this machine. Press **Add & connect**: the device is saved and connected, then a read-only SSH probe fills in the profile (RDK S600 · Ubuntu 24.04.5 · Cortex-A78AE ×18 · 24 GB · TROS/ROS 2 Jazzy · x11vnc · `hrt_model_exec` …).
3. Pick a card: **RDK flash** to flash a TF card (dry run first), **RDK terminal** for a shell, **Board files** for SFTP, **RDK desktop** for VNC over the SSH tunnel. Or type a goal in the normal chat composer and let DeepSeek use the `rdk_*` tools (e.g. “用 rdk_status 给当前设备做一次完整体检”).

See [docs/USAGE.md](docs/USAGE.md) (中文) for every control, prompt recipes and troubleshooting; [docs/USAGE.en.md](docs/USAGE.en.md) is the English guide.

## Verified status (honest, per release)

Full record: [docs/VERIFICATION.md](docs/VERIFICATION.md); real-board cases: [docs/CASES.md](docs/CASES.md).

**Automated tests** (`npm test`, **71 tests** on Node 25 and Node 20.20): RFB/VNC client against a protocol-level mock (auth None/VNCAUTH, Raw/Hextile/ZRLE with one persistent zlib stream per connection/CopyRect/DesktopSize, pixel-exact checks, JPEG); flashing engine (dry-run, gzip image write to a fixture with read-back sha256 verification — including misaligned verification lengths — cancel stops writing, guards incl. S-series auto-detected from the image name); board-profile inference; corrupt/hostile state-file recovery; device registry secret hygiene; `updateDevice`/duplicate-add credential semantics; in-flight SSH connect coalescing; HTTP API + WebSocket live events; a **real `ssh2` client ↔ `ssh2` server end-to-end** path including a VNC session tunneled through SSH, JPEG frames over the WebSocket and pointer/key input; tool-contract tests for all eleven `rdk_*` tools (JSON-Schema parameters, success/failure envelope, drag interpolation, `addDir`, screenshot rendered as a **real image block** through the Host attachment store); i18n dictionary checks; React server-render smoke of every tab.

**Real board (RDK S600 sandbox, Ubuntu 24.04.5, TROS/ROS 2 Jazzy, x11vnc 0.9.16)**: on the final engine code `validate-sandbox.mjs` **21/21 steps** and `run-cases.mjs` **8/8 cases** passed — SSH onboarding and auto-probe → `rdk-s600`; `rdk_exec` with TROS sourced; `rdk_ros` env/topics/nodes/hbm; interactive shell; SFTP list/read/write/upload/download; **VNC over the SSH tunnel** to real x11vnc (1024×640, ZRLE, JPEG screenshot); YOLO11n on the BPU (`4.8 ms/frame`, 5 objects) with the annotated result image retrieved via SFTP; and a local flashing dry run of a synthetic `.img.gz`. Real-board testing exposed and fixed six defects that mocks had missed (Jazzy detection, SFTP directory attributes, `/usr/hobot/bin` model tool, ZRLE uses one persistent zlib stream per connection, async ZRLE completion race, x11vnc first-frame delay).

**Real browser (DSH Web 0.3.0-rc.3, isolated profile + browser automation)** — for the **1.1.0 in-conversation layout**: `npm run verify:ui` → **30/30** assertions on the 1.1.0 tree. It proves the conversation page is untouched; no left-sidebar RDK entry exists; the Board chip sits in the composer and its overlay menu is fully on screen; the right-sidebar Start page lists the 6 cards in order (2 built-in + 4 RDK); each RDK card opens its tab **inside the right sidebar** (flash: 4-mode matrix, dry-run, S100 XBurn guidance; terminal/files/desktop: actionable no-board empty state); the add-device dialog validates empty host (aria-invalid + focus), has a working password toggle and closes on Escape; a fresh `--color-scheme light` browser session re-derives the light accent palette (white on `#3762bc` = 5.78:1; dark is 8.12:1); reload restores the right-sidebar tabs; a real host-locale switch renders Simplified Chinese (选择开发板, RDK 烧录/RDK 终端/板端文件); English has no CJK; zero console errors. 12 screenshots in `docs/validation/ui/`. (The 1.0.0 pass — 22/22 over the old seven-tab panel — found the dark-theme contrast bug, the missing leading `/` in `openWebSocket`, and the bogus locale callback; those fixes are retained.)

**Clean-environment install**: `npm run verify:install` → **18/18** — `npm pack` (36 entries, 236.9 kB), unpack, install runtime deps, `dsh plugin --profile <tmp> add <unpacked tarball>`, boot isolated DSH Web, unauthenticated `GET /api/rdkstudio/state` → 401, token-authenticated → 200 `{ok:true, value:{version:"1.0.0", storage.secure:true}}`, flash caps + vendored xterm for the owner only, unauthenticated WS → 401, owner WS opens and pushes state, `dsh plugin remove` uninstalls cleanly. Report: `docs/validation/install-verify-report.json`.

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