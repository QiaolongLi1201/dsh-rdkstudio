/**
 * Board knowledge base for RDK X (X3 / X5) and S (S100 / S100P / S600) series.
 * Every command is a *probe*: read-only, tolerant of missing tools, and returns
 * raw facts that are parsed into a board profile (board family, chip, OS,
 * kernel, ROS/TROS, BPU, memory, storage, network).
 *
 * Sources: official RDK Studio user manual (device auto-detect, remote terminal,
 * remote desktop) and RDK user manuals. See docs/USAGE.md for usage notes.
 */

export const BOARD_FAMILIES = ['rdk-x', 'rdk-s', 'unknown']

export const BOARD_MODELS = [
  { id: 'rdk-x3', label: 'RDK X3', family: 'rdk-x', chip: 'sun8iw11p1', bpu: 'Bernoulli 2.0 (BPU32)' },
  { id: 'rdk-x5', label: 'RDK X5', family: 'rdk-x', chip: 'sun55iw3', bpu: 'Bayes-e (BPU32)' },
  { id: 'rdk-s100', label: 'RDK S100', family: 'rdk-s', chip: 's100', bpu: 'Nash-e' },
  { id: 'rdk-s100p', label: 'RDK S100P', family: 'rdk-s', chip: 's100p', bpu: 'Nash-e' },
  { id: 'rdk-s600', label: 'RDK S600', family: 'rdk-s', chip: 's600', bpu: 'Nash-p' },
]

/** One read-only probe bundle executed as a POSIX shell script on the board. */
export const PROBE_SCRIPT = `
echo "@@uname"; uname -a 2>/dev/null
echo "@@os"; (. /etc/os-release 2>/dev/null; echo "$PRETTY_NAME|$VERSION_ID|$VERSION_CODENAME") 2>/dev/null
echo "@@model"; for f in /sys/firmware/devicetree/base/model /proc/device-tree/model /sys/devices/soc0/machine /sys/class/sunxi_info/sys_info; do [ -r "$f" ] && { tr '\\0' ' ' < "$f" 2>/dev/null; echo; }; done
echo "@@compat"; for f in /sys/firmware/devicetree/base/compatible /proc/device-tree/compatible; do [ -r "$f" ] && tr '\\0' '|' < "$f" 2>/dev/null && echo; done
echo "@@cpu"; grep -m1 -E 'model name|Hardware|Processor' /proc/cpuinfo 2>/dev/null | sed 's/.*: //'
echo "@@nproc"; nproc 2>/dev/null
echo "@@mem"; awk '/MemTotal/{printf "%.0f MB", $2/1024}' /proc/meminfo 2>/dev/null; echo
echo "@@disk"; df -h / 2>/dev/null | awk 'NR==2{print $2"|"$3"|"$4"|"$5"|"$6}'; df -h /userdata 2>/dev/null | awk 'NR==2{print "userdata:"$2"|"$4"|"$5}'
echo "@@kernelver"; uname -r 2>/dev/null; echo "@@arch"; uname -m 2>/dev/null
echo "@@bpurnl"; for p in /sys/class/remoteproc/remoteproc0/name /sys/class/remoteproc/remoteproc1/name; do [ -r "$p" ] && cat "$p" && echo; done
echo "@@rdk_ver"; (cat /etc/rdk-version /etc/rdk_version /etc/version /etc/hobot-release /etc/board-release 2>/dev/null | head -8)
echo "@@tros"; ls /opt/tros/setup.bash /opt/tros/*/setup.bash /opt/ros/*/setup.bash /opt/ros/setup.bash 2>/dev/null; echo "@@rosbin"; for f in /opt/tros/jazzy/setup.bash /opt/tros/humble/setup.bash /opt/ros/jazzy/setup.bash /opt/ros/humble/setup.bash /opt/ros/foxy/setup.bash /opt/ros/rolling/setup.bash /opt/ros/noetic/setup.bash; do if [ -f "$f" ]; then b=$(bash -c 'source "$1" >/dev/null 2>&1; command -v ros2' _ "$f" 2>/dev/null); [ -n "$b" ] && { echo "$f => $b"; break; }; fi; done; true
echo "@@ros_env"; env 2>/dev/null | grep -E '^(ROS_DISTRO|ROS_VERSION|RMW_IMPLEMENTATION|TROS_|AMENT_PREFIX_PATH)=' | head -8
echo "@@hostname"; hostname 2>/dev/null
echo "@@ip"; (ip -4 -o addr show scope global 2>/dev/null || ifconfig 2>/dev/null | grep 'inet ') | head -8
echo "@@wlan"; (nmcli -t -f DEVICE,STATE,CONNECTION device 2>/dev/null | head -6 || iw dev 2>/dev/null | grep Interface | head -4)
echo "@@gpu"; (cat /usr/share/arm-desktop-glx/xorg.conf.d/*.conf >/dev/null 2>&1; dpkg -l 2>/dev/null | grep -E -m3 'togetheros|hobot|rdk|ros-') || true
echo "@@vnc"; (command -v x11vnc >/dev/null 2>&1 && echo "x11vnc"); (command -v vncserver >/dev/null 2>&1 && echo "vncserver"); (command -v Xtigervnc >/dev/null 2>&1 && echo "Xtigervnc"); (command -v tigervncserver >/dev/null 2>&1 && echo "tigervncserver"); (ps -eo comm,args 2>/dev/null | grep -i -E 'vnc|Xorg|Xwayland|xfce4-session|gnome-session' | grep -v grep | head -8)
echo "@@x11"; (echo "DISPLAY=$DISPLAY"; ls /tmp/.X11-unix 2>/dev/null | head -4; loginctl 2>/dev/null | head -4; who 2>/dev/null | head -4)
echo "@@suite"; for c in python3 pip3 hobot-config gcc g++ make cmake code; do command -v $c >/dev/null 2>&1 && printf '%s ' "$c"; done; echo
echo "@@hbm"; (command -v hrt_model_exec >/dev/null 2>&1 && echo "hrt_model_exec"); (ls /usr/hobot/bin /usr/bin/hrt* /opt/hobot/bin 2>/dev/null | head -8 || true)
echo "@@uptime"; uptime 2>/dev/null
echo "@@end"
`

export function parseProbe(text) {
  const sections = {}
  let cur = null
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = /^@@([a-zA-Z0-9_]+)\s*$/.exec(raw.trim())
    if (m) { cur = m[1]; sections[cur] = []; continue }
    if (cur) {
      if (raw.trim() === '') continue
      sections[cur].push(raw.trim())
    }
  }
  const line = (k, i = 0) => (sections[k] && sections[k][i]) || ''
  return sections
}

/** Infer the board profile from probe output. Never throws. */
export function buildProfile(sections) {
  const uname = [...(sections.uname || []), ...(sections.kernelver || [])].join(' ').toLowerCase()
  const model = [...(sections.model || []), ...(sections.compat || [])].join(' ').toLowerCase()
  const osParts = (sections.os ? sections.os.join(' ') : '').split('|')
  const txt = `${model} ${uname}`
  let boardId = 'unknown'
  if (/s600/.test(txt) && !/x5|sun55/.test(txt)) boardId = 'rdk-s600'
  else if (/s100p/.test(txt)) boardId = 'rdk-s100p'
  else if (/s100\b|s100[a-z0-9]/.test(txt)) boardId = 'rdk-s100'
  else if (/x5|sun55iw3/.test(txt)) boardId = 'rdk-x5'
  else if (/x3|sun8iw11/.test(txt)) boardId = 'rdk-x3'
  else if (/d-robotics|rdk|horizon|hobot/.test(model)) boardId = boardId === 'unknown' ? (/s100/.test(txt) ? 'rdk-s100' : /s600/.test(txt) ? 'rdk-s600' : 'rdk-x5') : boardId
  const info = BOARD_MODELS.find(b => b.id === boardId) || null
  const arch = (sections.arch && sections.arch[0]) || ''
  const memory = (sections.mem && sections.mem[0]) || ''
  const diskRaw = (sections.disk || []).join(' ')
  const rosSetup = sections.tros || []
  return {
    boardId,
    family: info ? info.family : 'unknown',
    label: info ? info.label : 'Generic Linux',
    chipGuess: info ? info.chip : 'unknown',
    arch,
    uname: (sections.uname || []).join(' '),
    osPretty: osParts[0] || '',
    osVersion: osParts[1] || '',
    modelRaw: (sections.model || []).join(' '),
    hostname: (sections.hostname && sections.hostname[0]) || '',
    cpu: (sections.cpu && sections.cpu[0]) || '',
    cores: (sections.nproc && sections.nproc[0]) || '',
    memory,
    disk: (sections.disk && sections.disk[0]) ? { total: sections.disk[0].split('|')[0], used: sections.disk[0].split('|')[1], avail: sections.disk[0].split('|')[2], pct: sections.disk[0].split('|')[3] } : null,
    diskRaw,
    addresses: sections.ip || [],
    wifi: sections.wlan || [],
    x11Display: (sections.x11 || []).find(l => l.includes('DISPLAY=')) || '',
    x11Sockets: (sections.x11 || []).filter(l => /^X\d+$/.test(l)),
    desktopProcesses: (sections.vnc || []).filter(l => /vnc|Xorg|Xwayland|xfce|gnome-session/i.test(l) && !/command -v/.test(l)),
    vncBinaries: (sections.vnc || []).filter(l => /^(x11vnc|vncserver|Xtigervnc|tigervncserver)$/.test(l)),
    rosSetups: rosSetup.slice().sort((a, b) => (/\/opt\/tros\//.test(b) ? 1 : 0) - (/\/opt\/tros\//.test(a) ? 1 : 0)),
    ros2Binary: (sections.rosbin && sections.rosbin[0]) || '',
    rosEnv: (sections.ros_env || []).map(l => l.split('=')),
    tools: (sections.suite && sections.suite[0] ? sections.suite[0].split(/\s+/).filter(Boolean) : []),
    hbmTools: (sections.hbm || []).filter(l => /^[A-Za-z0-9._-]+$/.test(l)).slice(0, 6),
    rdkRelease: sections.rdk_ver || [],
    uptime: (sections.uptime && sections.uptime[0]) || '',
    detectedAt: new Date().toISOString(),
  }
}

/** Knowledge snippets the agent can cite when helping the user. */
export const KNOWLEDGE = {
  'rdk-x': {
    flash:
      'RDK X3 / X5 (macOS/Windows): install the system image on a TF card. In Workbench → 烧录: choose board, pick the official RDKOS image (.img/.img.xz/.img.gz) or a local image, choose the TF card (never the system disk), confirm and write. Flashing erases the card. Prefer stable speed mode.',
    connect:
      'After first boot, connect the board to the same LAN or use the USB Type-C network interface (X5 supports Type-C direct). Adding via SSH: host/IP, default user root, default password root for RDK official images. Verify from terminal: ssh root@<ip> "uname -a".',
    vnc:
      'RDK X5/X3 desktop images run X11. Open 远程桌面 after SSH is online; the workbench can check whether the board already has x11vnc or another VNC server (prepare), and authenticates with a VNC password distinct from SSH. If a component is missing, install it on the board with the board package manager (official apt repositories) before connecting. For black screen check DISPLAY, desktop session and whether Xorg listens on :0; lower resolution/quality if slow.',
    dev:
      'RDK X5/X3 use TogetheROS.Bot (TROS) or ROS 2. Source setup.bash (e.g. /opt/tros/humble/setup.bash, /opt/ros/humble/setup.bash) in each new shell. BPU model formats: .hbm. Common examples: hobot_usb_cam, mipi_cam, hobot_codec, hobot_dnn / dnn_node, hobot_image_publisher, websocket, ros2 topic list/echo.',
  },
  'rdk-s': {
    flash:
      'RDK S100/S100P: dedicated XBurn flow via Type-C. Prepare matching firmware (official or local archive/folder); device in flashing mode; in-app flashing may ask for administrator authorization on macOS. RDK S600: use standalone XBurn tool with matching firmware and guide — not TF card flow and not the in-app S100 path.',
    connect:
      'RDK S100 supports Type-C direct to a Mac/PC (USB network + SSH), or regular LAN SSH. Default user root (official images). S600 also runs Linux; connect via SSH after boot.',
    vnc:
      'S series boards with desktop environments expose X11/Wayland; open 远程桌面 and let the workbench check the board environment. Missing components (for example x11vnc) can be installed via the on-board package manager; a VNC password is required.',
    dev:
      'RDK S100/S100P use OE / DNN toolchain, BPU Nash-e; model artifacts compiled with the matching toolchain. RDK S600 uses Nash-p and its own OE. TogetheROS.Bot is supported by S100. Check /etc/version, hobot-config and hrt_model_exec on the board.',
  },
  'unknown': {
    flash: 'Unknown board. Identify the board first via SSH probe or choose the explicit model. Do not flash a mismatched firmware.',
    connect: 'Generic Linux host: SSH with host/IP, user and password/key. RDK-specific features require a D-Robotics board.',
    vnc: 'Generic X11 host: needs a running X server and x11vnc or a VNC server.',
    dev: 'Generic Linux host; RDK toolchains may not be present.',
  },
}
