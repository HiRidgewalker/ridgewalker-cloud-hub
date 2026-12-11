# 04 - CD：通过 SSH 触发远程容器更新

## 1. 推送成功后发生什么

Jenkins Agent 不通过 SSH 传输整个镜像。它通过 SSH 执行目标服务器上的 deploy.sh，传递精确的镜像版本；目标服务器自行从 GHCR 拉取镜像并用 Compose 更新应用。目标服务器不需要 Jenkins Agent。

目标主机需 Docker Engine / Compose v2、SSH Server、bash、flock（Ubuntu util-linux），并能连接 GHCR。CI Agent 需能访问远程 SSH 端口。两端 CPU 架构需一致，跨架构部署时改用 buildx 多平台构建并验证。

## 2. SSH 权限、主机身份验证

为可信项目建立专用 deploy 用户（示例）；在目标服务器执行：

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
```

docker 组接近 root 权限，不适合不可信构建。更严格生产架构应使用独立环境、rootless Docker 或仅允许调用受控、不可由部署用户修改的部署脚本/服务，不要暴露 Docker TCP API。

在可信管理终端生成独立密钥：

```bash
ssh-keygen -t ed25519 -C "jenkins-deploy" -f jenkins_deploy
```

由管理员将 jenkins_deploy.pub 的**公钥**添加到目标服务器 /home/deploy/.ssh/authorized_keys，确保目录权限 700、文件权限 600 且 deploy 所有。只允许 CI 主机来源访问 SSH；私钥存 Jenkins Credentials，不提交仓库。

Jenkins 新建 SSH Username with private key：
- ID: deploy-ssh
- Username: deploy
- 私钥: jenkins_deploy（若加密，填 passphrase）

为验证主机身份，管理员在目标服务器本地可信控制台获取：
```bash
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

在管理终端获取所用主机地址对应的公钥并核对指纹：
```bash
ssh-keyscan -t ed25519 SERVER_IP > known_hosts
ssh-keygen -lf known_hosts
```

必须与可信控制台指纹一致，才将 known_hosts 作为 Jenkins Secret file 上传，ID 为 deploy-known-hosts。多个目标主机可按实际管理合并各自验证过的条目。不要使用 StrictHostKeyChecking=no。确认 SSH Agent 插件已安装，Agent 镜像已安装 openssh-client。

## 3. 目标服务器登录 GHCR

切换到 deploy 用户（后续 SSH 也以此用户执行）：
```bash
sudo -iu deploy
docker version
docker login ghcr.io -u YOUR_GITHUB_USER
```

在密码提示输入单独的 Classic PAT，只需 read:packages，并确保账户对对应包有访问权。不要使用 CI 的写 Token。Docker 凭据文件需限制访问，生产建议配置 credential helper。

## 4. 安装部署模板

以下命令在目标服务器上由管理员准备目录，再由 deploy 执行复制。可使用 scp 或在目标服务器拉取本公开仓库（仅模板，无真实敏感配置）。例如：

```bash
sudo mkdir -p /opt/jenkins-demo/{python,frontend}
sudo chown -R deploy:deploy /opt/jenkins-demo
```

在 deploy 用户下，将仓库的 the-jenkins-cicd-project/deploy/ 内容分别放置到对应应用目录：
```bash
cd /path/to/ridgewalker-cloud-hub/the-jenkins-cicd-project/deploy
cp python/compose.yaml python/.env.example python/app.env.example /opt/jenkins-demo/python/
cp frontend/compose.yaml frontend/.env.example /opt/jenkins-demo/frontend/
cp deploy.sh /opt/jenkins-demo/python/deploy.sh
cp deploy.sh /opt/jenkins-demo/frontend/deploy.sh
chmod +x /opt/jenkins-demo/{python,frontend}/deploy.sh

cd /opt/jenkins-demo/python
cp .env.example .env
cp app.env.example app.env
chmod 600 .env app.env
cd /opt/jenkins-demo/frontend
cp .env.example .env
chmod 600 .env
```

.env 中 IMAGE_NAME 必须与 Jenkins 参数构建的名称一致；默认 tag 为 bootstrap（未部署占位值）。不要直接运行 compose up 来拉取 bootstrap；第一次应调用 deploy.sh 并输入已成功发布的 Tag。Python 的 app.env 用于业务运行配置。不要把业务密钥放进 .env 的版本字段或 Dockerfile。

Python 运行在目标服务器 8000 端口，前端 3000 端口。如需对外提供 HTTPS，建议调整为回环绑定并通过反代访问，配置防火墙。

## 5. 先手工部署，再启用 Jenkins

假设已经从 Jenkins 推送镜像，取归档 image-ref.txt 中的真实 Tag：
```bash
/opt/jenkins-demo/python/deploy.sh a8b35c1d429f-12
curl -fsS http://127.0.0.1:8000/health

/opt/jenkins-demo/frontend/deploy.sh b71d19c865ec-8
curl -fsS http://127.0.0.1:3000/
```

示例 tag 需要换成真实存在的镜像版本。成功后在 Jenkins 的 Build with Parameters 勾选 PUBLISH_IMAGE + DEPLOY_ENABLED，并填写可信的 DEPLOY_HOST。Deploy stage 使用 sshagent 与已验证 known_hosts，命令形式为：
```bash
ssh deploy@SERVER_IP "/opt/jenkins-demo/python/deploy.sh 'a8b35c1d429f-12'"
```

实际 Pipeline 包含严格的主机密钥验证。脚本在远端执行 docker compose pull app，然后 docker compose up -d --no-deps --wait app。镜像变化时 Compose 重建服务，不需要先 down 掉整个应用；挂载的数据卷保留。单副本替换会有短暂不可用，若需要无停机发布，应采用蓝绿/滚动部署。

## 6. 健康检查、回滚、并发

[deploy.sh](deploy/deploy.sh)：
- 使用 flock 防止同一个应用被并行部署。
- 校验版本格式，先拉取新镜像，只有 pull 成功才替换容器。
- --wait --wait-timeout 等待 Dockerfile 的 HTTP Healthcheck；仅有 running 状态不足以判断真正可用。
- 部署成功后原子替换 .env 的版本字段。
- 新版本不健康时尝试恢复本地缓存中的上一个 Tag；首次部署失败没有旧版本则停止失败容器，并返回非零退出码。
- 自动回滚依赖旧镜像仍在本地、旧版本仍可运行。数据库 schema 迁移、外部副作用、磁盘/网络故障不在自动回滚保证范围内。不要马上清理上一版镜像。

手动回滚：用相同脚本部署已发布的旧 Tag。脚本失败时检查 docker compose logs、docker compose ps 与实际运行镜像；若自动回滚失败，需人工处理。

参考：[SSH Agent Plugin](https://plugins.jenkins.io/ssh-agent/)、[docker compose up](https://docs.docker.com/reference/cli/docker/compose/up/)、[GHCR authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)。
