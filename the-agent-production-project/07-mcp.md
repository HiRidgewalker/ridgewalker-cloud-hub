# MCP：协议与参考服务器

这一篇把两份仓库合成一个能力来源：

- 规范：[modelcontextprotocol/modelcontextprotocol](https://github.com/modelcontextprotocol/modelcontextprotocol)，快照 `main` @ `d1671b88867e`
- 参考实现：[modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers)，快照 `main` @ `b502fd9fc711`

规范正文在 `docs/specification/`。下文以 **2025-11-25** 为准，因为 Tasks 从这一版进入规范，并且参考服务器的文件系统入口同时兼容这一代和更新的无握手模式。`schema/2026-07-28` 和 `docs/specification/2026-07-28`、`draft` 是更新的快照，行为以对应目录为准，不要把 2025-11-25 的句子直接套到 draft 上。

## 项目定位与边界

MCP 是主机、客户端、服务器之间交换上下文的协议，基于 JSON-RPC。它规定会话怎么建立、工具和资源怎么声明、长请求怎么被包成可轮询的 task。它不包含工作台、模型网关、配额或 token 计价。

参考服务器 README 写明：它们是教学用的参考实现，不是生产级产品。社区服务器的目录在 MCP Registry，不在这份仓库里。

授权（`basic/authorization.mdx`）不在本篇。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 不涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 不涉及 |
| 4 Agent 运行时与 Skills/MCP | 涉及 |

## 1 多 Agent 工作台编排：不涉及

规范里的 Host 可以创建多个 Client，每个 Client 对一个 Server 有一条有状态会话（`docs/specification/2025-11-25/architecture/index.mdx`）。这是进程内的连接拓扑，不是并行托管多个 coding agent，也没有 Git worktree 或任务板。

隔离原则是：server 看不到完整对话，也看不到其他 server；主机负责聚合上下文。这和“每个 Agent 一个工作区”不是同一件事。

## 2 模型/Agent 网关与长任务协调：部分涉及

没有 daemon，没有代理，没有协议翻译，没有 failover。

有的是 **Tasks**（`docs/specification/2025-11-25/basic/utilities/tasks.mdx`）。文档标明该能力在 2025-11-25 引入，仍是实验性的。

要点：

- 请求方（client 或 server）给请求加上 task，接收方执行并生成 task ID。
- Task 是包在原请求外面的持久状态机，供请求方轮询和延后取结果。
- 谁支持哪些请求，在 initialize 的 `tasks` capability 里声明。例如 server 可以声明 `tasks.list`、`tasks.cancel`、`tasks.requests.tools.call`。
- 请求方负责并发和轮询；接收方决定哪些方法可以包进 task，并管理生命周期。

这解决的是“一次 MCP 调用太慢，不要堵在一条 JSON-RPC 响应上”。它不派发编码任务，不跟踪 Git 分支，也没有 checkpoint 文件。OpenCode 或 Multica 若要做长工具调用，可以对齐这套状态机；调度器仍是它们自己的。

生命周期的其余部分在 `basic/lifecycle.mdx`：第一条消息必须是 `initialize`，协商协议版本和 capabilities，然后客户端发 `initialized` 通知，之后才是普通操作，最后断开连接。

### 伪代码

```
client -> server: initialize { protocolVersion, capabilities.tasks, clientInfo }
server -> client: initialize result { protocolVersion, capabilities.tasks }
client -> server: initialized

client -> server: tools/call with a task augmentation
server -> client: task id, not the final tool result
client -> server: tasks/get or tasks/list until a terminal status
client -> server: fetch the result
```

参考服务器里，filesystem 的启动注释写到它同时应答 2026-07-28 的 `server/discover`（无握手）和 2025 年代的 initialize。那是传输兼容，不是第二种网关。

## 3 多模型路由、配额与 token 成本：不涉及

规范和参考服务器都不选模型、不计 token、不做配额。Sampling（`client/sampling.mdx`）允许 server 请客户端代为调用模型，计费仍在客户端所接的模型供应商那边。本篇没有展开 sampling 的参数。

## 4 Agent 运行时与 Skills/MCP：涉及

MCP 不是 agent 运行时。它是运行时用来接工具和上下文的协议。这一条“涉及”，指的是套件与注入机制，不是对话循环。

### 架构

`architecture/index.mdx`：

- Host 创建并管理多个 Client，做权限、生命周期和采样协调。
- 每个 Client 对一个 Server 一条会话，负责协商和双向路由。
- Server 暴露 resources、tools、prompts，彼此隔离。

能力在 initialize 时声明。没声明的功能，对方不能调用。这就是“配置注入”的协议形态：客户端配置里写 server 命令或 URL，连上之后以 capability 为准，而不是猜对方会什么。

### 工具

`server/tools.mdx`：工具由模型侧发起，每个工具有名字和输入 schema。Server 必须声明 `tools` capability。规范建议人可以拒绝调用，但那是主机 UI 的事，不是协议里的审批流。参考服务器用工具演示文件、Git、抓取网页等能力。

### 参考服务器怎么接上协议

`servers` 仓库的 `src/` 目前保留七个参考服务器：everything、fetch、filesystem、git、memory、sequentialthinking、time。README 说明其余服务器已归档到 `servers-archived`。

Filesystem 是最清楚的启动路径。`src/filesystem/index.ts`：

- `resolveAllowedDirectories` 把命令行上的目录展开、`realpath`，同时保留原始路径和解析后的路径，这样 macOS 上 `/tmp` 和 `/private/tmp` 都能匹配。
- `main` 只在该文件是进程入口时运行。
- 默认用 SDK 的 `serveStdio`，把 `createServer()` 挂到 stdio。注释写明同一个工厂要同时服务 2026-07-28 客户端（`server/discover`，无握手）和 2025 年代客户端（initialize，然后 Roots）。
- `--transport streamable-http` 改走 `startHttpServer`。HTTP 模式下 Roots 到不了服务器，目录必须在命令行给出。

调用关系：

```
npx 或 node src/filesystem/index.ts -- <allowed dirs>
  -> resolveAllowedDirectories
  -> createServer()                  src/filesystem/server.ts
  -> serveStdio 或 startHttpServer
```

Git、memory、fetch 是同一模式的其他工具面：一个进程，一种传输，一组 tools/resources。它们不互相编排，组合发生在主机里。

### 和 Skills 的关系

2025-11-25 的基础材料把 prompts、resources、tools 当作 server 的原语。更新的协议（filesystem 注释里的 2026-07-28，以及 OpenCode `ConnectOptions.skills` 所声明的实验性 MCP Skills）把 skill 也放进会话。本篇没有逐条核对 2026-07-28 schema 里 skill 的字段。学注入时，把“主机配置启动哪几个 server”和“server 在 capability 里声明自己有工具或 skill”分成两层。

### 伪代码

```
function serveFilesystem(argv):
  dirs = resolveAllowedDirectories(argv.paths)
  server = createServer(dirs, readOnly flags)
  if argv.transport == streamable-http:
    startHttpServer(server, endpoint)
  else:
    serveStdio(server)     # answers both old initialize and newer discover

function host starts a session:
  for each configured server:
    client = connect(transport)
    negotiate capabilities
  model sees the union of tools the host chose to expose
```

## 结论

读 MCP 是为了知道后面几篇里的“注入”落在什么合同上：initialize、tools、以及实验性的 tasks。参考服务器，尤其是 filesystem 的双协议入口，用来看一份实现如何同时满足两代客户端。工作台、网关和计价都不在这两份仓库里。
