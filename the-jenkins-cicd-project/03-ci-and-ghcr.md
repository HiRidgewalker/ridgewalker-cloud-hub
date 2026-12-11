# 03 - CI：Demo 项目、镜像构建与 GHCR

## 1. Demo 设计

- [Python 后端](demo/python)：FastAPI / Python 3.13，/ 与 /health 接口，unittest，构建阶段运行测试后将虚拟环境复制到运行镜像。
- [JavaScript 前端](demo/frontend)：Node.js 24、无第三方依赖的静态 JS Demo，npm ci、node --test、npm run build，最终镜像只包含 Nginx + dist。实际业务使用 React/Vue/Vite 时，将构建阶段替换为对应项目命令和锁文件；Next.js SSR 不适用静态 Nginx 镜像。
- 两个 Dockerfile 提供真实 HTTP 健康检查。Python/Node 版本由 FROM 决定，宿主机与 Agent 不需要安装这些 SDK。

在 Git 仓库根目录，可独立测试（需要 Docker）：

```bash
docker build -t demo-backend:local the-jenkins-cicd-project/demo/python
docker build -t demo-frontend:local the-jenkins-cicd-project/demo/frontend
docker run --rm -d --name jenkins-demo-backend-local -p 127.0.0.1:18000:8000 demo-backend:local
docker run --rm -d --name jenkins-demo-frontend-local -p 127.0.0.1:13000:80 demo-frontend:local
curl -fsS http://127.0.0.1:18000/health
curl -fsS http://127.0.0.1:13000/
docker stop jenkins-demo-backend-local jenkins-demo-frontend-local
```

## 2. GHCR 凭据（GitHub Packages）

GHCR 地址为 ghcr.io，与 GitHub 源代码仓库不同。登录 [Classic PAT 创建页](https://github.com/settings/tokens/new?scopes=write:packages)，生成用于 Jenkins 的 Token，权限 write:packages（包括读取能力；无须 delete:packages，单独推镜像不需要 repo）。组织 SSO 时需授权。外部 Jenkins 不使用 GitHub Actions 自动注入的 GITHUB_TOKEN。

Jenkins → Manage Jenkins → Credentials → System → Global → Add Credentials：

- Kind: Username with password
- Username: GitHub 登录名（不是镜像仓库域名）
- Password: Classic PAT
- ID: ghcr-push

实际项目优先使用文件夹范围凭据、专用机器人账户，并限制谁可修改 Jenkinsfile/Job。私有 Git 源代码另建仓库读取凭据，不能把 GHCR 写 Token 当通用仓库 Token。

## 3. 创建两个 Pipeline Job

这两个 Demo 在同一个 Git 仓库不同子目录，不在根目录，所以使用以下 Script Path：

| 字段 | 后端 | 前端 |
| --- | --- | --- |
| New Item / Pipeline | jenkins-demo-backend | jenkins-demo-frontend |
| Definition | Pipeline script from SCM | 同左 |
| SCM | Git | Git |
| Repository URL | https://github.com/HiRidgewalker/ridgewalker-cloud-hub.git | 同左 |
| Branch Specifier | */main（合并后） | 同左 |
| Script Path | the-jenkins-cicd-project/demo/python/Jenkinsfile | the-jenkins-cicd-project/demo/frontend/Jenkinsfile |

如在合并前测试，仅使用自己受信任的 PR 分支。首次 Build Now 后参数可能才显示，默认只构建。后续 Build with Parameters：

- GHCR_NAMESPACE：默认 hiridgewalker，必须是自己/组织有写权限的 namespace。
- PUBLISH_IMAGE：先不勾选，验证构建成功；之后可勾选发布。
- DEPLOY_ENABLED：默认关闭，待第 04 篇部署准备完成再勾选。
- DEPLOY_HOST：目标业务服务器地址，在启用部署时填写，须是信任的主机。

两个 Jenkinsfile 通过 agent label 分配节点，checkout scm 拉取源码，通过 dir(...) 指定构建上下文。Dockerfile 内执行单元测试，失败即停止，不推送/部署。使用 Git commit 前 12 字符 + BUILD_NUMBER 生成版本号，如 a8b35c1d429f-12。每个应用镜像只应由一个 Job 发布，以免标签冲突；禁止覆盖历史发布标签。强不可变发布可额外记录镜像 digest。

## 4. CI 流程及镜像输出

Checkout → Prepare Version → Test and Build Image → Push Image（可选）→ Deploy（可选）。

```bash
docker build -t ghcr.io/hiridgewalker/jenkins-demo-backend:a8b35c1d429f-12 .
docker push ghcr.io/hiridgewalker/jenkins-demo-backend:a8b35c1d429f-12
```

上述命令由 Jenkinsfile 执行；在实际 job 中使用当前生成的 Tag。GHCR Token 通过 Credentials Binding 注入，docker login --password-stdin 登录，临时 DOCKER_CONFIG 避免留下永久凭据。成功推送后归档 image-ref.txt，可查看准确镜像版本。OCI source label 将包关联到该仓库（若复制到其他仓库须更新 SOURCE_URL）；首次发布的包默认私有，在 GitHub 用户主页 → Packages 查看并管理访问权限。

## 5. 手工触发、Webhook 与保护

先手动验证，之后可使用 GitHub 插件/Webhook 或 Poll SCM 自动触发。Webhook 需要可达的受保护 Jenkins HTTPS 入口及事件认证；SSH 隧道默认不对 GitHub 公网开放。只对受信任主分支或经过审查的专用分支开启发布/CD；不要将任意外部 PR 直接运行在挂载 Docker Socket 的节点。

参考：[GHCR 文档](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)、[Jenkins Credentials](https://www.jenkins.io/doc/book/using/using-credentials/)、[Jenkins Pipeline](https://www.jenkins.io/doc/book/pipeline/)、[Node.js releases](https://nodejs.org/en/about/previous-releases)。
