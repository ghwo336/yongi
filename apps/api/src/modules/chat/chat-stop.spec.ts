import { API_ROUTES, ChatEventSchema } from "@yongi/shared";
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
import type { LlmChunk, LlmProvider, LlmRequest } from "../agent/llm/llm-provider";
import { ChatModule } from "./chat.module";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000e5" as Address;

/**
 * 말마다 다르게 구는 가짜 모델. "길게": 첫 글을 주고 멈추기(signal)가 올 때까지 기다린다. 그 밖: 바로 답한다.
 * 멈추기가 오면 더 주지 않는다 (공급자가 요청을 끊는 것과 같다).
 */
class StopLlm implements LlmProvider {
  readonly requests: LlmRequest[] = [];
  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    this.requests.push(request);
    const last = request.messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
    if (last === "길게") {
      yield { type: "text", text: "쓰는 중" };
      await new Promise<void>((resolve) => request.signal?.addEventListener("abort", () => resolve(), { once: true }));
      yield { type: "text", text: "이 글은 저장되면 안 된다" };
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
const send = (app: TestApp, text: string, clientMessageId: string): Promise<Response> =>
  fetch(app.url + "/api" + API_ROUTES.chatMessages.path, { method: "POST", headers, body: JSON.stringify({ text, clientMessageId }) });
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
