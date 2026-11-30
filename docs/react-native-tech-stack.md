# React Native 技术栈说明

> 整理日期：2026-12-01  
> 适用场景：以 React Native（Expo）开发可上架的 iOS / Android 应用  
> 本文记录已经确定的技术路线，不是一份开放式选型清单。

## 1. 结论

当前确定的路线如下：

- 框架：Expo + TypeScript，启用 New Architecture 和 Hermes
- 路由：Expo Router
- UI 组件库：HeroUI Native（npm 包名 `heroui-native`），样式方案使用 Uniwind（Tailwind v4）
- 动画：`react-native-reanimated`（不再另选动画引擎）
- 手势：`react-native-gesture-handler`
- 构建与发布：EAS Build / Submit / Update
- 落地原则：先用 HeroUI Native 搭页面并统一 App 风格；只有需要自定义动效或手势时，再直接使用 Reanimated 和 Gesture Handler。不要在 HeroUI 之上再叠一套完整 UI 库。

## 2. 为什么选择 React Native

### 2.1 行业使用情况（2026 年 11 月快照）

原生仍然是已上架应用里最普遍的选择：iOS 以 Swift / SwiftUI 为主，Android 以 Kotlin / Jetpack Compose 为主。跨平台里，Flutter 和 React Native 是主流，其余方案（如 Cordova、Ionic、MAUI）体量更小；Kotlin Multiplatform 在增长，但整体占比仍不大。

下面两组公开统计口径不同，不宜直接相加，但方向一致。

**Appfigures**（按开发 SDK 统计；百分比可能重叠，因为同一应用可以同时带多个 SDK）：

- App Store：Swift 约 84%，Flutter 约 16%，React Native 约 16%
- Google Play：Kotlin 约 77%，Flutter 约 28%，Jetpack Compose 约 27%，React Native 约 21%
- 来源：[Appfigures Top SDKs](https://appfigures.com/top-sdks/development/apps)

**42matters**（更新于 2026-11-28 CET；统计范围是使用了开发者框架的 Android 应用）：

- Kotlin 约 96.95%（约 236 万款）
- Flutter 约 25.34%（约 61.6 万款）
- React Native 约 18.08%（约 44 万款）
- 下载量占比：React Native 约 6.11%，Flutter 约 5.12%
- 来源：[42matters SDK analysis](https://42matters.com/sdk-analysis/top-developer-frameworks-and-no-code-development-sdks)

读法：按应用数量，Flutter 在跨平台里略多；按下载量，React Native 往往更高，这与不少大型应用采用 RN 有关。这些数字会随时间变化，若需最新数据应回查原页。

### 2.2 能否上架，会不会被当成「套壳软件」

可以上架 Google Play 和 App Store。React Native 不是把网站塞进 WebView 的套壳方案：业务逻辑用 JavaScript / TypeScript 编写，界面由原生的 UIView / ViewGroup 渲染，最终交付的是常规的 `.ipa` / `.aab`。

审核针对的是「功能单薄的网站套壳」，不是 React Native 本身：

- Apple App Store Review Guideline 4.2（截至 2026-10-16 的更新）拒绝的是重新包装的网站，不是 RN 应用
- Google Play 的 Webviews and Affiliate Spam、以及功能过于有限等条款，针对的同样是薄包装和低价值应用

需要注意：如果一个 RN 应用实际上只是在 WebView 里加载网站，仍然可能被拒。用 RN 做真正的原生界面应用，本身不会因此被判定为套壳。

官方发布说明：

- [Android 签名与发布](https://reactnative.dev/docs/signed-apk-android)
- [发布到 App Store](https://reactnative.dev/docs/publishing-to-app-store)

## 3. 推荐技术栈

安装带原生依赖的包时，优先使用 `npx expo install`，以便与当前 Expo SDK 对齐。

| 层级 | 选择 | 说明 |
| --- | --- | --- |
| 语言与运行时 | TypeScript、Hermes、New Architecture | Expo 默认推荐组合 |
| 路由 | Expo Router | 基于文件的路由，Expo 官方方案 |
| 样式 | Uniwind / NativeWind | HeroUI Native 使用 Uniwind（Tailwind v4） |
| 服务端状态 | TanStack Query | 请求、缓存、刷新 |
| 客户端状态 | Zustand | 轻量全局状态 |
| 表单与校验 | React Hook Form + Zod | 表单状态与 schema 校验 |
| 列表 | FlashList | 长列表性能 |
| 安全存储 | expo-secure-store | 敏感信息 |
| 本地数据 | expo-sqlite 或 MMKV | 按场景选择 |
| 图标 | @expo/vector-icons | Expo 官方图标集 |
| 监控 | Sentry | 崩溃与性能 |
| 构建发布 | EAS Build / Submit / Update | 云构建、上架、热更新 |

初始化项目时，优先使用 HeroUI Native 官方脚手架：

```bash
npx create-heroui-native-app@latest
```

HeroUI Native 在 2026-10-20 发布的 v1.0.11 声明支持 Expo SDK 58、React Native 0.88、Reanimated 4.7。具体版本以创建项目时的官方文档为准。

## 4. 组件库：HeroUI Native

### 4.1 选择理由

Web 端习惯是 Hero UI + Magic UI。移动端暂时没有单独的设计系统，当前目标是保证 App 风格统一，而不是在多个完整 UI 库之间反复挑选。

因此默认只用一套组件库：**HeroUI Native**。它是 HeroUI（原 NextUI）的官方 React Native 版本，许可证为 Apache 2.0，基于 Uniwind / Tailwind v4，通过 `HeroUINativeProvider` 提供主题。官方文档将其标为可用于生产。

补充约定：

- 这是移动端库。Web 端继续使用 HeroUI React，不要把两端的包混用。
- 开源部分免费；日期、图表、部分手势控件等 Pro 能力属于付费增值，按需购买。
- Magic UI 没有官方 React Native 移植，不要期望在 RN 里直接使用 Magic UI。

快速开始见 [HeroUI Native 文档](https://heroui.com/docs/native/getting-started)。

### 4.2 与 gluestack-ui 的区别

两者都能做风格统一的 App，但工作方式不同，不要同时作为「主组件库」使用。

| 维度 | HeroUI Native | gluestack-ui v5 |
| --- | --- | --- |
| 获取方式 | 以 npm 包安装和升级 | 类似 shadcn，把源码拷进仓库（MIT）；后续要自己合并上游变更 |
| 设计完整度 | 带有 HeroUI 的既定外观，适合还没有自己设计系统的项目 | 更偏 unstyled / primitives，样式主要由项目自己定义 |
| 平台定位 | 与 Web 版 HeroUI 是官方兄妹库，但该包本身面向移动端 | v5 文档以 Expo Router 为先；官方曾说明 Next.js 当时不受支持 |
| 主题与升级 | 跟随包装升级；主题通过 Provider 统一 | 源码在自己仓库里，改动自由度高，也要自己维护 |

对当前需求（先保证风格一致，并和 Web 端 HeroUI 习惯对齐），HeroUI Native 更合适。

### 4.3 使用约定

按钮、输入框、Toast、底部弹层等基础组件一律使用 HeroUI Native。不要再引入 Paper、Tamagui，也不要把 gluestack-ui 当作第二套完整 UI 库，以免两套主题和交互互相冲突。

## 5. 动画与手势

### 5.1 Reanimated 和 Gesture Handler 分别做什么

日常做页面时，优先使用 HeroUI Native 组件自带的动画，通过组件的 `animation` 属性调整出场和节奏。官方说明会自动尊重系统的「减少动态效果」。只有在需要滑动删除、拖拽排序、跟手拖动关闭等自定义交互时，才直接编写这两套 API。

它们经常一起出现，但不是同一类东西：

- **react-native-gesture-handler** 负责识别手指在做什么：点击、长按、滑动、拖动、捏合等。识别发生在系统这一层，即使 JavaScript 正忙着请求数据或刷新列表，手势也不容易丢失。
- **react-native-reanimated** 负责让界面顺滑地动起来：淡入淡出、弹性回弹、列表项进场离场，以及让视图跟着手指移动。动画跑在界面线程上，不会因为 JS 卡住而明显卡顿。

典型组合是底部弹层被向下拖、松手后回弹或关闭：认出「正在拖、拖了多远、松手了」的是 Gesture Handler；让弹层跟随移动并做回弹或关闭动画的是 Reanimated。HeroUI Native 里的滑块、底部弹层、手势关闭等，底层就是这两套能力。

### 5.2 它们是官方核心库，还是普通 Hook 封装？

都不是。

它们不是 Meta 放进 React Native 核心里的官方原生库，也不是只在 JavaScript 里包一层的 Hook 库。两者都由 Software Mansion 维护，是带原生实现的第三方 React Native 库。

开发时写的是 TypeScript，也会用到 Hook（例如 `useSharedValue`、`useAnimatedStyle`）以及 `Gesture.Pan()` 这类 API。但下面还有打进 iOS / Android 包里的原生代码，手势识别和动画在系统界面线程上运行。这就是它们通常比 React Native 自带的 `Animated` 和 `PanResponder` 更跟手、更不容易卡的原因。

可以这样理解：对开发者是熟悉的 React 写法，对手机是真正的原生能力。Expo 和 React Native 文档目前把它们当作标准推荐，HeroUI Native 也将它们列为依赖。安装时使用 `npx expo install`，以便和当前 SDK 对齐。

相关文档：

- [Expo 动画说明](https://docs.expo.dev/develop/user-interface/animation/)
- [Reanimated](https://docs.swmansion.com/react-native-reanimated/)
- [Gesture Handler](https://docs.swmansion.com/react-native-gesture-handler/)
- [HeroUI Native 入门](https://heroui.com/docs/native/getting-started)

### 5.3 特效库：按需添加，不作为第二套 UI 库

| 需求 | 选择 | 说明 |
| --- | --- | --- |
| 设计师从 After Effects 导出的成片动画 | Lottie（`lottie-react-native`） | [lottie-react-native](https://github.com/lottie-react-native/lottie-react-native) |
| 粒子、模糊、着色器、自定义绘制 | React Native Skia（`@shopify/react-native-skia`） | [React Native Skia](https://shopify.github.io/react-native-skia/) |
| 类似 Magic UI 的现成动效组件（数字滚动、文字出场、Loader、滑动确认等） | beUI Native | [beUI Native](https://beui.dev/react-native)，基于 Reanimated + Gesture Handler + Uniwind，使用 `npx beui-native add` 把源码拷进项目 |

beUI Native 只作为特效组件使用，按钮、输入框、Toast 等继续使用 HeroUI Native。它的文档中测试的是 Expo SDK 57 / React Native 0.86。如果项目使用 Expo SDK 58，添加前先核对 Reanimated 和 Uniwind 的版本是否兼容。

不推荐在新项目里把 Moti 作为默认动画方案：Reanimated 4 的 CSS transitions 已经覆盖了它的很多场景，而且 Moti 一段时间没有跟上当前主线版本。

## 6. 当前落地顺序

1. 使用 HeroUI Native 官方脚手架（或 Expo 项目手动接入）初始化工程，先把主题、基础组件和页面结构搭起来，保证 App 风格一致。
2. 优先使用 HeroUI 组件自带的 `animation` 和已有手势能力。
3. 出现 HeroUI 覆盖不了的跟手交互或自定义动画时，再直接使用 Reanimated 和 Gesture Handler。
4. 只有在有成片动画、复杂绘制，或需要类似 Magic UI 的现成特效时，再分别引入 Lottie、React Native Skia 或 beUI Native。

## 7. 参考链接

- [HeroUI Native 入门](https://heroui.com/docs/native/getting-started)
- [Expo 动画](https://docs.expo.dev/develop/user-interface/animation/)
- [Reanimated](https://docs.swmansion.com/react-native-reanimated/)
- [Gesture Handler](https://docs.swmansion.com/react-native-gesture-handler/)
- [Lottie for React Native](https://github.com/lottie-react-native/lottie-react-native)
- [React Native Skia](https://shopify.github.io/react-native-skia/)
- [beUI Native](https://beui.dev/react-native)
- [gluestack-ui](https://gluestack.io/ui/docs/home/getting-started/installation)
- [React Native 发布到 Android](https://reactnative.dev/docs/signed-apk-android)
- [React Native 发布到 App Store](https://reactnative.dev/docs/publishing-to-app-store)

## 8. 说明

文中的市场数据和版本号来自 2026 年 11 月至 12 月的公开资料，用于记录当时的选型依据。依赖的具体版本，以项目创建时的官方文档和 `npx expo install` 的解析结果为准。
