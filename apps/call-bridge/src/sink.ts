import type { CallEvent } from "@yongi/shared";
import { signHeaders } from "./hmac";
import type { Logger } from "./log";

/** 사건을 api에 보내는 길. 순서를 지켜 한 건씩 (seq는 서버가 멱등으로 거른다). */
export interface EventSink {
  send(events: CallEvent[]): Promise<void>;
}

/**
 * POST API_EVENTS_URL, 본문 CallEvent[], HMAC 헤더 (api.md "내부 API").
 * 통화 재발신이 아니라 사건 전달이다: 응답을 네트워크 오류로 못 받았을 때만 같은 본문(같은 seq)을 한 번 다시 보낸다 (서버가 이미 받은 seq를 버린다, CLAUDE.md 9의 예외와 같은 뜻).
 * HTTP 오류 응답은 다시 보내지 않고 기록만 한다.
 */
export class HttpEventSink implements EventSink {
  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly log: Logger,
    private readonly now: () => number = Date.now,
    private readonly doFetch: typeof fetch = fetch,
  ) {}

  async send(events: CallEvent[]): Promise<void> {
    const body = JSON.stringify(events);
    const path = new URL(this.url).pathname; // 서명하는 경로는 선에 실리는 그대로
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await this.doFetch(this.url, {
          method: "POST",
          headers: { "content-type": "application/json", ...signHeaders(this.secret, "POST", path, body, this.now()) },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) this.log.error("api가 사건을 거절했다 (HTTP " + String(res.status) + ")");
        return;
      } catch {
        if (attempt === 1) this.log.error("사건을 api에 못 보냈다 (네트워크 오류, 한 번 다시 보낸 뒤 포기)");
      }
    }
  }
}
