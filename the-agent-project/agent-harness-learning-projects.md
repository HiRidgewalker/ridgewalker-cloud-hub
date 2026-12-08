# Agent Harness 学习项目调研

调研日期：2026-12-08。语言优先级：Python，其次 TypeScript。

本次依据项目教程、目录结构和关键源码抽查整理，尚未进行完整运行测试。章节、行数和实现边界对应调研时可见的版本。

## 推荐结论

建议选定一个主教程，再用两个小项目补齐缺口：

| 项目 | 语言 | 学习用途 |
| --- | --- | --- |
| [shareAI-lab/learn-claude-code](https://github.com/shareAI-lab/learn-claude-code) | Python | 主教程：逐章学习 loop、工具、权限、上下文、任务、定时调度和 Agent Teams。 |
| [avbiswas/neural-code](https://github.com/avbiswas/neural-code) | Python | 补充 slash command、会话恢复、OS 沙箱接入，以及各模块怎样串起来。 |
| [KeWang0622/agent-zero-to-hero](https://github.com/KeWang0622/agent-zero-to-hero) | Python | 补充真实 MCP 子进程通信，以及带实验、验收要求和自测题的学习方式。 |
| [nauvalazhar/build-your-own-ai-coding-agent](https://github.com/nauvalazhar/build-your-own-ai-coding-agent) | TypeScript | TS 对照材料：从 loop 逐步加入工具、压缩、子 Agent、流式输出和持久化。 |

## 学习目标与筛选标准

目标是能解释并修改一个 coding agent harness：模型怎样获得上下文、工具怎样执行、任务怎样继续、状态怎样保存，以及多个 Agent 怎样交换信息。

大型项目的能力表和函数入口可以帮助定位，但初学时还需要可运行的小步骤。此次重点考察：

- 是否从最小实现逐章增加机制。
- 是否有配套代码，以及解释设计原因的教程。
- 是否能直接看到模型调用、工具分发和状态处理。
- 是否明确区分教学模拟、实际实现和待完成的练习。
- 是否提供实验、失败案例或可检查的学习结果。

## 1. 主教程：learn-claude-code

[仓库](https://github.com/shareAI-lab/learn-claude-code) · [中文介绍](https://github.com/shareAI-lab/learn-claude-code/blob/main/README-zh.md)

这是围绕 coding agent harness 展开的 Python 教程。当前新版有 17 章，每章包含中文讲解、可运行的 `code.py`，复杂章节提供图示，并给出实验提示。[课程结构](https://github.com/shareAI-lab/learn-claude-code#how-to-read)

### 与目标能力的对应关系

| 目标能力 | 学习入口 | 具体内容与边界 |
| --- | --- | --- |
| Agent loop | [s01_agent_loop](https://github.com/shareAI-lab/learn-claude-code/tree/main/s01_agent_loop) | 调用模型、判断工具调用、执行工具、追加结果、继续循环。 |
| 工具注册与调用 | [s02_tool_use](https://github.com/shareAI-lab/learn-claude-code/tree/main/s02_tool_use) | 工具 JSON Schema、名称到 handler 的映射，以及怎样扩展工具。 |
| 权限控制 | [s03_permission](https://github.com/shareAI-lab/learn-claude-code/tree/main/s03_permission) | 在工具执行前进行拒绝、规则匹配和用户确认；属于教学权限管线。 |
| Subagent | [s06_subagent](https://github.com/shareAI-lab/learn-claude-code/tree/main/s06_subagent) | 子任务使用独立的 `messages` 和 Agent 循环，只返回最终结果。 |
| Skills 加载 | [s07_skill_loading](https://github.com/shareAI-lab/learn-claude-code/tree/main/s07_skill_loading) | 先提供技能目录，需要时再加载正文。 |
| Context compaction | [s08_context_compact](https://github.com/shareAI-lab/learn-claude-code/tree/main/s08_context_compact) | 大输出落盘、历史裁剪、旧工具结果缩减、模型摘要。 |
| 长期记忆 | [s09_memory](https://github.com/shareAI-lab/learn-claude-code/tree/main/s09_memory) | Markdown 记忆文件、索引、相关性选择、召回和整理。 |
| 任务状态与存储 | [s10_task_system](https://github.com/shareAI-lab/learn-claude-code/tree/main/s10_task_system) | 文件持久化的任务图、依赖关系和状态。 |
| 后台任务 | [s11_background_tasks](https://github.com/shareAI-lab/learn-claude-code/tree/main/s11_background_tasks) | 后台执行命令，完成后向循环发送通知。 |
| 定时任务 | [s12_cron_scheduler](https://github.com/shareAI-lab/learn-claude-code/tree/main/s12_cron_scheduler) | Cron 匹配、到期队列、空闲时唤醒、调度记录持久化。 |
| Agent 通信与上下文交换 | [s13_agent_teams](https://github.com/shareAI-lab/learn-claude-code/tree/main/s13_agent_teams) | 独立循环、文件 mailbox、共享任务认领、可选 worktree。 |
| MCP 工具接入 | [s14_mcp_plugin](https://github.com/shareAI-lab/learn-claude-code/tree/main/s14_mcp_plugin) | 工具发现、命名空间、动态工具池；传输层使用模拟实现。 |
| 多种机制如何集成 | [s15_integrated_harness](https://github.com/shareAI-lab/learn-claude-code/tree/main/s15_integrated_harness) | 把工具、权限、上下文、任务、团队和调度接回同一个循环。 |

### 值得深入学习的设计问题

**压缩怎样保持消息有效。** s08 解释为什么裁剪历史时要保护 `tool_use` 与 `tool_result` 的配对关系，以及怎样保留当前用户请求。它先整理工具输出，必要时才生成摘要。[s08 中文讲解](https://github.com/shareAI-lab/learn-claude-code/blob/main/s08_context_compact/README.zh.md)

**定时任务怎样交付给循环。** s12 把时间匹配和任务执行分开：到期后先记录待交付状态，再放入队列；Agent 空闲时消费；模型调用失败时重新入队。持久化与确认之间可能发生崩溃，因此存在重复交付的可能。[s12 中文讲解](https://github.com/shareAI-lab/learn-claude-code/blob/main/s12_cron_scheduler/README.zh.md)

**多个 Agent 怎样交换上下文。** 一次性子 Agent 使用自己的消息历史，向父会话返回最终结果；长期队友通过消息、共享任务文件和执行结果协作。这里的 Agent-to-Agent 指 harness 内的协作通信。[s06 源码](https://github.com/shareAI-lab/learn-claude-code/blob/main/s06_subagent/code.py)、[s13 中文讲解](https://github.com/shareAI-lab/learn-claude-code/blob/main/s13_agent_teams/README.zh.md)

### 选用时需要知道的边界

- **MCP 是模拟接入。** s14 的 `MCPClient` 使用进程内模拟 server，展示发现、命名和工具池组装，没有实现真实 stdio 或 HTTP transport。[实现说明](https://github.com/shareAI-lab/learn-claude-code/blob/main/s14_mcp_plugin/README.zh.md)
- **权限与工作区隔离需要分开理解。** 权限章使用的字符串匹配是教学示例；worktree 分离代码副本，两者都不能替代 OS 沙箱。[权限章节](https://github.com/shareAI-lab/learn-claude-code/blob/main/s03_permission/README.zh.md)、[集成章节](https://github.com/shareAI-lab/learn-claude-code/blob/main/s15_integrated_harness/README.zh.md)
- **定时器依赖进程存活。** durable 任务可以重启后加载，但 Agent 关闭期间不会继续计时，也不补跑错过的时间点。[调度边界](https://github.com/shareAI-lab/learn-claude-code/blob/main/s12_cron_scheduler/README.zh.md)
- **新版与旧版章节号不同。** 新读者使用根目录的 `s01_*` 到 `s17_*`；`agents/` 和 `docs/` 保留了旧版 12 章。[版本说明](https://github.com/shareAI-lab/learn-claude-code#version-status)

起点的 `s01/code.py` 约 140 行，集成版 `s15/code.py` 已约 3100 行，包含注释和空行。按章节推进，理解各个机制之后再阅读集成版。[起点源码](https://github.com/shareAI-lab/learn-claude-code/blob/main/s01_agent_loop/code.py)、[集成源码](https://github.com/shareAI-lab/learn-claude-code/blob/main/s15_integrated_harness/code.py)

## 2. 补充项目：NeuralCode

[avbiswas/neural-code](https://github.com/avbiswas/neural-code)

这是一个小型 Python coding agent harness。README 提供约 50 分钟的构建视频，并建议通过提交历史观察构建过程。模型接口可配置为 OpenAI-compatible endpoint，仓库已有 `pyproject.toml` 和 `uv.lock`。[项目说明](https://github.com/avbiswas/neural-code)

| 文件 | 重点学习内容 |
| --- | --- |
| [agent.py](https://github.com/avbiswas/neural-code/blob/main/neuralcode/agent.py) | 输入、slash command、模型调用、工具执行和会话保存的连接方式。 |
| [commands.py](https://github.com/avbiswas/neural-code/blob/main/neuralcode/commands.py) | `/compact`、`/sessions`、`/rewind` 的解析和分发。 |
| [session.py](https://github.com/avbiswas/neural-code/blob/main/neuralcode/session.py) | JSONL 追加保存，以及通过回放恢复会话、回退和压缩状态。 |
| [sandbox.py](https://github.com/avbiswas/neural-code/blob/main/neuralcode/sandbox.py) | 用 macOS Seatbelt 或 Linux Bubblewrap 包装 shell 命令。 |
| [subagent.py](https://github.com/avbiswas/neural-code/blob/main/neuralcode/subagent.py) | 独立历史、工具集合限制、轮数限制和最终报告返回。 |

沙箱实现主要针对 shell 执行。Linux 缺少 Bubblewrap 时会回退到普通执行，不能把整个 harness 理解成完整隔离系统。[沙箱源码](https://github.com/avbiswas/neural-code/blob/main/neuralcode/sandbox.py)

适合作为主教程之外的完整小样本，重点补充 slash command、会话恢复和 OS 沙箱接入。

## 3. 补充项目：Agent Zero to Hero

[KeWang0622/agent-zero-to-hero](https://github.com/KeWang0622/agent-zero-to-hero)

这是配套 Markdown 与 Python 源码的课程。真实 MCP 通信可以重点阅读两章：

- [ch13_mcp_wire.py](https://github.com/KeWang0622/agent-zero-to-hero/blob/main/chapters/ch13_mcp_wire.py)：启动 MCP 子进程，通过 stdin/stdout 发送 JSON-RPC，完成初始化、工具发现和调用。
- [ch14_mcp_agent.py](https://github.com/KeWang0622/agent-zero-to-hero/blob/main/chapters/ch14_mcp_agent.py)：转换 MCP 工具 Schema，把模型的工具调用路由回 MCP server，并管理进程生命周期。

两份代码各约 130 行，可以直接追踪进程间的消息。课程固定使用 `2024-11-05` 版协议的 stdio tools 子集；连接当前服务时，仍要核对协议差异。[课程范围](https://github.com/KeWang0622/agent-zero-to-hero)

课程还提供实验、验收要求、自测题和答案，覆盖截断响应、压缩、会话重载、子 Agent，以及外部写入后的崩溃恢复。后面的评估、权限和持久执行部分包含设计实验，相关机制并未全部集成到最终 CLI。[教学大纲](https://github.com/KeWang0622/agent-zero-to-hero/blob/main/SYLLABUS.md)

## 4. TypeScript 对照材料

[nauvalazhar/build-your-own-ai-coding-agent](https://github.com/nauvalazhar/build-your-own-ai-coding-agent)

按章节提供讲解和对应的 `examples/*.ts`，覆盖 loop、工具、编辑、上下文压缩、权限、子 Agent、流式输出、并发和持久化。当前目录未把 Cron、真实 MCP 和 Agent Teams 列为完整教学章节。[章节目录](https://github.com/nauvalazhar/build-your-own-ai-coding-agent#chapters)

优先使用 Python 主线，需要对照 TS 的异步调用、工具定义和消息类型时，再查对应章节。

## 建议学习方式

沿主教程逐章推进，到以下位置插入补充材料：

1. 掌握 loop 与工具分发后，阅读 NeuralCode 的 `agent.py`，观察一个完整交互入口。
2. 学习压缩和记忆时，对照 NeuralCode 的 `commands.py`、`session.py`，区分当前上下文、完整会话记录和长期记忆。
3. 学习权限时，对照 NeuralCode 的 `sandbox.py`，区分执行前的策略判断与 OS 强制约束。
4. 学习 MCP 工具池后，阅读 Agent Zero to Hero 的 13、14 章，补齐子进程和传输层。
5. 理解独立机制后，再进入 Agent Teams 和集成章节。

每一章留下一个能验证的修改，避免只读过代码：

| 阶段 | 可以验收的小实验 |
| --- | --- |
| 工具 | 添加一个工具，故意传错参数，检查错误是否能作为工具结果返回循环。 |
| 会话 | 关闭进程后重新打开，检查历史是否恢复。 |
| 压缩 | 降低触发阈值，检查用户约束和工具调用配对是否保留。 |
| Subagent | 打印父子消息列表，确认父会话实际收到哪些信息。 |
| MCP | 查看初始化、发现和调用消息，并处理 server 退出。 |
| 定时任务 | 检查到期唤醒、失败重试和重启恢复的行为。 |
| Agent Teams | 让两个队友竞争同一任务，检查任务认领与结果回传。 |

完成一章的判断标准是：能修改实现、制造一次失败，并解释失败原因。
