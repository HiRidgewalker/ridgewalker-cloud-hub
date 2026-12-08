/**
 * 前端承接 SSE 流客户端关键代码示例
 * 包含两种常见方式：
 * 1. 原生 EventSource（GET 请求，不支持自定义 Authorization 等请求头）
 * 2. fetch + ReadableStream（支持 POST、自定义请求头，常用于鉴权/大模型流式接口）
 */

// ============================================================================
// 公共类型声明（先显式命名，再在函数签名中引用）
// ============================================================================

export type SseMessageHandler = (data: string, event: MessageEvent) => void;
export type SseDoneHandler = () => void;
export type SseErrorHandler = (error: Event) => void;

/** 调用后断开 SSE 连接，供组件卸载（如 React useEffect cleanup）或用户手动停止时执行 */
export type SseUnsubscribe = () => void;

export interface SseEventHandlers {
  onMessage?: SseMessageHandler;
  onDelta?: SseMessageHandler;
  onDone?: SseDoneHandler;
  onError?: SseErrorHandler;
}

export type SseEventCallback = (eventName: string, data: string) => void;

export interface SsePostOptions {
  headers?: Record<string, string>;
  /** 传入 AbortController 的 signal，用于在外部主动中断正在进行的流式请求 */
  signal?: AbortSignal;
}

interface SseFrame {
  eventName: string;
  data: string;
}

// ============================================================================
// 方式一：原生 EventSource（浏览器内置，自动重连）
// ============================================================================

/**
 * 建立原生 EventSource 连接并按事件类型分发回调。
 * 返回一个无参清理函数，调用方在组件卸载或用户手动停止时执行它以关闭连接。
 */
export function connectSse(
  url: string,
  handlers: SseEventHandlers,
): SseUnsubscribe {
  const es = new EventSource(url);

  function handleMessage(event: Event): void {
    // EventTarget.addEventListener 的参数类型宽泛为 Event，但 SSE message 事件在运行时一定是 MessageEvent
    const messageEvent = event as MessageEvent;
    if (handlers.onMessage) {
      handlers.onMessage(String(messageEvent.data), messageEvent);
    }
  }

  function handleDelta(event: Event): void {
    // 自定义 SSE 事件（event: delta）在运行时同样是携带 data 字段的 MessageEvent
    const messageEvent = event as MessageEvent;
    if (handlers.onDelta) {
      handlers.onDelta(String(messageEvent.data), messageEvent);
    }
  }

  function handleDone(): void {
    if (handlers.onDone) {
      handlers.onDone();
    }
    // 必须主动关闭连接，否则服务端断开后浏览器会按 SSE 规范自动重连
    es.close();
  }

  function handleError(error: Event): void {
    if (handlers.onError) {
      handlers.onError(error);
    }
  }

  // 统一使用 addEventListener 注册监听，语义明确为“登记回调”
  es.addEventListener("message", handleMessage);
  es.addEventListener("delta", handleDelta);
  es.addEventListener("done", handleDone);
  es.addEventListener("none", handleDone);
  es.addEventListener("error", handleError);

  // 闭包：返回的函数捕获了外层的 es 变量，调用方后续执行它时即可关闭当前连接
  function closeConnection(): void {
    es.close();
  }

  return closeConnection;
}

// ============================================================================
// 方式二：fetch + ReadableStream（支持 POST / 自定义 Header / AbortController）
// ============================================================================

function parseSseFrame(frame: string): SseFrame | null {
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith(":")) {
      // SSE 协议中以冒号开头的行是注释，通常用作心跳保活
      continue;
    }
    if (line.startsWith("event:")) {
      eventName = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return {
    eventName,
    data: dataLines.join("\n"),
  };
}

/**
 * 通过 fetch + ReadableStream 发起 POST SSE 请求并逐帧解析事件。
 */
export async function streamSsePost(
  url: string,
  body: unknown,
  onEvent: SseEventCallback,
  options?: SsePostOptions,
): Promise<void> {
  // 可选链 ?.：当 options 未传（undefined）时安全返回 undefined，不会抛出空指针错误
  const customHeaders = options?.headers;
  const signal = options?.signal;

  // 展开运算符 ...：先放入默认请求头，再用调用方传入的同名字段覆盖
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
    ...customHeaders,
  };

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      // 解构赋值：从 reader.read() 返回的对象中直接取出 value 和 done 两个字段
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      // stream: true 防止多字节 UTF-8 字符（如中文）被拆在两个 chunk 之间产生乱码
      buffer += decoder.decode(value, { stream: true });

      // SSE 以空行（\n\n）分隔完整事件帧，最后一段可能尚未收完，留待下一次拼接
      const frames = buffer.split(/\r?\n\r?\n/);
      // 空值合并 ??：左侧为 null 或 undefined 时取右侧默认值 ""
      buffer = frames.pop() ?? "";

      for (const rawFrame of frames) {
        const parsed = parseSseFrame(rawFrame);
        if (!parsed) {
          continue;
        }

        const isEndSignal =
          parsed.eventName === "done" ||
          parsed.eventName === "none" ||
          parsed.data === "[DONE]";
        if (isEndSignal) {
          await reader.cancel();
          return;
        }

        onEvent(parsed.eventName, parsed.data);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
