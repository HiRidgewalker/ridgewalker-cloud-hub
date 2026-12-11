# 02 - 部署 Controller 与两个固定 Agent

## 1. 准备 Ubuntu 构建服务器

建议 4–8 核、8–16 GB RAM、100 GB 以上磁盘，按项目调整。先遵照 [Docker Ubuntu 安装文档](https://docs.docker.com/engine/install/ubuntu/) 安装 Docker Engine、Buildx、Compose v2。

```bash
docker version
docker compose version
sudo systemctl enable --now docker
```

以有 Docker 操作权限的管理账户执行命令。普通用户访问 Docker Socket 本身是高权限操作。

从仓库根目录进入实际模板：

```bash
cd the-jenkins-cicd-project/infra
cp .env.example .env
chmod 600 .env
stat -c '%g' /var/run/docker.sock
nano .env
```

将 DOCKER_GID 改成真实输出（不是固定 999），暂时将两个 Secret 留空。

## 2. 启动 Controller（仅 Controller）

```bash
docker compose up -d jenkins
docker compose ps
docker compose exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

安全默认：Web UI 仅监听宿主机 127.0.0.1:8080。从本地电脑建立 SSH 隧道：

```bash
ssh -N -L 8080:127.0.0.1:8080 username@CI_SERVER_IP
```

访问 http://localhost:8080 ，填写初始密码，安装推荐插件，创建管理员。若需多人访问，使用受限内网或 HTTPS 反向代理（支持 WebSocket）。不要直接开放无保护的公网端口。

确认安装 Pipeline、Git、Credentials Binding、SSH Agent、Timestamper 插件。SSH Agent 插件仅在 CD 使用；本方案不需要 Docker Pipeline 插件。Controller 使用官方 LTS JDK21 镜像，数据卷 jenkins_home 持久化。

## 3. 注册固定 Node（UI 中建立逻辑记录）

进入 Manage Jenkins → Nodes → New Node，选择 Permanent Agent。两次分别填写：

| 字段 | Python | Frontend |
| --- | --- | --- |
| Node name | python-agent | frontend-agent |
| Remote root directory | /home/jenkins/agent | /home/jenkins/agent |
| # of executors | 1 | 1 |
| Labels | python-313 | nodejs-24 |
| Usage | Only build jobs with label expressions matching this node | 同左 |
| Launch method | Launch agent by connecting it to the controller | 同左 |

保存后两个节点都是 Offline，这完全正常。分别点入节点页面，复制连接指引中的 -secret 参数。更新 infra/.env 的 PYTHON_AGENT_SECRET 与 FRONTEND_AGENT_SECRET；不将其写进 Git。

## 4. 实际构建并启动 Agent 容器（关键）

[Agent Dockerfile](infra/agents/Dockerfile) 基于 jenkins/inbound-agent:jdk21，继承官方 Entrypoint，在其中安装 Docker CLI、Buildx、Git、SSH Client，而不是 Docker daemon。

```bash
docker compose build python-agent
docker compose up -d python-agent frontend-agent
docker compose ps
docker compose logs --tail=80 python-agent frontend-agent
```

第一条构建公共镜像 local/jenkins-build-agent:jdk21。第二条才是创建并启动两个实际 Agent 容器。Compose 中 command 把 -url、-name、-secret、-webSocket、-workDir 交给官方 Agent 启动脚本，自动启动 Remoting Java 进程并主动连接 Controller。WebSocket 使用 Controller HTTP 端口，不需要对外开放 50000。内部服务名 jenkins 由 Docker bridge DNS 解析，无需修改宿主机 hosts。

回到 Nodes 页面，两节点应显示 Online。验证构建能力：

```bash
docker compose exec python-agent docker version
docker compose exec frontend-agent docker version
docker compose exec python-agent ssh -V
docker compose exec frontend-agent git --version
```

docker version 同时显示 Client/Server，表示 Agent 可以调用宿主机 Engine。如果 Socket Permission denied，核对 DOCKER_GID，并在更改 .env 后用 docker compose up -d 重新创建对应 Agent。

最后进入 Manage Jenkins → Nodes → Built-In Node → Configure → # of executors = 0，保存。

## 5. 理解持久化和重启

[Compose](infra/compose.yaml) 创建 jenkins_home、python_workspace、frontend_workspace 三个不同的 named volume。两个 Agent 共用宿主机 Socket，Controller 不挂载 Socket。

```bash
docker compose restart python-agent
docker compose logs -f frontend-agent
docker compose stop
docker compose start
```

不要用 down -v 做日常更新，它会删除数据卷。重启不会等于更新镜像；修改 Agent Dockerfile 后 build + up -d。更新 Controller 前备份 JENKINS_HOME。

参考：[Jenkins Docker](https://www.jenkins.io/doc/book/installing/docker/)、[Inbound Agent](https://github.com/jenkinsci/docker-agents/blob/master/README_inbound-agent.md)、[Jenkins Using Agents](https://www.jenkins.io/doc/book/using/using-agents/)、[Docker Debian apt](https://docs.docker.com/engine/install/debian/)。
