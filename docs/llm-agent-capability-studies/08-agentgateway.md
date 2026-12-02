# agentgateway

仓库：[agentgateway/agentgateway](https://github.com/agentgateway/agentgateway)，快照 `main` @ `fe93af0217af`。

agentgateway 是用 Rust 写的代理，面向 AI Agent 和 MCP server。数据面在 `crates/agentgateway`。本篇只写 ingress、协议和路由。授权、RBAC、API key 的允许列表只在路径上被调用到时点名，不展开规则怎么配。

## 项目定位与边界

它坐在客户端和上游之间：LLM 请求按路径认出操作类型，再按具体模型或虚拟模型选后端；MCP 请求按后端组转发到一个或多个上游，把工具、资源和 task 标识改写成下游可见的名字。

它不是工作台，不启动 Agent 进程，也不保存编码任务。长连接只为了 MCP 会话和 HTTP 流，不是 job checkpoint。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 不涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 部分涉及 |
| 4 Agent 运行时与 Skills/MCP | 部分涉及 |

## 1 多 Agent 工作台编排：不涉及

仓库没有终端、workspace、Git worktree 或任务状态。多个“agent”在这里是被代理的上游后端，不是被编排的 CLI。

## 2 模型/Agent 网关与长任务协调：部分涉及

### Ingress 与协议：涉及

LLM 入口在 `crates/agentgateway/src/llm/model_router.rs`。

`classify_route` / `classify_operation` 用路径判断这是哪一种操作。`serving_endpoint` 把真实路径收成模板，供 trace 使用。`ModelRouter::trace_path` 在选模型之前就记下对外的 serving path；如果 HTTPRoute 已经剥掉前缀，它用 `OriginalUrl` 把前缀拼回去。

`ModelRouter::resolve` 的顺序：

1. 若配置了 `path_prefix`，剥掉后再继续。对不上就 404。
2. Responses WebSocket 直接 405，提示改用 HTTP POST。
3. 模型列表请求走 `model_list_response`，不选后端。
4. `requested_model` 从 body、multipart 或路径里取出模型名。
5. 名字若等于某个 `VirtualModelRoute`，进入 `resolve_virtual_model`。
6. 否则 `resolve_concrete_model`，在 `models` 里找具体后端，并按需要改写 body 里的模型名（`rewrite_body_model`）。

客户端原来的名字放进请求扩展 `OriginalModel`。`OriginalModel::record` 只在还没有记录时写入，避免后面的改写覆盖客户端真正发送的名字。注释说明这是给请求日志和成本查询用的。

虚拟模型的路由枚举是 `VirtualModelRouting`：

- `Weighted`：一组 `WeightedTarget`
- `Failover`：一个 backend，外加按优先级排列的目标模型名（这些名字用于描述虚拟模型）
- `Conditional`：按条件选择
- `Callout`：交给 `router_callout`

本次读了 `resolve` 的前半和这个枚举，没有逐行打开 failover 失败后的下一次尝试。可以确定的是：failover 是虚拟模型的一种路由策略，发生在入口代理里，单位是后端引用，不是订阅账号。

MCP 入口在 `crates/agentgateway/src/mcp/router.rs` 的 `App::serve`。它从 store 读 binds，把 `McpBackend` 的每个 target 解成具体 backend，合并 target 上的策略，组成 `McpBackendGroup`。单目标、且是 GET/OPTIONS 的 well-known 请求，可以在 `should_passthrough` 里直接转到上游，避免绕进会话逻辑。DNS rebinding 保护打开且请求不是 localhost 时，不允许走这条捷径。

传输分两支：`mcp/sse.rs` 的 `LegacySSEService`，和 `mcp/streamablehttp.rs` 的 `StreamableHttpService`。`serve` 里对两种 future 的大小有明确上限，避免状态意外跨 await 变大。

### 长任务：不涉及

没有任务派发和结果回收。MCP task 标识会被改写（见第 4 条），那是协议转发，不是代理自己执行任务。

### 关键路径

```
HTTP request
  -> ModelRouter::resolve          crates/agentgateway/src/llm/model_router.rs
       -> classify path
       -> virtual model or concrete model
       -> rewrite body model
       -> proxy to the chosen backend

MCP request
  -> App::serve                    crates/agentgateway/src/mcp/router.rs
       -> resolve each target backend
       -> LegacySSEService or StreamableHttpService
       -> Relay                     crates/agentgateway/src/mcp/handler.rs
```

### 伪代码

```
function resolve(request):
  strip llm path prefix or reject
  if responses websocket: 405
  if this is GET /models: return the catalog the caller may see
  name = model field in the body or path
  remember OriginalModel(name)
  if name is a virtual model:
    pick Weighted, Failover, Conditional, or Callout target
    rewrite the body to the concrete model name
  else:
    find the concrete ModelRoute and its backend
  return the backend to the proxy
```

## 3 多模型路由、配额与 token 成本：部分涉及

路由有了：具体模型一条 `ModelRoute`，虚拟模型可以加权、条件、failover 或 callout。路径级的 `ModelVisibility` 决定模型在列表里是否可见。本次看到 `model_authorized` 和 `api_key_model_authorized` 两个函数，它们在选路前过滤模型。规则内容属于授权，这里不写。

配额和 token 账本没有在已读文件里出现。`OriginalModel` 的注释说名字可以留给成本查询，查询本身不在 `model_router.rs`。`crates/agentgateway/src/llm/policy/` 里是内容安全、PII 和 guardrail，不是预算。

因此：选路涉及；配额、单价和 spend ledger 不涉及。

## 4 Agent 运行时与 Skills/MCP：部分涉及

没有 agent 配置目录，也没有本地 skill 安装器。

MCP 聚合是这一条里实在的部分。`RelayInputs::build`（`mcp/handler.rs`）为一次请求构造 `Relay`。上游连接可以复用会话上一个 `Relay` 的 `upstreams`，目标和策略始终来自这次输入。

出站消息在回到下游之前被改写：

- `rewrite_resource_messages` 给资源名加上 target 前缀，避免两个上游撞名。
- `rewrite_task_messages` 同样处理 task id（`task_id()` 用 target 和可选的默认名做前缀）。
- `GetSkillResult` 走 `rewrite_skill`，把 skill URI 改成下游能区分来源的形式。

`duplicate_names` 用来发现开启前缀之前就已经冲突的名字。`prefix_mode` 在 `McpBackend` 上，由 `App::serve` 放进 `McpBackendGroup`。

这就是“多上游 MCP 收成一个下游会话”：主机只连 agentgateway，网关维持到各个 server 的会话，并把工具、资源、skill、task 的标识空间隔开。失败模式 `failure_mode` 决定一个上游挂了是整组失败还是跳过，具体分支在 `serve` 后半，本次没有逐行摘录。

Agent 运行时仍然在网关外面。OpenCode 或别的主机把 MCP URL 指到这里，对话循环不经过这些 crate。

### 伪代码

```
function serve MCP backend group(request):
  targets = resolve each McpTarget to a concrete backend
  relay = RelayInputs.build(request context, previous session relay)
  stream = sse or streamable HTTP handler
  for each upstream message:
    prefix resource URIs, skill URIs, and task ids with the target name
  return the rewritten stream to the downstream client
```

## 结论

agentgateway 适合学入口代理：一条 LLM 路径如何在改写模型名之前记住客户端原名，一个 MCP 后端组如何把多个 server 的工具和 task 收成一个会话。它不替代 Magpie 的订阅额度，也不替代 LiteLLM 的单价账本，更不替代 Orca 或 Multica 的工作台。授权相关的代码在 `mcp/auth.rs` 和各 policy 目录里，本篇故意没有往下写。
