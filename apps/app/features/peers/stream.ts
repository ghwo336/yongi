import { API_ROUTES, AppError, PeerEventSchema } from "@yongi/shared";
import type { PeerEvent } from "@yongi/shared";
import type { ApiClient } from "../../lib/api";
import { SseHttpError } from "../../lib/sse";
import type { SseFrame, SseTransport } from "../../lib/sse";

export const PEER_RECONNECT_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 15000];

export type PeerStreamDeps = {
  api: ApiClient;
  transport: SseTransport;
  onEvent: (event: PeerEvent) => void;
  /** 끊겼다가 다시 붙었다: 그 사이 놓친 것은 이어받기가 없어 다시 읽어서 메운다 */
  onReconnect: () => void;
  /** 시험에서 바꾼다. 기본은 setTimeout. */
  sleep?: (ms: number) => Promise<void>;
};

export type PeerStreamController = { start(): void; stop(): void; restart(): void };

/**
 * 용이끼리 스트림 한 줄 (`GET /peer/stream`, DR-88). 말과 상태 바뀜 사건만 오고 저장하는 사건이 아니라 이어받기(Last-Event-ID)가 없다:
 * 끊긴 뒤 다시 붙으면 `onReconnect`로 목록과 이야기를 다시 읽는다. 읽기 연결이라 자동으로 다시 붙고, 돈이나 전화 발신과는 상관없다 (CLAUDE.md 9).
 * 세션이 거절되면(401) 다시 붙지 않고 멈춘다.
 */
export function createPeerStreamController(deps: PeerStreamDeps): PeerStreamController {
  let wake: (() => void) | undefined;
  const defaultSleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, ms);
      function done(): void {
        clearTimeout(timer);
        wake = undefined;
        resolve();
      }
      wake = done;
    });
  const sleep = deps.sleep ?? defaultSleep;
  let generation = 0;
  let abort: AbortController | undefined;

  const handleFrame = (frame: SseFrame): void => {
    let json: unknown;
    try {
      json = JSON.parse(frame.data);
    } catch {
      return;
    }
    const parsed = PeerEventSchema.safeParse(json);
    if (parsed.success) deps.onEvent(parsed.data);
  };

  const isAuthError = (error: unknown): boolean =>
    (error instanceof SseHttpError && error.status === 401) || (error instanceof AppError && error.code === "AUTH_REQUIRED");

  async function run(mine: number): Promise<void> {
    let attempt = 0;
    let first = true;
    while (mine === generation) {
      try {
        const controller = new AbortController();
        abort = controller;
        const { url, method, headers } = deps.api.streamRequest(API_ROUTES.peerStream);
        if (!first) deps.onReconnect();
        first = false;
        await deps.transport({ url, method, headers, signal: controller.signal }, handleFrame);
        attempt = 0;
      } catch (error) {
        if (isAuthError(error)) {
          if (error instanceof SseHttpError) deps.api.notifyAuthRequired();
          return;
        }
      }
      if (mine !== generation) return;
      const delay = PEER_RECONNECT_DELAYS_MS[Math.min(attempt, PEER_RECONNECT_DELAYS_MS.length - 1)] ?? 15000;
      attempt += 1;
      await sleep(delay);
    }
  }

  const begin = (): void => {
    generation += 1;
    void run(generation);
  };

  return {
    start: begin,
    stop() {
      generation += 1;
      abort?.abort();
      abort = undefined;
      wake?.();
    },
    restart() {
      abort?.abort();
      wake?.();
      begin();
    },
  };
}
