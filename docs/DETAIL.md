# RDK Workbench — an AI-native workbench that lives inside the DSH conversation

**dsh-rdkstudio 1.1.0** · a DeepSeek Harness (DSH 0.3.0-rc.3) plugin for D-Robotics RDK X3 / X5 / S100 / S100P / S600 boards (and generic Linux hosts over SSH).

![RDK Workbench in the conversation page: right-sidebar Start cards, board chip in the composer, RDK flash tab](preview.svg)

## The idea

You should not have to leave the conversation to flash a board or open a terminal. In 1.1.0 the plugin adds **no separate app**: no left-sidebar entry, no replaced main panel. Instead it puts four small pieces into the page you already use:

- **Four cards on the right sidebar's Start page** — *RDK flash*, *RDK terminal*, *Board files*, *RDK desktop*. Clicking a card opens a tab **inside** the right sidebar; the conversation stays on the left, and DSH's own tab controls (drag, split, float, fullscreen, close) work as usual.
- **A Board chip in the composer** — shows the selected board (or “Choose a board”). Its overlay menu works as the device centre: add / connect / reconnect / inspect / edit / clear credentials / remove, plus shortcuts to the four RDK tabs. Add-device has the validated form (host/port checks, password show/hide, “saved but connection failed → retry”).
- **Frame-wide overlays** — device forms, confirmations and toasts render in the shell overlay seat, so nothing is clipped by the composer.
- **The same engine as eleven agent tools** — every button calls the same Host service as the `rdk_*` tools DeepSeek uses in chat. You can click, or just describe the goal.

## The four right-sidebar tabs

| Tab | What it does |
|---|---|
| **RDK flash** | TF/SD wizard for RDK X3/X5: medium matrix (TF/SD runnable here; eMMC, S100/S100P XBurn, S600 XBurn are guidance only), ① image scan / absolute path + read-only inspect (format, layout, board hint), ② removable target cards, ③ board hint, read-back verification (off / 4 MB / 16 MB), **dry run**, or real write confirmed by typing the target disk id. Live progress, speed, ETA, log, cancel; completed jobs show verified bytes. Internal disks, S-series boards and image/board mismatches are refused before anything is written. |
| **RDK terminal** | xterm.js over a persistent SSH shell (per device, multiple tabs; each tab keeps its cwd, env and foreground process). |
| **Board files** | SFTP browser with path bar, directories, preview/edit/save (truncated previews are read-only and cannot be saved), upload local → board, download board → local. |
| **RDK desktop** | Built-in RFB/VNC client over the board's SSH `direct-tcpip` tunnel (tries board-local 127.0.0.1:5900–5905; no new port). VNC password (not the SSH password), quality 15–95, fit/actual, view-only, clipboard text, Ctrl+Alt+Del, pointer/wheel/drag, keyboard. RFB 3.3/3.7/3.8 · None/VNCAUTH · Raw/Hextile/ZRLE/CopyRect/DesktopSize. Not supported: Tight/JPEG, VeNCrypt/TLS, multi-monitor. |

Every tab starts with a device strip (board + state + quick reconnect). An offline board shows **Reconnect** instead of a dead surface; with no board selected the three board-bound tabs show an actionable “Add a device” empty state, while **RDK flash** stays usable because it is a local action. WebSocket drops show a reconnect banner with a manual retry inside the tabs.

## The eleven `rdk_*` tools (unchanged in 1.1.0)

`rdk_guide`, `rdk_devices`, `rdk_connect`, `rdk_status`, `rdk_exec`, `rdk_files`, `rdk_vnc`, `rdk_shell`, `rdk_flash`, `rdk_ros`, `rdk_prompt_for_session`.

Success → `{ ok: true, … }`; failure → `{ ok: false, error: { code, message } }` with stable codes (`ssh/auth-failed`, `flash/s-series-guard`, `rdk/invalid-host`, …) that the UI localises. `rdk_vnc screenshot` returns a real multimodal image block (the JPEG is stored through the Host attachment service) so vision-capable models can look at the board's screen. Full parameter list: README.

## Safety and data

- SSH passwords/private keys live only in `$DSH_HOME/rdkstudio/state.json` (dir 0700, file 0600); the API, tools and UI expose only `hasSecret`. Clear credentials per device / all devices from the Board menu. A corrupt or non-object state file is backed up as `state.json.corrupt-<ts>` and the plugin starts empty.
- API and WebSocket live under DSH's authenticated `/api/rdkstudio/*` routes (unauthenticated → 401); no extra port. VNC runs inside the SSH tunnel and its password is not persisted.
- Disabling the plugin removes the cards, chip, overlays, routes and tools immediately and closes SSH/VNC/shell sessions; saved devices stay.

## Compatibility and limits (1.1.0)

- DSH **0.3.0-rc.3** (`engines.dsh: ^0.3.0-rc.3`), Node `>=20.14` for development/tests.
- Verified: 71 automated tests (Node 20 & 25); real-browser UI verification of the in-conversation layout (29 assertions, screenshots in `docs/validation/ui/`); clean-environment install from the packed tarball (18 assertions); real RDK S600 sandbox validation (21/21 steps, 8/8 cases) on the engine.
- Not verified: physical TF-card writes, `.img.xz` on a board, physical X3/X5/S100/S100P boards, S-series XBurn / eMMC execution (guidance only), a physical monitor for VNC, a live terminal/VNC canvas painted in the automated browser pass. SSH host keys are not pinned. See `docs/VERIFICATION.md`.
