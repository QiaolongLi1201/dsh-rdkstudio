# RDK Workbench — an AI-native workbench for RDK X/S boards

![RDK Workbench overview: board, SSH tunnel and remote desktop](preview.svg)

RDK Workbench turns DeepSeek Harness into a working environment for D-Robotics RDK boards. It is not a menu clone of a desktop app: the **same engine** serves the workbench panel you click and the `rdk_*` tools DeepSeek calls from chat.

## What it adds to DeepSeek Harness

- A **sidebar entry "RDK Workbench"** (RDK 工作台) and a main panel with seven tabs:
  **Overview · Devices · Flash image · Remote desktop · Terminal · Files · RDK development**.
- Eleven agent tools: `rdk_guide`, `rdk_devices`, `rdk_connect`, `rdk_status`, `rdk_exec`, `rdk_files`, `rdk_vnc`, `rdk_shell`, `rdk_flash`, `rdk_ros`, `rdk_prompt_for_session`.
- An owner-authenticated local API under `/api/rdkstudio/*` (REST + WebSocket) and the vendored xterm.js assets, served only through DSH's own route admission.

## How to start

1. Enable **RDK Workbench** (row `rdkstudio-workbench`). The sidebar gets a new entry and new sessions get the `rdk_*` tools.
2. Open **RDK Workbench → Overview**, enter your board's IP/hostname (port, user and password under *More options*), press **Connect & inspect**. The device profile is generated from a read-only SSH probe: board model (RDK X3/X5/S100/S100P/S600 or generic Linux), OS, kernel, cores, memory, root disk, addresses, ROS/TROS setup scripts and whether `ros2` works, VNC binaries, `hrt_model_exec`, RDK release, uptime.
3. Either continue in the tabs, or type a goal into **Next step — let DeepSeek do it** (e.g. “check TROS / ROS 2”, “plan model deployment”, “troubleshoot remote desktop”). A new DSH session opens with the prompt prefilled; press Send.

## The tabs in one line each

| Tab | What you can do |
|---|---|
| Overview | Connect & inspect; three-step onboarding when no device exists; AI goal composer. |
| Devices | Live state and actions per device: reconnect, edit, remove, clear credentials stored on this machine, inspect again; full profile; state-file permission check. |
| Flash image | TF/SD wizard for RDK X3/X5 (`.img`, `.img.xz`, `.img.gz`, inspect, dry run, write with type-the-disk-id confirmation, progress/speed/ETA/log/cancel, optional read-back verification). eMMC and S100/S100P/S600 XBurn are guidance-only. |
| Remote desktop | Built-in RFB/VNC client over the device's SSH tunnel: quality slider, fit/actual size, view-only, clipboard text, Ctrl+Alt+Del, keyboard & mouse. RFB 3.3/3.7/3.8; None/VNCAUTH; Raw/Hextile/ZRLE/CopyRect/DesktopSize. No Tight/JPEG, no VeNCrypt/TLS. |
| Terminal | xterm.js tabs attached to persistent SSH shells. |
| Files | SFTP browse, preview/edit/save (truncated previews are read-only), upload and download. |
| RDK development | Scenario cards that hand the goal to DeepSeek, plus read-only checks: env, topics, nodes, hbm, logs, network. |

## What DeepSeek can do with it

- “使用 rdk_status 给当前设备做一次完整体检” → connects, probes, summarises the board.
- “用 rdk_exec 在 source 好 TROS 的环境里列出 ros2 包和话题” → runs with `sourceTros: true`, returns exit code/stdout/stderr.
- “用 rdk_ros env/topics/nodes/hbm 查一遍并解释” → read-only diagnostics, TROS sourced for ROS 2 commands.
- “rdk_vnc prepare 检查板端 VNC 环境，然后 start 并截图告诉我屏幕上有什么” → screenshot returns base64 JPEG; mouse/key/clipboard/drag are available (drag sends interpolated pointer moves).
- “用 rdk_flash 看看本机烧录模式和镜像，真实写入前先试运行给我看” → `rdk_flash caps/targets/images/addDir/inspect/start{dryRun}/cancel/eject`.
- “读一下 /root/demo.py，传一个文件到板端” → `rdk_files list/read/write/upload/download`.

Every tool returns `{ ok: true, … }` on success and `{ ok: false, error: { code, message } }` on failure; errors carry stable codes (`ssh/auth-failed`, `ssh/timeout`, `flash/s-series-guard`, …) that the UI localises.

## Safety and data

- SSH passwords/private keys are stored only in `$DSH_HOME/rdkstudio/state.json` (file mode `0600`, directory `0700`) on this machine. They are never returned by the API, never logged, never placed in tool results or chat; the API exposes only `hasSecret`. **Clear credentials** (per device or all) is available on the Devices tab.
- The API and WebSocket live under DSH's authenticated routes (owner session required; an unauthenticated request gets HTTP 401).
- VNC runs inside an SSH `direct-tcpip` tunnel and prefers board-local `127.0.0.1:5900–5905`; VNC passwords are not persisted.
- Real TF writes refuse internal disks and S-series targets, warn on image-name/board mismatch, support a dry run, and require typing the target disk id. They need the DSH host process to have write permission on the raw device.
- Disabling the plugin removes the sidebar entry, panel, routes and tools immediately and closes SSH/VNC/shell sessions; saved devices stay.

## Compatibility and limits (v1.0.0)

- DeepSeek Harness `0.3.0-rc.3` (declared `engines.dsh: ^0.3.0-rc.3`); Node `>=20.14` for development/tests.
- Verified automatically (unit/integration suites: RFB mock, flashing engine, API/WS, real `ssh2` client↔server end-to-end with a VNC session over the tunnel, tool contracts, i18n, React SSR), on a real RDK S600 sandbox board (SSH onboarding/probe, exec with TROS, ROS diagnostics, shell, SFTP, VNC over SSH tunnel 1024×640 ZRLE + JPEG, YOLO11n BPU inference with result image, local flashing dry run), and in a real DSH Web UI in an isolated profile (seven tabs, dark/light themes, English/Chinese).
- Not verified: physical TF-card writes, `.img.xz` decompression on a board, physical X3/X5/S100/S100P boards, S-series XBurn and eMMC flashing (guidance only), a physical monitor for VNC. See `docs/VERIFICATION.md` in the repository for the full record and known gaps.