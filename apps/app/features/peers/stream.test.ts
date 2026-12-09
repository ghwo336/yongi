import { createApiClient } from "../../lib/api";
import { SseHttpError } from "../../lib/sse";
import type { SseFrame, SseRequest, SseTransport } from "../../lib/sse";
import type { PeerEvent } from "@yongi/shared";
import { createPeerStreamController } from "./stream";

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
const event = (patch: Partial<PeerEvent> = {}): PeerEvent => ({ threadId: "t1", status: "needs_you", ...patch });

function harness() {
  const onAuthRequired = jest.fn();
  const api = createApiClient({ baseUrl: "https://api.example", getToken: () => "tok", onAuthRequired, fetchImpl: jest.fn() as unknown as typeof fetch });
  const requests: SseRequest[] = [];
  const scripts: ((request: SseRequest, onFrame: (f: SseFrame) => void) => Promise<void>)[] = [];
  const transport: SseTransport = (request, onFrame) => {
    requests.push(request);
    const script = scripts.shift();
    return script ? script(request, onFrame) : new Promise<void>(() => undefined);
  };
  const onEvent = jest.fn();
  const onReconnect = jest.fn();
  const sleeps: number[] = [];
  const controller = createPeerStreamController({ api, transport, onEvent, onReconnect, sleep: async (ms) => void sleeps.push(ms) });
  return { controller, onEvent, onReconnect, requests, scripts, sleeps, onAuthRequired };
}

describe("용이끼리 스트림", () => {
  it("사건 줄을 읽어 넘긴다. 깨진 줄과 모양이 다른 줄은 버린다", async () => {
    const h = harness();
    h.scripts.push(async (_request, onFrame) => {
      onFrame({ data: JSON.stringify(event()) });
      onFrame({ data: "{깨짐" });
      onFrame({ data: JSON.stringify({ threadId: "t1" }) });
      await new Promise<void>(() => undefined);
    });
    h.controller.start();
    await flush();
    expect(h.onEvent).toHaveBeenCalledTimes(1);
    expect(h.onEvent).toHaveBeenCalledWith(event());
    expect(h.requests[0]?.url).toBe("https://api.example/api/peer/stream");
    expect(h.requests[0]?.headers.Accept).toBe("text/event-stream");
    h.controller.stop();
  });

  it("끊기면 점점 늦게 다시 붙고, 다시 붙을 때마다 다시 읽게 알린다 (첫 연결은 알리지 않는다)", async () => {
    const h = harness();
    h.scripts.push(async () => { throw new Error("끊김"); }, async () => { throw new Error("끊김"); });
    h.controller.start();
    await flush();
    expect(h.sleeps.slice(0, 2)).toEqual([1000, 2000]);
    expect(h.onReconnect).toHaveBeenCalledTimes(2);
    expect(h.requests.length).toBeGreaterThanOrEqual(3);
    h.controller.stop();
  });

  it("401이면 로그인으로 알리고 다시 붙지 않는다", async () => {
    const h = harness();
    h.scripts.push(async () => { throw new SseHttpError(401); });
    h.controller.start();
    await flush();
    expect(h.onAuthRequired).toHaveBeenCalled();
    expect(h.requests).toHaveLength(1);
  });
});
