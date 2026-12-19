# RDK Workbench — User Manual (English)

> `dsh-rdkstudio` 1.0.0 · DeepSeek Harness 0.3.0-rc.3 plugin. The Chinese manual [USAGE.md](USAGE.md) is the primary reference; this English guide covers installation, the main flows and troubleshooting.

## 1. Install, enable, disable

- **Package**: `dsh-rdkstudio` 1.0.0, MIT. Requirements: DeepSeek Harness `0.3.0-rc.3` (`engines.dsh: ^0.3.0-rc.3`), Node `>=20.14` for development/tests.
- **Install** (pick one):
  - Local directory: `dsh plugin --profile desktop add /abs/path/to/dsh-rdkstudio`, or DSH Desktop **Plugins → Add plugin** → select the directory, or ask DeepSeek to call `plugin_manager install_bundle target: "/abs/path/to/dsh-rdkstudio"`. Run `npm ci` in the checkout first so the runtime dependencies (`ssh2`, `ws`, `jpeg-js`) exist.
  - GitHub (after the repository is public): `dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#<full-40-char-commit>"`.
  - npm (after a maintainer publishes): `dsh plugin --profile desktop add dsh-rdkstudio@1.0.0`. The package is prepared; it is not on the registry yet (`npm view dsh-rdkstudio` → 404 at release time).
- **Enable**: after install the bundle is normally active. If not, turn on **RDK Workbench** in Plugins or call `plugin_manager set_plugin target: "include:rdkstudio-workbench", enabled: true`. The sidebar shows **RDK Workbench**.
- **Replace 0.1.0**: remove the old `@local/dsh-rdkstudio` link first (`plugin_manager remove_bundle target: "@local/dsh-rdkstudio"`), then install `dsh-rdkstudio`. Devices saved in `$DSH_HOME/rdkstudio/state.json` are kept.
- **Disable**: Plugins → RDK Workbench → Off. Sidebar entry, panel, `/api/rdkstudio/*` routes and all `rdk_*` tools disappear immediately; SSH/VNC/shell sessions close; saved devices stay.
- **Uninstall**: `plugin_manager remove_bundle target: "dsh-rdkstudio"` (or Plugins → Remove). Delete `$DSH_HOME/rdkstudio/` to erase saved credentials too.
- **After editing source**: `node scripts/build-client.mjs` regenerates `client.js`; toggle the plugin row off/on (or `set_plugin enabled:true`) to reload. `npm test` runs the 62 automated tests.

## 2. 30-second start

1. Open **RDK Workbench → Overview**.
2. Type the board's IP / hostname. Under **More options** set port (default 22), username (often `root`), password (official RDK images commonly `root` / `root`; use the real one if changed) or paste a private key. Credentials are stored only on this machine.
3. Press **Connect & inspect**. A read-only SSH probe fills the device profile: board (RDK X3 / X5 / S100 / S100P / S600 or Generic Linux), chip guess, OS, kernel, architecture, cores, memory, root disk, hostname, addresses, ROS/TROS setup scripts and whether `ros2` is runnable, VNC binaries, `hrt_model_exec`/BPU helpers, RDK release, uptime.
4. Type a goal under **Next step — let DeepSeek do it** (or click a chip: Full health check, Check TROS / ROS 2, Plan model deployment, Inspect Wi-Fi, Troubleshoot remote desktop). A new DSH session opens with the prompt prefilled in the composer — press Send. The quick chips also exist on the RDK development tab.

If the device is saved but the connection fails, the form shows “saved, but connection failed: reason” with **Retry connection**; fix the credentials with Edit device on the Devices tab and reconnect.

## 3. Tabs

### Overview
Connect & inspect; three-step onboarding when no device exists (“Add a device”, “Inspect again”, start flashing guide); capability cards to jump to other tabs; the AI composer; the device profile of the current device.

### Devices
Each saved device shows name, `user@host:port`, a board badge, live state (Online / Connecting / Offline / error with reason) and how many terminal tabs it has plus whether VNC is connected. Actions: **Use this** (select as current), **Reconnect** (primary when offline/error), **Inspect again** (online), **Disconnect SSH**, **Edit device** (name, port, password/key, manual board override, clear credentials stored on this machine), **Remove** (deletes only the local record). The profile is shown below, together with a line about where credentials are stored and whether the state file has mode 0600.

### Flash image
Four media cards: **TF / SD card** (RDK X3/X5 — executable here), **eMMC** (guidance), **RDK S100 / S100P** (XBurn guidance), **RDK S600** (standalone XBurn guidance). Selecting a guidance card shows an explanation and still lets you inspect a local firmware path (read-only: format, compressed/uncompressed size, layout, board hint).

TF wizard:
1. **Choose image** — scanned `.img`, `.img.xz`, `.img.gz` from Downloads, Desktop, Documents, `$DSH_HOME/rdkstudio/images` and dirs you add with `rdk_flash addDir`; or type an absolute path and press Inspect. Pick an image from the list.
2. **Choose TF card** — only removable disks are listed (name, device node, size, bus, mounted); internal disks never appear as targets. Refresh / Eject available.
3. **Confirm and write** — board hint (auto / X3 / X5 / S100 / S100P / S600), read-back verification (off / first 4 MB / first 16 MB), and the **Dry run only (no write)** switch. A dry run needs only an image: it reads and decompresses the whole image, counts bytes and updates progress without touching a disk. A real write opens a red dialog that shows the target and its capacity, warns that all data on the card is erased, and enables the write button only after you type the target disk id (e.g. `disk4`).

Jobs show phase, progress bar, bytes written/total, speed, ETA while running, result or failure reason, a collapsible log, a Cancel button while running and — when verified — the number of verified bytes. Guard rails: internal disks refused; image-name vs board hint mismatch refused unless forced (the UI never forces); S-series boards refused for TF dd (XBurn guidance instead); raw device write permission is required by the DSH host process (otherwise a clear `flash/needs-admin` message suggests running with appropriate privileges or using dry run).

### Remote desktop (VNC)
Open the tab with a device online. Fill the **VNC password** (not the SSH password; the `-passwd` of x11vnc or your desktop VNC service), optionally adjust quality, press **Open remote desktop**. The workbench tunnels to the board over the existing SSH connection (`direct-tcpip` to `127.0.0.1:5900–5905`), negotiates RFB 3.8 (or 3.7/3.3), authenticates with None or VNCAUTH and streams JPEG frames to a canvas over the plugin WebSocket.

Toolbar while connected: resolution/port, quality slider (15–95, re-encodes live), Fit window / Actual size, View only (all input blocked), send clipboard text to the board, Ctrl+Alt+Del. On the canvas: left/right/middle click, drag, wheel scrolling, keyboard keys and Ctrl+letter combos, paste (`Ctrl/⌘+V` → board cut-text). After a disconnect or error the toolbar and overlay offer **Reconnect**; the VNC password stays in memory. **Inspect board environment** lists VNC/desktop programs, packages, X11 sockets, listening VNC ports and login sessions — the workbench does not install software on the board by itself.

Supported: RFB 3.3/3.7/3.8, security None/VNCAUTH, encodings Raw / Hextile / ZRLE / CopyRect / DesktopSize. Not supported: Tight/JPEG encodings, VeNCrypt/TLS, multi-monitor.

### Terminal
**New terminal** opens a persistent SSH shell rendered by the vendored xterm.js. Each tab is an independent shell with its own working directory, environment and foreground process; tabs are per device and stay alive when you switch devices or tabs. Hint: `source /opt/tros/jazzy/setup.bash` (use the real path from the probe).

### Files
Path bar (type a board path, Open, Up, Refresh). Directories sort first; click to enter. Files have **Preview/Edit**: the text appears in an editor, Save overwrites the whole file. If the preview was truncated (>300 KB read limit) the editor is read-only and Save is disabled to avoid truncating the file. **Upload local file**: absolute local path + remote path; progress appears in the card and as a toast. **Download to host**: pick a previewed file, set an absolute local destination path, Download.

### RDK development
Scenario cards (TROS / ROS 2 development, BPU model deployment, Logs & troubleshooting, Network / Wi-Fi) each send a prepared goal to DeepSeek. The results card runs read-only checks live on the board: env, topics, nodes, hbm, logs, network; results are tagged with the device they belong to and carry an exit code plus duration. A ROS 2 quick reference is shown beside the AI-native hint.

## 4. What to say to DeepSeek (prompt recipes)

| Goal | Say this |
|---|---|
| Connect + inspect | “List devices with rdk_devices; rdk_connect the RDK S600 Sandbox; then rdk_status summarise board, OS, resources, TROS, VNC and next steps.” |
| Remote command | “Use rdk_exec to source TROS and list ros2 packages and topics; show me any command with side effects before running it.” |
| TROS diagnosis | “Use rdk_ros env/topics/nodes/hbm and explain the output; say honestly when no node is running.” |
| Read a board script | “List /root/studio_demo, read detection_demo.py and explain the model and arguments it uses.” |
| Network | “Use rdk_ros network to show current addresses; give safe Wi-Fi configuration steps and do not ask me to send passwords in chat.” |
| Remote desktop | “rdk_vnc prepare to inspect the board's VNC environment; start it (password is set in the panel), take a screenshot and describe the screen.” |
| Flashing | “Use rdk_guide for RDK X5 flashing, then rdk_flash caps/targets/images; ask me to confirm target and image before any real write; dry-run first.” |
| Files | “Read /root/demo.py and upload /Users/me/model.hbm to /userdata/.” |

Tools return `{ ok: true, … }` or `{ ok: false, error: { code, message } }`; error codes (e.g. `ssh/auth-failed`, `ssh/timeout`, `flash/s-series-guard`, `rdk/invalid-host`, `rdk/device-not-found`) are mapped to localized UI messages.

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Connection timed out | Board off, wrong IP, different network. The message distinguishes timeout / refused / DNS / auth failure. |
| SSH authentication failed | Wrong username/password (official images default root/root; use the actual one). Edit the device to re-enter it. Passwords are never echoed. |
| Credentials not filled | Set the password or PEM key in the form (Edit device). |
| Board shows as Generic Linux | Unusual image without DTB model; set the board manually in Edit device, then inspect again. |
| Flash button disabled | A real write needs both an image and a TF target; choose one and Inspect the image first. |
| Permission error while writing (`flash/needs-admin`) | The DSH process is not privileged for `/dev/rX`; run DSH with permission on the raw device or use Dry run. |
| No target list | No reader/card inserted, or the process cannot enumerate disks; reinsert and Refresh. |
| Verification failed | Card bad block/contact; retry with another card or reader. |
| Remote desktop cannot connect | Use Inspect board environment: install and start a VNC server on the board (e.g. `x11vnc -display :0 -forever -shared -passwd <password> -rfbport 5900`); or ask DeepSeek for commands for your image. |
| Remote desktop wrong password / needs password | The VNC password differs from the SSH password; the error says “wrong VNC password / requires a password”. |
| Black screen / slow | No desktop session running or no display; lower the quality slider; check X11 sockets in the environment check. |
| Terminal says assets failed | xterm route not reachable yet; press Retry or reload the page. |
| Live connection lost banner | The plugin WebSocket dropped; it retries automatically with backoff and then offers Retry now. |
| Cannot find the sidebar entry | Confirm the bundle row is enabled and DSH version is `0.3.0-rc.3`. |
| AI handoff only prefills | By design the prompt goes into a new session's composer; you press Send. If no workspace exists the prompt is copied to the clipboard. |

## 6. Data, security, privacy

- Devices (with SSH password or private key; VNC passwords are not persisted): `$DSH_HOME/rdkstudio/state.json`, directory 0700, file 0600. A corrupt state file is backed up as `state.json.corrupt-<timestamp>` and the service continues with an empty state; the Devices tab shows the permission status and lets you clear credentials per device or all at once.
- API and WebSocket are only reachable through DSH's owner-authenticated `/api/rdkstudio/*` routes (unauthenticated requests get 401). No extra port is opened. VNC traffic stays inside the SSH tunnel.
- Passwords never appear in HTTP responses, WebSocket messages, tool outputs, logs, flash/verification reports or docs. Verification scripts read credentials from environment variables only.
- Disabling the plugin immediately releases SSH connections, VNC sessions, shells and tunnels. Board processes started by you (e.g. x11vnc) are managed by you/the board.
- SSH host keys are not pinned/verified on first connection (see SECURITY.md).

## 7. Repository layout and maintenance

```
dsh-rdkstudio/
├─ index.js              Host entry (webServer routes/WS + tool registration)
├─ client.js             generated browser bundle (node scripts/build-client.mjs)
├─ src/client/*.js       frontend sources: i18n / icons / styles / views / store / vnc-stream / terminals / panel / client-main
├─ lib/                  Host engine: service, ssh, vnc, des, flash, boards, api, tools, seed-prompt, common, version
├─ vendor/               xterm.js 5.5.0 + addon-fit 0.10.0 (MIT, vendor/LICENSE)
├─ locale/{en,zh}.json   plugin display metadata (title, description, detail path)
├─ docs/                 USAGE, CASES, VERIFICATION, product PRD, design, DETAIL pages, cases/ and validation/ evidence
├─ scripts/              build-client, run-tests, check-syntax, check-css, check-contrast, check-secrets, ui-verify, verify-install, run-cases, validate-sandbox, asar
├─ test/                 8 test files (70 tests) + mock RFB server
├─ .github/              CI workflow, issue/PR templates, dependabot
├─ icon.svg, cordis.patch.yml, package.json, LICENSE, THIRD-PARTY-NOTICES.md, CHANGELOG.md, RELEASING.md, CONTRIBUTING.md, SECURITY.md, CODE_OF_CONDUCT.md
```

- **Tests**: `npm test` (62). `npm run check:syntax`, `check:tokens`, `check:contrast`, `check:secrets`, `pack:check`.
- **Real-browser UI verification** (isolated DSH Web, does not touch the desktop profile): `npm run verify:ui` — requires DSH 0.3.0-rc.3 CLI (`DSH_INSTALL_DIR/lib/bin.js`) and `agent-browser`; writes screenshots + `ui-verify-report.json` under `docs/validation/ui/`.
- **Clean install verification**: `npm run verify:install` — `npm pack` → unpack → isolated `$DSH_HOME` profile → authenticated API/WS checks → uninstall; report in `docs/validation/install-verify-report.json`.
- **Real-board re-validation** (requires a reachable board and credentials in env vars; not stored): `RDK_SANDBOX_PASSWORD=… RDK_SANDBOX_VNC_PASSWORD=… RDK_VALIDATE_VNC=1 node scripts/run-cases.mjs` and `node scripts/validate-sandbox.mjs`. Host defaults are placeholders (`rdk-sandbox.example.invalid`); pass `RDK_SANDBOX_HOST`/`RDK_SANDBOX_PORT`.
- Never write real passwords into repository files.