# 案例集 · Cases on a real RDK S600 sandbox board

All cases below were executed on **2026-12-19** by `scripts/run-cases.mjs`, which drives the **same `RdkService` engine** (`lib/service.js`) that the installed plugin's Workbench UI (`/api/rdkstudio/*`, WebSocket) and the DeepSeek tools (`rdk_*`) call. Raw evidence: [`cases-report.json`](cases-report.json) and [`assets/`](assets). The sandbox SSH credential is **not** stored anywhere in this folder; it was passed only through an environment variable at run time.

Environment: a sandbox board reachable over SSH password auth (host and port redacted; identifiers shown as `<…>`-style placeholders where private) → host `<board-host>`, **RDK S600 MCB V0p2**, Ubuntu 24.04.5 LTS, kernel `6.1.158-rt58-DR-5.1.0`, Cortex-A78AE ×18, 24131 MB RAM, 45 GB root (45 % used), TROS/ROS 2 **Jazzy** (`/opt/tros/jazzy`, `/opt/ros/jazzy`), `hrt_model_exec` at `/usr/hobot/bin`, 21 `.hbm` models in `/opt/hobot/model/s600/basic`, x11vnc 0.9.16 installed. It is a containerised board sandbox: the BPU/TROS stacks are real; for the VNC case a virtual X display (`Xvfb :99` + `xclock`, set up on the sandbox for this validation) was used because the sandbox has no physical display. `xdotool`, `Xvfb`, `x11-apps` were installed on the sandbox for this test; `x11vnc` was already present.

## Case 01 — 零配置接入：一句「连上它并体检」得到完整板型档案

**你可以这样说（DeepSeek）**：*"帮我把一台 RDK 沙箱板（主机名占位为 rdk-sandbox.example.invalid，SSH 端口按实际填写）添加为设备（用户名 root，密码我在面板里填），连接并做一次完整体检。"* 或者在 **RDK 工作台 → 概览** 填 IP/端口/用户/密码 → 点「连接并体检」。

**工具调用链**：`rdk_devices add` → `rdk_devices select` → `rdk_connect connect` → `rdk_status`（等价 UI 按钮：连接并体检 / 重新体检）。

**真实结果**（858 ms，脚本 `case 01`）：

| 项 | 值 |
|---|---|
| 板型 | **RDK S600**（`family: rdk-s`，来自设备树 model/compatible） |
| DTB model | `D-Robotics RDK S600 MCB V0p2` |
| 系统 / 内核 | Ubuntu 24.04.5 LTS · `6.1.158-rt58-DR-5.1.0-2606102106…` · aarch64 |
| CPU / 内存 | Cortex-A78AE ×18 · 24131 MB |
| 根分区 | 45G / 已用 19G / 可用 24G（45 %） |
| TROS / ROS 2 | `/opt/tros/jazzy/setup.bash`、`/opt/ros/jazzy/setup.bash`；`ros2` 可用（经由 tros setup） |
| VNC | `x11vnc` |
| BPU 工具 | `hrt_model_exec` + `/usr/hobot/bin` 工具集 |
| 地址 | `10.0.0.23/24`（eth0，沙箱容器网段） |
| RDK release | 5.1.0 |

**看点**：插件之前只按 humble/foxy 探测，真实板是 Jazzy；经修复后 `rosSetups` 与 `ros2Binary` 均正确识别。证据：[`assets/case01-profile.json`](assets/case01-profile.json)。

## Case 02 — rdk_exec：远程执行、自动 TROS 环境、超时保护

**你可以这样说**：*"在板子上看一下系统版本、核数、内存，然后在 source 好 TROS 的环境里列一下 ROS 2 包和话题。"*

**工具调用**：`rdk_exec {command, sourceTros:true}`（带 `timeoutMs`）。

**真实结果**（2973 ms）：
```
user=root host=<board-host>
PRETTY_NAME="Ubuntu 24.04.5 LTS"   VERSION_CODENAME=noble   内核截断 6.1.158-rt58-DR-5.1.0-2606102106   18 核   24131 MB
ROS_DISTRO=jazzy   /opt/ros/jazzy/bin/ros2
hobot/tros 包 16 个：dnn_node hobot_codec hobot_shm hobot_usb_cam mipi_cam …
ros2 topic list → /parameter_events /rosout /t_probe
# sleep 5; echo never   (timeoutMs=1500)
→ Command timed out after 1500ms
```
**看点**：非交互 `exec` 不会继承登录环境，`sourceTros:true` 自动 source 了板上的 `/opt/tros/jazzy/setup.bash`，`ROS_DISTRO=jazzy`、`ros2` 命令与 16 个 TROS 包立即可见；超时被干净地中断并报错，而不是挂死。证据：[`assets/case02-exec.txt`](assets/case02-exec.txt)。

## Case 03 — rdk_ros：TROS / ROS 2 与 BPU 现场诊断（只读）

**你可以这样说**：*"帮我诊断这块板的 TROS 环境和模型工具链：有哪些 setup、ros2 可用吗、有哪些 topics/nodes、hbm 工具和示例模型在哪？"*

**工具调用**：`rdk_ros env / topics / nodes / hbm`（UI：RDK 开发页的同名按钮）。

**真实结果**（约 2–3 s 四个动作）：
- `env`：`/opt/ros/jazzy`、`/opt/tros/jazzy`；setup 脚本两份；`ros2` → `/opt/ros/jazzy/bin/ros2`；hobot/tros 相关包 **15 个**；代表包 `dnn_node hobot_codec hobot_shm hobot_usb_cam mipi_cam`；版本 `5.1.0`。
- `topics`：`/parameter_events`、`/rosout`、`/t_probe`（exit 0）。
- `nodes`：当前没有运行中的 ROS 2 节点（如实报告空，不编造）。
- `hbm`：`/usr/hobot/bin/hrt_model_exec`；`/opt/hobot/model/s600/basic` 下 **21 个 `.hbm`**：`yolo11n_detect_nashp_640x640_nv12.hbm`、`yolo11n_pose_…`、`yolo11n_seg_…`、`resnet18_224x224_nv12.hbm`、`mobilenetv2_…`、`ssd_mobilenetv1_…`、`deeplabv3plus_…`、`fastscnn_…` 等。

证据：[`assets/case03-ros.txt`](assets/case03-ros.txt)。

## Case 04 — rdk_shell：持久交互式终端（多步状态保持）

**你可以这样说**：*"开一个板端交互终端，进入 /root/studio_demo，看看检测脚本大小、看 x11vnc 进程参数，再用 python3 报一下 CPU 数和 rclpy 是否可导入。"*

**工具调用**：`rdk_shell open → input → read → input → read … → close`（UI：终端页 xterm；二者共用同一 PTY 通道）。

**真实结果**（2877 ms）：同一会话里 `cd /root/studio_demo` 后 `pwd` 保持 `/root/studio_demo`，`ls -la detection_demo.py` 显示 `3218 detection_demo.py`；`ps … x11vnc` 返回 `x11vnc -display :99 -forever -shared -rfbport 5900`；Python 输出 `cpus 18`，随后 `import rclpy` 的报错也如实回显（系统 python3 不在 ROS 环境里，需要 `source /opt/ros/jazzy/setup.bash`）。证据（去 ANSI 的完整抄本）：[`assets/case04-shell.txt`](assets/case04-shell.txt)。

## Case 05 — rdk_files：SFTP 浏览、读脚本、写回读、上传下载往返校验

**你可以这样说**：*"看看 /root/studio_demo 里有什么，把 detection_demo.py 读出来给我；再传一个 256KB 的二进制文件到 /tmp，取回来校验一致性。"*

**工具调用**：`rdk_files list / read / write / upload / download`。

**真实结果**（2682 ms）：
- `list /root/studio_demo` → `result.jpg`（118790 B）、`detection_demo.py`（3218 B）——真实板首次跑出 `it.isDirectory is not a function`，修复为按 POSIX mode 位判定目录后正常。
- `read` 读到脚本内容（2960 字符；Python 源码，含 `YOLO11n`、`MODEL = /opt/hobot/model/s600/basic/yolo11n_detect_nashp_640x640_nv12.hbm`）。
- `write → read` 内容一致；`upload 262144 B → download → 与源文件逐字节相等`；测试文件已清理。

证据：[`assets/case05-files.json`](assets/case05-files.json)。

## Case 06 — rdk_vnc：经 SSH 隧道的真实 VNC 远程桌面（x11vnc，密码认证，ZRLE 解码 + 截图）

**你可以这样说**：*"打开这块板的远程桌面（VNC 口令在面板里填），截一张图告诉我屏幕上是什么，然后把鼠标移到 (300,200) 点一下。"*

**工具调用**：`rdk_vnc prepare → start → screenshot`（UI 经 WebSocket 收 JPEG 帧并画到 canvas）`→ mouse / key → stop`。

**真实结果**（final run 2170 ms 完成握手+首帧；截图 1024×640，JPEG 23 807 B）：板端 `x11vnc 0.9.16` 监听 5900，客户端经 `ssh -p <port>` 的 `direct-tcpip` 隧道连到板 `127.0.0.1:5900`，用 VNC 口令完成 RFB 3.8 / VNCAUTH 握手，协商并解码 **ZRLE** 全帧（`zlib` 持久流），JPEG 编码后交给调用方；截图见 [`assets/case06-vnc-desktop.jpg`](assets/case06-vnc-desktop.jpg) 与输入后的 [`assets/case06-vnc-after-input.jpg`](assets/case06-vnc-after-input.jpg)。画面中可见一个数字时钟窗口。

**验证过程中发现并修好两个真实缺陷**（这是用真板验证的价值）：
1. **ZRLE 解压失败**：一开始每个矩形都新建 `inflateSync`，而 RFB 的 ZRLE 是**整个连接共用一条 zlib 流**——首个矩形带头，之后是 `Z_SYNC_FLUSH` 后的裸延续段，鼠标一动产生的增量帧立刻暴露了 `incorrect header check`。改为每连接一个持久 `createInflate()`，逐矩形 `write → flush` 回调解码。
2. **异步 ZRLE 与矩形计数竞态**：改成异步解码后 `rectsLeft--` 在读矩形时被立刻执行，导致 `rectsLeft<=0` 的收尾分支在解码回调之前就跑了、`update` 不触发（日志里统计到 24 个 FramebufferUpdate 到达却没有任何一帧被发出）。改为 ZRLE 矩形的 `rectsLeft--` 放到解码回调里，并在 `rectsBusy` 期间暂停状态机。修复后首帧 128–250 ms 内到达。另：`rdk_vnc screenshot` 在 `x11vnc` 首帧延迟时主动重发非增量请求，避免「没有画面更新」的误报。

**如实说明**：板端是无物理显示器的容器沙箱，桌面画面来自我们为验证启动的 `Xvfb :99`（1024×640×24）+ `xclock`；x11vnc 是沙箱预装的。画面时钟里中文显示为方块是 xclock 缺少中文字体所致，与 VNC 链路无关。**指针/按键真实送达**由本地 mock RFB 的字节级断言与本用例中输入后会话保持 `connected`、服务端 `client_count`/`FramebufferUpdateReceived=3` 证明；视觉上未观察到时钟位置变化（Xvfb 下 `xclock` 不响应点击，属应用行为）。

## Case 07 — 端侧 BPU 推理：DeepSeek 远程跑 YOLO11n 并取回结果图

**你可以这样说**：*"在板端用 YOLO11n 检测 /app/res/assets/bus.jpg，跑 10 次测 BPU 单帧耗时，把带框的结果图给我。"*

**工具调用链**：`rdk_files read /root/studio_demo/detection_demo.py`（读板端出厂演示脚本）→ `rdk_exec "cd /root/studio_demo && python3 detection_demo.py --source /app/res/assets/bus.jpg --out /tmp/rdk_case_detect.jpg --runs 10"` → `rdk_files download /tmp/rdk_case_detect.jpg`。

**真实结果**（8893 ms）：
```
[input] /app/res/assets/bus.jpg  810x1080  bpu_cores=[0]
[bpu ] 4.8 ms/frame  (208 FPS)  runs=10
[det ] 5 objects: person x4  bus x1
[out ] /tmp/rdk_case_detect.jpg
```
模型：`yolo11n_detect_nashp_640x640_nv12.hbm`（Nash-p BPU）；结果图 352 664 B，见下方。该脚本是沙箱镜像自带的出厂演示（`/root/studio_demo/detection_demo.py`，复用官方 pydev_demo 封装），本插件没有修改它，只负责发现、执行、取回。

![YOLO11n on RDK S600 sandbox: bus and 4 persons detected](assets/case07-yolo11n-bus.jpg)

证据：[`assets/case07-bpu.json`](assets/case07-bpu.json)、[`assets/case07-yolo11n-bus.jpg`](assets/case07-yolo11n-bus.jpg)。

## Case 08 — 镜像烧录：本机侧能力盘点 + `.img.gz` 试运行流水线（不是 S600 烧录）

**你可以这样说**：*"帮我看看这台电脑上有哪些烧录方式和可移动磁盘，然后对一个 RDK X5 的 .img.gz 做一次只读的试运行，看看会不会真的写盘。"*

**工具调用**：`rdk_flash caps → images → targets → start {image, board:'rdk-x5', dryRun:true}`（真实 `/dev/rX` 写入只允许在明确得到确认后由 UI 的二次确认弹窗或用户明确指示的 `rdk_flash start` 发起）。

**真实结果**（150 ms）：
- caps：`tf`（RDK X3/X5，`.img/.img.xz/.img.gz`）本机可用；`emmc`、`xburs`（S100/S100P XBurn）、`xburn`（S600 手动 XBurn）、`emmc-guide` 均为 guide-only；`xz` 可用。
- targets：本机当前可移动磁盘 0 张（未插读卡器）。
- 用工件 `rdk-x5-case-book-synthetic.img.gz`（768 KiB 合成内容，**非真正 RDK 镜像**）`dryRun:true`：完整读取→解压→按 768 KiB 统计→`state: done, bytesDone: 786432, dryRun: true`，不触碰任何磁盘。
- 板端角度：沙箱是 **RDK S600**，按官方手册走独立 XBurn 手动流程，本插件对 S 系列**不会**走 TF dd 写入并给出指引；真实烧录需在连接读卡器/进入 XBurn 模式并确认镜像后另行执行，**本次未做真实写卡或 XBurn 烧录**。

证据：`cases-report.json` 内 `case 08`。

## 结论与边界

- 8/8 个案例在真实 RDK S600 沙箱板上通过（均由插件引擎执行；`cases-report.json` 记录时间与原始数据，全部 `ok:true`）。
- 真实板验证同时修掉了 6 个 mock 阶段没暴露的问题：Jazzy 识别、SFTP 目录判定、`hrt_model_exec` 路径（`/usr/hobot/bin`）、ZRLE 全连接 zlib 流、异步 ZRLE 完成竞态、x11vnc 首帧延迟（以及 `rdk_ros env` 在 source TROS 后统计包数）。修复后 `test/*.test.mjs` 的 28 个用例仍全过，模拟 RFB 服务器也改成「整连接持久 zlib 流 + 串行发包」以覆盖该行为。
- 未在本次真板验证中覆盖：物理 TF 卡写入与回读、S100/S100P/S600 的 XBurn 烧录、真实桌面显示器的 VNC 画面与鼠标视觉反馈、S 系列以外的 X3/X5 实板。请把这四项视为「有实现/有引导、待硬件场景确认」。