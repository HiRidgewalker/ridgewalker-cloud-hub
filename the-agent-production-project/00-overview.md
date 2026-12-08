# LLM / Agent 能力对照

这份材料给准备做 AI 平台全栈（多 Agent 工作台、模型/Agent 网关、Skills 与 MCP）的人用。每一篇都按同一份清单，对照一个开源项目的**真实源码**，标出它实现了什么、只碰到了哪一段、以及明确没做的是什么。

认证、SSO、RBAC、审批流不在范围内。`agentgateway` 只写 ingress、协议和路由。

阅读时的代码快照（2026-12-02，浅克隆默认分支的 HEAD）：

| 项目 | 仓库 | 分支 | 提交 |
| --- | --- | --- | --- |
| Orca | [stablyai/orca](https://github.com/stablyai/orca) | `main` | `87a745a13701` |
| Multica | [multica-ai/multica](https://github.com/multica-ai/multica) | `main` | `d24fa0daa9b8` |
| cmux | [manaflow-ai/cmux](https://github.com/manaflow-ai/cmux) | `main` | `62b61b7593d3` |
| Magpie | [yetone/magpie](https://github.com/yetone/magpie) | `main` | `8913c77330d1` |
| LiteLLM | [BerriAI/litellm](https://github.com/BerriAI/litellm) | `main` | `4b63c503fc9a` |
| OpenCode | [anomalyco/opencode](https://github.com/anomalyco/opencode) | `dev` | `cbd2fca4eada` |
| MCP 规范 | [modelcontextprotocol/modelcontextprotocol](https://github.com/modelcontextprotocol/modelcontextprotocol) | `main` | `d1671b88867e` |
| MCP 参考服务器 | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | `main` | `b502fd9fc711` |
| agentgateway | [agentgateway/agentgateway](https://github.com/agentgateway/agentgateway) | `main` | `fe93af0217af` |

OpenCode 的默认分支是 `dev`，不是 `main`。

## 能力清单

1. **多 Agent 工作台编排**：统一包装 CLI 或桌面 Agent；多会话并行托管；工作区隔离（Git worktree 或轻量沙箱）；任务状态感知。
2. **模型/Agent 网关与长任务协调**：本地 daemon 或统一代理；抹平各 Agent 的配置差异；多模型协议转换；路由与故障转移；长任务派发、状态跟踪、checkpoint/resume、结果回收。
3. **多模型路由、配额与 token 成本可观测**。
4. **Agent 运行时与 Skills/MCP**：底层配置机制；套件托管、版本与配置注入；多 Agent 编排。

判定只用三档：**涉及**、**部分涉及**、**不涉及**。一条能力里如果网关做全了、长任务编排没做，记为部分涉及，正文里分开写。

## 覆盖矩阵

| 项目 | 1 工作台编排 | 2 网关与长任务 | 3 路由、配额、成本 | 4 运行时与 Skills/MCP |
| --- | --- | --- | --- | --- |
| [Orca](./01-orca.md) | 涉及 | 部分涉及 | 部分涉及 | 涉及 |
| [Multica](./02-multica.md) | 涉及 | 涉及 | 部分涉及 | 涉及 |
| [cmux](./03-cmux.md) | 部分涉及 | 部分涉及 | 部分涉及 | 不涉及 |
| [Magpie](./04-magpie.md) | 不涉及 | 部分涉及 | 涉及 | 部分涉及 |
| [LiteLLM](./05-litellm.md) | 不涉及 | 部分涉及 | 涉及 | 部分涉及 |
| [OpenCode](./06-opencode.md) | 部分涉及 | 部分涉及 | 部分涉及 | 涉及 |
| [MCP](./07-mcp.md) | 不涉及 | 部分涉及 | 不涉及 | 涉及 |
| [agentgateway](./08-agentgateway.md) | 不涉及 | 部分涉及 | 部分涉及 | 部分涉及 |

读这张表时的主线：

- **工作台与隔离**：Orca 和 Multica 最完整。Orca 在桌面里并行拉起多种 CLI Agent，并用 Git worktree 隔开工作区。Multica 用本机 daemon 领取任务，再为任务建 worktree。cmux 提供并行终端面和通知，coderouter 只是把若干 CLI 指到远端订阅路由。OpenCode 自己就是一个 coding agent，有 session 和 worktree，不负责把别人的 CLI 装进同一块工作台。
- **网关与协议**：Magpie 是本地订阅池网关，协议转换和账号级 failover 最清楚。LiteLLM 的 `Router` 把选路交给 Rust core，Python 侧留下预算、计价和 spend 事件。agentgateway 是进程内的 agent/MCP 入口代理，虚拟模型可以加权、条件或 failover。这三家都不是“把一个编码任务从派发跟到 checkpoint 再收结果”的系统。
- **长任务**：Multica 的 `Daemon.runBatchPoller` → `runTask` 是这条线的主样本（领取、准备环境、恢复 session、收结果）。MCP 的 Tasks 只是协议里的可轮询状态机。OpenCode 用 session inbox 和 execution claim 把一轮对话做成可恢复的本地执行。
- **配额与成本**：LiteLLM 和 Magpie 最强。LiteLLM 有部署级预算和 `completion_cost` / spend event。Magpie 在选路时就把额度用尽的 key 和账号排到后面，并把每次调用写入 usage ledger。
- **Skills / MCP**：先读 MCP 规范和参考服务器，再读 OpenCode 怎么发现 skill、连接 MCP。Orca 把 skill 包安装进各个 provider 的目录，并在启动时注入 MCP server 列表。agentgateway 的 `Relay` 把多个上游 MCP 收成一个下游会话。LiteLLM 是 MCP 客户端加上对各家 Skills API 的转发，不是 agent 运行时。

## 建议阅读顺序

按岗位要补的能力读，不必按文件名顺序。

1. 先读本页矩阵，标出自己已经熟的格子。
2. **工作台**：`01-orca.md` → `02-multica.md` → `03-cmux.md`（看它停在终端面和通知）→ `06-opencode.md` 的 session / worktree 一节（单 agent 内部的并行与隔离）。
3. **网关**：`04-magpie.md` → `05-litellm.md` → `08-agentgateway.md`。三家分别对应“本地订阅池”“多部署 Router + 成本”“集群入口上的模型与 MCP 路由”。
4. **长任务**：回到 `02-multica.md` 的 daemon 循环，对照 `06-opencode.md` 的 `SessionExecution`，再看 `07-mcp.md` 里 Tasks 为什么只是协议、不是调度器。
5. **Skills / MCP**：`07-mcp.md` → `06-opencode.md` → `01-orca.md` 的 skill 放置与 MCP host list → `08-agentgateway.md` 的 MCP relay。Magpie 和 LiteLLM 的第 4 条是“把目录或协议接到网关上”，放在最后对照。

## 文档约定

每篇结构相同：项目定位与边界、四条能力的覆盖表、涉及或部分涉及时的实现与关键路径和伪代码、不涉及时的明确说明、结论。

伪代码按读到的控制流缩写，不是仓库里的源码。函数名、类型名和路径保持原文。没有打开的文件会写明，不补想象中的行为。
