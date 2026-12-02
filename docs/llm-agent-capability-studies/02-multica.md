# Multica

仓库：[multica-ai/multica](https://github.com/multica-ai/multica)，快照 `main` @ `d24fa0daa9b8`。

Multica 是人和 AI coding agent 共用的任务板，源码可自托管。服务端是 Go（`server/`），本机执行靠 daemon。

## 项目定位与边界

它解决的是任务从看板到本机 Agent 再回到任务结果的闭环：谁领取、在哪个 workspace、用哪个 runtime、检出哪份仓库、注入哪些 skill、跑完把状态和用量送回去。

它不替代 Agent 自己的模型客户端，也不做 Magpie 那种订阅池 failover。认证和工单权限不在本篇。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 涉及 |
| 2 模型/Agent 网关与长任务协调 | 涉及 |
| 3 多模型路由、配额与 token 成本 | 部分涉及 |
| 4 Agent 运行时与 Skills/MCP | 涉及 |

## 1 多 Agent 工作台编排：涉及

人在看板上把任务交给某个 agent。真正跑起来的是每台机器上的 `Daemon`。

`runBatchPoller`（`server/internal/daemon/daemon.go`）是这台机器唯一的领取循环。它先占执行槽，再按空闲槽位数向服务端批量领取任务，然后把每条任务交给 `handleTask`。槽位在领取之前占住，避免任务在服务端停在 `dispatched` 却没有本地启动容量。多个 runtime 的任务在同一次 batch 里回来，按 runtime 分发，所以一台机器可以并行跑多个 Agent。

隔离用 Git worktree。`Cache.CreateWorktreeContext`（`server/internal/daemon/repocache/cache.go`）对同一 bare repo 加锁，准备 bare cache，`git fetch`，再在 Agent 工作目录里 `git worktree`。fetch 失败不阻断，结果里带回错误，Agent 看到的可能是旧快照。已有 checkout 的复用环境走 `updateExistingCheckoutContext`。注释写明：仓库列表只作为元数据传给 Agent，真正检出由 `multica repo checkout` 按需发生。`runTask` 在准备阶段调用 `registerTaskRepos`，让这次任务的 URL 进入该 workspace 的允许列表。

没有 workspace id 的任务会被拒绝。`runTask` 开头如果 `task.WorkspaceID == ""` 直接返回错误，避免 CLI 退回用户级全局配置，把操作写进另一块 workspace。

任务状态在服务端的 task 行和本地 phase 上。`phaseRecorder.Mark(taskPhasePrepareStarted)`、`taskPhaseSkillsReady` 把准备过程拆开。结果类型是 `TaskResult`。先前会话通过 `task.PriorSessionID` 传进来；更近的 Codex 会话因为 rollout 缺失而没被用上时，`PriorSessionResumeUnavailable` 会写进 brief，而不是静默假装恢复成功。

### 关键路径

```
Daemon.run
  -> runBatchPoller                         server/internal/daemon/daemon.go
       -> allRuntimeIDs
       -> claim up to N tasks
       -> handleTask
            -> runTask
                 -> validateTaskIdentity
                 -> registerTaskRepos
                 -> ensureTaskSkillBundles
                 -> execenv 准备目录与环境变量
                 -> Cache.CreateWorktreeContext   server/internal/daemon/repocache/cache.go
                 -> 启动对应 provider 的 CLI
```

### 伪代码

```
function runBatchPoller():
  loop:
    slots = acquire free execution slots
    tasks = claim(min(len(slots), demand), allRuntimeIDs())
    for task in tasks:
      dispatch handleTask(task) into one slot

function runTask(task, provider):
  if task.agent id disagrees with the expanded config: fail
  if task.workspace_id is empty: fail
  registerTaskRepos(workspace, task.repos)
  ensureTaskSkillBundles(task)
  env = TaskContextForEnv(issue, skills, prior session, repos, ...)
  if provider is codex and a session store is reused:
    lock that store for the whole task
  checkout = cache.CreateWorktreeContext(repo, workspace)  // on demand
  start the agent binary (or the custom runtime profile's command)
  collect TaskResult
```

## 2 模型/Agent 网关与长任务协调：涉及

这里的“网关”是 Agent 进程网关，不是 HTTP 模型网关。

差异被收进 provider 表和 runtime profile。`runTask` 用 `d.agents()[provider]` 找内置 CLI。自定义 profile（代码注释里的 MUL-3284）保留 provider 身份，好让 `ResolveBackend` 套用该协议的描述，但实际可执行文件换成 profile 的 `command_name`。一台机器上可以没有同名内置 Agent，daemon 会合成一个 `AgentEntry`。`resolveAgentEntryForLaunch` 在启动前重新解析路径和版本，避免刚升级的二进制还按旧版本的策略启动。

协议翻译不做。Codex、Claude、OpenCode 仍说各自的 CLI 协议。抹平的是启动参数、环境、工作目录和 skill 列表。

长任务的派发、跟踪和恢复是这条能力的主体：

- 派发：`runBatchPoller` 领取，`runTaskWakeupConnection` 把某 runtime 的唤醒收成下一次 claim。
- 状态：phase mark、task 行、`startUsageFlush` 在任务活着时把用量快照推向服务端。
- 恢复：`PriorSessionID`、`PriorSessionResumed`，以及 Codex 在复用 session store 时跨进程加锁，避免两个 `CODEX_HOME` 同时追加同一个 rollout。
- 结果：`runTask` 返回 `TaskResult`。worktree 交付修不修得好，有单独的 repair 路径（`worktree_delivery_repair` 测试所覆盖的行为）；本次没有逐行打开 repair 实现，只确认 daemon 把 worktree 交付失败当成任务失败的一类原因。

空闲看门狗 `runIdleWatchdog` 在 Agent 长时间无消息时取消上下文。这是运行时的活性检测，不是模型重试。

`server/internal/dispatch/` 在这次检出里只有 `reason.go`，派发循环不在那个包，而在 daemon。

### 伪代码

```
function handle claimed task:
  profile = customProfileLaunchForRuntime(task.runtime) or builtin agent entry
  binary, version = resolve path at launch time
  prepare workspace, skills, env
  session = resume PriorSessionID when the rollout is actually present
  result = run binary until exit, idle timeout, or cancel
  flush usage snapshot
  return result to the server
```

## 3 多模型路由、配额与 token 成本：部分涉及

没有部署级 router，也没有按供应商预算做 failover。

有两处和成本相关的本地记录：

- `Daemon.startUsageFlush` 在任务进行中把 live usage 快照送到服务端。测试 `TestRunTaskPreservesProviderCostWithoutTokens` 说明任务结果会保留 provider 报上来的费用，即使没有 token 数。
- `ScanDiskUsage` 统计 workspace 和 repo cache 的磁盘占用，不是 token 账。

模型选哪个，由任务上的 agent 配置和该 CLI 自己的设置决定。Multica 不在多个模型部署之间做健康检查或最低成本选路。

## 4 Agent 运行时与 Skills/MCP：涉及

### 配置

任务领取时带着展开后的 agent 配置。`runTask` 读取 `task.Agent.Name`、`Skills`、`Instructions`，放进 `execenv.TaskContextForEnv`。自定义 runtime 只换二进制和固定参数，provider 字符串仍决定后端描述。`usesCustomProfileCommand` 用来阻止“碰巧说同一协议的任意命令”继承某个厂商 CLI 才有的兼容例外。

### Skills

`ensureTaskSkillBundles` 在环境准备早期运行，失败则整个任务失败。随后 `convertSkillsForEnv` 把 skill 交进环境；`DisabledRuntimeSkills` 按 runtime 关掉不该出现的 skill。服务端包 `server/internal/skill` 负责 frontmatter（`ParseSkillFrontmatter`）和路径安全（`IsSafeFilePath`），daemon 侧 `local_skills.go` 处理本机 skill。这是“任务启动时注入一套 skill”，版本跟随任务上携带的 bundle，而不是 Orca 那种按 provider 目录做安装事务。

### MCP

`runtime_mcp_test.go` 表明 runtime 会带 MCP 配置。本次没有逐行打开生产注入函数，因此只确认测试所针对的方向：MCP 是某次 runtime 启动配置的一部分，而不是 Multica 自己实现的 MCP server。协议细节见 MCP 那一篇。

### 多 Agent

一个 workspace 里可以有多个 runtime。任务可以标记 `IsSquadLeader`，brief 里带上发起人和项目上下文。编排单位是任务和 runtime，不是 OpenCode 那种会话内的 subagent 循环。

### 伪代码

```
function prepare(task):
  if ensureTaskSkillBundles(task) fails: abort
  env.skills = task.agent.skills minus disabled ones for this runtime
  env.instructions = task.agent.instructions
  env.mcp = runtime MCP config for this agent
  spawn(profile.command or builtin path, env)
```

## 不涉及项

没有整条判为不涉及。第 3 条缺的是路由和配额策略，不是“完全不记录用量”。

## 结论

Multica 适合学“任务系统怎样驱动本机 Agent”：领取槽位、workspace 隔离、worktree、session 恢复、skill 注入、结果回收在一条 `runTask` 里串起来。它不教你怎么做模型协议转换或跨账号 failover。
