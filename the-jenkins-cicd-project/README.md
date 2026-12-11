# Jenkins CI/CD 实战系列

目标：在一台 Ubuntu 构建服务器上运行 Jenkins Controller 与两个固定 Agent，分别构建 Python 3.13 后端和 Node.js 24 前端，将镜像推送到 GitHub Container Registry (GHCR)，再通过 SSH 通知独立业务服务器拉取并替换容器。

## 阅读顺序

1. [01 - Jenkins 架构、Controller、Node、Agent、Executor](01-architecture.md)
2. [02 - Docker Compose 部署 Controller 与两个固定 Agent](02-controller-and-agents.md)
3. [03 - Python / JavaScript Demo、Jenkins Pipeline 与 GHCR](03-ci-and-ghcr.md)
4. [04 - SSH 远程部署、健康检查与回滚](04-cd-and-rollback.md)
5. [05 - 运维、安全与故障排查](05-operations.md)

## 文件目录

```text
the-jenkins-cicd-project/
├── README.md
├── 01-architecture.md
├── 02-controller-and-agents.md
├── 03-ci-and-ghcr.md
├── 04-cd-and-rollback.md
├── 05-operations.md
├── infra/
│   ├── compose.yaml
│   ├── .env.example
│   └── agents/Dockerfile
├── demo/
│   ├── python/     # FastAPI、单元测试、Dockerfile、Jenkinsfile
│   └── frontend/   # JavaScript、Node 构建、测试、Nginx、Jenkinsfile
└── deploy/
    ├── deploy.sh  # 通用部署脚本
    ├── python/    # 后端部署 Compose 和环境变量模板
    └── frontend/  # 前端部署 Compose 和环境变量模板
```

## 快速路径

- 先阅读架构，按第 02 篇启动 Controller、注册两个 Permanent Node，再启动 Agent 容器。
- 按第 03 篇创建两个 Pipeline。默认只测试和构建，确认运行正常后启用 `PUBLISH_IMAGE`。
- 按第 04 篇准备目标服务器、SSH 与 GHCR 读取权限，然后启用 `DEPLOY_ENABLED`。
- 所有 Token、私钥、实际 .env 在本地或 Jenkins Credentials 中配置，不提交 Git。

默认镜像名称为 `ghcr.io/hiridgewalker/jenkins-demo-backend` 和 `ghcr.io/hiridgewalker/jenkins-demo-frontend`。可按实际 GitHub 用户/组织修改。Demo 在本仓库子目录中，不要求另外创建仓库。

本系列是可信团队的小规模自建 Jenkins 方案，不是多租户隔离或高可用生产架构。模板需要在自己的服务器上完成凭据、网络和镜像端到端验证。
