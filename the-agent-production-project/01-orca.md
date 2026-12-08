# Orca

仓库：[stablyai/orca](https://github.com/stablyai/orca)，快照 `main` @ `87a745a13701`。

Orca 是桌面、移动和远程运行时上的 Agent 舰队。README 的定位是：用你自己的订阅跑一批 bot（Claude Code、Codex、Grok 等）。源码是 Electron/TypeScript，主进程在 `src/main`。

## 项目定位与边界

Orca 回答的问题是：怎样在一块工作台里同时托管很多个已经存在的 CLI / 桌面 Agent，让每个任务落在自己的 Git worktree 上，并且知道谁在跑、谁该停。

它不是模型协议网关。请求仍然进各个 Agent 自己的进程；Orca 负责启动、工作区、技能放置和 MCP 列表。用量和速率限制有记录，但没有 Magpie / LiteLLM 那种跨供应商选路。

本篇不写登录、钥匙串和远程策略。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 部分涉及 |
| 4 Agent 运行时与 Skills/MCP | 涉及 |

## 1 多 Agent 工作台编排：涉及

### 怎么做的

一次启动从 `executeAgentLaunch` 进入。它先决定这次是结构化会话还是终端会话，再解析或创建工作区，最后把 prompt 交到已经挂上的 pane。目标可以是已有 worktree、新建 worktree，或新建 folder workspace。结构化模式被宿主拒绝时，会降级成终端里的 Agent。

工作区隔离走 Git worktree，不走临时容器。`createRuntimeLocalGitWorktree` 等 base ref 刷新结束，能复用预先准备好的 checkout 就复用，否则调用 `addWorktree`。`addWorktree` 在 `src/main/git/worktrees/creation/worktree-add.ts`，真正执行 `git worktree add`。`withProjectWorktreeCreate`（`src/main/workspaces/creation/worktree-create-in-flight.ts`）按仓库记下还在进行的创建，删除项目时能看见尚未落地的 workspace。并行创建抢同一路径时，`openWorktreeCreatePathClaim` 让后到的一方改用下一个候选名。

并行托管来自工作台本身：多个 worktree、多个 pane、每个 pane 一个 PTY 或结构化会话。运行时用终端标题和 PTY 记录投影出 worktree 状态（`getLeafWorktreeStatus`、`mergeWorktreeSummaryStatus`，`src/main/runtime/workspaces/process-listing/runtime-worktree-status-projection.ts`）。

任务状态在 bot 层。`bot-background-run.ts` 里 `watchBackgroundRun` 持有一次后台运行的清醒时间，`startWithinLimit` 把 setup、start 和 turn 放在同一个时限下；超时后晚到的 start 不再发 prompt，已经发出的 turn 会被停掉。

执行主机不只有本机。`resolveGitRouteForHost`（`src/main/providers/execution-host-provider-dispatch.ts`）把 host 收成 local git、runtime 或 SSH 路由。远程和 WSL 是同一套创建流程的另一条 route，不是另一套产品。

### 关键路径

```
executeAgentLaunch
  -> openAgentLaunch                         src/main/agent-launch/agent-launch-executor.ts
       -> decideAgentLaunchIntentMode
       -> resolveWorkspace
            -> createRuntimeLocalGitWorktree src/main/runtime/workspaces/creation/runtime-local-git-worktree-create.ts
                 -> consumePreparedWorktreeCreate
                 -> addWorktree / addSparseWorktree
       -> resolveAgentLaunchModeOnHost
       -> deliverTerminalLaunchPrompt        仅终端路径
```

后台运行：

```
watchBackgroundRun -> startWithinLimit -> awaitRunEnd / stopUntilIdle
```

文件：`src/main/bots/bot-background-run.ts`。

### 伪代码

```
function openAgentLaunch(execution):
  mode = decideAgentLaunchIntentMode(execution)
  assertTerminalLaunchAdmissible(intent, mode)
  if intent.reuseTerminal:
    return publish(existing pane) then deliverTerminalLaunchPrompt
  if creating a worktree or folder:
    beginCreatedWorkspaceLaunch()
  placed = resolveWorkspace()          // 可能走到 createRuntimeLocalGitWorktree
  if placed already has a startup terminal:
    return publish(terminal) then maybe deliver prompt
  mode = resolveAgentLaunchModeOnHost(placed.path)
  if structured refused:
    downgrade to terminal agent
  return published surface; prompt delivery finishes in settlement

function createRuntimeLocalGitWorktree(args):
  await baseRefRefresh.finish()
  if sparse or exact-name or checkout-existing:
    skip the prepared pool
  else:
    hit = consumePreparedWorktreeCreate(...)
    if hit: return hit.result
  return addWorktree(repo, branch, path, options)   // git worktree add
```

## 2 模型/Agent 网关与长任务协调：部分涉及

Orca 有本地服务进程，没有统一的模型代理。

`src/main/orcad/` 是桌面旁边的 serve 运行时：`selectServeRuntime` 选择谁来 serve，`OrcadTerminalsNotDurableError` 说明终端持久化是它关心的状态。`src/main/daemon/` 也在树里。这些是“本机上有一个长期进程托管终端和 bot”，不是“把 Anthropic 请求翻译成 OpenAI 请求再按配额 failover”。

协议转换和跨模型 failover 在已读的启动路径里不存在。Agent 仍用各自的 CLI 和各自的订阅。

长任务只做到 bot 运行时这一层：`startWithinLimit` 跟踪一次后台 turn 的开始、结束和超时，`BotWorkStore` / `runtimeBotWork`（`src/main/bots/bot-work-store.ts`、`bot-work-runtime.ts`）按 host 和 dispatch 读取工作记录。没有模型调用级别的 checkpoint，也没有把多个 provider 的结果收成一次网关调用。

所以：daemon 与任务态涉及；网关、协议翻译、路由 failover 不涉及。

## 3 多模型路由、配额与 token 成本：部分涉及

`src/main/usage/` 把用量归到 worktree。`usage-attribution-invalidation.ts` 的注释写明：worktree 的增删改名只搬动落在变化范围内的用量，然后重读。`src/main/rate-limits/`、`claude-usage/`、`codex-usage/`、`opencode-usage/`、`muse-usage/` 是按供应商分开的用量目录。

本次没有读到一个跨模型的 router、fallback 列表或统一的 token 计价器。配额是“这个 Agent 的订阅还剩多少”，由对应 usage 模块去看，不是 Orca 替所有模型做的负载均衡。

因此记为部分涉及：有按工作区和供应商的用量感知，没有多模型路由和统一成本账本。

## 4 Agent 运行时与 Skills/MCP：涉及

### 配置与启动

每种 Agent 在 `src/main/<vendor>/` 下有自己的目录（`claude`、`codex`、`opencode`、`grok` 等）。启动不走一个公共的模型 SDK，而走 `agent-launch`：意图里带着 agent 名、cwd、是否复用终端。`decideAgentLaunchMode` 决定结构化会话还是终端。结构化创建被拒绝时，`downgradeAgentLaunchModeForStructuredRefusal` 退回终端，避免一次启动直接失败。

### Skills

技能是带 digest 的包，再放置到各个 provider 的目录。

- `createSkillPackageArchive` / `extractSkillPackageArchive`：`src/main/skills/package-archive/`
- `skillPackageDigest`、`observeSkillPackage`：校验包的文件身份
- `reconcileSkillProviderPlacement`：把 canonical 副本对齐到 `destination.rootPath/skillName`

`reconcileSkillProviderPlacement` 如果目标 `readsCanonicalRoot`，直接返回，不再复制。否则在 provider 根目录下按 skill 名放置，并用 receipt 和 digest 判断上次安装还在不在。这就是“套件版本 + 按 Agent 注入”：版本是包 digest，注入是每个 provider 一份 placement。

### MCP

`src/main/mcp-servers/mcp-host-list.ts` 把 MCP server 存在 host list 里。`listMcpServers`、`updateMcpServer`、`setMcpServerAgentEnabled`、`setMcpServerWorkspaces` 控制哪个 server 对哪个 agent、哪个 workspace 可见。

启动时 `mcpServersForLaunch`（`mcp-host-list-launch.ts`）按 folder 和 epoch 读出要带上的 server。调用关系是：launch 准备环境 → `mcpServersForLaunch` → 写入该次 Agent 进程能看到的 MCP 配置。server 进程本身不是 Orca 实现的；Orca 管的是名单、开关和工作区范围。

### 多 Agent 编排

bot 之间不是自由对话的 swarm 框架。编排体现在：一个工作区里可以有多个 pane，后台 run 有时限和停止，`bot-chat-dispatches.ts` 把 chat 派发出去。群组寻址在 `src/main/runtime/orchestration/addressing/groups/group-addressing.ts`，注释写的是按收件人在发送时解析，候选默认在一次 Run 的范围内。这是工作台内的派发，不是一个通用的 multi-agent runtime。

### 伪代码

```
function installSkill(package, providerDestination):
  digest = skillPackageDigest(observeSkillPackage(package))
  if destination.readsCanonicalRoot:
    return   // 该 provider 直接读 canonical 根
  reconcileSkillProviderPlacement(canonical, skillName, destination, previousReceipt, digest)

function launchAgent(intent):
  workspace = resolve or create worktree
  servers = mcpServersForLaunch(folder)
  mode = decideAgentLaunchMode(agent, host)
  start process with provider config, skill placements, and those MCP servers
```

## 不涉及项

第 2 条的模型网关半边、第 3 条的跨模型路由，上面已经说明只是部分。没有整条被判成不涉及。

## 结论

学工作台时，Orca 是“多种现成 CLI 如何被同一套 launch、worktree 和 pane 状态接住”的样本。学 Skills 时，看包 digest 如何落到每个 provider 的目录。学 MCP 时，看 host list 怎样在启动前注入，而不是看 server 怎么实现 tool。网关和统一计价要去 Magpie 和 LiteLLM。
