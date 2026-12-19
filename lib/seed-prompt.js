/** Builds a prompt the user can send to DeepSeek in a DSH session (from the Workbench UI or rdk_prompt_for_session). */
export function buildSeedPrompt(action = 'status', device = null, board = null) {
  const d = device ? `设备「${device.name}」(${device.id})` : '选中的 RDK 设备'
  const intro = '你是我的 RDK 开发助手，可以调用 rdk_* 工具（rdk_guide / rdk_status / rdk_connect / rdk_exec / rdk_ros / rdk_vnc / rdk_shell / rdk_flash / rdk_files）。'
  if (action === 'status') return `${intro} 请对${d}做一次完整健康检查：先用 rdk_guide 查板型知识，再 rdk_connect、rdk_status，必要时用 rdk_ros env。用简洁中文总结板型、系统、资源、TROS 环境、VNC 可用性，并给出下一步建议。只读操作。`
  if (action === 'setup') return `${intro} 请帮我为${d}检查 TogetheROS / ROS 2 环境并跑通一个最小示例：先 rdk_status 与 rdk_ros env 确认可用的 setup.bash，再说明可用的示例命令（例如 ros2 topic list、启动一个板端自带 demo）。先只读检查；安装软件或启动长驻进程前先告诉我命令和影响。`
  if (action === 'deploy') return `${intro} 请帮我为${d}规划并验证一次端侧模型部署：先 rdk_status 识别板型、BPU 类型和工具链，再用 rdk_ros hbm 查看已有 hbm 工具与示例模型；如有 .hbm 模型，说明如何用 hrt_model_exec 做推理验证并解释输出。先给出步骤与风险，再执行只读检查。`
  if (action === 'wifi') return `${intro} 请检查${d}的网络状态（rdk_exec 里只读命令：nmcli device status、ip addr），然后给出配置 Wi-Fi 的安全步骤。涉及密码时不要让我在对话里发送。`
  if (action === 'flash') return `${intro} 请帮我为${board || 'RDK X5'}准备烧录：先用 rdk_guide 查看烧录要点，再调用 rdk_flash 的 caps / targets / images 查看本机可用烧录模式、可移动磁盘和已下载镜像，并给出下一步操作建议。真实写入前先让我确认镜像与目标盘。`
  if (action === 'ros') return `${intro} 请用 rdk_ros 对${d}的 TROS/ROS 2 进行只读诊断：env、nodes、topics，解释看到的结果并给出下一步建议。`
  return `${intro} 请用 rdk_status 检查${d}的健康状态。`
}