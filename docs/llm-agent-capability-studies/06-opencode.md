# OpenCode

仓库：[anomalyco/opencode](https://github.com/anomalyco/opencode)，快照 `dev` @ `cbd2fca4eada`。默认分支是 `dev`。

OpenCode 是一个开源 coding agent。核心运行时在 `packages/core/src`，用 Effect 组织服务。桌面、TUI 和 server 是旁边的包。

## 项目定位与边界

它自己就是 Agent：收 prompt、调模型、跑工具、把消息写进 session。它不是用来把 Claude Code 和 Codex 装进同一块面板的工作台，也不是订阅池网关。

并行和隔离都发生在这个 agent 内部：多个 session、subagent、项目级 Git worktree。模型路由只到“这次 session 用哪个 provider/model”，外加用量上限，没有多租户预算账本。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 部分涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 部分涉及 |
| 4 Agent 运行时与 Skills/MCP | 涉及 |

## 1 多 Agent 工作台编排：部分涉及

OpenCode 不包装别人的 CLI。用户打开的就是 OpenCode。

它确实有多会话和隔离：

- **Session。** `packages/core/src/session/session.ts` 的 `Session.prompt` 把一条用户消息登记进 inbox，然后 `execution.wake`。多个 session 可以各自有一条执行纤维。`Session.shell` 在 session 里跑一条命令，结束时写成一条 synthetic 用户消息。
- **Worktree。** `Worktree.create`（`packages/core/src/worktree.ts`）要求本地环境。它读项目行，加载该目录上的策略插件，选出 `settings.selected` 策略，在目标目录下生成一个不冲突的子目录，再调用策略去创建。元数据进 `WorktreeTable`（project、directory、strategy）。注释写明：发现逻辑可以认领没有主人的行，但不能覆盖另一种策略的所有权。这是 Git worktree（或可替换策略）级别的隔离，不是容器沙箱。
- **Subagent。** `session/subagent-job.ts`、`execution/subagent-report.ts`、`runner` 里的深度限制，说明一轮对话可以派出子代理。编排在同一个运行时里，不跨多种外部 CLI。
- **状态。** `SessionExecution` 记录本进程正在跑哪些 session，`interrupt` 接受打断，`awaitIdle` 等到结束。位置有 `Fresh`、`Continue`（停在某一步）、`BetweenTurns`。

缺的是“统一包装多种桌面/CLI Agent”和“任务板上的任务态”。状态是会话和步骤，不是跨人的工单。

### 关键路径

```
Session.prompt
  -> SessionPrompt.prepare
  -> SessionRevert.commit          若有暂存的回滚
  -> inbox.admit
  -> SessionExecution.wake
       -> SessionRunner.drain      packages/core/src/session/runner/index.ts
            -> SessionStep.attempt packages/core/src/session/runner/step.ts

Worktree.create                   packages/core/src/worktree.ts
  -> load strategies for the project directory
  -> strategy.create(directory, name)
  -> insert WorktreeTable
```

### 伪代码

```
function prompt(sessionID, input):
  session = get(sessionID)
  require open
  item = prepare(session, input)          // interruptible
  if session has a staged revert: commit it
  admit item into the inbox
  execution.wake(sessionID)

function drain(session, at):
  reach = steer-only when continuing a step, else also queued prompts
  take inbox items up to that reach
  loop steps:
    outcome = SessionStep.attempt(model, tools, snapshot)
    if needs continuation: another step
    if retry: SessionRunnerRetry
    if overflow: compact, then continue
  return Complete or Moved (execution must resume at another location)
```

## 2 模型/Agent 网关与长任务协调：部分涉及

没有统一的对外代理，也没有把 Anthropic 请求改写成别家协议的网关进程。模型调用走 `LLMClient`，provider 配置在 `provider.ts` 和 `model-resolver.ts`。

长任务在会话执行这一层是认真做的。`session/execution.ts` 的注释写明：开始执行时，把“这一轮还在飞”写成 durable intent，和 started 事件同一事务。正常结束会释放。进程因为关机被打断时保留 claim，下次 server 起来可以接着跑。`Session.resume` 再次 `execution.resume`。`Session.compact` 把压缩登记进 inbox，再 wake。

`SessionRunner.drain` 的返回值可以是 `Moved` 或 `Reloaded`，表示必须换一个 Location 再继续。这是运行时的 checkpoint：进度在 session 历史和 inbox 里，不在一个外部任务表里。

`SessionStep.attempt` 在本地工具执行前做 snapshot（`Snapshot.Service`），工具被打断时写入固定的 aborted 结果。一步之内的模型错误交给 `SessionRunnerRetry`。

所以：单 agent 的回合可以跨进程恢复；没有多模型网关，也没有把结果收回另一套任务系统。

### 伪代码

```
function execution.resume(sessionID):
  if this process already runs it: join
  claim "turn in flight" in the same transaction as the started event
  drain from Fresh, or from Continue at the stored step
  on clean finish: release claim
  on shutdown interrupt: keep the claim for the next process
```

## 3 多模型路由、配额与 token 成本：部分涉及

`resolveModel`（`packages/core/src/model-resolver.ts`）按 session 和配置选出具体模型。`Session.switchModel` 可以在会话中途换模型。`usage-limits.ts` 提供 `UsageLimits` 服务，拿不到限额时是 `UnavailableError`。`session/usage.ts` 和 `SessionStats` 把一轮的 token 记在会话上。`runner/step.ts` 在一步结束时用 `SessionUsage`。

没有：

- 同一模型名后面挂多份部署再做 least-busy 或最低成本
- provider 级预算和 Redis 计数
- 失败后自动换一个订阅账号

重试是同一次步骤里的 `SessionRunnerRetry`，针对上下文溢出、暂时错误，不是账号池 failover。

因此是部分涉及：有模型选择、用量和限额读取，没有多部署路由和成本账本。

## 4 Agent 运行时与 Skills/MCP：涉及

这是 OpenCode 最值得读的一条。

### 配置

`packages/core/src/config.ts` 和 `v1/config/` 描述 agent、provider、MCP。`v1/config/mcp.ts` 把 MCP server 分成 `Local` 和 `Remote`，远程可以带 OAuth（本篇不展开 OAuth 流程）。`v1/config/agent.ts` 是 agent 模式的 schema。`provider.ts` 的 `Info` 来自 schema 包，列出可用模型和端点。

一次 step 的模型由 `SessionRunnerModel.Resolved` 固定。工具表来自 `Tool` 服务，其中包含内置工具和插件工具。

### Skills

`packages/core/src/skill.ts` 定义技能从哪来：目录、URL、内嵌，或 MCP。`locate` 看 `SKILL.md` 在磁盘上还是只在 `skill://<id>/` 虚拟路径下。`SkillDiscovery` 负责安全的相对路径。加载失败分三类：`Unavailable`、`Mismatch`（大小、digest 或 frontmatter 和列表不符）、`NotConfirmed`（MCP server 没有确认这个 URI）。

`Origin` 带 `version`，任一文件变化版本就变。这是套件版本的落点。

会话里激活技能走 `Session.skill`：`SessionSkill.get` 取出正文，发布 `SessionEvent.Skill.Activated`，然后 `execution.resume`，让模型在下一轮看到这段内容。工具侧的入口是 `packages/core/src/tool/plugin/skill.ts`，名字就是 `skill`。

### MCP

`packages/core/src/mcp/client.ts` 的 `connect` 建立一条连接。stdio 服务器通过 location 的 `Environment` 启动，因此跑在该 location 的 shell 所在的机器上，不一定是主机。协议可以是 `legacy`、`auto`，或显式版本。`ConnectOptions` 里实验性的 `skills: true` 会声明 MCP Skills，并在 server 提供时露出 `Connection.skills`。`events: true` 类似，对应 MCP Events。

连接的生命周期跟 Effect scope：scope 关闭，传输和拉起的进程一起拆掉。

工具变化用 list-changed 回调通知，消费者在 connect 之后再注册。现代连接由 SDK 自己打开订阅流。

### 多 Agent

子代理是同一运行时里的嵌套 session / job，不是另一个产品。`subagent-depth` 限制递归。父回合通过 `subagent-report` 收回结果。这比“多个 CLI 并排”更接近库内的编排。

### 关键路径

```
config (agent, provider, mcp)
  -> MCP connect                         packages/core/src/mcp/client.ts
  -> Skill discovery and Session.skill   packages/core/src/skill.ts
  -> Session.prompt -> SessionRunner.drain -> SessionStep.attempt
       -> LLMClient.stream
       -> tools, including the skill tool
```

### 伪代码

```
function connect MCP server(target):
  spawn via the location environment when transport is stdio
  negotiate protocol (auto, legacy, or a pinned version)
  if skills capability requested and the server offers it:
    expose Connection.skills
  return connection bound to the calling scope

function activate skill(session, skillID):
  body = SessionSkill.get(session, skillID)   // disk SKILL.md or skill:// or MCP
  publish Skill.Activated with the text
  execution.resume(session)                    // the next step sees it
```

## 结论

OpenCode 是学“一个 coding agent 的运行时”的样本：inbox、可恢复的 execution claim、步骤、工具、skill 和 MCP 在同一条链上。工作台要看 Orca 和 cmux，订阅池和计价要看 Magpie 和 LiteLLM，协议本身要看 MCP 那一篇。
