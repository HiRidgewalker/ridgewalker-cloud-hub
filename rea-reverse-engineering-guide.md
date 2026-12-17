# 用 REA 分析一次点击背后的应用逻辑

> 学习笔记 · 2026-12-17
>
> 以 Android 拍照切题为例，说明如何结合 APK、运行日志和网络记录推断客户端行为。文末给出桌面软件和网页的对应方法。仅用于自有应用、公开练习项目或已获授权的测试环境。

点击「识别」后，屏幕上出现了题目边框。要弄清它怎么工作，可以把问题拆成三件事。

1. 手机发出的是原图、处理过的图片，还是之前上传过的图片 ID？
2. 哪一条响应或推送带回了题目坐标？客户端是否还会调整这些坐标？
3. 图片从原始尺寸缩放到屏幕预览尺寸时，边框怎样跟着变化？

**先跟踪一次操作里数据如何变化。** 单看 APK 可以找到可能执行的代码，实际走了哪个分支，还要结合这次操作留下的记录。

## 1. 按问题选择工具

| 想弄清的问题 | 优先使用 | 能得到的证据 | 仍然无法确认的事 |
| --- | --- | --- | --- |
| 点击按钮可能执行什么？ | REA + JADX | 类、方法、静态引用、判断条件 | 某个分支这次是否真的执行 |
| 点击后手机发生了什么？ | ADB + Logcat、窗口状态、截图 | 时间、进程、应用输出的日志、页面变化 | 未记录的内部调用 |
| 哪些数据经过网络？ | Reqable 或脱敏 HAR | 能解读的请求、响应、WebSocket 帧 | 服务器内部代码、模型权重 |
| 某个方法究竟有没有运行？ | 自有调试版本的断点或方法追踪 | 命中的方法、调用栈和运行时变量 | 未覆盖输入下的行为 |

只看 APK 可以不接手机。只看接口可以不装 JADX。需要还原完整交互时，**先读代码提出假设，再同时采集日志和网络记录**，让两份记录对应同一次点击。

### REA、Skill 和 MCP 分别负责什么

| 组件 | 在分析中承担的工作 |
| --- | --- |
| Codex 等 Agent | 根据问题选择工具、阅读结果、提出下一步验证方法 |
| [REA Skill](https://github.com/morluto/rea/blob/main/.agents/skills/reverse-engineer-anything/SKILL.md) | 一个主 Skill 搭配 Android、JavaScript、运行时观察等专题说明，指导 Agent 选择分析路径 |
| [REA](https://github.com/morluto/rea) MCP Server / CLI | 通过 MCP 向 Agent 提供工具，也允许人在终端调用。整理工具结果，记录来源、覆盖范围和限制 |
| JADX、ADB、Apktool | 分别处理 DEX 反编译、设备通信、资源与清单解析 |
| [Reqable MCP](https://reqable.com/zh-CN/docs/mcp/) | 让 Agent 直接查询 Reqable 当前的抓包记录，独立于 REA MCP |

单装 Skill 只能得到操作说明。REA 的 APK 分析还要能找到完整 JDK 和 [jadx-headless-mcp](https://github.com/1013503897/jadx-headless-mcp)。其中 `-all.jar` 已打包 `jadx-core` 反编译引擎及输入插件。通过 REA 使用时，无须另装 JADX GUI、JADX CLI，也无须给 Codex 再注册一次 JADX MCP。反编译得到的是近似 Java 代码，原来的 Kotlin 写法、注释和混淆前的变量名可能已经丢失。

## 2. 接通 Android 的两条观察通道

```mermaid
flowchart TD
    Agent["Codex"] --> REA["REA MCP"]
    Agent --> RM["Reqable MCP"]
    REA --> J["JADX 读取本地 APK"]
    REA --> A["ADB 客户端"]
    A -->|"USB 或无线调试"| Phone["Android 测试设备"]
    Phone -->|"选定应用的流量"| Mobile["手机端 Reqable VPN"]
    Mobile -->|"局域网协同"| Desktop["桌面端 Reqable"]
    RM -->|"查询已捕获的记录"| Desktop
```

ADB 负责读取设备状态和日志。Reqable 负责转发、记录目标应用的网络流量。拔掉 USB 线会中断 USB 调试，手机和电脑仍能通过局域网协同抓包。

### macOS 与 Windows + WSL2 怎么选

| 场景 | macOS | Windows + WSL2 |
| --- | --- | --- |
| 静态读 APK | Codex、REA、JDK 和 JAR 使用 Mac 本机路径 | 四者放在同一个 WSL 发行版中，APK 也可复制到 Linux 工作目录 |
| USB 调试 | Mac 本机的 `adb` 连接手机 | 已有 Windows ADB 时，先在 PowerShell 验证，再从 WSL 试用 `adb.exe` |
| 网络调试 | Mac 桌面端与手机协同 | Windows 桌面端与手机协同，核对 WSL 中的 Codex 能否启动对应 MCP 程序 |

macOS 省去了跨系统路径转换和进程调用。手机仍需授权 USB 调试，Reqable 仍需配对。使用 WSL2 时，`mirrored` 网络模式可简化本机端口访问，Windows 与 Linux 的文件路径依旧不同。

### 先跑通静态分析

假设已安装 Codex CLI、Node.js 和 npm。在 [REA 安装页](https://rea.tools/get-started/) 核对当前支持的 Node.js 版本。以下命令按系统二选一。

**macOS** 使用 Homebrew 安装 JDK 和 Android 平台工具。只分析本地 APK 时可以跳过第二行。

```bash
brew install openjdk@21
brew install --cask android-platform-tools
export JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
```

**Ubuntu 24.04 / WSL2** 在 Linux 内安装 JDK 和基础工具。

```bash
sudo apt update
sudo apt install -y openjdk-21-jdk curl procps
```

两种环境接下来的步骤相同。

1. 在 APK 所在目录之外的可信工作目录执行 `npx rea-agents setup --client codex`，检查并应用配置。默认会注册 REA MCP 并安装配套 Skill。
2. 按 [REA Android 指南的 Supply tools 一节](https://github.com/morluto/rea/blob/main/docs/guides/android/android-analysis.md#supply-tools) 下载匹配的 JAR 并核对 SHA-256。下面以该指南指定的 `0.8.0` 为例，更新版本时同步修改路径。
3. 在准备启动 Codex 的同一个终端运行以下检查。

```bash
export REA_JADX_MCP_JAR="$HOME/.local/share/rea/android/jadx-headless-mcp-0.8.0-all.jar"
java -version
javac -version
npx rea-agents doctor --client codex --json
npx rea-agents doctor --provider jadx --json
```

第一项 `doctor` 检查客户端注册，第二项检查反编译引擎。通过后重启 Codex，再用一份已知可用的测试 APK 验证。若终端检查通过而 Agent 找不到 JAR，在 [Codex 的 REA MCP 配置](https://developers.openai.com/codex/mcp/)中通过 `env_vars` 传入 `REA_JADX_MCP_JAR` 和已设置的 `JAVA_HOME`。长期使用时把对应的 `export` 放入 `~/.zshrc` 或 `~/.bashrc`。

### 再接通真机

在 Android 的「开发者选项」中打开 USB 调试，用数据线连接并在手机上核对电脑授权。运行 `adb devices -l`，设备状态应为 `device`。如果出现 `unauthorized`，解锁手机并检查授权弹窗。Android 11 及以上也可使用系统的无线调试配对。

WSL2 复用 Windows ADB 时，先在 PowerShell 运行 `where.exe adb` 和 `adb devices -l`。如果 WSL 能找到 `adb.exe`，可在 WSL 中执行以下检查。

```bash
adb.exe devices -l
export REA_ADB_PATH="$(command -v adb.exe)"
npx rea-agents inspect-adb-client
npx rea-agents list-adb-devices
```

确认 REA 也能列出目标设备。跨系统传文件遇到路径错误时，可在 Windows 端保存测试文件，再复制到 WSL。需要让 Codex 继承自定义 ADB 路径时，同样检查 `REA_ADB_PATH` 的传递。

## 3. 跟踪一次拍照切题

### 第一步，准备可重复的输入

使用一张自制的双栏测试页，在两栏各放一道题，其中一道保留手写作答区。记录图片尺寸、应用版本和具体操作。优先使用与真机版本一致的测试 APK。应用商店安装的应用可能由 `base.apk` 和多个拆分包组成，只检查基础包可能漏掉功能模块。

让 REA 从清单和页面入口开始，逐步找到图片处理、结果解析和绘制边框的代码。`inspect_android_package` 查看应用结构，`inspect_android_method` 阅读候选方法，`trace_android_references` 查找引用它的位置。遇到 WebView、Flutter 或原生 `.so` 时，先标出 Java 层能看到的调用边界。

### 第二步，限制观察范围并记录一次操作

- **日志**。Android 的 `logd` 维护环形缓冲区，`logcat` 读取其中的记录。默认输出可能混合系统和后台应用的日志。先打开测试应用，通过 `adb shell pidof com.example.demo` 查询示例包的进程号，再用 `adb logcat -v threadtime --pid=12345` 持续观察，将包名和 PID 换成实际值。结束时按 Ctrl+C。应用重启后重新查 PID，多进程应用还要留意其他相关进程。
- **网络**。手机与电脑连接到可互通的局域网。在桌面端 Reqable 打开手机二维码，手机端选「协同模式」扫码，指定测试应用，启动调试并授权 VPN。同一 Android 用户或工作资料下同时只能启用一个 VPN 服务。桌面端没有记录时，先查配对、局域网互通和应用筛选条件。
- **对照**。先停留在目标页约 10 秒，记录自然出现的心跳、轮询和统计上报。再点击一次「识别」，等题框稳定后停止记录。换一张题目位置不同的测试图重复一次。用操作时间、测试图编号和任务 ID 对齐证据，避免把恰好同时发生的后台请求当作识别请求。

REA 的 `read_adb_logcat` 每次读取一段已有日志，持续采集可另开终端。没有输出日志的方法仍然可能执行。需要确定某个函数是否运行时，可在自有 Debug 版本上用断点或 Android Studio 方法追踪验证。

> **HTTPS 与数据保护**　协同配对会同步电脑端 CA 证书，手机安装和应用信任仍需分别确认。目标 Android API 24 及以上的应用默认不信任用户添加的 CA。自有应用可仅在调试构建中配置测试 CA。测试结束后停止 VPN、移除不再需要的测试证书。向模型提供数据前，检查请求头、URL、正文和图片，移除令牌、Cookie、姓名及真实作业内容。仓库只保存脱敏结论。

### 第三步，按证据强度写结论

下面是**虚构的测试记录**。示例中的时间均相对点击时刻计算，字段名仅用于演示。

| 时间 | 观察到的事实 | 可得出的结论 |
| --- | --- | --- |
| 0 ms | 点击识别，原图为 2400 × 3200 | 本次操作的起点和输入尺寸已知 |
| +120 ms | 上传请求中的图片解码后为 1200 × 1600 | 发送前尺寸已变化，单靠尺寸无法确定具体处理方式 |
| +380 ms | 上传响应只有 `taskId=T1` | 这条响应提供任务标识，尚未返回题框 |
| +950 ms | WebSocket 消息包含 `taskId=T1`、`imageSize=[1200,1600]` 和 `boxes` | 与任务 T1 匹配的消息包含题框 |
| +990 ms | 调试断点显示绘制函数读取了同一组坐标 | 客户端绘制使用了这组结果，服务端采用何种模型仍未知 |

**还可以用坐标反推一次。** 假设响应采用上传图的像素坐标，预览区域为 600 × 800，图片等比铺满、没有裁剪和偏移。此时两轴缩放比例都是 0.5，返回点 `(240, 320)` 应画在 `(120, 160)`。逐个核对四个顶点，再检查左右栏是否串题、解答题是否包含作答区。若所有点都相差固定距离，先检查预览留白和坐标原点。若拍照时做过透视矫正，还要确认题框与预览图属于同一坐标系。

这组记录支持「客户端发送了缩小后的图片，随后用服务端推送的坐标绘框」。它不能确认切题模型的名称，也不能排除客户端另做了预检测或后处理。

## 4. 怎样把网络记录交给 Agent

| 情况 | 做法 | 适合回答的问题 |
| --- | --- | --- |
| 正在电脑前操作 | 从 Reqable 的「工具」打开 MCP 配置指引，连接 Codex。先用 `capture_live_filter` 选记录，再按 ID 读取必要详情 | 刚才点击后新增了哪些请求？ |
| 需要离线复盘 | 选中相关记录，右键导出 HAR，脱敏后交给 REA 的 `inspect_web_network_capture` | 两次运行有哪些请求、状态码和字段差异？ |
| 数据持续从同一连接返回 | 打开 Reqable 会话的 WebSocket 标签页，查看方向、时序和帧内容 | 结果是由服务端主动推送的吗？ |

通过 Reqable MCP 可以按需查询，省去手工转换文件。持续跟踪需要多次查询。使用云端模型时，MCP 返回的数据也可能进入模型上下文。无法提前脱敏时，优先用筛选、脱敏后的离线记录。

### HTTP、WebSocket 和 Wireshark

- **HTTP** 通常按请求和响应配对。除了请求头、响应头，重点检查正文里有没有图片、任务 ID 或坐标。
- **WebSocket** 建连后双方可以持续收发消息。Ping/Pong 可用于检查连接状态，业务结果常在文本或二进制消息中。一条消息可能拆成多个帧。只看握手状态码会漏掉后续内容。HAR 对 WebSocket 帧的保存取决于导出工具，复盘前应确认关键帧确实保留。
- **Wireshark** 适合排查 DNS、TCP 重传、连接异常和非 HTTP 协议。研究常见接口时先用 Reqable 即可。看不到明文时，换成 Wireshark 也不会自动解开 TLS 或业务层加密。

## 5. 迁移到桌面软件和网页

同样是「导出笔记」，桌面应用可能把写文件的任务交给主进程，网页可能只从服务端取回 JSON，再由浏览器生成 CSV。只看最后下载的文件，很难区分这两条路径。

| 对象 | 给 Agent 什么 | 如何验证 |
| --- | --- | --- |
| Windows / macOS 客户端 | 软件安装目录或 `.app` 路径、版本、按钮所在页面 | 先用 `inspect_desktop_application` 判断框架。Windows 用 Process Monitor 按进程查看文件、注册表和进程活动，macOS 用「控制台」查看日志 |
| Electron 应用 | 安装目录或 `resources/app.asar` | 从渲染进程的按钮事件追到 preload 暴露的 API，再核对 IPC 消息、主进程处理函数和实际文件写入 |
| 网页 | URL、操作步骤和独立的测试浏览器 | 在点击前开启 DevTools 的 Network，关联请求发起脚本、响应和页面变化。需要 REA 时可经本机 CDP 连接测试浏览器 |

Process Monitor 能发现文件被写入，即使应用没有主动打印日志。它无法仅凭文件写入记录还原内部算法。对于 .NET 程序可先看程序集，对原生程序可按需使用 Ghidra 等工具。

网页可由人操作，REA 用 `inspect_web_page` 在指定时间段观察，也可以让 `capture_browser_scenario` 按声明步骤运行。使用独立浏览器配置，将调试端口限制在本机。被动观察一般不包含完整请求头和正文，需要详细内容时再查 DevTools 或已脱敏的 HAR。

**练习**　打开 [REA 网页示例](https://rea.tools/examples/notes-web/)，先开始观察，再点一次 Export notes。检查下载前拿到的是 JSON 还是 CSV，然后阅读生成文件的脚本。对照 [网页分析教程](https://rea.tools/zh-CN/guides/browser/) 和 [Electron 分析教程](https://rea.tools/zh-CN/guides/javascript/)，分别写下「谁提供数据、谁生成 CSV、谁写入文件」。

## 6. 可复用的 Codex 提问模板

```text
请用 REA 分析我提供的测试 APK，目标是解释点击「识别」后，题目边框从哪里来。

材料包括同版本 APK、测试图尺寸、操作时间、目标进程日志及脱敏网络记录。
先静态查找页面入口、图片处理、结果解析和边框绘制代码。
再按时间与任务 ID 对齐日志、HTTP 响应及 WebSocket 消息，排除后台轮询。
只读分析，不重放请求，不修改设备、应用或代理配置。

请输出一张时序图和一张证据表。
每条结论注明证据位置，区分实际观察、静态推断和仍待验证的假设。
若无法确定坐标系或服务端算法，说明还缺哪项证据，给出最小验证步骤。
```

## 参考资料

- [REA 支持的平台与工具](https://github.com/morluto/rea/blob/main/docs/reference/supported-targets.md) · [REA 的 ADB 能力](https://github.com/morluto/rea/blob/main/docs/guides/android/adb-device-analysis.md) · [HAR 离线分析](https://github.com/morluto/rea/blob/main/docs/guides/web/web-network-captures.md)
- [Android 真机调试](https://developer.android.com/studio/run/device?hl=zh-cn) · [Logcat](https://developer.android.com/tools/logcat?hl=zh-cn) · [网络安全配置](https://developer.android.com/privacy-and-security/security-config?hl=zh-cn)
- [Reqable 协同模式](https://reqable.com/zh-CN/docs/getting-started/collaboration/) · [会话及 WebSocket 标签页](https://reqable.com/zh-CN/docs/capture/tabs/) · [HAR 导出](https://reqable.com/zh-CN/docs/capture/har/)
- [WSL 与 Windows 文件互操作](https://learn.microsoft.com/zh-cn/windows/wsl/filesystems) · [Process Monitor](https://learn.microsoft.com/zh-cn/sysinternals/downloads/procmon) · [Chrome Network](https://developer.chrome.com/docs/devtools/network/reference?hl=zh-cn)
