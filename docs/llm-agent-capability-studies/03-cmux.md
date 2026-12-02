# cmux

仓库：[manaflow-ai/cmux](https://github.com/manaflow-ai/cmux)，快照 `main` @ `62b61b7593d3`。

cmux 是基于 Ghostty 的 macOS 终端，用垂直标签和通知来同时照看多个 AI coding agent。仓库里还有独立的 `coderouter` CLI，以及 `daemon/remote` 远程 PTY。

## 项目定位与边界

cmux 的产品边界是终端工作台：窗口、workspace、surface、分屏、按键发送、通知。它不实现 Agent 的对话循环，也不隔离 Git worktree 作为任务沙箱。Git worktree 出现在 diff 视图里，用来列出仓库已有的 worktree，不是创建任务隔离环境。

`coderouter`（`coderouter/README.md`）把 Codex、OpenCode、Pi 的流量指到多个 ChatGPT / Claude / OpenCode 订阅。README 写明：CLI 直接打到 `coderouter.dev` 的数据面，不安装本地 daemon，也不改写 Agent 原本的配置。路由实现的主体在托管服务上，本仓库能核对的是 CLI 如何声明路由、如何和 cmux 做一次性交接。

本篇不展开 coderouter 的登录和组织切换。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 部分涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 部分涉及 |
| 4 Agent 运行时与 Skills/MCP | 不涉及 |

## 1 多 Agent 工作台编排：部分涉及

并行托管是有的。CLI `cmux.swift` 通过 socket 调用应用内的 v2 方法。

- `new-workspace` 已标成旧动词，转到 `cmux workspace create`，实现仍进 `runWorkspaceCreateCommand`。
- `new-split` 组装 `surface.split`，参数里有 workspace、surface、方向和要在新终端里跑的命令。
- `list-panes` 调用 `pane.list`，一个 pane 上可以有多块 surface。

人可以在多个 workspace、多个分屏里各开一个 Agent CLI。通知用 `notify`：解析 workspace / surface 之后发桌面通知，Agent 需要人看的时候不必盯着那个标签。`send-key` 路径会调用 `ensureAgentPromptIsFree`，避免往还在生成的 Agent 里灌按键。

缺的部分：

- 没有统一的 Agent 包装层。启动哪个 CLI 就是终端里的命令，cmux 不解析 Claude 和 Codex 的会话协议。
- 没有任务状态机。surface 在不在、pane 有没有焦点，不等于“这个任务进行到哪一步”。
- Git worktree 不是隔离手段。`cmux_open.swift` 用 `git worktree list --porcelain` 给 diff 的分支选择器填行。

`daemon/remote` 是另一条线：WebSocket 上挂 PTY（测试名包括 `TestAttachRPCSurfacesPTYAllocationFailure`、`wsPTYHub`）。它让远程客户端挂上已经存在的终端会话，仍然不是任务编排器。

### 关键路径

```
CLI verb in cmux.swift
  -> client.sendV2(method, params)
       "surface.split" | "pane.list" | workspace create | notify
```

应用进程侧的 SwiftUI 实现很大，本次沿 CLI 动词核对到了发出的 method 名，没有逐个打开每个 surface 控制器。

### 伪代码

```
function newSplit(workspace, surface, direction, command):
  params = {direction, workspace_id, surface_id, command}
  client.sendV2("surface.split", params)

function notify(title, body, workspace, surface):
  target = resolveNotifyTarget(...)
  show desktop notification bound to that surface
```

## 2 模型/Agent 网关与长任务协调：部分涉及

本地没有模型代理。`coderouter` README 的 Routing 一节写：CLI 直接到 Vercel 上的 `coderouter.dev`，不装 Subrouter，也不起本地 daemon。

cmux 启动一个被路由的 Agent 时，先为这个已签名的 CodeRouter 进程武装本机控制 socket。子进程起来后做 protocol-v2 两步握手：`coderouter.handoff.begin`，校验 32 字节 challenge，再 `coderouter.handoff.complete`。服务端返回一次性的 `crh_` lease，CLI 到托管源站换成只留在内存里的 `crt_` 路由凭据，然后才启动真正的 provider 子进程。交接失败就失败，不回退到本机保存的登录。私有启动参数里只有 socket 路径和 team 绑定的 SHA-256，不带 lease 本身。

`control_plane.rs` 里 `route_config_for_command` 是 CLI 取路由配置的入口。本次读了 README 描述的交接，没有逐行打开 token 交换之后的上游 HTTP。

长任务的派发、checkpoint、结果回收都不在 cmux 里。远程 daemon 只保持 PTY 会话。

所以：有“启动前把某个 CLI 接到远端路由”的交接；没有本地网关，也没有任务协调。

### 伪代码

```
function launchRoutedAgent():
  arm local control socket for this signed coderouter process
  exec coderouter
  coderouter connects and sends handoff.begin
  verify challenge
  coderouter sends handoff.complete
  exchange one-use lease at coderouter.dev for an in-memory route credential
  exec the provider CLI with that credential
  on any mismatch: fail closed, do not use a saved login
```

## 3 多模型路由、配额与 token 成本：部分涉及

`cr` 无子命令时打印账号和用量摘要。`cr usage` 显示配额状态，`cr accounts` 列出订阅。README 说 Agent 路由始终显式：`cr codex`、`cr opencode`、`cr pi`，而不是一个自动的最低成本策略。

配额数据在 `coderouter.dev`。本仓库没有 LiteLLM 那种 `completion_cost`，也没有本地 spend ledger。`cr pi` 会为当前进程做一个临时的 Pi provider 扩展，把路由 token 留在扩展启动过程中，并在工具继承环境之前从环境变量里删掉。这是把“这一次 Pi 进程”指到池子，不是可观测的 token 账。

因此只部分涉及：CLI 能看订阅配额并显式选路，计价和本地账本不在这个仓库。

## 4 Agent 运行时与 Skills/MCP：不涉及

cmux 不托管 skill 包，不注入 MCP server，也不实现 agent 配置模式。仓库根上的 `skills/` 是给改这个仓库的助手用的说明，不是产品运行时。

Agent 的配置仍在 Claude Code、Codex、OpenCode 自己的文件里。coderouter 强调它使用单独的 session 配置，不覆盖这些文件。`cr naked` 就是绕过 coderouter、走普通 Codex。

## 结论

cmux 适合学“人怎样同时看着很多个 Agent 终端”：workspace、surface、分屏、通知、往指定 surface 送按键。coderouter 适合学“启动一个 CLI 之前怎样做一次性、失败即关闭的路由交接”。任务隔离、模型 failover 和 Skills/MCP 要到 Orca、Multica、Magpie 和 MCP 那几篇里找。
