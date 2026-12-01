import { fetch as expoFetch } from "expo/fetch";

/**
 * 대화 스트림 받기 (structure.md "대화 스트림 (SSE)"). 받는 방식은 `SseTransport` 하나로 바꿔 끼운다:
 * 기본은 `expo/fetch` 스트리밍. 실기기에서 되는 것을 고르는 일(스파이크 A1)은 1b이고, 그때 이 파일의 transport만 바꾼다.
 */
export type SseFrame = { id?: string; event?: string; data: string };

export type SseRequest = {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
};

/** 프레임을 `onFrame`으로 주고, 스트림이 끝나면 resolve, 끊기거나 실패하면 reject. */
export type SseTransport = (request: SseRequest, onFrame: (frame: SseFrame) => void) => Promise<void>;

/** 응답이 200이 아니었다 (예: 401 세션 거절, 400 잘못된 Last-Event-ID). */
export class SseHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("스트림 응답 " + String(status));
    this.name = "SseHttpError";
    this.status = status;
  }
}

/** 조각으로 오는 글자를 프레임으로 자른다. 줄 끝은 \n, \r\n, \r 모두. 주석 줄(`:`)과 data 없는 프레임은 버린다. */
export function createSseParser(): { push(chunk: string): SseFrame[] } {
  let buffer = "";
  let id: string | undefined;
  let event: string | undefined;
  let data: string[] = [];

  const flush = (frames: SseFrame[]): void => {
    if (data.length > 0) frames.push({ ...(id !== undefined ? { id } : {}), ...(event !== undefined ? { event } : {}), data: data.join("\n") });
    event = undefined;
    data = [];
  };

  const handleLine = (line: string, frames: SseFrame[]): void => {
    if (line === "") return flush(frames);
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "id") id = value;
    else if (field === "event") event = value;
    else if (field === "data") data.push(value);
  };

  return {
    push(chunk) {
      buffer += chunk;
      const frames: SseFrame[] = [];
      for (;;) {
        const match = /\r\n|\n|\r/.exec(buffer);
        if (!match) break;
        // 줄이 \r로 끝나고 \n이 다음 조각에 올 수 있다: 버퍼 끝의 \r은 기다린다
        if (match[0] === "\r" && match.index + 1 === buffer.length) break;
        handleLine(buffer.slice(0, match.index), frames);
        buffer = buffer.slice(match.index + match[0].length);
      }
      return frames;
    },
  };
}

/** 기본 transport: `expo/fetch`의 스트리밍 본문. */
export const expoFetchTransport: SseTransport = async (request, onFrame) => {
  const response = await expoFetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
  });
  if (response.status !== 200) throw new SseHttpError(response.status);
  if (!response.body) throw new Error("스트림 본문이 없다");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const frame of parser.push(decoder.decode(value, { stream: true }))) onFrame(frame);
  }
};
