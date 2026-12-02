# Magpie

仓库：[yetone/magpie](https://github.com/yetone/magpie)，快照 `main` @ `8913c77330d1`。

Magpie 把已经买过的订阅和 API key 放进一个池子，让 Claude Code、Codex、Claude Desktop 等 Agent 都打到本机网关。一个账号额度用尽，下一个接上。实现语言是 Go，核心在 `internal/gateway` 和 `internal/provider`。

## 项目定位与边界

它是本地模型网关，加上一份“把各 Agent 的模型列表改写成指向我”的配置同步。它不开工作台，不建 worktree，不领取任务。

长任务编排（派发、checkpoint、收结果）不是它的工作。它把**一次模型请求**做成可失败转移、可记账的调用。会话级的原生 compaction seal 会被尊重，避免把只属于某个账号的加密上下文送到另一个账号。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 不涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 涉及 |
| 4 Agent 运行时与 Skills/MCP | 部分涉及 |

## 1 多 Agent 工作台编排：不涉及

仓库里没有 workspace、pane 或 Git worktree 编排。`internal/sessions` 是从各个 Agent 自己的本地数据库里读用量和会话统计（例如 Codex、Hermes），用来记账和展示，不是在 Magpie 里并行托管这些会话。

Agent 仍由用户自己打开。Magpie 只保证它们发出的 HTTP 打到本机，并且模型名单是网关当前的目录。

## 2 模型/Agent 网关与长任务协调：部分涉及

### 网关半边：涉及

进程可以作为系统服务常驻。`internal/daemon/daemon.go` 的 `Start`、`Stop`、`Restart` 走平台服务管理器。`Restart` 的注释写明：原地更新之后，服务起来就是新版本。

HTTP 入口在 `Server.handle`，按来源协议分发，最终进入 `Server.serve`（`internal/gateway/gateway.go`）。`serve` 做的事情包括：

- 把调用方协议里的模型名、effort、图片编码整理成内部表示。
- 用 `callerOf` 记下是哪个 Agent、从哪台机器来。
- 选候选。单个 provider 走 `planPaused`；名字是路由组时走 `planGroup`。
- 按图片、视频、额度、会话亲和、compaction seal 裁剪候选。
- 逐个候选发送，失败则休息该 key 或账号并试下一个。

协议转换在发送时发生。`forwardTranslated` 把内部 `Request` 写成目标 provider 的协议。`token_field.go` 的 `chatTokenField` 按目标协议改 token 字段。Agent 始终用自己熟悉的协议说话，网关负责变成上游要的形状。

配置差异由 `internal/agent/sync.go` 的 `SyncCatalog` 抹平。注释说明大多数 Agent 不会来问网关有哪些模型，所以 Magpie 把目录写进 Agent 自己的文件（Pi 的 `models.json`、OpenCode 的 provider 块、Codex 的模型目录）。目录一变就重写这些列表。

故障转移的计划在 `Server.planPaused`（`internal/gateway/fallback.go`）。顺序是：

1. 当前 provider 的 key 和账号，按它自己的路由（顺序、轮转、智能）排列，正在休息的放后面。
2. 跟上 `p.Fallback` 里的其他 provider，或一整组 `FallbackGroup`。
3. `standInsOut` 丢掉被标成 `NoStandIn` 的候选，避免一个失败的本地模型把请求送到会封号的上游。
4. `restLast` 把休息中的候选挪到队尾。

真正尝试在 `serve` 后半段。每个候选先过 `nearCap` 和 `lanes`：接近额度上限时排队，已有在途请求先结束，避免多个会话一起把账号打穿。`PassesErrors()` 的 provider 不重试，错误原样回给 Agent。最后一个候选失败时，如果前面已经给客户端写过流式响应头，错误要写进这条流，而不是再开一个 HTTP 状态。

`serveDecideTries`（`decide_group.go`）是同一套循环的缩小版，给 System One / decision 模型用：组内或单个 provider 的 key 依次尝试，可重试的失败调用 `restAfter`。

### 长任务半边：不涉及

没有任务领取、没有工作目录隔离、没有把一次编码任务的结果收回看板。

请求级的连续性有两处，不要当成任务系统：

- Responses API 的 compaction。`checkpointOf` 读出 seal 之后，`checkpointReaders` 只留下能读这个 seal 的账号。注释说明不能把封在 A 账号上的加密内容送到 B。
- `lanes` 统计某个账号上还在飞的请求，用来守额度，不是 job queue。

### 关键路径

```
daemon.Start
HTTP Server.handle(protocol)
  -> Server.serve                         internal/gateway/gateway.go
       -> planPaused 或 planGroup         internal/gateway/fallback.go
       -> 逐候选 nearCap / lanes
       -> forward / forwardTranslated
       -> Server.record                    写入调用记录

目录变化 -> agent.SyncCatalog             internal/agent/sync.go
```

### 伪代码

```
function serve(request, fromProtocol):
  body = normalize(request.body)
  if model names a routing group:
    candidates = planGroup(group)
  else:
    candidates = planPaused(provider, model)   // primary keys, then fallbacks
    if every account is at its cap and fallbacks are empty:
      candidates = planPaused(groups that contain this model)
  candidates = drop those that cannot see images or video
  candidates = keep only accounts that can read a compaction seal
  for candidate in candidates:
    wait if this account is near its usage cap or has too many in-flight calls
    response = forwardTranslated(candidate, body)
    if success: record usage; return response
    if error should pass through: return that error
    rest the key or account when the failure is retryable
  return the last error

function planPaused(provider, model):
  list = keys and accounts of provider, routing order, resting ones last
  for id in provider.Fallback:
    if id is a group: append that group's members
    else: append the resolved provider's keys
  drop stand-ins that must not receive someone else's prompt
  return list
```

## 3 多模型路由、配额与 token 成本：涉及

路由单位是 provider 上的 key 或订阅账号，以及用户建的 routing group。`planGroup` 把组里所有成员的 key 放在一起称重：可以按组的顺序逐个成员走，也可以合成一个队列，让“额度最快恢复”的订阅排到前面，不管它属于哪个厂商。组里的组用自己的路由，不继承外层。

配额进入选路，而不是事后报表：

- `perKeyBarred`、`creditsHeld`、`capHeldOnly` 在计划阶段就标出不能用的 key。
- `CapStop` 时，所有账号都到顶就直接 429，不再 fallback。
- 请求进行中 `nearCap` 会暂时挡住新的尝试，等在途请求结束再读一次用量。
- 调用方自己的 key 也可以限制能用哪些模型和账号（`allowedCandidates`、`keyGroupRefusal`）。

成本在调用记录里。`Server.record` 把 `Call` 留下来，给 Routing 页和 Recent calls。`internal/usage` 把记录收成 ledger；`internal/usageapi` 的 `LedgerPage`、`State`、`Feed` 是读这些汇总的 API。`internal/usage/spend.go` 决定一行算不算花费。本次没有打开价格表的每一条公式，但调用路径是：响应回来 → `record` → usage ledger，而不是只在日志里打一行 token。

路由过程对 UI 可见。`routeSnapshot` / `routeEvents` 把这次尝试的顺序、被排除的候选和错误推到 Routing 页。`serve` 里如果在排队，会 `showQueued`，避免界面一直显示“路由中”。

## 4 Agent 运行时与 Skills/MCP：部分涉及

Magpie 不运行 Agent 循环，也没有 skill 包管理器。

它做的是配置注入和少量自有 MCP 端点：

- `SyncCatalog` 重写各 Agent 的模型名单，使它们的请求进入网关。这是配置注入，不是 skill 版本管理。
- `internal/claudecode` 的 `Install` 可以把一份 Claude Code 发行包下到 Magpie 的缓存目录。这是可选的二进制托管，启动对话的仍是用户或别的工作台。
- 网关上有自己的 MCP 小端点，例如 `visionMCP`（`internal/gateway/vision_mcp.go`）用网关的视觉模型描述图片，`sessions_mcp.go` 暴露会话相关能力。它们是网关的附属工具，不是一套可版本化的 skill 套件，也不负责把第三方 MCP server 编成目录。

多 Agent 编排不存在。多个 Agent 只是网关的不同调用方（`Call.Agent`），共享同一套账号池和额度。

## 结论

Magpie 是学“本地订阅池网关”的第一份源码：协议在边上转换，候选在 `planPaused` 排好，额度在尝试前就拦住，失败的账号会休息。工作台、任务系统和 skill 套件不在这里。若要看集群入口上的 MCP 聚合，读 agentgateway；若要看按部署计价的代理，读 LiteLLM。
