# 用 Node.js 和 TypeScript 写后端

> 整理日期：2026-12-02  
> 读者：已经会 JavaScript 的变量、函数、对象、数组、Promise 和 `async`/`await`，还不熟悉怎么在服务器上用 Node 写后端，以及怎么把 TypeScript 配进去。  
> 本文只写后端里反复碰到的运行时用法。每个 API 的完整参数以链接的官方页面为准。

## 三层：语言、运行时、类型

JavaScript 是语言。浏览器和 Node 都执行它，语法是同一套。

Node.js 是把这门语言放在服务器上跑的运行时。它使用 V8，并带上浏览器里没有的能力：文件系统、网络、进程、环境变量，以及 npm 这类包管理。一个 Node 进程里通常只有一条主线程。I/O（读文件、等网络）在等待时会让出这条线程，响应回来再继续执行。官方介绍见 [Introduction to Node.js](https://nodejs.org/learn/getting-started/introduction-to-nodejs)。

TypeScript 是加在 JavaScript 上的类型层。`tsc` 做类型检查，并可以发出 JavaScript。Node 从某一版本起也能直接跑只含可擦除类型语法的 `.ts` 文件，但那一步只删类型，不做类型检查。类型系统本身见 [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html) 和写给会 JavaScript 的人的 [TypeScript for JavaScript Programmers](https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html)。

## 文档入口

下面的页面在 2026-12-02 都打开核对过。Node.js 的 Learn 和 API 以英文发布，这里链英文页。当天 API 文档站的版本是 v26.14.0。

| 内容 | 文档 |
| --- | --- |
| Node 是什么 | [Introduction to Node.js](https://nodejs.org/learn/getting-started/introduction-to-nodejs) |
| Learn 目录 | [Node.js Learn](https://nodejs.org/learn) |
| API 目录 | [Node.js API](https://nodejs.org/api/) |
| 直接跑 TypeScript | [Running TypeScript Natively](https://nodejs.org/learn/typescript/run-natively)、[Modules: TypeScript](https://nodejs.org/api/typescript.html) |
| 包和模块格式 | [Modules: Packages](https://nodejs.org/api/packages.html) |
| 下载与支持周期 | [Download](https://nodejs.org/en/download)、[Release schedule](https://github.com/nodejs/Release) |
| TypeScript 手册 | [Handbook](https://www.typescriptlang.org/docs/handbook/intro.html) |
| 面向 Node 的模块选项 | [Modules reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html)、[`tsconfig`](https://www.typescriptlang.org/tsconfig/) |

## 版本

核对当天，发布日程里 Node.js 26 是 Active LTS，24 和 22 是 Maintenance LTS。补丁号会继续涨，以下载页为准。新服务用 Active LTS。本文的示例在 Node.js v22.23.5 上跑过；22.18 起就能直接跑下面的 `.ts` 文件。类型擦除被标成稳定，是从 24.12.0 和 25.2.0 起。

这些界线都来自对应 API 页的 History 表。

| 能力 | 文档里的版本 |
| --- | --- |
| 全局 `fetch` 不再实验 | v21.0.0。v18.0.0 起已经不用加 `--experimental-fetch`。见 [`fetch`](https://nodejs.org/api/globals.html#fetch) |
| `node --watch` 稳定 | v22.0.0、v20.13.0。见 [`--watch`](https://nodejs.org/api/cli.html#--watch) |
| 类型擦除默认开启 | v23.6.0、v22.18.0 |
| 类型擦除不再打实验警告 | v24.3.0、v22.18.0 |
| 类型擦除标为稳定 | v25.2.0、v24.12.0。见 [Type stripping](https://nodejs.org/api/typescript.html#type-stripping) |
| `--env-file` 不再实验 | v24.10.0、v22.21.0。v20.6.0 加入。见 [`--env-file`](https://nodejs.org/api/cli.html#--env-filefile) |
| `import.meta.dirname`、`import.meta.filename` 不再实验 | v24.0.0、v22.16.0 |
| 没有 `"type"` 时的语法探测默认开启 | v22.7.0、v20.19.0。稳定性仍是 1.2 Release candidate |
| `require("node:…")` | v16.0.0、v14.18.0 |
| 一次性 `crypto.hash()` 不再实验 | v25.5.0、v24.13.1 |

低于 22.18 时，直接跑 `.ts` 要加 `node --experimental-strip-types`。Learn 页写的也是这条线：[Running TypeScript Natively](https://nodejs.org/learn/typescript/run-natively)。

## 后端项目怎么组织

一个服务就是一个目录：`package.json` 描述项目，源码放在 `src/`，用脚本启动。Node 自带 npm。pnpm 是另一个客户端，读的是同一份 `scripts`。选定一个，仓库里只留它的锁文件。pnpm 的说明见 [Motivation](https://pnpm.io/motivation) 和 [`pnpm run`](https://pnpm.io/cli/run)。

`package.json` 里后端会先碰到这几项。字段说明见 [npm package.json](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#engines) 和 [npm scripts](https://docs.npmjs.com/cli/v11/using-npm/scripts/)。

| 字段 | 作用 |
| --- | --- |
| `"type": "module"` | 这个目录里的 `.js` / `.ts` 按 ESM 处理。见 [Node 的 `"type"`](https://nodejs.org/api/packages.html#type) |
| `"private": true` | 这个包不发布到 npm |
| `"engines"` | 声明需要的 Node 版本 |
| `"scripts"` | `npm run <名字>` 要执行的命令 |

应用的入口写在 `scripts` 里，把文件交给 `node`。进程监听端口之后会一直停在那里，因为服务器这个句柄还挂在事件循环上。`server.close()` 之后，如果没有别的未完成工作，进程会自己退出。

```bash
npm install
npm run dev
npm run build
npm start
```

pnpm 对应 `pnpm install`、`pnpm dev`、`pnpm build`、`pnpm start`。

## 事件循环

Node 用一个进程扛很多并发连接，靠的是异步 I/O。请求处理里用 `fs/promises`、`fetch`、`http` 这种会让出线程的接口。在请求回调里同步读大文件，或者做长时间的计算，这条线程上的其他请求会一起等。官方说明：[Don't block the event loop](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop)。

短字符串做一次哈希可以同步完成。大文件要走流。

## 模块系统

Node 同时支持 ESM（`import` / `export`）和 CommonJS（`require` / `module.exports`）。它不会把一种语法改写成另一种。判定规则见 [Determining module system](https://nodejs.org/api/packages.html#determining-module-system)。

| 文件 | 模块格式 |
| --- | --- |
| `.mjs`、`.mts` | ESM |
| `.cjs`、`.cts` | CommonJS |
| `.js`、`.ts` | 看最近一层 `package.json` 的 `"type"`。`"module"` 是 ESM，`"commonjs"` 是 CommonJS |
| `.tsx` | Node 的类型擦除不跑这种文件 |

没有 `"type"` 时，`.js` 称为 ambiguous：先按 CommonJS 解析；解析失败且源码里有 `import`、`export`、`import.meta` 或顶层 `await`，再按 ESM 重试。这就是语法探测，从 v22.7.0、v20.19.0 起默认开启，稳定性仍是 Release candidate。见 [Syntax detection](https://nodejs.org/api/packages.html#syntax-detection)。新项目把 `"type"` 写清楚。本文的服务用 `"type": "module"`。

内置模块和 npm 上的第三方包装的是两回事。内置模块用 `node:` 前缀，这样不会和同名的第三方包撞车：

```ts
import { readFile } from "node:fs/promises";
```

`require("node:fs")` 从 v16.0.0、v14.18.0 起可用。说明见 [`node:` imports](https://nodejs.org/api/esm.html#node-imports)。第三方包装进 `dependencies`，用包名导入。

ESM 的相对路径必须带扩展名，目录索引也要写全，例如 `./routes/index.js`。见 [Mandatory file extensions](https://nodejs.org/api/esm.html#mandatory-file-extensions)。

## HTTP：先用内置的

小服务用内置的 `http` 即可。对外请求用全局 `fetch`（基于 undici）。路由、中间件、校验变多之后，再选一个跑在 Node 上的框架。常见的有 [Express](https://expressjs.com/)、[Fastify](https://fastify.dev/)、[Hono](https://hono.dev/)。它们负责分发请求，底层仍是 Node 的网络和事件循环。本文不写框架用法。

`fetch` 从 v18.0.0 起默认可用，从 v21.0.0 起不再实验。配套的全局对象有 `Headers`、`Request`、`Response`、`FormData`。

## 接上 TypeScript

Node 运行时本身没有类型。编辑器和 `tsc` 要靠声明文件。安装：

```bash
npm install --save-dev typescript @types/node
```

`@types/node` 描述 `process`、`fs`、`http` 这些 API，主版本和 Node 主版本对齐：Node 22 用 `@types/node@22`，Node 24 用 `@types/node@24`，Node 26 用 `@types/node@26`。包在 [DefinitelyTyped 的 `types/node`](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node)，安装方式见 [Consumption](https://www.typescriptlang.org/docs/handbook/declaration-files/consumption.html)。npm 上的包名是 [`@types/node`](https://www.npmjs.com/package/@types/node)。

面向 Node 的 `tsconfig.json` 用 `nodenext`。这个 `module` 会连带要求 `moduleResolution` 也是 `nodenext`，并且按每个文件自己的格式决定发出 ESM 还是 CommonJS。说明见手册里的 [`node16` / `node18` / `node20` / `nodenext`](https://www.typescriptlang.org/docs/handbook/modules/reference.html#node16-node18-node20-nodenext)，以及 [`module`](https://www.typescriptlang.org/tsconfig/module.html)、[`moduleResolution`](https://www.typescriptlang.org/tsconfig/moduleResolution.html)。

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

| 选项 | 为什么这样设 |
| --- | --- |
| `target` | 发给 Node 22+ 的 JavaScript 用 `es2024` 就够。只打算 `node file.ts`、不发出 JS 时，Node 文档里的示例用 `esnext` 加 `noEmit` |
| `lib` | 默认 lib 带浏览器类型。后端改成只有 ES 标准库，Node API 的类型由 `@types/node` 提供 |
| `types` | 只自动引入 `@types/node` |
| `strict` | 打开一组严格检查。见 [`strict`](https://www.typescriptlang.org/tsconfig/strict.html) |
| `outDir` / `rootDir` | `tsc` 把 `src/` 发到 `dist/`。见 [`outDir`](https://www.typescriptlang.org/tsconfig/outDir.html) |
| `verbatimModuleSyntax` | 没标 `type` 的 import 会留在输出里，标了 `type` 的会被删掉。这和 Node 类型擦除的行为一致。见 [`verbatimModuleSyntax`](https://www.typescriptlang.org/tsconfig/verbatimModuleSyntax.html) |
| `erasableSyntaxOnly` | 禁止 `enum`、带运行时代码的 `namespace`、参数属性这类需要生成代码的语法。TypeScript 5.8 起有这个选项。见 [`erasableSyntaxOnly`](https://www.typescriptlang.org/tsconfig/erasableSyntaxOnly.html) |
| `rewriteRelativeImportExtensions` | 相对路径里的 `.ts` 在发出 JS 时改写成 `.js`。TypeScript 5.7 起有这个选项。见 [`rewriteRelativeImportExtensions`](https://www.typescriptlang.org/tsconfig/rewriteRelativeImportExtensions.html) |
| `skipLibCheck` | 跳过依赖里 `.d.ts` 的检查，编译更快 |

Node 的 API 文档建议 TypeScript 5.8 或更新，并给出一份相近的 `tsconfig`（`target` 用 `esnext`，只跑 `.ts` 时再加 `noEmit`）。Learn 页写的是 5.7 或更高。本文示例的依赖范围是 `"typescript": "^5.8.0"`，因为用到了 `erasableSyntaxOnly`。

### 开发和生产怎么跑

两条路可以并存。

1. 开发时直接跑源码。Node 22.18 及以上：`node --watch src/server.ts`。`--watch` 会在文件变化时重启进程。类型检查另跑 `tsc --noEmit`。Node 跑 `.ts` 的时候不做类型检查，也不读 `tsconfig.json`。
2. 生产先发出 JavaScript，再跑普通的 JS：`tsc`，然后 `node dist/server.js`。发出的文件不再依赖类型擦除。

类型擦除只去掉能直接删掉的语法：类型标注、接口、类型别名、`import type`。下面这些会得到 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`，或者在解析阶段失败：

- `enum`
- 含运行时代码的 `namespace`
- 参数属性（`constructor(public x: number)` 这种）
- import 别名（`import foo = require("foo")`）
- 装饰器

v26.0.0 移除了 `--experimental-transform-types`。需要这些语法时，用 `tsc` 发出 JS，或用一个会做转换的工具。Node 文档以 [`tsx`](https://github.com/privatenumber/tsx) 为例：

```bash
npm install --save-dev tsx
npx tsx src/server.ts
node --import=tsx src/server.ts
```

`tsx watch src/server.ts` 是它自己的监听命令。`tsx` 仍然不做类型检查，类型检查还是 `tsc --noEmit`。见 [Full TypeScript support](https://nodejs.org/api/typescript.html#full-typescript-support)。

另外两件类型擦除不会做的事：`tsconfig` 的 `paths` 不会被改写；`node_modules` 里的 `.ts` 默认也不擦除。发布出去的包带已经生成的 JavaScript。

`import type` 必须写成类型导入。写成值导入的话，擦除之后 Node 仍会去加载那个模块。

```ts
import type { IncomingMessage } from "node:http";
import { createServer, type ServerResponse } from "node:http";
```

## 相对导入要写扩展名

这是 ESM 加 TypeScript 时最常踩的地方。`moduleResolution` 为 `node16` 或 `nodenext` 时，相对路径不能省略扩展名。漏写时 `tsc` 报 TS2835，并提示你改成 `.js`：

```ts
import { greet } from "./greet.js";
```

源文件可以仍叫 `greet.ts`。TypeScript 看到 `./greet.js` 会去找 `greet.ts` 来做类型检查，发出的 `dist/greet.js` 里这条路径保持不变，`node dist/main.js` 因此找得到文件。见手册里的 [file extension substitution](https://www.typescriptlang.org/docs/handbook/modules/reference.html#file-extension-substitution)。

直接 `node src/main.ts` 时，路径必须是磁盘上真实的文件。`./greet.js` 会报 `ERR_MODULE_NOT_FOUND`，因为旁边只有 `greet.ts`。Node 要求写成：

```ts
import { greet } from "./greet.ts";
```

没有 `rewriteRelativeImportExtensions` 时，`tsc` 会拒绝 `.ts` 后缀（TS5097），并提示打开 `allowImportingTsExtensions`。打开 `rewriteRelativeImportExtensions` 之后，源码写 `./greet.ts`，`node src/main.ts` 能跑，`tsc` 发出的 JS 里会变成 `./greet.js`，`node dist/main.js` 也能跑。Node 文档推荐的 `tsconfig` 用的就是这个选项。说明见 [TypeScript 5.7 的 path rewriting](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-7.html#path-rewriting-for-relative-paths)。

只有一个文件、没有相对导入时，两条路没有这个差别。文末的示例就是单文件。

## 常用运行时 API

### `import`、`require`、当前文件

CommonJS 文件里用 `require`。`__dirname` 和 `__filename` 只存在于 CommonJS。见 [CommonJS modules](https://nodejs.org/api/modules.html#modules-commonjs-modules) 和 [`__dirname`](https://nodejs.org/api/modules.html#__dirname)。

```js
const { createServer } = require("node:http");
console.log(__dirname);
```

ESM 里没有 `require`、`exports`、`module`、`__dirname`、`__filename`。见 [No `__filename` or `__dirname`](https://nodejs.org/api/esm.html#no-__filename-or-__dirname)。当前模块的 URL 是 `import.meta.url`。从 v24.0.0、v22.16.0 起，`import.meta.dirname` 和 `import.meta.filename` 不再实验，而且只在 `file:` 模块上有。更早的写法是 `fileURLToPath`。

```ts
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const directory = import.meta.dirname;
const filename = import.meta.filename;
const sameFile = fileURLToPath(import.meta.url);
const notePath = path.join(directory, "note.txt");

const require = createRequire(import.meta.url);
const { readFileSync } = require("node:fs");
```

`import.meta.url`：[import.meta.url](https://nodejs.org/api/esm.html#importmetaurl)。目录和文件名：[import.meta.dirname](https://nodejs.org/api/esm.html#importmetadirname)。在 ESM 里构造 `require`：[module.createRequire](https://nodejs.org/api/module.html#modulecreaterequirefilename)。`path.join`：[path.join](https://nodejs.org/api/path.html#pathjoinpaths)。`fileURLToPath`：[url.fileURLToPath](https://nodejs.org/api/url.html#urlfileurltopathurl-options)。

### `process`

`process` 是当前进程。环境变量都是字符串或未设置。端口要自己换成数字。

```ts
const port = Number(process.env.PORT ?? "3000");
const args = process.argv.slice(2);
console.log(process.cwd(), port, args);
process.exitCode = 1;
```

`process.argv` 的下标 0 是 `node` 可执行文件，下标 1 是脚本路径，从下标 2 起才是传入的参数。

Node 不会自动读 `.env` 文件。`--env-file` 会把文件里的变量放进 `process.env`；进程里已经有的同名变量优先。文件不存在会抛错。从 v24.10.0、v22.21.0 起这个旗标不再实验。

```bash
node --env-file=.env dist/server.js
```

大多数时候设置 `process.exitCode`，让事件循环自己结束。`process.exit()` 会立刻退出，还没写完的 stdout 可能被截断。

| API | 文档 |
| --- | --- |
| `process.env` | [process.env](https://nodejs.org/api/process.html#processenv) |
| `process.argv` | [process.argv](https://nodejs.org/api/process.html#processargv) |
| `process.cwd()` | [process.cwd](https://nodejs.org/api/process.html#processcwd) |
| `process.exitCode` | [process.exitCode](https://nodejs.org/api/process.html#processexitcode-1) |
| `process.exit()` | [process.exit](https://nodejs.org/api/process.html#processexitcode) |
| `--env-file` | [--env-file](https://nodejs.org/api/cli.html#--env-filefile) |

### `fs/promises`

用 promise 版，避免在请求里用同步的 `readFileSync`。`readFile` / `writeFile` 接受路径字符串，也接受 `URL`。

```ts
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const note = fileURLToPath(new URL("./note.txt", import.meta.url));
await writeFile(note, "你好\n", "utf8");
const text = await readFile(new URL("./note.txt", import.meta.url), "utf8");
```

见 [Promises API](https://nodejs.org/api/fs.html#promises-api) 和 [`fsPromises.readFile`](https://nodejs.org/api/fs.html#fspromisesreadfilepath-options)。

### `Buffer`

`Buffer` 是 Node 里的字节序列，也是全局对象，还可以从 `node:buffer` 导入。字符串和字节之间要指定编码。HTTP 的 `Content-Length` 按字节计，用 `Buffer.byteLength`。

```ts
import { Buffer } from "node:buffer";

const raw = Buffer.from("你好", "utf8");
console.log(raw.toString("utf8"), Buffer.byteLength("你好"));
```

见 [Buffer](https://nodejs.org/api/buffer.html) 和 [`Buffer.from(string)`](https://nodejs.org/api/buffer.html#static-method-bufferfromstring-encoding)。

### `events`

很多 Node API 是事件发射器：HTTP 服务器、流、进程。自己分发一个消息时用 `EventEmitter`。

```ts
import { EventEmitter } from "node:events";

const bus = new EventEmitter();
bus.on("ready", (port: number) => {
  console.log(port);
});
bus.emit("ready", 3000);
```

见 [`EventEmitter`](https://nodejs.org/api/events.html#class-eventemitter)。

### streams

流用来分块处理数据，避免把整个文件放进内存。`node:stream/promises` 里的 `pipeline` 把几段接起来，出错时把错误传下去并关掉流。

```ts
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

await pipeline(Readable.from(["hello\n"]), process.stdout);
```

读文件时把 `Readable.from(...)` 换成 `createReadStream(path)`。见 [Streams Promises API](https://nodejs.org/api/stream.html#streams-promises-api) 和 [`stream.pipeline`](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-options)。流的种类见 [Stream](https://nodejs.org/api/stream.html)。

### `fetch`

```ts
try {
  const res = await fetch("https://nodejs.org/api/documentation.json");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data: unknown = await res.json();
  console.log(data);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
```

见 [`fetch`](https://nodejs.org/api/globals.html#fetch)。

### `http.createServer`

`req.url` 只有路径和查询串。要拿查询参数，用 `URL` 配一个基址。

```ts
import { createServer } from "node:http";

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end(url.pathname);
});

server.listen(3000, "127.0.0.1");
```

见 [`http.createServer`](https://nodejs.org/api/http.html#httpcreateserveroptions-requestlistener)。

### `crypto`

`randomUUID()` 生成 RFC 4122 的 UUID v4。短数据的摘要用 `createHash()`。数据不超过大约 5MB 且已经在内存里时，可以用一次性的 `crypto.hash(algorithm, data)`，这个函数从 v24.13.1、v25.5.0 起不再实验；更大或要分块时仍用 `createHash()`。

```ts
import { createHash, randomUUID } from "node:crypto";

const id = randomUUID();
const digest = createHash("sha256").update("hello").digest("hex");
```

见 [`crypto.randomUUID`](https://nodejs.org/api/crypto.html#cryptorandomuuidoptions)、[`crypto.createHash`](https://nodejs.org/api/crypto.html#cryptocreatehashalgorithm-options)、[`crypto.hash`](https://nodejs.org/api/crypto.html#cryptohashalgorithm-data-options)。

### 异步错误

`await` 用 `try`/`catch`。请求回调里的异步函数没有外层可以接住它，拒绝要在回调里处理，文末示例用的是 `.catch`。

没有处理的 Promise 拒绝会发出 `unhandledRejection`。没有监听这个事件时，它会被当成未捕获异常。`--unhandled-rejections` 的默认值是 `throw`，进程以退出码 1 结束。见 [`unhandledRejection`](https://nodejs.org/api/process.html#event-unhandledrejection)、[`uncaughtException`](https://nodejs.org/api/process.html#event-uncaughtexception)、[`--unhandled-rejections`](https://nodejs.org/api/cli.html#--unhandled-rejectionsmode)。

## 最小的 TypeScript HTTP 服务

单文件，读 `PORT` 和 `HOST`，两个 GET 路由，返回 JSON。没有相对导入，所以 `node src/server.ts` 和 `node dist/server.js` 都能跑。

`package.json`：

```json
{
  "name": "mini-api",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22.18"
  },
  "scripts": {
    "dev": "node --watch src/server.ts",
    "typecheck": "tsc --noEmit",
    "build": "tsc",
    "start": "node dist/server.js"
  },
  "devDependencies": {
    "@types/node": "^22.19.21",
    "typescript": "^5.8.0"
  }
}
```

`@types/node` 的主版本按你的 Node 改。上面这份按 Node 22 来写。`typescript` 写成 `^5.8.0` 时，npm 会装 5.x 的最新版，不会跳到 6 或 7。

`tsconfig.json` 用上一节那一份。

`src/server.ts`：

```ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);
const host = process.env.HOST ?? "127.0.0.1";

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`invalid PORT: ${rawPort}`);
  process.exitCode = 1;
} else {
  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { error: "internal" });
    });
  });

  server.listen(port, host, () => {
    console.log(`listening on http://${host}:${port}`);
  });
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? host}`);

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/hello") {
    const name = url.searchParams.get("name") ?? "world";
    sendJson(res, 200, { message: `Hello, ${name}` });
    return;
  }

  sendJson(res, 404, { error: "not found" });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}
```

开发：

```bash
npm install
npm run typecheck
npm run dev
```

另一个终端：

```bash
curl http://127.0.0.1:3000/health
curl "http://127.0.0.1:3000/hello?name=Ada"
```

分别得到 `{"ok":true}` 和 `{"message":"Hello, Ada"}`。其他路径是 404，`{"error":"not found"}`。`PORT` 超出 0 到 65535 的整数范围时，进程以退出码 1 结束，不监听。

生产：

```bash
npm run build
PORT=3000 npm start
```

`npm start` 跑的是 `node dist/server.js`。需要 `enum` 或按 `tsconfig` 做语法转换时，开发命令改成 `npx tsx watch src/server.ts`，生产仍然先 `tsc` 再 `node dist/`。

2026-12-02 在 Node.js v22.23.5 上跑过这份示例：`typescript@5.9.3` 做了 `tsc` 和 `tsc --noEmit`，`node dist/server.js` 与 `node --watch src/server.ts` 都返回了上面的 JSON。同一份源码和 `tsconfig` 在 `typescript@7.0.2` 下也能通过类型检查，发出的 `dist/server.js` 同样能响应 `/hello`。可选的 `tsx@4.23.15` 能直接跑 `src/server.ts`。
