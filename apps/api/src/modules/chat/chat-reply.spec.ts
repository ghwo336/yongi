import { API_ROUTES, ChatEventSchema, ErrorResponseSchema } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { AppError } from "@yongi/shared";
import { LLM_PROVIDER } from "../agent/llm/llm-provider";
import type { LlmChunk, LlmProvider, LlmRequest } from "../agent/llm/llm-provider";
import { ChatModule } from "./chat.module";
import { HISTORY_FOR_MODEL, MAX_USER_TEXT } from "./chat.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000c3" as Address;
const PHONE = "+821012345678";

/** 부른 요청을 모두 적어 두고, 정해 둔 답이나 오류를 돌려주는 가짜 모델 (네트워크 없음). */
class ScriptedLlm implements LlmProvider {
  readonly requests: LlmRequest[] = [];
  next: { pieces: string[] } | { error: AppError } = { pieces: ["안녕", "하세용"] };
  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    this.requests.push(request);
    if ("error" in this.next) throw this.next.error;
    for (const text of this.next.pieces) yield { type: "text", text };
    yield { type: "done" };
  }
}

type Frame = { id?: string; event: ChatEvent };
async function post(app: TestApp, token: string | undefined, body: unknown): Promise<{ status: number; frames: Frame[]; json: unknown; type: string }> {
  const res = await fetch(app.url + "/api" + API_ROUTES.chatMessages.path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (!type.startsWith("text/event-stream")) return { status: res.status, frames: [], json: text === "" ? null : JSON.parse(text), type };
  const frames: Frame[] = text
    .split("\n\n")
    .filter((raw) => raw.trim() !== "")
    .map((raw) => {
      const id = raw.split("\n").find((l) => l.startsWith("id: "))?.slice(4);
      const data = raw.split("\n").find((l) => l.startsWith("data: "))?.slice(6) ?? "";
      return { ...(id === undefined ? {} : { id }), event: ChatEventSchema.parse(JSON.parse(data)) };
    });
  return { status: res.status, frames, json: null, type };
}

describe("POST /chat/messages (실제 Postgres, 가짜 모델)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  let llm: ScriptedLlm;
  let n = 0;
  const cid = (): string => "cm-" + ++n;

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    llm = new ScriptedLlm();
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(LLM_PROVIDER).useValue(llm),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401, 모델은 안 부른다", async () => {
    const before = llm.requests.length;
    expect((await post(app, undefined, { text: "안녕", clientMessageId: cid() })).status).toBe(401);
    expect(llm.requests.length).toBe(before);
  });

  it("본문이 틀리면 VALIDATION 400 (빈 글, clientMessageId 없음, 너무 긴 글)", async () => {
    for (const body of [{ text: "", clientMessageId: cid() }, { text: "안녕" }, { text: "가".repeat(MAX_USER_TEXT + 1), clientMessageId: cid() }]) {
      const res = await post(app, "tok", body);
      expect(res.status).toBe(400);
      expect(ErrorResponseSchema.parse(res.json).error.code).toBe("VALIDATION");
    }
  });

  it("답이 token 조각으로 오고, 저장된 say(id 있음)와 done으로 끝난다. 기록에도 남는다", async () => {
    llm.next = { pieces: ["안녕", "하세용"] };
    const clientMessageId = cid();
    const res = await post(app, "tok", { text: "안녕", clientMessageId });
    expect(res.status).toBe(200);
    expect(res.type).toContain("text/event-stream");
    const types = res.frames.map((f) => f.event.type);
    expect(types).toEqual(["token", "token", "say", "done"]);
    const sayFrame = res.frames[2];
    const done = res.frames[3]?.event;
    expect(sayFrame?.id).toBeDefined();
    expect(sayFrame?.event).toMatchObject({ type: "say", text: "안녕하세용", messageId: sayFrame?.id });
    expect(done).toEqual({ type: "done", messageId: sayFrame?.id });
    expect(res.frames.filter((f) => f.id !== undefined)).toHaveLength(1); // token, done은 id가 없다

    const history = await app.call("GET", "/chat/history", { token: "tok" });
    const messages = (history.json as { messages: { eventId: string; event: { type: string; text?: string } }[] }).messages;
    expect(messages.slice(-2).map((m) => [m.event.type, m.event.text])).toEqual([["user", "안녕"], ["say", "안녕하세용"]]);
    expect(messages.at(-1)?.eventId).toBe(sayFrame?.id);
  });

  it("같은 clientMessageId를 다시 보내면 첫 결과를 다시 주고 모델은 다시 부르지 않는다", async () => {
    llm.next = { pieces: ["처음 답"] };
    const clientMessageId = cid();
    const first = await post(app, "tok", { text: "한 번만", clientMessageId });
    const calls = llm.requests.length;
    llm.next = { pieces: ["다른 답"] };
    const second = await post(app, "tok", { text: "한 번만", clientMessageId });
    expect(llm.requests.length).toBe(calls);
    expect(second.frames.map((f) => f.event.type)).toEqual(["say", "done"]);
    expect(second.frames[0]).toEqual(first.frames.find((f) => f.event.type === "say"));
    expect((await t.pool.query("select 1 from chat_messages where user_id = $1 and role = 'user' and content_json->>'text' = '한 번만'", [me])).rowCount).toBe(1);
    expect((await t.pool.query("select 1 from chat_messages where user_id = $1 and role = 'yongi' and content_json->>'text' = '처음 답'", [me])).rowCount).toBe(1);
  });

  it("동시에 같은 clientMessageId가 두 번 와도 모델은 한 번", async () => {
    llm.next = { pieces: ["하나"] };
    const calls = llm.requests.length;
    const clientMessageId = cid();
    const [a, b] = await Promise.all([post(app, "tok", { text: "동시", clientMessageId }), post(app, "tok", { text: "동시", clientMessageId })]);
    expect(llm.requests.length).toBe(calls + 1);
    expect(a.frames.find((f) => f.event.type === "say")?.id).toBe(b.frames.find((f) => f.event.type === "say")?.id);
  });

  it("저장한 say는 연결된 /chat/stream으로도 나간다", async () => {
    const controller = new AbortController();
    const stream = await fetch(app.url + "/api/chat/stream", { headers: { authorization: "Bearer tok" }, signal: controller.signal });
    const reader = stream.body?.getReader();
    if (reader === undefined) throw new Error("본문이 없다");
    await reader.read(); // : connected
    llm.next = { pieces: ["스트림에도"] };
    await post(app, "tok", { text: "스트림 시험", clientMessageId: cid() });
    const chunk = await reader.read();
    const text = new TextDecoder().decode(chunk.value);
    expect(text).toContain("스트림에도");
    expect(text).toContain("id: ");
    controller.abort();
  });

  it("모델 요청: 시스템 프롬프트에 용이 이름과 종뿐, 지갑 주소, 전화번호, 실명 없음. 도구 없음. 앞선 대화가 같이 간다", async () => {
    await t.pool.query("update users set phone_e164_enc = $2, display_name = $3 where id = $1", [me, "enc:" + PHONE, "김실명"]);
    llm.next = { pieces: ["네"] };
    await post(app, "tok", { text: "이어서 말해 줘", clientMessageId: cid() });
    const req = llm.requests.at(-1);
    if (req === undefined) throw new Error("요청이 없다");
    expect(req.tools).toEqual([]);
    expect(req.system).toContain("꽃순이");
    const all = JSON.stringify(req);
    for (const secret of [WALLET, WALLET.toLowerCase(), PHONE, "1012345678", "김실명", "시험 사용자", me]) expect(all, secret).not.toContain(secret);
    expect(req.messages.at(-1)).toEqual({ role: "user", content: "이어서 말해 줘" });
    expect(req.messages.length).toBeGreaterThan(2);
    expect(req.messages.length).toBeLessThanOrEqual(HISTORY_FOR_MODEL + 1);
    expect(req.messages.some((m) => m.role === "assistant")).toBe(true);
  });

  it("모델이 실패하면 JSON 오류(첫 프레임 전), 답은 저장되지 않고 같은 키로 다시 보내면 다시 묻는다", async () => {
    llm.next = { error: new AppError("SERVICE_UNAVAILABLE", "대화 모델에 닿지 못했다 (HTTP 503)") };
    const clientMessageId = cid();
    const failed = await post(app, "tok", { text: "실패 시험", clientMessageId });
    expect(failed.status).toBe(409);
    expect(ErrorResponseSchema.parse(failed.json).error.code).toBe("SERVICE_UNAVAILABLE");
    expect((await t.pool.query("select 1 from chat_messages where user_id = $1 and role = 'yongi' and client_message_id = $2", [me, "yongi-reply:" + clientMessageId])).rowCount).toBe(0);
    llm.next = { pieces: ["이번엔 돼용"] };
    const retry = await post(app, "tok", { text: "실패 시험", clientMessageId });
    expect(retry.frames.at(-2)?.event).toMatchObject({ type: "say", text: "이번엔 돼용" });
    expect((await t.pool.query("select 1 from chat_messages where user_id = $1 and role = 'user' and content_json->>'text' = '실패 시험'", [me])).rowCount).toBe(1);
  });

  it("빈 답은 오류다 (빈 말풍선을 저장하지 않는다)", async () => {
    llm.next = { pieces: [] };
    const res = await post(app, "tok", { text: "빈 답", clientMessageId: cid() });
    expect(res.status).toBe(409);
  });
});
