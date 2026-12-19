# RDK Workbench 1.1.0 — User Manual (English)

> `dsh-rdkstudio` 1.1.0 for DeepSeek Harness **0.3.0-rc.3**. Since 1.1.0 the workbench **lives inside the conversation page**: no left-sidebar entry, no full-page panel — right-sidebar cards + a Board chip in the composer + right-sidebar tabs. The Chinese manual [USAGE.md](USAGE.md) is the primary reference; this guide covers the same flows.

## 1. Install, enable, disable

- **Package**: `dsh-rdkstudio` 1.1.0, MIT. Requires DSH `0.3.0-rc.3` (`engines.dsh: ^0.3.0-rc.3`); Node `>=20.14` for development/tests.
- **Install** (pick one):
  - Local: `dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio`, or DSH Desktop **Plugins → Add plugin** → directory, or `plugin_manager install_bundle target: "/abs/path/to/dsh-rdkstudio"`. Run `npm ci` in the checkout first (ssh2, ws, jpeg-js).
  - GitHub: `dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#<full-40-char-commit>"`.
  - npm (after a maintainer publishes): `dsh plugin --profile desktop add dsh-rdkstudio@1.1.0` — npm is not published yet at release time (see README).
- **Enable**: normally automatic. If the row is inactive: Plugins → **RDK Workbench** → On, or `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`.
- **Where to look after enabling**: on any **conversation page**, open the **right sidebar** (`Open right sidebar` in the conversation header). The Start page lists **RDK flash**, **RDK terminal**, **Board files**, **RDK desktop** after the built-in Workspace files / New terminal / Browser cards. The composer tool row shows the **Board** chip (`Choose a board` until a device is selected). New sessions get the eleven `rdk_*` tools.
- **After editing source**: `node scripts/build-client.mjs`, then toggle the plugin row off/on (or `plugin_manager set_plugin include:rdkstudio-workbench enabled:true`) to reload. `npm test` runs 71 tests.
- **Upgrading from 1.0.0**: 1.1.0 removes the left-sidebar entry and the seven-tab full page; reinstall/restart DSH and refresh the page. The Host engine, routes, tools and the saved devices in `$DSH_HOME/rdkstudio/state.json` are unchanged.
- **Disable**: Plugins → RDK Workbench → Off — cards, chip, overlays, `/api/rdkstudio/*` routes and all `rdk_*` tools vanish immediately; SSH/VNC/shell sessions close; saved devices stay.
- **Uninstall**: `plugin_manager remove_bundle target: "dsh-rdkstudio"`; delete `$DSH_HOME/rdkstudio/` to erase saved credentials too.

## 2. 30-second start

1. Open any conversation, expand the **right sidebar** → Start page shows the four RDK cards.
2. Click the **Board** chip beside the composer → **Add board**: IP/hostname, port, user, password (official RDK images commonly use `root` / `root` — use the actual one). Credentials stay on this machine. Press **Add & connect**: the device is saved and connected, then a read-only SSH probe fills the profile (RDK S600 · Ubuntu 24.04.5 · Cortex-A78AE ×18 · 24 GB · TROS/ROS 2 Jazzy · x11vnc · `hrt_model_exec` …), visible in the Board menu / Edit dialog.
3. Use the cards: **RDK flash** (TF wizard — dry run first), **RDK terminal** (xterm shell), **Board files** (SFTP), **RDK desktop** (VNC over the SSH tunnel). Or just type the goal in the normal chat composer and let DeepSeek use the `rdk_*` tools.
4. If a device was saved but the connection failed: the dialog shows “saved, but connection failed: reason” + **Retry connection** (no duplicate device); or edit the credentials from the Board menu and reconnect.

## 3. The three additions to the conversation page

- **Right-sidebar cards → tabs**: a card opens its tab **inside** the right sidebar; the conversation stays on the left; DSH's own tab drag/split/float/fullscreen/close work. Every RDK tab starts with a device strip (board, state, quick reconnect, manage button); with no board it shows a “choose a board” empty state and **Add a device**. **RDK flash** works without a board (it is a local action).
- **Board chip** (left of the composer tool row): shows the current board + state dot or “Choose a board”. Its overlay menu: device list (click to select), connect / disconnect / reconnect, inspect again, **Edit device**, **Clear local credentials**, **Remove**, **Add board**, and shortcuts **Flash… / Terminal… / Board files… / Remote desktop…** (same as the cards). Escape or an outside click closes it.
- **Frame-wide overlays**: device forms, confirmations (remove / clear credentials / flash write) and toasts render in the shell overlay root, never clipped by the composer or a tab.

## 4. The four tabs

### 4.1 RDK flash
No board required. Four medium cards: **TF / SD card** (RDK X3/X5 — runnable here) · **eMMC** (guidance) · **S100 / S100P** (XBurn guidance) · **S600** (standalone XBurn guidance). Guidance cards still allow a read-only firmware inspect.

TF wizard: ① **Choose image** — scanned `.img` / `.img.xz` / `.img.gz` (Downloads, Desktop, Documents, `$DSH_HOME/rdkstudio/images`, dirs added with `rdk_flash addDir`) or an absolute path → **Inspect** (format, layout, board hint). ② **Choose the target card** — removable disks only; internal disks never appear. Refresh / eject. ③ **Confirm and write** — board hint, read-back verification (off / first 4 MB / first 16 MB), **Dry run only (no write)**. A dry run only needs the image (reads + decompresses, counts bytes, never touches a disk). A real write opens a red confirmation dialog that requires typing the target disk id (e.g. `disk4`).

Jobs show phase, progress bar, bytes, speed, ETA, result/error, log, cancel; completed + verified jobs show “verified first N MB ✓”. Guard rails: internal disks refused; image-name vs board mismatch refused (UI never forces); S-series boards (including auto-inferred from the image name) refused for TF dd → XBurn guidance; raw device write needs the DSH process to have permission (`flash/needs-admin` suggests dry run).

### 4.2 RDK terminal
Multiple tabs, each a persistent SSH shell (own cwd, env, foreground process); tabs are per device and survive device/tab switches. Empty state offers **New terminal**. Hint: `source /opt/tros/jazzy/setup.bash` (use the probe's real path).

### 4.3 Board files
Path bar (type path → Open; Up; Refresh). Directories first, click to enter; files → **Preview**. Edit in the textarea, **Save** overwrites the whole file. If the preview was truncated (>300 KB read limit) the editor is read-only and Save is disabled (`read-only preview`). **Upload**: absolute local path + remote path → Start upload (progress + toast). **Download**: previewed file → absolute local path → Download.

### 4.4 RDK desktop (VNC)
Board must be online. Enter the **VNC password** (not the SSH password; the x11vnc `-passwd` or your desktop VNC service's), optional quality → **Connect**. The workbench tunnels over the existing SSH connection (`direct-tcpip` to board-local 127.0.0.1:5900–5905), negotiates RFB 3.8/3.7/3.3, authenticates None/VNCAUTH, and streams JPEG frames over the plugin WebSocket to a canvas.

Connected toolbar: resolution/port, quality 15–95, fit/actual, view-only (all input blocked), send clipboard text, Ctrl+Alt+Del. Canvas: left/right/middle click, drag, wheel, keys and Ctrl combos, paste (Ctrl/⌘+V → board cut-text). After a disconnect/error, both the toolbar and the canvas overlay offer **Reconnect**; the password stays in memory. **Inspect board environment** lists VNC/desktop programs, packages, X11 sockets, listening ports and login sessions — the plugin never installs software on the board by itself.

Supported: RFB 3.3/3.7/3.8 · None/VNCAUTH · Raw / Hextile / ZRLE / CopyRect / DesktopSize. Not supported: Tight/JPEG, VeNCrypt/TLS, multi-monitor.

## 5. What to say to DeepSeek

| Goal | Say |
|---|---|
| Connect + inspect | “List devices with rdk_devices; rdk_connect the current board; then rdk_status summarise board, OS, resources, TROS, VNC and next steps.” |
| Remote command | “Use rdk_exec to source TROS and list ros2 packages and topics; show me any command with side effects first.” |
| TROS diagnosis | “Use rdk_ros env/topics/nodes/hbm and explain; say honestly when no node is running.” |
| Board script | “List /root/studio_demo, read detection_demo.py and explain its model and arguments.” |
| Network | “Use rdk_ros network to show current addresses; give safe Wi-Fi steps and don't ask me to send passwords in chat.” |
| Remote desktop | “rdk_vnc prepare to inspect the VNC environment; then start and screenshot the screen for me.” |
| Flashing | “Use rdk_guide for RDK X5 flashing, then rdk_flash caps/targets/images; ask me to confirm target and image before any real write; dry-run first.” |
| Files | “Read /root/demo.py; upload ~/Downloads/model.hbm to /userdata/.” |

Tools act on the Board chip's currently selected device (or pass `device`: id / name / IP). Just say it in the normal composer — no tab needs to be open.

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| No RDK cards in the right sidebar | Check the plugin row is enabled and DSH is 0.3.0-rc.3; be on a conversation page (not the blank hero); if you have other tabs open, press `+` in the right sidebar to return to the Start page. |
| No Board chip beside the composer | Plugin not enabled / needs reload after upgrade; refresh the page. |
| “Remote desktop…” menu item says no tab type registered | Bug in an early 1.1.0 build (kind `rdk-desktop`); use the final 1.1.0 package (kind `rdk-vnc`). |
| Connection timed out | Board off, wrong IP, different network; message distinguishes timeout / refused / DNS / auth. |
| SSH authentication failed | Wrong username or password → Board menu → Edit. Passwords are never echoed. |
| Credentials missing | Board menu → Edit → password or PEM key. |
| Board detected as Generic Linux | Unusual image without DTB info → Board menu → Edit → manual board, inspect again. |
| Flash button disabled | A real write needs image + TF target selected; Inspect the image first. Dry run needs only the image. |
| `flash/needs-admin` | DSH process not privileged for `/dev/rX`; run with permission or use Dry run. |
| No target list | No reader/card inserted, or the process cannot enumerate disks; reinsert, Refresh. |
| Verification failed | Bad card/contact; retry with another card or reader. |
| VNC cannot connect | Inspect board environment; install/start a VNC server on the board (e.g. `x11vnc -display :0 -forever -shared -passwd <pw> -rfbport 5900`) or ask DeepSeek for your image. |
| VNC disconnect | Toolbar and overlay both offer Reconnect; the password stays in memory. |
| VNC wrong password | The VNC password differs from the SSH password (the x11vnc `-passwd` one). |
| VNC black screen / slow | No display/desktop session; lower quality; check X11 sockets. |
| Terminal says assets failed | xterm route not reachable yet; press Retry or reload. |
| “Live connection lost / reconnecting” in a tab | Plugin WebSocket dropped; auto backoff then a manual Retry button. |
| Board menu empty/clipped | 1.1.0 renders it in the frame-wide overlay; if it ever looks wrong, refresh the page. |
| Before real flashing/production | Read the “Not verified” list in `docs/VERIFICATION.md`. |

## 7. Data, security, privacy

- Devices (SSH password or private key; VNC passwords not persisted): `$DSH_HOME/rdkstudio/state.json`, dir 0700, file 0600. A corrupt or non-object state file is backed up as `state.json.corrupt-<ts>` and the service starts empty.
- API/WebSocket only under DSH's owner authentication (`/api/rdkstudio/*`; unauthenticated → 401). No extra port; VNC traffic stays in the SSH tunnel.
- Passwords never appear in HTTP responses, WebSocket messages, tool output, flash/verification reports. Verification scripts read credentials from env vars only.
- **Clear local credentials** (one device) and **Clear all credentials** live in the Board menu; confirmations warn that it cannot be undone.
- Disabling the plugin immediately releases SSH connections, VNC sessions, shells and tunnels; board-side processes (e.g. an x11vnc you started) are yours to manage.

## 8. Repository layout and maintenance

```
dsh-rdkstudio/
├─ index.js               Host entry (/api/rdkstudio routes/WS + 11 tools)
├─ client.js              generated browser bundle (node scripts/build-client.mjs)
├─ src/client/*.js        sources: i18n / icons / styles / views / store / vnc-stream / terminals /
│                         views-rdk (four right-sidebar views + Board chip + menu) / overlays (forms, dialogs, toasts) / client-main
├─ lib/                   Host engine: service, ssh, vnc, des, flash, boards, api, tools, seed-prompt, common, version
├─ vendor/                xterm.js 5.5 + addon-fit 0.10 (MIT)
├─ locale/en.json, zh.json plugin metadata
├─ docs/                  USAGE, CASES, VERIFICATION, DETAIL, product PRD, design, cases/, validation/ (incl. ui/ screenshots)
├─ scripts/               build-client, run-tests, check-{syntax,css,contrast,secrets}, ui-verify, verify-install, run-cases, validate-sandbox, asar
├─ test/                  8 test files, 71 tests + mock-vnc-server.mjs
└─ icon.svg, cordis.patch.yml, package.json, README*.md, LICENSE, CHANGELOG, RELEASING, …
```

- **Frontend changes**: edit `src/client/*.js` → `node scripts/build-client.mjs` → toggle the plugin row (or `plugin_manager set_plugin include:rdkstudio-workbench enabled:true`).
- **Host changes**: edit `lib/*.js` / `index.js`, run `npm run check:syntax`, toggle the row to reload (active SSH/VNC/shell sessions are closed; devices persist).
- **Tests**: `npm test` (71, Node 20/25); `npm run check:syntax / check:tokens / check:contrast / check:secrets`; `npm run verify:ui` (isolated DSH Web + real browser; needs DSH CLI and agent-browser); `npm run verify:install` (npm pack → isolated `$DSH_HOME` install → use → uninstall).
- **Real-board re-validation** (credentials from env vars only): `RDK_SANDBOX_PASSWORD=… RDK_SANDBOX_VNC_PASSWORD=… RDK_VALIDATE_VNC=1 node scripts/run-cases.mjs`; override host/port with `RDK_SANDBOX_HOST` / `RDK_SANDBOX_PORT`.
- Layout change record: `CHANGELOG.md` `[1.1.0]` and the 1.1.0 section of `docs/VERIFICATION.md`.
