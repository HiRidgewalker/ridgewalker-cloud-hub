# 05 - 运维、安全与故障排查

## 1. 日常操作

在 infra/ 下：
```bash
docker compose ps
docker compose logs --tail=100 jenkins python-agent frontend-agent
docker compose restart python-agent
docker system df
docker buildx du
```

Agent 镜像变更：docker compose build python-agent，再 docker compose up -d python-agent frontend-agent。Controller 更新前停机备份持久卷，备份含凭据加密材料，必须加密保护；按恢复演练验证备份。不要执行 docker compose down -v 或未经评估的 docker system prune -a --volumes。镜像/构建缓存由宿主机共享，按磁盘水位和保留策略清理。

## 2. 常见问题

| 现象 | 优先排查 |
| --- | --- |
| Node Offline | name 与 UI 是否一致、Secret、网络、WebSocket、Controller 是否就绪、Agent logs |
| Waiting for next available executor | 标签是否匹配、节点是否 Online、Executor 是否忙 |
| Docker Permission denied | stat -c '%g' /var/run/docker.sock 与 group_add 一致，重新创建 Agent |
| docker build 找不到 Dockerfile | Script Path、checkout scm、dir(...) 构建上下文 |
| GHCR denied/unauthorized | Token scopes、用户名、namespace 小写、包权限、组织 SSO |
| SSH Permission denied | 私钥、公钥 authorized_keys、deploy 用户权限、防火墙 |
| Host key verification failed | 当前 Host Key 是否与可信 known_hosts 一致，不能直接禁用校验 |
| 远端拉取失败 | deploy 用户的 docker login、包读取权限、目标主机外网/DNS |
| 容器启动后 unhealthy | docker compose logs、应用监听 0.0.0.0、/health、运行环境变量、端口 |
| 旧镜像无法回滚 | 旧版本是否已清理、GHCR 是否仍存在、数据库是否兼容 |
| 镜像 exec format error | 构建与部署主机 CPU 架构不同 |

## 3. 安全边界

- Agent 挂载 Docker Socket 后能够控制整个 Docker 宿主机，两个固定 Agent 不是安全沙箱。即使 Agent 使用非 root 用户，一旦具备 Socket 权限也可获得宿主机高权限。不得执行不可信 PR、任意租户代码；必要时拆分 CI 主机，改用 rootless/隔离构建基础设施。
- Controller 内置 Executor=0，不挂载 Docker Socket。限制 Jenkins 管理/配置权限，避免 Jenkinsfile 获取不应访问的凭据。
- 镜像推送与拉取 Token 分离、SSH 私钥与 Git checkout 凭据分离，使用短期/最小权限凭据；限制目标服务器 SSH 来源。
- 不把真实 .env、app.env、Token、私钥写入 Git 或镜像层。Dockerfile 的 .dockerignore 降低误发风险，但不能代替密钥扫描。镜像内不要传递私有 API 密钥。
- 模板使用大版本标签方便学习；生产中固定可信的基础镜像补丁版本/digest，保存依赖锁定文件，定期扫描镜像与升级依赖。
- 发布版本应当不可覆写，必要时使用 image digest；保留历史镜像和部署记录。deploy.sh 只能处理格式明确的 Tag，不允许任意镜像名。
- Job 配置中指定受信任分支，部署参数默认关闭；生产环境可增加人工审批、凭据范围限制、发布锁与通知。单副本 Compose 替换并不是高可用部署。

参考：[Docker daemon security](https://docs.docker.com/engine/security/)、[Docker non-root group warning](https://docs.docker.com/engine/install/linux-postinstall/)、[Jenkins security](https://www.jenkins.io/doc/book/security/)。
