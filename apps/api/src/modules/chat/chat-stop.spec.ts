import { API_ROUTES, AppError, ChatEventSchema } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { LLM_PROVIDER } from "../agent/llm/llm-provider";
import { AgentToolRegistry } from "../agent/tools/registry";
import type { LlmChunk, LlmProvider, LlmRequest } from "../agent/llm/llm-provider";
import { ChatModule } from "./chat.module";
import { ChatService } from "./chat.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000e5" as Address;

/**
 * 말마다 다르게 구는 가짜 모델. "길게": 첫 글을 주고 멈추기(signal)가 올 때까지 기다린다. 그 밖: 바로 답한다.
 * 멈추기가 오면 더 주지 않는다 (공급자가 요청을 끊는 것과 같다).
 */
/** "점심3"처럼 끝의 숫자가 수량이다 (같은 수량의 확인 중 심부름이 있으면 새 초안이 안 만들어지므로 시험마다 다르게). 없으면 2 */
const qtyOf = (text: string): number => Number(text.replace(/\D/g, "")) || 2;

class StopLlm implements LlmProvider {
  readonly requests: LlmRequest[] = [];
  seenOnce = false;
  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    this.requests.push(request);
    const last = request.messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
    // "길게한번": 처음만 길게 쓴다 (포기 뒤 같은 키로 다시 보내면 보통대로 답한다)
    const long = last === "길게" || (last === "길게한번" && !this.seenOnce);
    if (last === "길게한번") this.seenOnce = true;
    if (long) {
      yield { type: "text", text: "쓰는 중" };
      await new Promise<void>((resolve) => request.signal?.addEventListener("abort", () => resolve(), { once: true }));
      yield { type: "text", text: "이 글은 저장되면 안 된다" };
      yield { type: "done" };
      return;
    }
    // "점심후길게": 카드가 나간 뒤 글을 쓰다 멈추기가 올 때까지 기다린다 (카드는 멈추기 전에 이미 나갔다)
    if (last.startsWith("점심후길게")) {
      if (request.messages.some((m) => m.role === "tool")) {
        yield { type: "text", text: "카드를 띄웠어용" };
        await new Promise<void>((resolve) => request.signal?.addEventListener("abort", () => resolve(), { once: true }));
        yield { type: "done" };
        return;
      }
      yield { type: "tool_call", id: "t4", name: "draft_errand", input: { kind: "order", serviceId: "order-mock", offerRef: "gimbap", params: { qty: qtyOf(last) } } };
      yield { type: "done" };
      return;
    }
    // "점심": 카드를 만드는 도구를 부르고(느릴 수 있다), 도구 결과가 오면 글로 마무리한다
    if (last.startsWith("점심")) {
      if (request.messages.some((m) => m.role === "tool")) {
        yield { type: "text", text: "카드를 띄웠어용" };
      } else {
        yield { type: "tool_call", id: "t1", name: "draft_errand", input: { kind: "order", serviceId: "order-mock", offerRef: "gimbap", params: { qty: qtyOf(last) } } };
      }
      yield { type: "done" };
      return;
    }
    // "카드후실패": 카드를 만든 뒤 둘째 모델 호출이 실패한다
    if (last.startsWith("카드후실패")) {
      if (request.messages.some((m) => m.role === "tool")) throw new AppError("SERVICE_UNAVAILABLE", "대화 모델에 닿지 못했다 (HTTP 503)");
      yield { type: "tool_call", id: "t3", name: "draft_errand", input: { kind: "order", serviceId: "order-mock", offerRef: "gimbap", params: { qty: qtyOf(last) } } };
      yield { type: "done" };
      return;
    }
    // "실패": 도구를 부른 뒤(지금 하는 일 프레임이 나간 뒤) 둘째 모델 호출이 실패한다
    if (last === "실패") {
      if (request.messages.some((m) => m.role === "tool")) throw new AppError("SERVICE_UNAVAILABLE", "대화 모델에 닿지 못했다 (HTTP 503)");
      yield { type: "tool_call", id: "t2", name: "search_services", input: { kind: "order", query: "김밥" } };
      yield { type: "done" };
      return;
    }
    yield { type: "text", text: "네용" };
    yield { type: "done" };
  }
}

type Frame = { id?: string; event: ChatEvent };
const parseFrames = (text: string): Frame[] =>
  text
    .split("\n\n")
    .filter((raw) => raw.trim() !== "" && !raw.startsWith(":"))
    .map((raw) => {
      const id = raw.split("\n").find((l) => l.startsWith("id: "))?.slice(4);
      const data = raw.split("\n").find((l) => l.startsWith("data: "))?.slice(6) ?? "";
      return { ...(id === undefined ? {} : { id }), event: ChatEventSchema.parse(JSON.parse(data)) };
    });

const headers = { "content-type": "application/json", authorization: "Bearer tok" };
const send = (app: TestApp, text: string, clientMessageId: string, token = "tok"): Promise<Response> =>
  fetch(app.url + "/api" + API_ROUTES.chatMessages.path, { method: "POST", headers: { ...headers, authorization: "Bearer " + token }, body: JSON.stringify({ text, clientMessageId }) });
const stop = (app: TestApp, clientMessageId: string, token = "tok"): Promise<Response> =>
  fetch(app.url + "/api/chat/messages/" + clientMessageId + "/stop", { method: "POST", headers: { ...headers, authorization: "Bearer " + token } });

/** 응답을 첫 token 프레임까지 읽어 돌려주고, 나머지는 `rest()`로 끝까지 읽는다. */
async function readUntilToken(res: Response): Promise<{ first: Frame[]; rest: () => Promise<Frame[]> }> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    if (buf.includes('"type":"token"') && buf.endsWith("\n\n")) break;
  }
  const first = parseFrames(buf);
  return {
    first,
    rest: async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
      }
      return parseFrames(buf).slice(first.length);
    },
  };
}

describe("멈추기 POST /chat/messages/:clientMessageId/stop (DR-90, 실제 Postgres, 가짜 모델)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  let other: string;
  let llm: StopLlm;
  let n = 0;
  const cid = (): string => "stop-" + ++n;

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    other = await insertUser(t.db, { yongiName: "남순이", species: "water" });
    llm = new StopLlm();
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET), tok2: authUser(other, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(LLM_PROVIDER).useValue(llm),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const rowsOf = async (clientMessageId: string): Promise<{ role: string; type: string }[]> => {
    const { rows } = await t.pool.query("select role, content_json->>'type' as type from chat_messages where user_id = $1 and (client_message_id = $2 or client_message_id = $3 or client_message_id like $4) order by id", [me, clientMessageId, "yongi-reply:" + clientMessageId, "yongi-%:" + clientMessageId + "%"]);
    return rows as { role: string; type: string }[];
  };

  it("세션이 없으면 401", async () => {
    const res = await fetch(app.url + "/api/chat/messages/x/stop", { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("쓰는 중에 멈추면 204, 그 응답은 done stopped로 끝나고 쓰던 글은 저장되지 않는다 (내 말은 남는다)", async () => {
    const id = cid();
    const res = await send(app, "길게", id);
    const { first, rest } = await readUntilToken(res);
    expect(first.map((f) => f.event.type)).toEqual(["token"]);
    expect((await stop(app, id)).status).toBe(204);
    const after = await rest();
    expect(after.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect(await rowsOf(id)).toEqual([{ role: "user", type: "user" }]);
  });

  it("멈춘 뒤 곧바로 새 말을 보내면 앞 답이 끝나기를 기다린 뒤 답한다 (거절하지 않는다)", async () => {
    const id = cid();
    const res = await send(app, "길게", id);
    const { rest } = await readUntilToken(res);
    await stop(app, id);
    const next = cid();
    const nextRes = await send(app, "안녕", next); // 멈춘 답이 아직 닫히는 중일 수 있다
    expect(nextRes.status).toBe(200);
    expect(parseFrames(await nextRes.text()).map((f) => f.event.type)).toEqual(["token", "say", "done"]);
    await rest();
  });

  it("멈추지 않았는데 다른 말이 오면 지금처럼 거절한다 (409, 앞 답은 그대로)", async () => {
    const id = cid();
    const res = await send(app, "길게", id);
    const { rest } = await readUntilToken(res);
    const busy = await send(app, "안녕", cid());
    expect(busy.status).toBe(409);
    await stop(app, id);
    await rest();
  });

  it("답이 없거나 이미 끝난 말, 남의 말을 멈춰도 204이고 아무 일도 없다 (남의 답은 멈추지 않는다)", async () => {
    expect((await stop(app, "없는-말")).status).toBe(204);
    const id = cid();
    const done = parseFrames(await (await send(app, "안녕", id)).text());
    expect(done.at(-1)?.event.type).toBe("done");
    expect((await stop(app, id)).status).toBe(204);
    // 끝난 말을 같은 키로 다시 보내면 저장된 답을 그대로 준다 (늦게 온 멈추기가 답을 지우지 않는다)
    const again = parseFrames(await (await send(app, "안녕", id)).text());
    expect(again.map((f) => f.event.type)).toEqual(["say", "done"]);
    // 다른 사용자가 내 말의 키로 멈추기를 보내도 내 답은 멈추지 않는다
    const long = cid();
    const res = await send(app, "길게", long);
    const { first, rest } = await readUntilToken(res);
    expect(first).toHaveLength(1);
    expect((await stop(app, long, "tok2")).status).toBe(204);
    await new Promise((r) => setTimeout(r, 50));
    const busy = await send(app, "안녕", cid());
    expect(busy.status).toBe(409); // 아직 쓰는 중이다
    await stop(app, long);
    await rest();
  });

  it("멈추기가 답보다 먼저 닿으면 모델을 부르지 않고 done stopped로 끝낸다", async () => {
    const id = cid();
    expect((await stop(app, id)).status).toBe(204);
    const before = llm.requests.length;
    const frames = parseFrames(await (await send(app, "길게", id)).text());
    expect(frames.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect(llm.requests.length).toBe(before);
    expect(await rowsOf(id)).toEqual([{ role: "user", type: "user" }]);
  });

  it("앱이 기다리다 포기한 멈추기(giveUp=1)는 답을 끊지만 멈춘 말로 기억하지 않는다: 같은 키로 다시 보내면 다시 답한다", async () => {
    const id = cid();
    const res = await send(app, "길게한번", id);
    const { rest } = await readUntilToken(res);
    const gave = await fetch(app.url + "/api/chat/messages/" + id + "/stop?giveUp=1", { method: "POST", headers });
    expect(gave.status).toBe(204);
    expect((await rest()).map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect(await rowsOf(id)).toEqual([{ role: "user", type: "user" }]);
    const again = parseFrames(await (await send(app, "길게한번", id)).text());
    expect(again.map((f) => f.event.type)).toEqual(["token", "say", "done"]);
  });

  it("서버가 다시 뜬 뒤(멈춤 기억이 없다)에도 저장된 멈춘 말을 같은 키로 다시 보내면 모델을 부르지 않고 done stopped다", async () => {
    const id = cid();
    expect((await stop(app, id)).status).toBe(204);
    await (await send(app, "길게", id)).text(); // 멈춘 말로 저장된다
    (app.app.get(ChatService, { strict: false }) as unknown as { stops: Map<string, number> }).stops.clear(); // 재시작: 메모리의 멈춤 기억이 사라진다
    const before = llm.requests.length;
    const again = parseFrames(await (await send(app, "길게", id)).text());
    expect(again.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect(llm.requests.length).toBe(before);
  });

  it("2000자 제한은 코드 포인트로 센다: 이모지 2000개는 되고 2001개는 too_long", async () => {
    const ok = await send(app, "😀".repeat(2000), cid());
    expect(ok.status).toBe(200);
    await ok.text();
    const tooLong = await send(app, "😀".repeat(2001), cid());
    expect(tooLong.status).toBe(400);
    expect(((await tooLong.json()) as { error: { reason?: string } }).error.reason).toBe("too_long");
  });

  /** 기록의 내 말들 (clientMessageId -> stopped 표시) */
  const stoppedMarks = async (): Promise<Record<string, true | undefined>> => {
    const res = await fetch(app.url + "/api" + API_ROUTES.chatHistory.path, { headers });
    const body = (await res.json()) as { messages: { event: { type: string; clientMessageId?: string; stopped?: true } }[] };
    return Object.fromEntries(body.messages.filter((m) => m.event.type === "user" && m.event.clientMessageId !== undefined).map((m) => [m.event.clientMessageId as string, m.event.stopped]));
  };

  it("다시 열어도 멈췄어요가 남는다 (DR-94): 사람이 멈춘 말은 기록에 stopped: true, 멈추기가 답보다 먼저 닿아도 같다. 끝난 말과 앱의 60초 포기(giveUp)는 남기지 않는다", async () => {
    const stopped = cid();
    const { rest } = await readUntilToken(await send(app, "길게", stopped));
    await stop(app, stopped);
    await rest();
    const early = cid();
    await stop(app, early);
    await (await send(app, "길게", early)).text();
    const answered = cid();
    await (await send(app, "안녕", answered)).text();
    const gaveUp = cid();
    const gaveRes = await readUntilToken(await send(app, "길게", gaveUp));
    await fetch(app.url + "/api/chat/messages/" + gaveUp + "/stop?giveUp=1", { method: "POST", headers });
    await gaveRes.rest();
    const marks = await stoppedMarks();
    expect(Object.keys(marks)).toEqual(expect.arrayContaining([stopped, early, answered, gaveUp]));
    expect(marks[stopped]).toBe(true);
    expect(marks[early]).toBe(true);
    expect(marks[answered]).toBeUndefined();
    expect(marks[gaveUp]).toBeUndefined(); // 다시 열면 답 없는 내 말만
    // 늦게 온 멈추기가 이미 끝난 말의 기록을 바꾸지 않는다
    await stop(app, answered);
    expect((await stoppedMarks())[answered]).toBeUndefined();
  });

  it("너무 긴 말은 reason: too_long으로 거절한다 (DR-94): 400 VALIDATION, 내 말도 저장되지 않는다. 2000자는 통과", async () => {
    const id = cid();
    const res = await send(app, "가".repeat(2001), id);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "VALIDATION", message: "말이 너무 길다 (2000자까지)", field: "text", reason: "too_long" } });
    expect(await rowsOf(id)).toEqual([]);
    const ok = await send(app, "나".repeat(2000), cid());
    expect(ok.status).toBe(200);
    await ok.text();
  });

  it("멈춘 말을 같은 키로 다시 보내도 같은 결과(멈춤)다", async () => {
    const id = cid();
    const res = await send(app, "길게", id);
    const { rest } = await readUntilToken(res);
    await stop(app, id);
    await rest();
    const again = parseFrames(await (await send(app, "길게", id)).text());
    expect(again.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
  });
});


/** 도구가 도는 중의 멈추기 (HTTP 끝까지): 이미 시작한 도구는 끝나고 카드는 남고, 글은 없다. 기다리는 새 말과 보호 장치 */
describe("멈추기와 느린 도구 (DR-90, 실제 Postgres, 가짜 모델)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  let n = 0;
  const cid = (): string => "slow-" + ++n;
  const users: Record<string, string> = {};
  let gate: Promise<void> = Promise.resolve();
  let open: () => void = () => undefined;
  let started: () => void = () => undefined;
  let startedP: Promise<void> = Promise.resolve();
  const closeGate = (): void => {
    gate = new Promise<void>((resolve) => (open = resolve));
    startedP = new Promise<void>((resolve) => (started = resolve));
  };

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    // 같은 서비스의 카드는 잠깐 다시 못 띄우므로(COOLDOWN) 카드를 만드는 시험은 사람마다 따로 한다
    const sessions: Record<string, ReturnType<typeof authUser>> = { tok: authUser(me, WALLET) };
    for (const name of ["u3", "u4", "u5", "u6"]) {
      const id = await insertUser(t.db, { yongiName: name, species: "flower" });
      users[name] = id;
      sessions[name] = authUser(id, WALLET);
    }
    app = await startApp(
      { imports: [DbModule, fakeSessionModule(sessions), ChatModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(LLM_PROVIDER).useValue(new StopLlm()),
    );
    // 카드를 만드는 도구를 느리게 (시작을 알리고 문이 열릴 때까지 기다린다)
    const tool = app.app.get(AgentToolRegistry, { strict: false }).get("draft_errand");
    if (tool === undefined) throw new Error("draft_errand 도구가 없다");
    const real = tool.run.bind(tool);
    (tool as { run: typeof tool.run }).run = async (args, ctx) => {
      started();
      await gate;
      return real(args, ctx);
    };
  });
  afterAll(async () => {
    open();
    await app.close();
    await t.drop();
  });

  const kinds = (frames: Frame[]): string[] => frames.map((f) => f.event.type);
  const rowTypes = async (clientMessageId: string, user = me): Promise<string[]> => {
    const { rows } = await t.pool.query("select content_json->>'type' as type from chat_messages where user_id = $1 and (client_message_id = $2 or client_message_id like $3) order by id", [user, clientMessageId, "yongi-%:" + clientMessageId + "%"]);
    return (rows as { type: string }[]).map((r) => r.type);
  };
  const waitingOrDone = (p: Promise<Response>): Promise<"waiting" | "answered"> => Promise.race([p.then(() => "answered" as const), new Promise<"waiting">((r) => setTimeout(() => r("waiting"), 200))]);

  it("도구가 도는 중에 멈추면 (DR-94): 도구는 끝나지만 그 카드는 내보내지도 저장하지도 않고 닫는다 (심부름은 취소됨, 돈은 원래 안 움직였다). 글도 없다. 같은 키로 다시 보내도 멈춤이고 심부름이 또 생기지 않는다", async () => {
    closeGate();
    const id = cid();
    const res = await send(app, "점심", id);
    await startedP;
    expect((await stop(app, id)).status).toBe(204);
    open();
    const frames = parseFrames(await res.text());
    expect(kinds(frames)).toEqual(["activity", "done"]); // 멈춘 뒤에 끝난 도구의 카드는 오지 않는다
    expect(frames.at(-1)?.event).toEqual({ type: "done", stopped: true });
    expect(await rowTypes(id)).toEqual(["user"]); // 카드도 용이 글(say)도 저장되지 않는다
    const errands = await t.pool.query("select status from errands where user_id = $1 order by created_at", [me]);
    expect(errands.rows).toEqual([{ status: "cancelled" }]); // 확인할 수 없게 닫혔다. 결제와 전화는 없다
    expect((await t.pool.query("select count(*)::int as n from consents where user_id = $1 and used_at is not null", [me])).rows).toEqual([{ n: 0 }]);
    const again = parseFrames(await (await send(app, "점심", id)).text());
    expect(again.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect((await t.pool.query("select count(*)::int as n from errands where user_id = $1", [me])).rows).toEqual([{ n: 1 }]);
  });

  it("멈추기 전에 이미 나간 카드는 그대로다 (저장되고 심부름은 확인 기다림). 글은 저장되지 않고 done stopped로 끝난다", async () => {
    const id = cid();
    const res = await send(app, "점심후길게6", id, "u6");
    const { first, rest } = await readUntilToken(res);
    expect(first.map((f) => f.event.type)).toEqual(["activity", "confirm_card", "token"]);
    expect((await stop(app, id, "u6")).status).toBe(204);
    expect((await rest()).map((f) => f.event)).toEqual([{ type: "done", stopped: true }]);
    expect(await rowTypes(id, users.u6 as string)).toEqual(["user", "confirm_card"]);
    expect((await t.pool.query("select status from errands where user_id = $1", [users.u6])).rows).toEqual([{ status: "awaiting_confirm" }]);
  });

  it("멈춘 답이 느린 도구 안에 있으면 새 말은 기다리고, 도구가 끝나면 이어서 답한다", async () => {
    closeGate();
    const id = cid();
    const first = await send(app, "점심", id);
    await startedP;
    await stop(app, id);
    const next = send(app, "안녕", cid());
    expect(await waitingOrDone(next)).toBe("waiting"); // 앞 답이 아직 도구 안이라 응답이 열리지 않았다
    open();
    const nextRes = await next;
    expect(nextRes.status).toBe(200);
    expect(kinds(parseFrames(await nextRes.text()))).toEqual(["token", "say", "done"]);
    await first.text();
  });

  it("멈춘 답을 두 새 말이 함께 기다리면 하나만 이어가고 하나는 409다. 보호 장치는 풀린다", async () => {
    closeGate();
    const id = cid();
    const first = await send(app, "점심", id);
    await startedP;
    await stop(app, id);
    const b = send(app, "안녕", cid());
    const c = send(app, "안녕", cid());
    expect(await waitingOrDone(Promise.race([b, c]))).toBe("waiting");
    open();
    const results = await Promise.all([b, c]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    for (const r of results) await r.text();
    await first.text();
    // 막히지 않는다: 이어서 보낸 말은 보통대로 답한다
    const after = await send(app, "안녕", cid());
    expect(after.status).toBe(200);
    expect(kinds(parseFrames(await after.text()))).toEqual(["token", "say", "done"]);
  });

  /** 끝까지 읽되, 연결이 정상으로 닫혔는지 끊겼는지 함께 돌려준다 */
  const readAll = async (res: Response): Promise<{ frames: Frame[]; cleanEnd: boolean }> => {
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let cleanEnd = true;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
      }
    } catch {
      cleanEnd = false;
    }
    return { frames: parseFrames(buf), cleanEnd };
  };
  const errandCount = async (user: string): Promise<number> => (await t.pool.query("select count(*)::int as n from errands where user_id = $1", [user])).rows[0].n as number;
  const giveUp = (id: string, token: string): Promise<Response> => fetch(app.url + "/api/chat/messages/" + id + "/stop?giveUp=1", { method: "POST", headers: { ...headers, authorization: "Bearer " + token } });

  it("첫 프레임(지금 하는 일)을 낸 뒤 모델이 실패하면 error { code } 사건 하나를 보내고 연결을 끊는다 (정상으로 닫지 않는다: 옛 앱이 성공으로 보지 않게). 저장하지 않는다, 용이 글은 없다", async () => {
    const id = cid();
    const res = await send(app, "실패", id);
    expect(res.status).toBe(200);
    const { frames, cleanEnd } = await readAll(res);
    expect(frames.map((f) => f.event)).toEqual([{ type: "activity", kind: "search" }, { type: "error", code: "SERVICE_UNAVAILABLE" }]);
    expect(frames.every((f) => f.id === undefined)).toBe(true);
    expect(cleanEnd).toBe(false); // error 프레임을 받은 뒤 연결이 끊겼다
    expect(await rowTypes(id)).toEqual(["user"]);
  });

  it("giveUp 때 카드가 이미 나갔으면, 같은 키로 다시 보냈을 때 그 카드와 마무리 말이 돌아오고 심부름은 하나다", async () => {
    closeGate();
    const id = cid();
    const res = await send(app, "점심3", id, "u3");
    await startedP;
    expect((await giveUp(id, "u3")).status).toBe(204);
    open();
    const first = parseFrames(await res.text());
    expect(kinds(first)).toEqual(["activity", "confirm_card", "done"]);
    const before = await errandCount(users.u3 as string);
    const again = parseFrames(await (await send(app, "점심3", id, "u3")).text());
    expect(kinds(again)).toEqual(["confirm_card", "say", "done"]);
    expect(again[0]?.id).toBe(first[1]?.id); // 같은 카드
    expect(await errandCount(users.u3 as string)).toBe(before);
  });

  it("giveUp한 실행이 아직 느린 도구 안에 있을 때 같은 키로 다시 보내면, 기다렸다가 이어서 답한다 (한 번 더 누르게 하지 않는다)", async () => {
    closeGate();
    const id = cid();
    const first = await send(app, "점심4", id, "u4");
    await startedP;
    await giveUp(id, "u4");
    const retry = send(app, "점심4", id, "u4");
    expect(await waitingOrDone(retry)).toBe("waiting");
    open();
    const retryRes = await retry;
    expect(retryRes.status).toBe(200);
    expect(kinds(parseFrames(await retryRes.text()))).toEqual(["confirm_card", "say", "done"]);
    await first.text();
    expect(await errandCount(users.u4 as string)).toBe(1); // 도구는 한 번만 돌았다
  });

  it("카드를 보낸 뒤 error 사건으로 끝났어도, 같은 키로 다시 보내면 저장된 카드로 마무리한다 (심부름은 하나)", async () => {
    const id = cid();
    const { frames, cleanEnd } = await readAll(await send(app, "카드후실패5", id, "u5"));
    expect(kinds(frames)).toEqual(["activity", "confirm_card", "error"]);
    expect(cleanEnd).toBe(false);
    const before = await errandCount(users.u5 as string);
    const again = parseFrames(await (await send(app, "카드후실패5", id, "u5")).text());
    expect(kinds(again)).toEqual(["confirm_card", "say", "done"]);
    expect(again[0]?.id).toBe(frames[1]?.id);
    expect(await errandCount(users.u5 as string)).toBe(before);
  });

  it("멈추기 기억은 사용자마다 상한이 있다: 다른 사람이 많이 보내도 내 기억은 밀려나지 않고, 내 것은 오래된 것부터 버린다", async () => {
    const chat = app.app.get(ChatService, { strict: false });
    const early = cid();
    expect((await stop(app, early)).status).toBe(204);
    for (let i = 0; i < 1500; i += 1) chat.stop("다른-사용자", "많이-" + i);
    const frames = parseFrames(await (await send(app, "안녕", early)).text());
    expect(frames.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]); // 내 멈추기는 남아 있다
    const mine = Array.from({ length: 25 }, () => cid());
    for (const id of mine) chat.stop(me, id);
    const kept = parseFrames(await (await send(app, "안녕", mine[24] as string)).text());
    expect(kept.map((f) => f.event)).toEqual([{ type: "done", stopped: true }]); // 가장 최근 것은 남는다
    const dropped = parseFrames(await (await send(app, "안녕", mine[0] as string)).text());
    expect(dropped.map((f) => f.event.type)).toEqual(["token", "say", "done"]); // 상한(20)을 넘은 가장 오래된 것은 잊었다
  });
});
