import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { BRIDGE_SIGNATURE_HEADER, BRIDGE_TIMESTAMP_HEADER, CallEventsBodySchema, type CallEvent } from "@yongi/shared";
import { afterEach, describe, expect, it } from "vitest";
import { signHeaders, verifyRequest } from "../src/hmac";
import { silentLogger } from "../src/log";
import { CallManager } from "../src/manager";
import { createHandler, createHttpServer } from "../src/server";
import { HttpEventSink } from "../src/sink";
import { systemClock } from "../src/clock";
import { MockTelephony } from "../src/telephony/mock";
import { ScriptedTelephony } from "../src/telephony/scripted";
import { FIRST_LINE, makePlan, SHOP_NUMBER, USER_NUMBER } from "./helpers";

const SECRET = "s3cret-for-test";
const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

function listen(server: Server): Promise<string> {
  servers.push(server);
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve("http://127.0.0.1:" + String((server.address() as AddressInfo).port))));
}

/** 가짜 api: 서명을 검사하고 받은 사건을 모은다. */
async function fakeApi() {
  const received: { events: CallEvent[]; verified: boolean }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const verified = verifyRequest(SECRET, req.headers, req.method ?? "", req.url ?? "", raw, Date.now()).ok;
      received.push({ events: CallEventsBodySchema.parse(JSON.parse(raw)), verified });
      res.writeHead(204).end();
    });
  });
  const url = await listen(server);
  return { url: url + "/internal/calls/events", received };
}

function post(base: string, path: string, body: string, headers: Record<string, string>): Promise<Response> {
  return fetch(base + path, { method: "POST", body, headers: { "content-type": "application/json", ...headers } });
}

describe("브리지 HTTP", () => {
  it("서명 없는 요청, 틀린 서명, 오래된 서명은 401이고 아무것도 걸지 않는다", async () => {
    const telephony = new MockTelephony();
    const api = await fakeApi();
    const manager = new CallManager({ telephony, sink: new HttpEventSink(api.url, SECRET, silentLogger), clock: systemClock, allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [], log: silentLogger });
    const base = await listen(createHttpServer(createHandler({ secret: SECRET, manager, now: Date.now, log: silentLogger }), silentLogger));
    const body = JSON.stringify({ to: SHOP_NUMBER, plan: makePlan() });

    expect((await post(base, "/calls", body, {})).status).toBe(401);
    const good = signHeaders(SECRET, "POST", "/calls", body, Date.now());
    expect((await post(base, "/calls", body, { ...good, [BRIDGE_SIGNATURE_HEADER]: "00".repeat(32) })).status).toBe(401);
    expect((await post(base, "/calls", body, signHeaders(SECRET, "POST", "/calls", body, Date.now() - 400_000))).status).toBe(401);
    expect((await post(base, "/calls", body, { ...good, [BRIDGE_TIMESTAMP_HEADER]: String(Math.floor(Date.now() / 1000) - 1000) })).status).toBe(401);
    expect(telephony.calls).toHaveLength(0);

    expect((await post(base, "/calls", body, good)).status).toBe(204);
    expect(telephony.calls).toHaveLength(1);
  });

  it("번호 목록 밖은 403, 모양 틀림은 400, 모르는 통화는 404, 질문 없는 답은 409", async () => {
    const telephony = new MockTelephony();
    const manager = new CallManager({ telephony, sink: { send: () => Promise.resolve() }, clock: systemClock, allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [], log: silentLogger });
    const base = await listen(createHttpServer(createHandler({ secret: SECRET, manager, now: Date.now, log: silentLogger }), silentLogger));
    const send = (path: string, body: string) => post(base, path, body, signHeaders(SECRET, "POST", path, body, Date.now()));

    const out = JSON.stringify({ to: USER_NUMBER, plan: makePlan() });
    const r = await send("/calls", out);
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain(USER_NUMBER);
    expect((await send("/calls", "{")).status).toBe(400);
    expect((await send("/calls", JSON.stringify({ to: SHOP_NUMBER }))).status).toBe(400);
    expect((await send("/calls/zzz/hangup", "")).status).toBe(404);
    expect((await send("/calls/zzz/inject", JSON.stringify({ kind: "interject", text: "x" }))).status).toBe(404);

    await send("/calls", JSON.stringify({ to: SHOP_NUMBER, plan: makePlan() }));
    expect((await send("/calls/call-1/inject", JSON.stringify({ kind: "bogus" }))).status).toBe(400);
    expect((await send("/calls/call-1/inject", JSON.stringify({ kind: "answer", questionId: "x", allow: true }))).status).toBe(409);
    expect((await send("/calls/call-1/handoff", "")).status).toBe(409);
    expect((await send("/calls/call-1/hangup", "")).status).toBe(204);
  });

  it("잘못된 경로 인코딩은 500이 아니라 400, 서명은 다른 경로에 쓸 수 없다", async () => {
    const manager = new CallManager({ telephony: new MockTelephony(), sink: { send: () => Promise.resolve() }, clock: systemClock, allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [], log: silentLogger });
    const base = await listen(createHttpServer(createHandler({ secret: SECRET, manager, now: Date.now, log: silentLogger }), silentLogger));
    const bad = "/calls/%E0%A4%A/hangup";
    expect((await post(base, bad, "", signHeaders(SECRET, "POST", bad, "", Date.now()))).status).toBe(400);
    const forA = signHeaders(SECRET, "POST", "/calls/a/hangup", "", Date.now());
    expect((await post(base, "/calls/b/hangup", "", forA)).status).toBe(401);
    expect((await post(base, "/calls/a/hangup", "", forA)).status).toBe(404); // 서명은 맞고 통화가 없다
  });

  it("같은 callRef의 POST /calls 재시도는 204이고 새 전화를 걸지 않는다", async () => {
    const telephony = new MockTelephony();
    const manager = new CallManager({ telephony, sink: { send: () => Promise.resolve() }, clock: systemClock, allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [], log: silentLogger });
    const handler = createHandler({ secret: SECRET, manager, now: Date.now, log: silentLogger });
    const body = JSON.stringify({ to: SHOP_NUMBER, plan: makePlan() });
    const req = { method: "POST", path: "/calls", headers: { ...signHeaders(SECRET, "POST", "/calls", body, Date.now()) }, rawBody: body };
    expect((await handler(req)).status).toBe(204);
    expect((await handler(req)).status).toBe(204);
    expect(telephony.calls).toHaveLength(1);
  });

  it("연출 장면 재생: 서명된 사건이 api 주소로 순서대로 도착한다 (실제 소켓)", async () => {
    const api = await fakeApi();
    const scene = {
      id: "fixture",
      mode: "shop" as const,
      steps: [
        { afterMs: 0, kind: "status" as const, status: "dialing" as const },
        { afterMs: 5, kind: "status" as const, status: "in_call" as const },
        { afterMs: 5, kind: "other" as const, text: "(시험) 받는 쪽 말" },
        { afterMs: 5, kind: "end" as const, reason: "completed" as const },
      ],
    };
    const manager = new CallManager({
      telephony: new ScriptedTelephony(systemClock, () => scene),
      sink: new HttpEventSink(api.url, SECRET, silentLogger),
      clock: systemClock,
      allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [],
      log: silentLogger,
    });
    const base = await listen(createHttpServer(createHandler({ secret: SECRET, manager, now: Date.now, log: silentLogger }), silentLogger));
    const body = JSON.stringify({ to: SHOP_NUMBER, plan: makePlan() });
    expect((await post(base, "/calls", body, signHeaders(SECRET, "POST", "/calls", body, Date.now()))).status).toBe(204);
    for (let i = 0; i < 100 && api.received.length < 6; i += 1) await new Promise((r) => setTimeout(r, 20));
    await manager.flush();
    expect(api.received.every((r) => r.verified)).toBe(true);
    const events = api.received.flatMap((r) => r.events);
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(events[2]).toMatchObject({ type: "line", side: "yongi", text: FIRST_LINE });
    expect(events.at(-1)).toMatchObject({ type: "ended", reason: "completed" });
  });
});

describe("사건 전달", () => {
  it("네트워크 오류면 같은 본문을 한 번만 다시 보낸다, HTTP 오류는 다시 보내지 않는다", async () => {
    const bodies: string[] = [];
    let n = 0;
    const flaky = ((_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      n += 1;
      return n === 1 ? Promise.reject(new TypeError("network")) : Promise.resolve(new Response(null, { status: 204 }));
    }) as unknown as typeof fetch;
    const sink = new HttpEventSink("http://x.test/e", SECRET, silentLogger, Date.now, flaky);
    const ev = { callRef: "c", seq: 1, atMs: 1, type: "status", status: "dialing" } as const;
    await sink.send([ev]);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toBe(bodies[1]);

    let m = 0;
    const rejecting = (() => {
      m += 1;
      return Promise.resolve(new Response(null, { status: 500 }));
    }) as unknown as typeof fetch;
    await new HttpEventSink("http://x.test/e", SECRET, silentLogger, Date.now, rejecting).send([ev]);
    expect(m).toBe(1);

    let k = 0;
    const down = (() => {
      k += 1;
      return Promise.reject(new TypeError("network"));
    }) as unknown as typeof fetch;
    await new HttpEventSink("http://x.test/e", SECRET, silentLogger, Date.now, down).send([ev]);
    expect(k).toBe(2);
  });
});
