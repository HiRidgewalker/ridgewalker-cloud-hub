# 01 - Jenkins 架构与 Agent 概念

## 1. 为什么 Controller 和构建环境分离

Jenkins 是 CI/CD 调度系统，不是 Python 或 Java 编译环境。把所有 SDK 装进 Jenkins 主容器会导致版本冲突、升级困难及构建污染。官方建议将 Controller 内置节点 executor 设为 0，将业务构建交给独立 Agent。

| 概念 | 本质 |
| --- | --- |
| Controller | Web UI、任务调度、权限、凭据、流水线记录 |
| Node | Jenkins 注册的逻辑执行节点，关联实际执行环境 |
| Agent | 连接 Controller 的 Jenkins Remoting Java 进程 |
| Executor | Node 上可执行任务的槽位，影响并发 |
| Container | Docker 运行的进程与文件系统环境 |
| Pod | Kubernetes 基本调度单元，可以包含多个容器 |

Agent 不是 AI Agent，也不等于一个容器；它可以运行于宿主机、虚拟机、容器或 Pod。固定 Node 是事先定义的执行节点。动态 Agent Pod 则在构建时由 Kubernetes 插件创建、结束后依策略释放。

## 2. 本方案：固定 Agent + 按项目 Dockerfile 构建

```mermaid
flowchart TD
    G[GitHub repository] --> C[Jenkins Controller]
    C -->|schedule python-313| P[Python Agent container]
    C -->|schedule nodejs-24| F[Frontend Agent container]
    P -->|Docker CLI / socket| D[Host Docker Engine]
    F -->|Docker CLI / socket| D
    D -->|docker build + push| R[GHCR]
    P -. SSH deploy .-> S[Application server]
    F -. SSH deploy .-> S
    R -->|docker compose pull| S
```

构建服务器上三个长期运行的容器：jenkins、python-agent、frontend-agent。两个 Agent 使用同一个基础镜像，各有工作目录、名称、Secret 和 1 个 Executor；通过标签调度。Agent 镜像仅包含 Java、Remoting、Git、Docker CLI、SSH Client。实际 Python 3.13/Node.js 24 位于业务 Dockerfile，标签本身不强制语言版本。

Docker Engine 运行在宿主机。Agent 通过挂载的 Unix Socket 控制它，属于 Docker-outside-of-Docker，并非 DinD。docker build 将构建上下文传给 Engine；无需将 Agent 的工作目录映射成宿主机相同路径。本方案不用 Docker Pipeline 插件，也不用 K8s。

## 3. 固定 Agent 与动态环境

| 模式 | 生命周期 | 环境维护 |
| --- | --- | --- |
| 宿主机 Agent | 常驻 | 手动维护 SDK 或使用工具管理器 |
| 固定容器 Agent | 常驻 | Agent Dockerfile，业务 Dockerfile |
| 动态 Docker 构建容器 | 按构建创建 | 每个任务的镜像 |
| 动态 Kubernetes Agent Pod | 按需创建 | Pod 模板及容器镜像 |

两个 Agent 各 1 executor，可同时运行一个 Python 和一个 JS 构建；同类别其余任务排队。实际 CPU、RAM、磁盘、Docker 层缓存仍共享宿主机，不是强沙箱。

参考：[Jenkins Nodes](https://www.jenkins.io/doc/book/managing/nodes/)、[Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/)、[Docker Pipeline](https://www.jenkins.io/doc/book/pipeline/docker/)、[Kubernetes plugin](https://plugins.jenkins.io/kubernetes)。
