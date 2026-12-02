# 常用 GitHub Actions

> 整理日期：2026-12-02  
> 适用场景：在仓库里用 GitHub Actions 跑检查、构建、测试或部署  
> 本文只列日常会用到的概念和 action，不是完整手册。参数和最新主版本以各页面、仓库 README 为准。

GitHub Actions 是 GitHub 上的自动化平台。仓库里发生 push、Pull Request 等事件时，按工作流自动跑检查、构建、测试、部署等任务。工作流是 YAML 文件，放在仓库的 `.github/workflows/` 目录里。一个仓库可以有多份工作流，分别做不同的事。

## 官方文档

中文文档是本文的主要入口。下面这些页面在 2026-12-02 都打开核对过。

| 内容 | 中文 | 英文 |
| --- | --- | --- |
| 文档首页 | [GitHub Actions 文档](https://docs.github.com/zh/actions) | [GitHub Actions](https://docs.github.com/en/actions) |
| 快速入门 | [GitHub Actions 快速入门](https://docs.github.com/zh/actions/get-started/quickstart) | [Quickstart](https://docs.github.com/en/actions/get-started/quickstart) |
| 核心概念 | [了解 GitHub Actions](https://docs.github.com/zh/actions/get-started/understand-github-actions) | [Understanding GitHub Actions](https://docs.github.com/en/actions/get-started/understand-github-actions) |
| 工作流语法 | [工作流语法](https://docs.github.com/zh/actions/reference/workflows-and-actions/workflow-syntax) | [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) |
| 触发事件 | [触发工作流的事件](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows) | [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) |
| 第一份工作流 | [创建示例工作流](https://docs.github.com/zh/actions/tutorials/create-an-example-workflow) | [Creating an example workflow](https://docs.github.com/en/actions/tutorials/create-an-example-workflow) |
| 查找现成 action | [在工作流中使用预编写的构建基块](https://docs.github.com/zh/actions/how-tos/write-workflows/choose-what-workflows-do/find-and-customize-actions) | [Using prewritten building blocks](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/find-and-customize-actions) |
| 市集 | [GitHub Marketplace：Actions](https://github.com/marketplace?type=actions) | 同一页 |

后文如果只给了中文链接，把路径里的 `/zh/` 换成 `/en/` 就是同一篇的英文版。这些英文页也已打开核对。

市集用来发现 action。具体输入参数以该 action 的仓库 README 为准；GitHub 文档负责工作流怎么写、事件何时触发。

## 常用概念

这些词对应工作流 YAML 里的层次：一份 workflow 由事件触发，里面有若干 job。每个 job 在一台 runner 上执行，其中的 step 默认按顺序运行。

| 概念 | 做什么 | 文档 |
| --- | --- | --- |
| workflow（工作流） | 一份可配置的自动化流程，用 YAML 定义，放在 `.github/workflows/`。 | [工作流](https://docs.github.com/zh/actions/get-started/understand-github-actions#workflows)、[关于工作流](https://docs.github.com/zh/actions/concepts/workflows-and-actions/workflows) |
| event（事件） | 让工作流开始跑的活动，例如推送提交、打开 Pull Request，也可以定时或手动触发。写在 `on:` 下面。 | [事件](https://docs.github.com/zh/actions/get-started/understand-github-actions#events)、[事件参考](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows)、[`on`](https://docs.github.com/zh/actions/reference/workflows-and-actions/workflow-syntax#on) |
| job（作业） | 工作流里的一组步骤，默认各 job 并行，用 `needs` 可以让一个 job 等另一个完成。 | [作业](https://docs.github.com/zh/actions/get-started/understand-github-actions#jobs)、[在工作流中使用作业](https://docs.github.com/zh/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs)、[`jobs`](https://docs.github.com/zh/actions/reference/workflows-and-actions/workflow-syntax#jobs) |
| step（步骤） | job 里的一个任务：要么 `run` 一段 shell，要么 `uses` 一个 action。同一次 job 的步骤共用同一台机器，所以前面的安装对后面的命令仍然有效。 | [`jobs.<job_id>.steps`](https://docs.github.com/zh/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idsteps) |
| runner（运行器） | 真正执行 job 的机器。`runs-on: ubuntu-latest` 表示用 GitHub 托管的 Ubuntu 虚拟机；也可以换 Windows、macOS，或接到自托管运行器。 | [运行器](https://docs.github.com/zh/actions/get-started/understand-github-actions#runners)、[GitHub 托管的运行器](https://docs.github.com/zh/actions/concepts/runners/github-hosted-runners)、[为作业选择运行器](https://docs.github.com/zh/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job)、[自托管运行器](https://docs.github.com/zh/actions/concepts/runners/self-hosted-runners) |
| artifact（工件） | 某次运行留下的文件，例如测试报告或构建产物。可以在运行页面下载，也可以由后续 job 取走。它用来传递结果，不是用来缓存依赖。 | [工作流工件](https://docs.github.com/zh/actions/concepts/workflows-and-actions/workflow-artifacts)、[存储和共享数据](https://docs.github.com/zh/actions/tutorials/store-and-share-data) |
| secret（机密） | 令牌、密码一类敏感值，加密保存在仓库、环境或组织上。工作流里用 `${{ secrets.NAME }}` 读取，日志里会打码。 | [机密](https://docs.github.com/zh/actions/concepts/security/secrets)、[在工作流中使用机密](https://docs.github.com/zh/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) |
| environment（环境） | 一组部署目标，例如 `production`。可以挂保护规则（人工审批、限定分支）以及该环境专有的机密和变量。job 用 `environment:` 引用它。 | [部署环境](https://docs.github.com/zh/actions/concepts/workflows-and-actions/deployment-environments)、[管理部署环境](https://docs.github.com/zh/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) |

依赖缓存是另一件相关的事：把包管理器下载的目录存起来，下次运行命中后少下载。见 [依赖项缓存](https://docs.github.com/zh/actions/concepts/workflows-and-actions/dependency-caching) 和 [缓存参考](https://docs.github.com/zh/actions/reference/workflows-and-actions/dependency-caching)。

## 常用触发事件

事件写在工作流的 `on:` 下。完整列表见 [触发工作流的事件](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows)。怎么选触发时机，见 [触发工作流](https://docs.github.com/zh/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)。

| 事件 | 何时运行 | 文档 |
| --- | --- | --- |
| `push` | 有人把提交推到仓库时。可按分支、标签或改动的路径缩小范围。 | [`push`](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows#push) |
| `pull_request` | Pull Request 打开、推入新提交或重新打开时（默认活动类型）。适合在合并前跑 CI。可按目标分支过滤。 | [`pull_request`](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) |
| `schedule` | 按五段 cron 定时运行。默认 UTC，也可指定 IANA 时区；最短间隔 5 分钟，繁忙时可能推迟。只有默认分支上的这份工作流会按计划触发。 | [`schedule`](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) |
| `workflow_dispatch` | 在 Actions 页面、GitHub CLI 或 API 上手动运行，还可以声明输入项。 | [`workflow_dispatch`](https://docs.github.com/zh/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch)、[手动运行工作流](https://docs.github.com/zh/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) |

同一份工作流可以同时写多个事件。下面的示例就同时响应 `push` 和 `pull_request`。

## 常用 action

action 是可复用的步骤，通常来自 GitHub 官方或社区仓库。在 step 里写 `uses: 拥有者/仓库@版本` 即可引用。下面只收日常 CI 里反复出现的官方 action，以及发布 Docker 镜像时配套的 Docker 官方 action。每个仓库和市集页都在 2026-12-02 打开核对过。

主版本会更新。GitHub 文档里的示例有时还停在上一主版本，复制前看该 action 仓库的 README 和 [Releases](https://github.com/actions/checkout/releases)（以 checkout 为例）。

### 检出和语言环境

**[`actions/checkout`](https://github.com/actions/checkout)**  
把触发这次运行的仓库检出到运行器上。几乎所有要编译或测试代码的工作流都会先跑它。

市集：[Checkout](https://github.com/marketplace/actions/checkout)。文档里的用法见 [构建和测试 Node.js](https://docs.github.com/zh/actions/tutorials/build-and-test-code/nodejs)。

**[`actions/setup-node`](https://github.com/actions/setup-node)**  
安装指定版本的 Node.js 并加入 `PATH`，也可以缓存 npm、Yarn 或 pnpm 依赖。

市集：[Setup Node.js environment](https://github.com/marketplace/actions/setup-node-js-environment)。说明见 [构建和测试 Node.js](https://docs.github.com/zh/actions/tutorials/build-and-test-code/nodejs)。

**[`actions/setup-python`](https://github.com/actions/setup-python)**  
安装指定版本的 Python 或 PyPy，并可选缓存 pip、pipenv、Poetry 依赖。

市集：[Setup Python](https://github.com/marketplace/actions/setup-python)。同类教程：[构建和测试 Python](https://docs.github.com/zh/actions/tutorials/build-and-test-code/python)。

**[`actions/setup-go`](https://github.com/actions/setup-go)**  
安装指定版本的 Go 并加入 `PATH`，也可缓存 Go 模块和构建输出。

市集：[Setup Go environment](https://github.com/marketplace/actions/setup-go-environment)。同类教程：[构建和测试 Go](https://docs.github.com/zh/actions/tutorials/build-and-test-code/go)。

**[`actions/setup-java`](https://github.com/actions/setup-java)**  
安装指定发行版和版本的 JDK，并可选缓存 Maven、Gradle 等依赖。

市集：[Setup Java JDK](https://github.com/marketplace/actions/setup-java-jdk)。同类教程：[使用 Maven 构建和测试 Java](https://docs.github.com/zh/actions/tutorials/build-and-test-code/java-with-maven)。

`setup-node`、`setup-python`、`setup-go`、`setup-java` 都带常见包管理器的缓存输入。能用这个输入时，不必再单独写 `actions/cache`。

### 缓存和工件

**[`actions/cache`](https://github.com/actions/cache)**  
按 key 保存、恢复任意目录，用来加快依赖安装或构建。语言 setup action 的内置缓存不够用时再用它。

市集：[Cache](https://github.com/marketplace/actions/cache)。文档：[依赖项缓存](https://docs.github.com/zh/actions/concepts/workflows-and-actions/dependency-caching)、[缓存参考](https://docs.github.com/zh/actions/reference/workflows-and-actions/dependency-caching)。

**[`actions/upload-artifact`](https://github.com/actions/upload-artifact)**  
把本 job 产出的文件上传为工件，供运行页面下载，或供别的 job 使用。

市集：[Upload a Build Artifact](https://github.com/marketplace/actions/upload-a-build-artifact)。

**[`actions/download-artifact`](https://github.com/actions/download-artifact)**  
在后续 job 里下载前面上传的工件。上传和下载要配成一对。

市集：[Download a Build Artifact](https://github.com/marketplace/actions/download-a-build-artifact)。两者的文档都在 [工作流工件](https://docs.github.com/zh/actions/concepts/workflows-and-actions/workflow-artifacts) 和 [存储和共享数据](https://docs.github.com/zh/actions/tutorials/store-and-share-data)。

### 在工作流里调用 GitHub API

**[`actions/github-script`](https://github.com/actions/github-script)**  
在步骤里写一小段 JavaScript，调用 GitHub API，并读到这次运行的上下文。适合给 Issue 评论、加标签这类短操作。

市集：[GitHub Script](https://github.com/marketplace/actions/github-script)。输入和示例在仓库 README。

### GitHub Pages

静态站点的自定义发布流程通常是三步：配置站点、上传 Pages 专用工件、部署。总说明见 [将自定义工作流与 GitHub Pages 配合使用](https://docs.github.com/zh/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)（[英文](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)）。

这组 action 和上面的 `upload-artifact` 不是同一个：Pages 要的是 `upload-pages-artifact` 打出来的包。

**[`actions/configure-pages`](https://github.com/actions/configure-pages)**  
启用 Pages，并取出站点元数据，供静态站点生成器使用。

市集：[Configure GitHub Pages](https://github.com/marketplace/actions/configure-github-pages)。

**[`actions/upload-pages-artifact`](https://github.com/actions/upload-pages-artifact)**  
把构建好的静态文件打包成 Pages 能部署的工件。构建 job 的最后一步常用它。

市集：[Upload GitHub Pages artifact](https://github.com/marketplace/actions/upload-github-pages-artifact)。

**[`actions/deploy-pages`](https://github.com/actions/deploy-pages)**  
把该工件部署到 GitHub Pages。这个 job 需要 `pages: write` 和 `id-token: write` 权限，并引用 `github-pages` 环境。细节见上面的 Pages 文档。

市集：[Deploy GitHub Pages](https://github.com/marketplace/actions/deploy-github-pages)。

**[`actions/jekyll-build-pages`](https://github.com/actions/jekyll-build-pages)**  
用 Jekyll 构建站点。只有 Jekyll 站点需要它；别的生成器自己构建，再交给 `upload-pages-artifact`。

市集：[Jekyll Build Pages](https://github.com/marketplace/actions/jekyll-build-pages)。

该文档示例里写的是 `configure-pages@v5`、`upload-pages-artifact@v4`、`deploy-pages@v4`。核对仓库时，这三个 action 已有更新的主版本（configure-pages v6、upload-pages-artifact v5、deploy-pages v5）。以各仓库 README 的 Usage 为准。

### 构建和推送 Docker 镜像

发布镜像的官方教程是 [发布 Docker 映像](https://docs.github.com/zh/actions/tutorials/publish-packages/publish-docker-images)（[英文](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images)）。常见组合是下面四个 Docker 官方 action，而不是 `actions/*`。

**[`docker/login-action`](https://github.com/docker/login-action)**  
登录 Docker Hub、GitHub Container Registry 或其他镜像仓库。密码放在 secret 里，不要写进工作流文件。

市集：[Docker Login](https://github.com/marketplace/actions/docker-login)。

**[`docker/setup-buildx-action`](https://github.com/docker/setup-buildx-action)**  
准备 Docker Buildx 构建器，后面的构建步骤才能做多平台构建和缓存导出。

市集：[Docker Setup Buildx](https://github.com/marketplace/actions/docker-setup-buildx)。

**[`docker/build-push-action`](https://github.com/docker/build-push-action)**  
用 Buildx 构建镜像并推送，支持多平台、secret 和远程缓存。

市集：[Build and push Docker images](https://github.com/marketplace/actions/build-and-push-docker-images)。

**[`docker/metadata-action`](https://github.com/docker/metadata-action)**  
从分支、标签和 GitHub 事件生成镜像的 tag 和 label，再交给 `build-push-action`。

市集：[Docker Metadata action](https://github.com/marketplace/actions/docker-metadata-action)。

## 一份可运行的示例

把下面的内容存成 `.github/workflows/node.yml`（文件名自定，扩展名用 `.yml` 或 `.yaml`）。它在 push 和 Pull Request 时检出代码、安装 Node.js 并跑测试。写法与 GitHub 文档 [构建和测试 Node.js](https://docs.github.com/zh/actions/tutorials/build-and-test-code/nodejs) 里的单版本示例一致：`actions/checkout@v6`、`actions/setup-node@v7`。编写本文时 checkout 的最新发行版已是 v7.0.1，普通检出用 `@v6` 或更新的主版本都可以。

`npm ci` 需要仓库里已有 `package-lock.json` 或 `npm-shrinkwrap.json`。没有锁文件时，把这一步改成 `npm install`。`node-version` 改成项目实际使用的版本。不写 `branches` 时，任意分支的 push、以及任意目标分支的 Pull Request 都会触发。

```yaml
name: Node.js CI

on:
  push:
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v7
        with:
          node-version: "20.x"
      - run: npm ci
      - run: npm test
```

提交并推送后，在仓库的 Actions 页面能看到这次运行。要改成定时或手动触发，把 `on:` 换成 `schedule` 或 `workflow_dispatch`，事件写法见上一节的文档链接。
