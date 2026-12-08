# node-project-workspace 初始化说明

> 适用环境：Node.js v24+（原生支持直接运行 `.ts` 文件与 `--watch`）、npm 11+。

## 1. 初始化 `package.json`

直接指定 ESM 模块格式和私有项目标识：

```bash
npm init -y --init-type module --init-private
```

如果希望以后所有项目默认使用该配置，可设为 npm 全局默认值：

```bash
npm config set init-type module
npm config set init-private true
```

## 2. 安装 TypeScript 开发依赖

`@types/node` 主版本与当前 Node 主版本保持一致（Node 24 使用 `^24`）：

```bash
npm install -D typescript @types/node@^24
```

## 3. 后续需要在 `package.json` 中更改/补充的内容

`npm init` 无法通过参数直接设置自定义 `scripts` 和 `engines`，需要后续补充（如果初始化时没加 `--init-type module` / `--init-private`，也需要一并补改）：

- **必须（使用 ESM 时）**：确认 `"type": "module"`（默认生成的是 `"commonjs"`）。
- **建议补充**：
  - `"private": true`：防止误发布到 npm。
  - `"engines"`：声明 Node 版本要求，例如 `{ "node": ">=24" }`。
  - `"scripts"`：补充开发、类型检查、构建和启动脚本。
- **可选清理**：`npm init` 默认生成的 `main`、`keywords`、`author` 等元信息留着不影响运行，按需保留或删除。

### 方式一：通过 `npm pkg set` 命令写入

```bash
npm pkg set type=module
npm pkg set private=true --json
npm pkg set engines.node=">=24"
npm pkg set scripts.dev="node --watch src/server.ts"
npm pkg set scripts.typecheck="tsc --noEmit"
npm pkg set scripts.build="tsc"
npm pkg set scripts.start="node dist/server.js"
```

### 方式二：手动修改后的 `package.json` 参考

（保留 `npm install` 自动写入的 `devDependencies`）

```json
{
  "name": "node-project-workspace",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "dev": "node --watch src/server.ts",
    "typecheck": "tsc --noEmit",
    "build": "tsc",
    "start": "node dist/server.js"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "typescript": "^5.8.0"
  }
}
```

## 4. 新增配置文件

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "lib": ["es2024"],
    "types": ["node"],
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "skipLibCheck": true,
    "rewriteRelativeImportExtensions": true
  },
  "include": ["src"]
}
```

### `.gitignore`

```gitignore
node_modules/
dist/
.env
```

## 5. 常用运行命令

在 `src/server.ts` 写好入口代码后：

```bash
npm run typecheck           # TypeScript 类型检查
npm run dev                 # 开发监听运行（Node 24 直接运行 .ts）
npm run build && npm start  # 编译到 dist/ 后运行 JS
```


## 6. `package.json` 各配置项作用说明

> 注意：`package.json` 必须是严格 JSON，**不能**直接写 `//` 或 `/* */` 注释（否则 `node` 和 `npm` 会解析报错），因此将字段说明整理在此处。

| 字段 | 作用说明 |
| --- | --- |
| `name` | 包/项目名称（npm 包标识） |
| `version` | 项目版本号，遵循语义化版本（SemVer） |
| `description` | 项目简介（`npm init` 检测到 `README.md` 时会自动抓取首段） |
| `main` | CommonJS 场景下作为第三方包被 `require()` 时的默认入口文件；作为独立服务运行时通常用不到 |
| `scripts.test` | `npm test` 执行的测试命令（目前为 `npm init` 默认占位脚本） |
| `scripts.dev` | `npm run dev`：用 Node 24 原生监听模式直接运行 `src/server.ts`，文件变动时自动重启 |
| `scripts.typecheck` | `npm run typecheck`：仅运行 `tsc --noEmit` 做 TypeScript 类型检查，不输出 JS 文件 |
| `scripts.build` | `npm run build`：运行 `tsc`，按 `tsconfig.json` 将 `src/` 编译为 JS 输出到 `dist/` |
| `scripts.start` | `npm start`：生产启动命令，运行编译后的 `dist/server.js` |
| `keywords` | 发布到 npm 仓库时的搜索关键词（私有项目可留空或删除） |
| `author` | 作者信息（元信息，可留空或删除） |
| `license` | 开源许可证标识（如 `ISC`、`MIT`） |
| `type` | 模块系统类型；`"module"` 表示目录内 `.js` / `.ts` 默认按 ESM（`import`/`export`）解析 |
| `private` | 设为 `true` 禁止被 `npm publish` 误发布到 npm 仓库 |
| `devDependencies` | 仅开发/构建期需要的依赖：`@types/node` 提供 Node 内置 API 类型声明，`typescript` 提供 `tsc` 编译器与类型检查 |
| `engines.node` | 声明项目要求的 Node.js 版本范围（`>=24`） |
