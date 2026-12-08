import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 1. Node 24 中 import.meta 的内置属性
// url: 当前模块的 file:// URL
console.log("url:     ", import.meta.url);

// filename: 当前文件绝对路径（替代 CJS 的 __filename）
console.log("filename:", import.meta.filename);

// dirname: 当前目录绝对路径（替代 CJS 的 __dirname）
console.log("dirname: ", import.meta.dirname);

// main: 是否直接作为入口运行（类似 Python 的 __name__ == "__main__"）
console.log("main:    ", import.meta.main);

// 2. 按 ESM 规则解析模块路径，返回 file:// URL
console.log("resolve typescript:", import.meta.resolve("typescript"));

// 3. 常见用法：按“相对当前文件”定位路径（不受终端当前目录 cwd 影响）
const pkgPathByJoin = path.join(import.meta.dirname, "../package.json");
const pkgUrl = new URL("../package.json", import.meta.url);

console.log("pkgPathByJoin:", pkgPathByJoin);
console.log("pkgPathByUrl: ", fileURLToPath(pkgUrl));

// fs/promises 的 readFile 可以直接传 URL 对象
const pkgText = await readFile(pkgUrl, "utf8");
const pkg = JSON.parse(pkgText) as { name: string; version: string };
console.log("读取到的 package.json:", pkg.name, pkg.version);

// 4. 只在直接运行本文件时执行（被其他文件 import 时为 false）
if (import.meta.main) {
  console.log("当前文件是入口文件，执行主逻辑");
}
