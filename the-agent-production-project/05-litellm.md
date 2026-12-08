# LiteLLM

仓库：[BerriAI/litellm](https://github.com/BerriAI/litellm)，快照 `main` @ `4b63c503fc9a`。

LiteLLM 是面向很多供应商的 AI Gateway：用 OpenAI 或对方原生格式调用上百种 API，并做成本、负载均衡和日志。当前仓库的 README 把核心描述成 Rust core 加 Python SDK。

## 项目定位与边界

这份源码教的是**模型调用的路由、重试、预算和记账**。它不托管终端，不建 worktree，也不跑 coding agent 的对话循环。

Proxy 进程可以长期运行，但那是 HTTP 网关进程，不是 Multica 那种任务 daemon。认证、虚拟密钥的权限模型不在本篇；下面只在“花费记在哪次调用上”时提到 key 的标识字段。

Rust 实现位于 `litellm/router_rust/`。本次核对了 Python 入口和仍留在 Python 里的预算、计价、MCP 客户端、Skills API、A2A 封装，**没有逐行打开 Rust 的 fallback 循环**。凡是只在 Rust 里的步骤，文中会标明。

## 能力覆盖表

| 能力 | 判定 |
| --- | --- |
| 1 多 Agent 工作台编排 | 不涉及 |
| 2 模型/Agent 网关与长任务协调 | 部分涉及 |
| 3 多模型路由、配额与 token 成本 | 涉及 |
| 4 Agent 运行时与 Skills/MCP | 部分涉及 |

## 1 多 Agent 工作台编排：不涉及

没有会话面板、没有 Git worktree、没有“同时看管多个 CLI”的运行时。调用方是任何能发 HTTP 或调用 Python SDK 的程序。Agent 如果要用 LiteLLM，是它自己把 base URL 指过来，LiteLLM 不负责启动它。

## 2 模型/Agent 网关与长任务协调：部分涉及

### 模型网关：涉及

`litellm/router.py` 模块文档写得很直接：`Router` 自己不做路由。它用 `router_config.py` 建配置，用 `router_core.make_core` 建成 `RouterCore`，然后把每个端点委托给 core。类型检查期的 `Router` 继承 `RustCore`。运行时端点由 `litellm/router_rust/invoke/endpoints.py` 提供（这条路径来自 `router.py` 的注释，本次没有打开该文件）。

构造参数里和可靠性相关的部分都在 `_router_init` 的签名上，可以当成网关的能力清单：

- `fallbacks`、`default_fallbacks`、`context_window_fallbacks`、`content_policy_fallbacks`
- `num_retries`、`retry_policy`、`allowed_fails`、`cooldown_time`
- `routing_strategy`，默认 `simple-shuffle`；文档列出的还有 least-busy、usage-based、latency-based、cost-based
- `routing_groups`：一组模型名用自己的策略
- `max_fallbacks`，默认最多 5 次
- `enable_weighted_failover`：在 simple-shuffle 下，一次可重试失败会先在同组里重新加权挑选，再跨组 fallback
- `enable_mid_stream_fallback_continuation`：流已经吐出普通文本后断开，可以改到支持 assistant prefill 的部署上续写，而不是整段重来
- `fallback_budget_check`、`fallback_rate_limit_check`：跨组 fallback 之前再查一次预算和速率

这些是 Python 表面的契约。选路和重试的循环在 Rust core 里。Python 树里仍有 `litellm/router_strategy/`（`lowest_cost.py`、`lowest_latency.py`、`least_busy.py`、`simple_shuffle.py` 等），各自实现 `get_available_deployments`。在 core 迁移之后，它们还是不是热路径，要以 `router_rust` 为准；本次不能把这些 Python 函数说成 `acompletion` 的当前实现。

协议差异由各 `litellm/llms/<provider>` 适配器吸收。调用方用统一的 `completion` / `acompletion`，core 再选一个 deployment 的 `litellm_params.model`（例如 `azure/...`）。这就是“抹平配置”：别名 `model_name` 对多份部署，每份部署自带 key、base 和版本。

### 长任务：只碰到后台响应和 A2A，不是任务系统

`spend_event.py` 里有 `BackgroundResponseSettlement`，花费可以等一次后台响应结束再结算。这是计费上的延迟结算，不是 checkpoint。

`litellm/a2a_protocol/main.py` 用 A2A SDK 发消息，并接上 LiteLLM 的 logging。`providers/` 下有 Bedrock AgentCore、Langflow、Pydantic AI、watsonx Orchestrate 的转换。本次读了文件头，没有跟完一次 agent 任务的状态机。可以确定的是：A2A 在这里是另一种上游协议，有自己的 cost calculator（`a2a_protocol/cost_calculator.py`），不是工作台的任务队列。

没有本地 daemon 去领取编码任务，也没有 resume 一个 Agent 会话。

### 关键路径

```
Router.__init__  (_router_init 的参数)
  -> build_router_config
  -> make_core(config, host)          litellm/router_core.py
  -> Rust core 实现 acompletion / completion / responses / ...

成功之后（proxy）:
  Logging.async_success_handler
    -> build_spend_event              litellm/proxy/spend_tracking/spend_event.py
    -> DBSpendUpdateWriter / 计数器
```

### 伪代码

```
function acompletion(model, messages, stream):
  # 以下选路发生在 Rust core，Python 只声明策略
  config = deployments aliased as model, plus fallbacks and cooldown
  deployment = core.select(model, routing_strategy, pre-call checks)
  loop attempt in retries then same-group failover then cross-group fallbacks:
    if fallback_budget_check or rate limit check rejects this target: skip
    try:
      response = translate and call deployment
      if stream breaks after plain text and mid-stream continuation is on:
        continue on a deployment that supports prefill
      return response
    except retryable:
      cooldown deployment after allowed_fails
  raise last error
```

上面的循环是根据 `Router` 文档字符串整理的契约，不是从 Rust 源码逐行翻译的。

## 3 多模型路由、配额与 token 成本：涉及

这是 LiteLLM 最值得读的一条。

**选路。** 策略名挂在 `Router` 上，也可以按 `routing_groups` 分组。同名 `model_name` 的多条 deployment 是负载均衡的单位。`session_affinity` 可以把一把用户 key 钉在某个 deployment 上；`session_affinity_repin_on_failover` 允许在冷却或超 rpm/tpm 之后改钉。健康检查由 `enable_health_check_routing` 和后台检查间隔控制。具体挑选函数在 Rust core；Python 策略文件展示了以前（或仍被插件使用）的算法形状，例如 `lowest_cost.async_get_available_deployments`。

**预算。** `router_strategy/budget_limiter.py` 的 `RouterBudgetLimiting` 是一个 `CustomLogger`。初始化时读 `provider_budget_config`，并为 deployment、tag 建预算。花费增量先进内存队列，再 `periodic_sync_in_memory_spend_with_redis` 刷到 Redis。`budget_window_seconds` 用预算周期的字符串算窗口。跨组 fallback 前的 `fallback_budget_check` 可以拒绝已经超预算的目标。

**计价。** `cost_calculator.completion_cost` 根据响应、模型、区域、图片张数、service tier、数据驻留和自定义单价算出一次调用的费用。`cost_per_token` 是更细的拆分。价格表是仓库根上的 `model_prices_and_context_window.json`（体积很大，本次没有逐条核对）。

**记账。** Proxy 路径上，推理 worker 在 `standard_logging_object` 已经带上费用之后调用 `build_spend_event`。事件里有身份、耗时、usage、工具名，以及可选的 prompt/response。注释写明：请求正文默认不进事件，只有 spend log 配置成保存 prompt 时才带上。`hooks/rust_spend_logger.py` 和 `rust_spend_counters.py` 是 Rust 侧计数器的 Python 接口。

调用关系：

```
deployment call finishes
  -> completion_cost / 日志对象里的 response_cost
  -> build_spend_event
  -> spend counters and spend log rows
RouterBudgetLimiting 在回调里把同一笔费用累进 provider/deployment/tag 窗口
```

## 4 Agent 运行时与 Skills/MCP：部分涉及

LiteLLM 不是 agent 运行时。没有 session、没有 tool loop 的产品形态（`tool_loop.py` 是库里的辅助，本次没有把它当成编排器来读）。

**MCP。** `litellm/mcp_client/client.py` 开头写明：Proxy 用这个客户端去连别的 MCP server。它使用官方 Python SDK 的 `ClientSession`，传输包括 stdio、SSE 和 streamable HTTP。工具列表和调用在 `mcp_client/tools.py`。这是“网关充当 MCP 客户端”，上游 server 仍是别人的进程。

**Skills。** `litellm/skills/main.py` 是 Skills API 的入口：create、list、get、delete，默认打到 Anthropic 的 `/v1`，也允许 `custom_llm_provider="litellm"` 走自己的 handler。类型来自 `litellm.types.llms.anthropic_skills`。这里管理的是供应商的 skill 资源，不是把一份 `SKILL.md` 注入某个本地 Agent 的工作目录。

**A2A。** 见第 2 条。它让网关能把消息交给外部 agent 运行时，LiteLLM 自己仍不宿主这些运行时。

没有多 Agent 编排器。多个调用并发是 HTTP 层面的事。

### 伪代码

```
function proxy sees a tool call that is backed by MCP:
  session = MCP client connect(stdio | sse | streamable-http)
  result = session.call_tool(name, args)
  return result as the model tool result

function skills.list(provider):
  translate to that provider's skills API
  return ListSkillsResponse
```

## 结论

LiteLLM 是学“多部署模型网关怎么做可靠性、预算和单价”的样本。读的时候先抓住 `Router` 的参数和 `build_spend_event`，再按需下到 `router_rust`。不要在这里找工作台或本地 Agent 会话；那是 Orca、Multica 和 OpenCode 的事。MCP 在这里只是网关去连上游 server 的客户端。
