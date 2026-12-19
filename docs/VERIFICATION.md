# Verification record — RDK Workbench `dsh-rdkstudio`

Environment: macOS 14.5 (Darwin 23.5.0) arm64; DSH **0.3.0-rc.3** (Desktop bundle and the same CLI package booted as an isolated Web instance); Node v25.9.0 for tests with **Node v20.20.2** re-run (minimum supported `>=20.14`); `agent-browser` 0.27.1 (Chrome for Testing) for real-browser UI verification. Date of this record: 2026-12-19.

This file supersedes the v0.1.0 notes (kept below for history). Everything marked verified was executed on the code at `HEAD` of the v1.0.0 tree; external conditions that were not exercised are listed under **Not verified**.

## 0. 1.1.0 — in-the-conversation layout (current)

1.1.0 is a **client-only layout change** requested after the 1.0.0 release (release code commit `825733b4fd2d`; tag `v1.1.0` at `1f18702a` adds only the pinned-hash documentation commit): the workbench no longer adds a left-sidebar entry or replaces the main panel; it lives inside the DSH conversation page. Host engine, `/api/rdkstudio/*` routes, WebSocket protocol, the eleven `rdk_*` tools and the state file are **byte-for-byte unchanged** from 1.0.0 (apart from `package.json` version 1.1.0, locale metadata, and the client bundle/mount code).

### What changed in the client

- Removed: `sidebar.panellist` entry + `main` panel registration (`src/client/panel.js` is gone; its overlays moved to `src/client/overlays.js`, tab views to `src/client/views-rdk.js`).
- Added: four right-sidebar tab types via `ctx.sidebarRightTabs.register` — ids `dsh-rdkstudio/{flash,terminal,files,vnc}`, kinds `rdk-flash` / `rdk-terminal` / `rdk-files` / `rdk-vnc`, priority `extension`, one guide card each (orders 40–43, after the built-in guides 10/20/30) — each with a `sidebar.right.pane.tab` body and a `sidebar.right.pane.tab.title` chip.
- Added: `conversation.input.left` id `rdkstudio-board` (the Board chip) and `shell.overlay` id `rdkstudio-overlays` (device forms/dialogs/toasts + the board menu).
- `package.json` `dsh.client.inject` is now `@deepseek-ai/dsh-client-connection`, `@deepseek-ai/dsh-client-ui-sidebar-right`; the client module `inject` is `['slots','locale','connection','sidebarRight','sidebarRightTabs']`.
- i18n dictionaries rebuilt for the new UI: 361 keys each (zh/en), identical key sets, no empty values, no CJK in English, no unused keys; copy that referenced the removed Overview/Devices tabs/header now points at the Board chip/menu.
- The menu → tab kind mapping is a single `TAB_KINDS` constant (`desktop → rdk-vnc`): a wrong kind (`rdk-desktop`) found during development is fixed and covered by a test.

### Automated tests on the 1.1.0 tree

```
$ npm test        # Node 25.9.0
ℹ tests 71  ℹ pass 71  ℹ fail 0
$ npx -y node@20.20.2 scripts/run-tests.mjs   # Node 20.20.2 (run without --test-force-exit)
# tests 71  # pass 71  # fail 0   exit 0
```

- `test/client-smoke.test.mjs` was rewritten for the new layout (12 tests): module id + inject list; exactly four tab types (kinds/ids/priority/guide order/title/icon) and **no** `sidebar.panellist` or `main` registration; 4 pane bodies + 4 title chips + chip + overlay slots; locale subscription/disposer behaviour; SSR of all four tab bodies with empty/online/offline/error state; device strip + reconnect; flash job/verified bytes; terminal per-device tabs; files preview/readonly; VNC canvas/support matrix/reconnect; no secret echo; WS banner states; multi-device isolation; board-menu overlay (TAB_KINDS contract, openSidebarTab via the host controller, state-driven close); overlay modals (add/edit/remove/clear-secret/clear-all/flash confirm) and English/no-CJK; errorText localisation; host/port validators; saved-but-failed addDevice flow.
- All other suites (vnc 12, host 16, api 5, ssh-e2e 4, tools 12, i18n 6, ws-url 4) are unchanged and green.
- `scripts/run-tests.mjs`: `--test-force-exit` is now only passed on Node ≥ 22. On Node 20.20.2 the flag made the runner stop after 66/71 tests (9/12 in client-smoke) with exit 0; without it the identical suite runs all 71 and exits on its own in < 50 s. Documented in the script comment.
- Static checks: `check:syntax` → 35 files, 0 errors; `check:tokens` → 22 tokens, 0 unknown; `check:contrast` → light+dark palettes all ≥ 4.5:1; `check:secrets` → 135 files, 0 findings; `build-client.mjs` deterministic (client.js regenerated from `src/client/*`, 188 227 chars of source text; 197 387 bytes on disk).

### Real-browser verification of the 1.1.0 layout (`npm run verify:ui`)

Isolated `$DSH_HOME` + `dsh plugin --profile webverify add <repo>` + DSH Web 0.3.0-rc.3 + agent-browser (Chrome for Testing), 1280×577. **30 / 30 assertions PASS**, 12 screenshots + `ui-verify-report.json` under `docs/validation/ui/` (paths scrubbed).

Highlights of what was asserted against the real DOM:

1. conversation page still renders; no button named “RDK Workbench/RDK 工作台” exists (no left-sidebar entry);
2. the Board chip exists in the composer row (`conversation.input.left`) at the lower part of the page;
3. right-sidebar Start page cards in order: `files`, `terminal`, `rdk-flash`, `rdk-terminal`, `rdk-files`, `rdk-vnc`;
4. clicking **RDK flash** opens `.rdk-tabroot[data-rdk-tabkind="rdk-flash"]` inside the sidebar (rect x=705, width 575 of 1280) while the chip/conversation remain; the view shows the 4-mode matrix, dry-run control, S100 XBurn guidance (no dd path), tab title chip with icon;
5. Board chip menu renders in the frame-wide overlay, fully inside the viewport (rect 402,146 340×204), offers Add board + Flash… / Terminal… / Board files… / Remote desktop…; clicking **Add board** opens `role=dialog` inside `[data-rdk-overlay]` fully on screen; empty host → readable error + `aria-invalid` + focus + `aria-describedby`; password toggle flips password→text; **Escape closes** the dialog;
6. “Terminal…”, “Board files…”, “Remote desktop…” each open the matching tab body in the sidebar (`data-rdk-view`: terminal/files/desktop), with the actionable “No board connected yet → Add a device” empty state;
7. dark + light themes: the light palette was verified in a **fresh browser session launched with `--color-scheme light`** (the host rendered light, `--rdk-accent` re-derived to `#3762bc`, chip text white on accent = 5.78:1); dark palette remains 8.12:1; screenshot `08-board-menu-light-en.png`;
8. reload: the conversation + chip + right-sidebar tabs restore (tab titles “RDK flash / RDK terminal / Board files”), zero console errors; the right-sidebar layout is restored by DSH from localStorage;
9. real **Simplified Chinese**: switching the host locale through the locale service re-renders the chip (“选择开发板”) and sidebar tab titles (“RDK 烧录 / RDK 终端 / 板端文件”), and opening RDK flash renders Chinese copy (`10-rdk-flash-zh.png`); English mode contains no CJK.

Screenshots: `01-conversation-with-chip-dark-en.png`, `02-start-page-rdk-cards-dark-en.png`, `03-rdk-flash-tab-in-sidebar-dark-en.png`, `04-board-chip-menu-overlay-dark-en.png`, `05-add-board-dialog-overlay-dark-en.png`, `06-add-board-validation-dark-en.png`, `07-rdk-{terminal,files,desktop}-tab-empty-dark-en.png`, `08-board-menu-light-en.png`, `09-zh-after-locale-switch.png`, `10-rdk-flash-zh.png`.

Issues found and fixed during the 1.1.0 browser pass: a wrong desktop tab kind in the board menu (`rdk-desktop` → `rdk-vnc`) surfaced as a toast earlier (now `TAB_KINDS` + test); the `data-rdk-view` marker was missing on the no-device empty states (so tab detection saw nothing); host “Get started” dialogs were in Chinese after the locale switch and the English-only dismiss regex missed them (fixed); light theme via `set media light` proved flaky on this machine, so the light assertion moved to its own `--color-scheme light` session; an unused `hero.ipPlaceholder` key was restored for the add-device form.

### Clean-environment install on 1.1.0

`npm run verify:install` → **18 / 18** (`dsh-rdkstudio-1.1.0.tgz`, 36 entries, 236.9 kB packed / 827.7 kB unpacked; manifest 1.1.0; isolated profile → boot → 401/200/WS → owner-only vendor → uninstall). Report: `docs/validation/install-verify-report.json`.

### Real-board evidence for the engine (inherited from 1.0.0, unchanged code)

The Host engine was not modified in 1.1.0, so the real RDK S600 sandbox results stand: `validate-sandbox.mjs` 21/21 steps and `run-cases.mjs` 8/8 cases (see §4 and `docs/cases/`). The v1.0.0 sections below (1–10) are kept as the record of the engine, tools, flash/VNC/SSH tests and the two independent review rounds.

### CI on the 1.1.0 tree

GitHub Actions `CI` on `main` after the 1.1.0 push: run **`50499913445`** (commit `1f18702a`) — **success**, all four legs Node 20.x / 22.x / 24.x / 25.x on ubuntu-latest; run **`50500010781`** (commit `5af12b66`, docs-only clarification) — **success**, four legs. Prior 1.0.0 runs remain in §9. The 1.1.0 tag `v1.1.0` points at `1f18702a`; the README install pin is the release code commit `825733b4fd2d`.

### Not verified in 1.1.0

- Physical TF-card writes, `.img.xz` on a board, physical X3/X5/S100/S100P boards, S-series XBurn / eMMC execution, a physical monitor for VNC (unchanged limits).
- The automated browser pass covers the sidebar tabs' empty/offline states and the flash wizard UI; it does **not** connect a real board in the browser, and does not interactively paint a live xterm or VNC canvas in the sidebar (those paths are verified at engine/protocol/SSR level as before).
- The 1.0.0 desktop-profile migration left the old `@local/dsh-rdkstudio` dependency entry in the profile dependencies (inert); the same restart-required note applies to 1.1.0 (client-only change: reload the page after re-installing).
- `package.json` is 1.1.0 but the npm registry still has no `dsh-rdkstudio` release (maintainer login needed).

## 1. Automated suites — `npm test` (71 tests)

`npm test` runs `node scripts/run-tests.mjs`, which enumerates `test/*.test.mjs` itself (Node 20's `--test` does not expand globs) and adds `--test-force-exit` only where Node supports it.

| File | Tests | What it covers |
|---|---|---|
| `test/vnc.test.mjs` | 12 | RFB client vs a mock RFB server: DES vector, VNCAUTH ok/wrong-password, None/VNC/both, half-packet reassembly, **ZRLE with one persistent zlib stream per connection** (raw/solid/packed/RLE sub-encodings), Hextile, Raw, CopyRect, DesktopSize, bell, server cut-text, pointer/key/cut-text, JPEG encode/decode |
| `test/host.test.mjs` | 16 | Board inference X3/X5/S100/S100P/S600/generic; `diskutil` plist; image format & name hints; FlashManager dry-run → fixture write → sha256 read-back; cancel stops writing (target size frozen); guards (S-series dd incl. **auto-inferred from the file name**, board mismatch, internal); `verifiedBytes` public field; **misaligned verifyBytes (5 MiB / 1 MiB+3 B) hashed across chunk boundaries**; `flashCaps` exactly `tf, emmc, xburn-s100, xburn`; `JsonStore` corrupt-file backup incl. **valid-JSON-but-not-object (`null`, array, string, number) hostile state files**; `storage` info & `secure` flag; RdkService secret hygiene, persistence, guides |
| `test/api.test.mjs` | 5 | Real `http` server + `ws`: device lifecycle without leaking secrets; friendly connection failure with stable code; state.storage; `devices/clear-secret` / `clear-all-secrets` (+ old connection disposed); flash caps/targets/images/inspect/add-dir/start/cancel/eject error codes through the API; dry-run job events over WebSocket; live state push; shell/VNC error isolation; 404/invalid-JSON codes |
| `test/ssh-e2e.test.mjs` | 4 | **Real `ssh2` client ↔ real `ssh2` server** with a mock RFB server behind `direct-tcpip`: connect → probe → exec → `rosAction` → interactive shell → wrong VNC password rejected → correct password over the tunnel → binary JPEG frames on the workbench WebSocket → pointer/key input reaches RFB → screenshot helper; classified SSH errors (`auth-failed`, `refused`, `dns`, `timeout`, `connect-failed`, `credentials-missing`) keep the device record and expose `lastErrorCode` without secrets; `execOn` timeout sends TERM then KILL and the session survives |
| `test/tools.test.mjs` | 12 | All eleven `rdk_*` tools: names, JSON-Schema root `{type:'object', properties, required}`, enum non-empty, render for success/failure envelopes; `rdk_devices` add with port/privateKey/passphrase/name and no secret echo, reference by id/name/host; `rdk_connect/status/exec/ros` failures as `{ok:false,error:{code}}`; `rdk_flash` caps/addDir/inspect/start guards/cancel/eject codes **and the S-series guard when `board` is omitted/`auto` but the image name is an S-series image**; `rdk_vnc` drag interpolation (intermediate masked moves) & buttons/keys/type/clipboard/screenshot; **screenshot delivers a real multimodal image block** (`{type:'image', attachment}` saved through the Host attachment store) — text is metadata only, never a fake placeholder without an image — and errors carry no image; **argument validation** (missing `keysym`/`x`/`y` → `rdk/invalid-argument`, invalid button); `type` sends only ASCII keys (non-ASCII skipped, no stray key-up); `rdk_shell` lifecycle and `rdk/shell-not-found`; service edge cases: `updateDevice` port change invalidates the connection, duplicate `addDevice` with a new password/name updates the stored record, concurrent connects share one in-flight SSH attempt |
| `test/client-smoke.test.mjs` | 12 | Generated `client.js` in a VM with real React: module id equals package name, both slot registrations; SSR of every tab with representative zh/en state (online/offline device, jobs with `verifiedBytes`, VNC env, dev result, files preview); onboarding; offline actions; WS banners (reconnecting/gaveup + retry); multi-device isolation; credentials/storage UI; host/port validation contracts; no password echo |
| `test/i18n.test.mjs` | 6 | zh/en dictionaries have identical non-empty keys; no CJK in English; **no `isZh() ?` inline ternaries** left in `src/client`; no unused keys; `errorText` for host error codes; `setLocale` exists; locale metadata lists all 11 tools incl. `rdk_prompt_for_session` |
| `test/ws-url.test.mjs` | 4 | Locks `openWebSocket('/api/rdkstudio/ws')` literal; fake-socket test of exponential backoff → 6 attempts → `gaveup` → `retrySocket()` reconnects immediately; `disconnectSocket()` stops reconnecting |

Result (Node 25.9.0):
```
ℹ tests 68
ℹ pass 68
ℹ fail 0
```
Result (Node 20.20.2 via `npx -y node@20.20.2 scripts/run-tests.mjs`): see the re-run recorded in §8 (count matches).

Static checks (all exit 0): `npm run check:syntax` → `checked 33 files, 0 with syntax errors`; `npm run check:tokens` → 22 theme tokens used, 0 unknown; `npm run check:contrast` → light and dark `--rdk-*` palette all ≥ 4.5:1 (e.g. dark on-accent/accent 8.12, accent/layer-1 6.75; light 5.78); `npm run check:secrets` → 108 files, 0 findings (no credentials, no private sandbox identifiers); `node scripts/build-client.mjs` is deterministic (rebuild → `git diff --exit-code -- client.js` clean).

## 2. Real browser UI (DSH Web, isolated profile + agent-browser)

> Historical note: this section describes the 1.0.0 seven-tab main-panel UI. That panel was removed in 1.1.0; its screenshots were replaced by the 1.1.0 set in `docs/validation/ui/` (see §0). The engine findings (dark-theme contrast, WebSocket path, locale callback, validation/recovery) remain valid.

`node scripts/ui-verify.mjs` (with the Electron Node that ships in the DSH app) creates a **fresh isolated `$DSH_HOME`**, installs the bundle with `dsh plugin --profile <p> add <repo>`, boots the shipped DSH Web profile on a loopback port, opens its tokenised launch URL in a dedicated browser session, and asserts against the real rendered DOM. It never touches the user's desktop profile. Report: `docs/validation/ui/ui-verify-report.json`; screenshots: `docs/validation/ui/*.png`.

Result on the release commit: **22/22 PASS** (exit 0; see §8 for the final run):

| Check | Observed |
|---|---|
| bundle installed into isolated profile by `dsh plugin add`; profile lists `dsh-rdkstudio` | PASS |
| DSH Web booted, launch URL printed | PASS |
| sidebar entry opens the panel; 7 tabs present (Overview · Devices · Flash image · Remote desktop · Terminal · Files · RDK development) | PASS |
| live WebSocket channel open (no reconnect banner) | `ws:"open"` |
| no console errors after opening | 0 |
| onboarding guidance shown when no device exists | PASS |
| no empty visible pills/badges/chips | 0 |
| primary button contrast in active (dark) theme | `rgb(15,17,21)` on `rgb(122,170,255)` = **8.12:1** (accent `#7aaaff`, `dark=true`) |
| empty host blocks submit with readable error, `aria-invalid`, `aria-describedby`, focus on the field | `"Enter the board IP or hostname first"` etc. |
| accessible password visibility toggle (More options) | label "Show password", toggles `type` |
| all seven tabs render **their own content** with no console errors | PASS — each tab asserts its active tab element, its own heading text and >40 chars of innerText; dark screenshots `03-tab-*-dark.png` |
| **light theme** — host switched to light via `prefers-color-scheme` emulation (`agent-browser set media light`) | host applied light (`dark=false`), accent re-derived to `#3762bc`, primary button white on `rgb(55,98,188)` = **5.78:1**; screenshots `08-overview-light.png`, `09-flash-light.png` |
| flash tab lists four media options + dry-run control | 4 modes, dry-run present |
| selecting S100/S100P shows XBurn guidance, not a dd path | guidance card "RDK S100 / S100P flashing guidance" |
| reload → panel re-mounts, WebSocket reconnects | PASS, labels identical |
| no console errors after reload | 0 |
| English UI renders English labels and **0 CJK characters** | PASS |
| **Simplified Chinese** — after switching the host locale with the Host locale service (same call as Settings → Language) | `lang=zh-CN`, title `RDK 工作台`, tabs `概览 | 设备 | 烧录镜像 | 远程桌面 | 终端 | 文件 | RDK 开发`, 84 CJK chars on Overview; screenshots `10-overview-zh.png` … `16-files-zh.png` |
| Chinese tab labels are actually Chinese | PASS |

**Defects found during this real-browser pass and fixed before 1.0.0** (the v0.1.0 record below could not see them because no real renderer had been observed):

1. **Dark-theme contrast** — DSH dark theme sets `--dsw-alias-brand-primary` to near-white `#f9fafb`; the old CSS used it as a button/badge foreground and primary fill, producing white text on a near-white button (≈1.05:1). Fixed with a derived accent palette on `.rdk-page` (`--rdk-accent/--rdk-on-accent/--rdk-accent-strong/--rdk-accent-soft/--rdk-accent-border`, semantic `--rdk-success/warn/danger`) overridden under `body[data-ds-dark-theme]` with a `prefers-color-scheme` fallback for `html[data-ds-theme-source="system"]`; verified in the rendered page (8.12:1 dark; light values 5.78:1 etc. by `scripts/check-contrast.mjs`).
2. **WebSocket URL path** — `ctx.connection.openWebSocket('api/rdkstudio/ws')` needs a leading `/` (the helper strips it before resolving against the document base); the old value produced `/pi/rdkstudio/ws`, the live channel silently failed and the UI showed "Live connection lost". Fixed to `'/api/rdkstudio/ws'`, locked by `test/ws-url.test.mjs`; observed `ws:"open"` in the browser and by the install verification below.
3. **Locale subscription** called `RDKI18N.setLocale()`, which did not exist → a `TypeError` on every locale event. Added `setLocale()/revision`, changed the callback to `RDKI18N.setLocale(); RDK_STORE.setLocale()` and hardened the disposer.
4. **Empty pill / white block** in the overview header area — came from the unreadable primary button style plus `Pill` rendering empty children; `Pill` now returns null for empty content and the browser assertion counts 0 empty visible pills.
5. **First-run experience** was thin: added three-step onboarding, actionable empty states ("Add a device" / "Back to Devices to reconnect"), host/port validation with ARIA + focus, password visibility toggle, and "saved but connection failed → Retry connection" without duplicating the device.
6. **Error recovery**: stable error codes surfaced to the UI and localised (`errorText.<code>`), exponential-backoff WebSocket reconnect (1/2/4/8/10/10 s, then a manual "Retry" button), `execOn` timeout sends TERM then KILL.
7. **Multi-device state** on the client was global; now files / dev results / terminal tabs are keyed by device with request generation counters; devices show active terminal count and VNC state.
8. **i18n**: English had a stray key mismatch; there were 38 inline `isZh() ? … : …` ternaries. Dictionaries now have 461 keys each, equal sets, no unused keys, 0 inline ternaries, English UI renders with 0 CJK characters.

Not exercised in the browser pass: a live **terminal** xterm instance and a live **VNC canvas** in the browser (these were verified at the protocol/engine level and via unit/SSR tests; the browser run covers their pages, empty states and console cleanliness), and connecting a physical board from the browser (no board device was added to the isolated profile).

## 3. Clean-environment install verification — `npm run verify:install`

`node scripts/verify-install.mjs` packs the package (`npm pack --ignore-scripts`), unpacks the tarball into a temp dir, installs its runtime deps, creates a fresh isolated `$DSH_HOME` + profile, and drives the real CLI and HTTP/WS endpoints. Report: `docs/validation/install-verify-report.json`.

Result: **18/18 PASS** (first run; re-run on the final commit recorded in §8)

- tarball `dsh-rdkstudio-1.0.0.tgz` (later runs: 37 entries incl. `docs/USAGE.en.md`, `README.zh-CN.md`), contains `index.js`, `client.js`, `cordis.patch.yml`, `LICENSE`, `THIRD-PARTY-NOTICES.md`, `docs/DETAIL.md`; excludes `node_modules` and `test/`.
- manifest `dsh-rdkstudio@1.0.0`, MIT, `engines.dsh ^0.3.0-rc.3`; patch row name equals the package name; client module id equals the package name.
- `dsh plugin --profile <p> add <unpacked tarball>` succeeds and the profile lists the bundle.
- installed bundle boots in the isolated DSH Web.
- unauthenticated `GET /api/rdkstudio/state` → **401**; authenticated (token-exchanged cookie) → **200** `{ok:true,value:{version:"1.0.0", … storage.secure:true}}`.
- `/api/rdkstudio/flash/caps` returns modes incl. `tf`; `/api/rdkstudio/vendor/xterm.js` returns 200 (289 255 bytes) only to the owner.
- unauthenticated WebSocket upgrade → **401**; owner-authenticated WebSocket opens and pushes `{type:"state", …}`.
- `dsh plugin --profile <p> remove dsh-rdkstudio` uninstalls cleanly.

## 4. Real-board validation (RDK S600 sandbox) — inherited evidence, re-run before v1.0.0

The engine was validated on a real RDK S600 sandbox board on 2026-12-19 (host and private identifiers redacted from this repository): **RDK S600 MCB V0p2**, Ubuntu 24.04.5 LTS, kernel `6.1.158-rt58-DR-5.1.0`, Cortex-A78AE ×18, 24 131 MB RAM, 45 GB root, TROS/ROS 2 **Jazzy** (`/opt/tros/jazzy`, `/opt/ros/jazzy`), `hrt_model_exec` at `/usr/hobot/bin`, 21 `.hbm` models under `/opt/hobot/model/s600/basic`, `x11vnc 0.9.16` preinstalled.

- `scripts/validate-sandbox.mjs`: **20/20 steps PASS** — SSH connect on a non-standard port; probe → `rdk-s600`; exec with `sourceTros` (16 hobot/tros packages visible, `ROS_DISTRO=jazzy`); timeout protection; `rdk_ros` env/topics/nodes/hbm/network/logs; interactive shell open/input/read/close; SFTP list/read/write/upload/download with a 256 KiB byte-identical round-trip; VNC prepare/start (1024×640, RFB 3.8 + VNCAUTH over the SSH tunnel, ZRLE)/screenshot (~23 KB JPEG)/pointer+key/stop; local flashing caps and a synthetic `.img.gz` dry run.
- `scripts/run-cases.mjs`: **8/8 cases PASS** — zero-config onboarding; `rdk_exec`; ROS/TROS & BPU diagnosis; persistent shell; SFTP; **VNC over SSH tunnel**; **YOLO11n on the BPU** (`4.8 ms/frame`, ~208 FPS, `person ×4 + bus ×1`, annotated 352 664-byte JPEG retrieved with SFTP); flashing caps + dry run. Raw (sanitised) evidence: `docs/cases/cases-report.json`, `docs/cases/assets/*`, `docs/validation/sandbox-report.json`, `docs/validation/sandbox-vnc.jpg`.
- Real-board testing exposed and fixed six defects mocks had missed: Jazzy-era ROS paths (probe used wildcard setup discovery + `ros2` availability test); `sftp.readdir` entries without a usable `isDirectory()` (now POSIX mode bits); `hrt_model_exec` in `/usr/hobot/bin`; **ZRLE uses one persistent zlib stream per connection** (first compressed rect carries the header, later rects are raw continuations after `Z_SYNC_FLUSH`) → per-connection `createInflate()`; **async ZRLE completion race** (`rectsLeft--` now happens in the inflate callback; the state machine waits while `rectsBusy`); x11vnc first-frame delay (`vncScreenshot` re-sends non-incremental requests up to 15 s).
- The sandbox has no physical display: the VNC picture came from `Xvfb :99` + `xclock` started on the sandbox for validation (x11vnc was preinstalled; `xvfb`, `x11-apps`, `xdotool` were installed there for the test). Those processes were stopped and temp files removed after validation. Input delivery is asserted byte-exactly against the mock RFB server (unit/API/SSH-E2E suites); on the real board, after input the session stayed connected and frames kept flowing.

### Final-code real-board confirmation
After the review fixes the real-board scripts were re-run against the same sandbox (see §8): `validate-sandbox.mjs` and `run-cases.mjs` passed again on the final engine code (flash caps list is now the four-item `tf, emmc, xburn-s100, xburn`). The reports under `docs/validation/` and `docs/cases/` were regenerated and sanitised (private host, hostname, container IP and SSH port replaced by placeholders). The screenshots `sandbox-vnc.jpg` / `case06-vnc-*.jpg` come from an Xvfb display as described above.

## 5. Live DSH Desktop inspection (v0.1.0 → v1.0.0)

- At v0.1.0, `plugin_manager install_bundle` linked `@local/dsh-rdkstudio`; an early `{required, optional}` inject shape put the row in `pending (waiting for services: required, optional)` — fixed to the array form `['webServer']`; `set_plugin include:rdkstudio-workbench enabled:true` → `application:"applied"`, `warnings:[]`; `cordis_inspect` showed active occupants `rdkstudio` in `sidebar.panellist` and `main`, and the eleven `rdk_*` tools in `Tool.listTools`; unauthenticated curl → 401.
- For v1.0.0 the package name changed to `dsh-rdkstudio`, so the old desktop-profile link is stale until re-installed: run `plugin_manager remove_bundle target: "@local/dsh-rdkstudio"`, then `install_bundle target: "/abs/path/to/dsh-rdkstudio"` (or `dsh plugin --profile desktop add …`) and enable row `include:rdkstudio-workbench`. The v1.0.0 live verification was therefore performed on the isolated Web profile (§2) and the packed tarball (§3); the desktop profile's re-install is a user-side step, and saved devices in `$DSH_HOME/rdkstudio/state.json` are shared by both.

## 6. Not verified (do not assume)

- **Physical TF card write**: only a regular-file fixture (gzip write + sha256 read-back) and a synthetic `.img.gz` dry run. Real raw-device writes need the DSH host process to have permission on `/dev/rX`. `.img.xz` decompression was not executed in the last real-board pass (`xz` presence is reported by `rdk_flash caps`, true on the dev Mac).
- **No physical RDK X3 / X5 / S100 / S100P board**: evidence is the RDK S600 sandbox plus protocol-faithful mocks. S100/S100P/S600 XBurn flashing and eMMC are guidance-only: no vendor binaries are bundled or executed, S-series TF `dd` is refused.
- **Physical monitor, real desktop apps, multi-monitor / dynamic resize on a real GPU**: not verified; VNC used Xvfb.
- **`npm publish` / registry install**: npm login is required (the machine is not logged in; `npm view dsh-rdkstudio` is 404 at time of writing). The release path verified here is: GitHub repository + tag/Release `v1.0.0`; tarball/unpacked directory installed with `dsh plugin add`; git-pinned install from the public repository. Registry publication is prepared (package manifest, `npm pack` contents), not executed. The **first GitHub Actions run** did happen after the push: see §9.
- **SSH host keys**: the plugin does not pin or verify host keys on first connection (ssh2 default). Documented in SECURITY.md; acceptable for lab boards, to be reviewed for hostile networks.
- VNC supports RFB 3.3/3.7/3.8, None/VNCAUTH, Raw/Hextile/ZRLE/CopyRect/DesktopSize only; Tight/JPEG, VeNCrypt/TLS, SASL and multi-monitor are not supported.
- DSH plugin APIs are those of 0.3.0-rc.3; newer DSH releases may require changes (see RELEASING.md).
- Light-theme real-browser rendering and a live terminal/VNC canvas inside the browser were not exercised in the automated browser pass (§2).
- The GitHub repository and Release were created only after the local automated checks finished; §9 records the post-publish CI run. The README still does not claim an npm release that has not happened.

## Appendix — v0.1.0 record (historical, superseded by §1–§4 above)

The v0.1.0 prototype passed 28 automated tests (VNC 12, host 7, API 3, SSH-E2E 2, client SSR 4), `validate-sandbox.mjs` 20/20 and `run-cases.mjs` 8/8 on the S600 sandbox; it was not yet publicly installable (package `@local/dsh-rdkstudio`, private, no licence/CI/governance, `npm test` broken on Node 25, never rendered in a real browser). Those gaps are addressed above.

## 7. Independent review round and fixes (v1.0.0)

An independent read-only code-review role reviewed the full diff against the v0.1.0 baseline and returned **不通过 (not pass)** with blockers/majors. Every blocker and major was fixed and covered by a regression test; the re-review was requested on the final commit (its result is reported separately in the hand-over; the fixes and the tests that lock them are listed here):

| Review finding | Fix | Locked by |
|---|---|---|
| **Blocker** release tree not committed; HEAD lacked final docs; English manual untracked | all docs committed; final commit hash and verification are recorded in §8 | `git status` clean; §8 |
| **Blocker** S-series guard bypassable with the default `board:"auto"` because only explicit board ids were checked | `FlashManager.start()` derives `inferredS` from the image-name hint; `auto` + S-series image → `flash/s-series-guard` before any target check; mismatch checked with/without hint | `test/tools.test.mjs` "S-series guard cannot be bypassed with board auto"; `test/host.test.mjs` |
| **Blocker** tracked docs still had the real sandbox host/IP/port; `check-secrets` whitelisted a whole line that contained a fake test word | all real identifiers replaced by placeholders in `docs/product/*.md`, `docs/design/*.md`, `docs/CASES.md`, `docs/VERIFICATION.md`, `docs/cases/**`, `docs/validation/*.json`, `scripts/*` defaults; scanner rewritten: only generic credential patterns may be excused, only inside `test/`, and environment-identifier patterns are never whitelisted | scanner caught the PRD line before redaction (1 finding → 0 after); `npm run check:secrets` |
| **Blocker** `rdk_vnc screenshot` JPEG base64 was discarded by the text renderer → model could not see the screen | the JPEG is saved through the Host `attachments.saveImages` and the renderer appends a real `{type:'image', attachment}` content block; text keeps only metadata; `index.js` wires the optional `attachments` store; no store → text-only (no fake image) | `test/tools.test.mjs` screenshot test (attachment ref, mediaType, bytes, JPEG magic, error envelope carries no image) |
| **Major** `updateDevice` ignored `port` | validates 1–65535, updates, disconnects the device so the next connect uses the new endpoint; username/credentials change also invalidates | `test/tools.test.mjs` service edge cases |
| **Major** duplicate `addDevice` silently ignored a rotated password / new name | same host:port:user now updates name/credentials when supplied, drops the stale connection and status; no-op duplicate keeps the stored secret; still one device | same test |
| **Major** the "zh" browser screenshots were identical to the English ones; per-tab `has` value was unused | ui-verify now really switches the host locale through the locale service and asserts `lang=zh-CN`, Chinese title, 84 CJK chars, Chinese tab labels and takes dedicated zh screenshots; each tab's active element, own heading and text length are asserted; named `*-dark.png` | `scripts/ui-verify.mjs` 22/22 on the final run; §8 |
| **Major** `verifyBytes` not aligned with internal 4 MiB chunks produced a false verification failure | boundary-aware hashing: only the bytes up to `verifyBytes` are hashed (`hashedBytes`), verification reads exactly that many bytes | `test/host.test.mjs` "verifyBytes misaligned…" (5 MiB and 1 MiB+3 B) |
| Minor: concurrent `#ensureConn` could open duplicate SSH connections | in-flight promise map per device; concurrent callers share one attempt; cleared in `finally`/dispose | `test/tools.test.mjs` concurrent-connect test |
| Minor: VNC frame meta lacked `deviceId`; attach could leave sockets on old sessions | `meta.deviceId` added; attach removes the socket from other sessions; detach/closed cleanup | existing API/VNC tests + code |
| Minor: VNC `type` sent a stray key-up for non-ASCII | skip non-ASCII entirely; return `{typed, skipped}` | `test/tools.test.mjs` key/type/mouse validation test |
| Minor: mouse/key arguments were not validated (silent 0) | `rdk/invalid-argument` for missing/invalid `x`/`y`/`keysym`/button | same test |
| Minor: `JsonStore` crashed on valid JSON that is not an object | non-object JSON treated as corruption: backed up and replaced by the default; service boots | `test/host.test.mjs` non-object states test |
| Minor: `sandbox-report.json` stale (old flash caps ids) | reports regenerated with the final engine | §8 |
| Minor: ui-verify report contained the developer's absolute path | report no longer stores the link detail from the profile (it records only the package name check) | report JSON |
| Minor: `node scripts/check-syntax.mjs` needed the vm-modules flag | package script sets `--experimental-vm-modules`; script reports the mode | `npm run check:syntax` |
| Minor: stale references (BOARD_KNOWLEDGE / DSH_FLASH_SUDO / emmc-guide / xburs) | all removed previously in this round; `check-secrets`/tests/docs agree | `test/host.test.mjs`, `test/tools.test.mjs`, grep |

### Second review round (same review role, read-only) — findings fixed on top of `0d1153b`

The second independent pass confirmed the earlier blockers/majors were fixed, but returned **不通过** with two remaining blockers; both are fixed and re-verified in the release commit (tag `v1.0.0` moved to the final commit; see §8 for the final hash):

| Finding (round 2) | Fix | Evidence |
|---|---|---|
| **Blocker** the screenshot attachment ref was carried on a **Symbol-keyed** property of the tool value; the Host's lossless-JSON snapshot (`dsh-util-values` → `enumerableStringKeys` → `snapshotJsonValue`) rejects ANY Symbol own key, so a real `rdk_vnc screenshot` through the tool registry would fail with `value is not lossless JSON` (and even without failing, the detached snapshot would drop it). The unit test bypassed the snapshot, so it was a false positive. | Attachment ref now lives on a **plain enumerable string key `imageAttachment`** of the canonical value (survives `snapshotJsonValue`); the renderer strips it from the text metadata and emits a real `{type:'image', attachment}` content block; `index.js` injects `['tools', 'attachments']` (the same pattern shipped `read_image` uses) and resolves the store lazily via `service.attachmentStore` fallback if the scope's store is not yet present; without any store the text says so and no image is faked. | Verified against the **real DSH 0.3.0-rc.3 `dsh-util-values` module** extracted from the installed app: `snapshotJsonValue({ok:true, jpeg, imageAttachment:{…}})` → object with `imageAttachment.attachmentId`; a Symbol-keyed value → `undefined` (the old shape). `test/tools.test.mjs` now asserts no Symbol own keys, all own keys enumerable, a `JSON.parse(JSON.stringify(value))` round-trip keeps `imageAttachment`, and `render(detached)` yields the image block while the text omits both the base64 and the internal ref. The real-browser UI pass after the inject change: 22/22. |
| **Blocker** the real board hostname (as printed by `uname`/`hostname`/shell prompt) remained in 7 tracked files (24 places); the sandbox SSH port number in a design doc; two docs had the developer's home path; the scanner patterns did not cover hostname/port/paths (so "0 findings" was a coverage gap). | All occurrences replaced with neutral placeholders (`<board-host>`, `<port>`, `<repo>`/`<user>`) in evidence JSON/text, CASES, design docs, PRD; `scripts/check-secrets.mjs` patterns extended with the real hostname, the sandbox-port default pattern, and developer home paths (test fixtures exempt only inside `test/`); regression test builds forbidden samples at runtime and asserts the patterns flag them while the tracked tree scans 0. | `git grep` for the real hostname/port/developer path outside scripts/tests → none; `npm run check:secrets` → 0 findings; `test/host.test.mjs` "check-secrets: the scanner patterns catch…". |
| Minor: clearing `modelOverride` left `profile.overridden:true` on the cached profile | `updateDevice({modelOverride:''})` also clears `overridden`; setting a new override updates boardId/family/label; unrelated updates leave it untouched | `test/host.test.mjs` "clearing modelOverride resets the manual flag" |
| Minor: bilingual docs/§8 claimed numbers were stale (test count, client.js bytes, file count) | §8 numbers regenerated from the actual final run below | this section |

## 8. Final release-commit run

All of the following were executed on the committed release tree (clean `git status`); actual results:

| Check | Command | Result |
|---|---|---|
| Automated tests (Node 25.9.0) | `npm test` | **71 / 71 pass**, exit 0 |
| Automated tests (Node 20.20.2, minimum supported) | `npx -y node@20.20.2 scripts/run-tests.mjs` | **71 / 71 pass**, exit 0 |
| Syntax (all sources, single process) | `npm run check:syntax` | 34 files, 0 syntax errors |
| Theme token audit | `npm run check:tokens` | 22 tokens used, 0 unknown |
| Contrast (light + dark palettes) | `npm run check:contrast` | all pairs ≥ 4.5:1 (dark on-accent/accent 8.12; light 5.78) |
| Secret / private-environment scan | `npm run check:secrets` | **0 findings** on the final tree; the scanner is proven to flag real sandbox host/IP/hostname/port and developer paths (regression test builds those samples at runtime) |
| Client bundle reproducible | `node scripts/build-client.mjs && git diff --exit-code -- client.js` | clean; generated bundle size reported by the build: 207 360 bytes of source text, committed file 218 525 bytes (the header/line-ending difference is stable across rebuilds — `git diff` is the check) |
| Clean-environment install | `npm run verify:install` (from `npm pack`, Electron Node of the DSH app) | **18 / 18 pass**; tarball `dsh-rdkstudio-1.0.0.tgz`, **36 entries**, 240.0 kB packed / 840.0 kB unpacked; includes `README.md`, `README.zh-CN.md`, `docs/USAGE.en.md`, `docs/DETAIL*.md`, `LICENSE`, `THIRD-PARTY-NOTICES.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `RELEASING.md`; excludes `node_modules` and `test/`. Profile listed `dsh-rdkstudio`, unauthenticated API/WS → 401, owner API/WS → 200 + state push, vendor xterm served to the owner only, `dsh plugin remove` uninstalls cleanly. |
| Real browser UI (isolated DSH Web 0.3.0-rc.3 + agent-browser) | `npm run verify:ui` | **22 / 22 pass**: 7 tabs with own content in dark+English; light theme via `prefers-color-scheme` emulation (accent re-derives to `#3762bc`, button 5.78:1); real **Simplified Chinese** (`lang=zh-CN`, title `RDK 工作台`, tabs `概览 / 设备 / 烧录镜像 / 远程桌面 / 终端 / 文件 / RDK 开发`, 84 CJK chars); onboarding; empty-host validation (aria-invalid, focus); password toggle; S100 XBurn guidance; reload → WS reconnect; 0 console errors; 0 CJK in English mode. 23 screenshots in `docs/validation/ui/` (dark en, light en, real zh). Report `docs/validation/ui/ui-verify-report.json` (paths scrubbed). |
| Real RDK S600 sandbox board | `scripts/validate-sandbox.mjs` | **21 / 21 steps PASS** (including VNC over SSH tunnel to a real x11vnc 1024×640 ZRLE, JPEG 23 KB; screenshot captured at `docs/validation/sandbox-vnc.jpg`) |
| Real-board case book | `scripts/run-cases.mjs` | **8 / 8 cases PASS** on the final engine: onboarding/profile, `rdk_exec` (+TROS, timeout), `rdk_ros` env/topics/nodes/hbm, persistent shell, SFTP (256 KiB byte-identical round-trip), VNC over SSH tunnel, YOLO11n BPU (`4.8 ms/frame`, ~208 FPS, `person ×4 + bus ×1`, annotated JPEG 352 664 B retrieved by SFTP), local flashing caps `tf/emmc/xburn-s100/xburn` + dry run of synthetic `.img.gz` (786 432 B). `docs/cases/cases-report.json` regenerated and sanitised. |
| Independent review | read-only `dev-review` role | First pass: **不通过 (not pass)** with 4 blockers + 4 majors + minors; all blockers and majors fixed with regression tests (§7). A second review pass on the final commit is recorded in the hand-over; remaining "疑问" resolved in code (§7). |

Sandbox display processes (`Xvfb :99`, `xclock`, `x11vnc`) started for validation were stopped after the final run and their temporary files removed; the sandbox host, hostname, container address, SSH port and the SSH/VNC passwords are not present in the repository.

### Release commit

The public repository was flattened at publish time — `e3167f2` *RDK Workbench 1.0.0 …* plus the docs-only note recording this hash — tagged `v1.0.0` (HEAD). No earlier draft containing private environment identifiers is in the history. The checks in this section were run on the tree of `e3167f2` (the only change afterwards is this documentation line; working tree clean).

### Release actions still requiring remain external conditions

- `npm publish` (needs `npm login`; the machine returns 401 for `npm whoami`) — package is `npm pack`-verified; README says so.
- GitHub Actions on `main`: run `50483220285` completed **success** for all four legs — Node 20.x, 22.x, 24.x, 25.x on `ubuntu-latest` (see §9).
- Physical TF card write, physical X3/X5/S100/S100P boards, S-series XBurn/eMMC execution, physical-monitor VNC: outside this machine's hardware.

### Honest residual limitations (v1.0.0)

- SSH host keys are not verified/pinned on first connection (ssh2 defaults), see `SECURITY.md`.
- VNC: no Tight/JPEG, VeNCrypt/TLS, SASL, multi-monitor; a live terminal and VNC canvas were exercised in the browser only at page/SSR/engine level, not interactively painted via CDP.
- The sandbox VNC picture is from Xvfb + xclock; input delivery is asserted byte-exactly in automated tests, on the real board the session stayed connected and frames kept flowing after input.
- The GitHub repository / npm registry / Actions results are the maintainer's next step; this document never claims they have happened.

## 9. Publication and post-publish CI (2026-12-19)

- Public repository: <https://github.com/QiaolongLi1201/dsh-rdkstudio> (public, default branch `main`, single release history without earlier private-identifier drafts).
- Release: <https://github.com/QiaolongLi1201/dsh-rdkstudio/releases/tag/v1.0.0> (tag `v1.0.0`, re-pointed during release to the final commit — see `git rev-parse v1.0.0^{commit}`; the install spec in README is pinned to the same commit). The code tree at the tag equals the CI-green tree `b3f567ba`; only documentation lines changed after it.
- Install from GitHub, pinned to the release commit:
  `dsh plugin --profile desktop add "git+https://github.com/QiaolongLi1201/dsh-rdkstudio.git#1ff5b626c5bbe98797df16d0f602f618e6f8b379"`
- **GitHub Actions** workflow `CI` (`.github/workflows/ci.yml`) ran on the push to `main` (run `50483220285`, event `push`, commit `35a5fe4f…`): **conclusion success** — four jobs all `success`: *Node 20.x on ubuntu-latest*, *Node 22.x on ubuntu-latest*, *Node 24.x on ubuntu-latest*, *Node 25.x on ubuntu-latest*. Each runs `npm ci`, `npm run check:syntax`, `npm run check:tokens`, `npm run check:secrets`, `npm test` (71 tests), a reproducible client build check (`git diff --exit-code -- client.js lib/assets`) and `npm pack --dry-run`. Run URL: <https://github.com/QiaolongLi1201/dsh-rdkstudio/actions/runs/50483220285>.
- CI history on `main`: run `50483220285` (push `35a5fe4f`, the release commit) — **success**, four legs; run `50483539078` (`67cd39ad`, docs) — **success**, four legs; run `50483739500` (push `b03b67e9`, final commit) — **success**, four legs (Node 20.x / 22.x / 24.x / 25.x). Intermediate run `50483480143` (`7386bc1`) was superseded/cancelled by the next docs-only push. Latest URL: <https://github.com/QiaolongLi1201/dsh-rdkstudio/actions/runs/50483739500>.
- Dependabot was enabled by the repository template and opened its first update PRs; they are maintenance suggestions, not part of v1.0.0.
- **npm registry**: not published — `npm view dsh-rdkstudio` is 404 because `npm whoami` is not logged in on this machine. The package is `npm pack`-verified (`dsh-rdkstudio-1.0.0.tgz`, 36 entries) and `npm publish --dry-run`/`npm publish --access public` is the maintainer's remaining step (RELEASING.md).
- **A real bug caught by CI on Linux + Node 20**: run `50484562012` failed on the Node 20 leg with `FlashManager: gzip image dry-run then real write to a fixture` → `flash/board-mismatch: Image name suggests rdk-x5 but board is rdk-x3`. Root cause: the round-1 S-series/mismatch guard derived the board hint from the FULL image path; on that runner the `mkdtemp` directory suffix happened to contain `x5`, so an X3 image path was read as an X5 hint. Fix: `boardHintFromName(path.basename(image))` (base name only), plus regression test `FlashManager: board hint comes from the image BASE NAME only…`. All 71 tests pass locally on Node 25 and Node 20.20. The other three legs of that run (Node 22/24/25) had passed; the failing leg is re-run on the follow-up commit (see below).
- **CI on the final code tree: run `50485053980` (push `b3f567ba`, the fix commit) — conclusion success, all four legs (Node 20.x / 22.x / 24.x / 25.x on ubuntu-latest).** URL: <https://github.com/QiaolongLi1201/dsh-rdkstudio/actions/runs/50485053980>. Earlier green runs on docs-only commits: `50483220285` (`35a5fe4f`), `50483539078` (`67cd39ad`), `50483739500` (`b03b67e9`), `50483923664` (`c0aaa935`). Run `50484562012` (`899fa1c8`, docs-only relative to `c0aaa935` where CI was green) is the only documented failure and is explained above.
- Remaining commits after `b3f567ba` are documentation-only (installation pin, release-tag note, this line); they do not change code, tests or the package manifest. **CI on the final release commit `c9e15124`: run `50485285241` — success, all four legs (Node 20.x / 22.x / 24.x / 25.x).** <https://github.com/QiaolongLi1201/dsh-rdkstudio/actions/runs/50485285241>

## 10. Desktop profile migration (post-release, on the developer machine)

After the public release the desktop profile was migrated from the 0.1.0 local link to the renamed bundle using `plugin_manager` only (no hand-editing of the profile):

- `plugin_manager install_bundle target:"/abs/path/to/dsh-rdkstudio"` (the checkout directory) → `stage:"enable"`, `bundle:"dsh-rdkstudio"`, `version:"1.0.0"`, `enabled:true`, `application:"restart-required"` with `restartReason:"package-moved"` (DSH asks for a restart because the installed package now resolves to another directory).
- `plugin_manager set_plugin target:"include:rdkstudio-workbench" enabled:true` → `changed:true`, `restart-required` (`package-moved`).
- Observed afterwards on the live Desktop 0.3.0-rc.3: profile `bundles` = `[… , "dsh-rdkstudio"]` (the old `@local/dsh-rdkstudio` is no longer a bundle); `cordis_inspect Tool.listTools` shows all eleven `rdk_*` tools (`rdk_connect`, `rdk_devices`, `rdk_exec`, `rdk_files`, `rdk_flash`, `rdk_guide`, `rdk_prompt_for_session`, `rdk_ros`, `rdk_shell`, `rdk_status`, `rdk_vnc`); `GET http://127.0.0.1:54150/api/rdkstudio/state` without a session returns `401`; the `rdkstudio-workbench` row override was cleared (default-enabled from the new bundle patch).
- Residual: the old dependency entry `@local/dsh-rdkstudio` is still listed in the desktop profile's `dependencies`; `plugin_manager remove_bundle target:"@local/dsh-rdkstudio"` returns `bundle-in-use` (it is still present as a dependency, though not in `bundles`). It is inert; the clean-up command for the profile owner is `dsh plugin --profile desktop remove @local/dsh-rdkstudio` from a terminal with the DSH CLI (or leave it — it is no longer loaded).
