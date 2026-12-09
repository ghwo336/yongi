import { API_ROUTES, ChatEventSchema, ErrorResponseSchema } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { sleep, waitFor } from "../../../test/wait";
import { DbModule } from "../../db/db.module";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatModule } from "./chat.module";
import { ChatService, HISTORY_PAGE_SIZE } from "./chat.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const say = (text: string): ChatEvent => ({ type: "say", messageId: "m-" + text, text });

type Frame = { id?: string; data?: string };

/** SSE 응답 본문에서 프레임(주석 줄 제외)을 n개 읽는다. */
async function readFrames(reader: ReadableStreamDefaultReader<Uint8Array>, count: number, timeoutMs = 5000): Promise<Frame[]> {
  const decoder = new TextDecoder();
  const frames: Frame[] = [];
  let buffer = "";
  const end = Date.now() + timeoutMs;
  while (frames.length < count) {
    const left = end - Date.now();
    if (left <= 0) throw new Error("프레임을 기다리다 시간이 지났다: " + frames.length + "/" + count);
    const chunk = await Promise.race([reader.read(), sleep(left).then(() => "timeout" as const)]);
    if (chunk === "timeout") throw new Error("프레임을 기다리다 시간이 지났다: " + frames.length + "/" + count);
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const lines = raw.split("\n").filter((l) => !l.startsWith(":") && l !== "");
      if (lines.length === 0) continue;
      const frame: Frame = {};
      for (const l of lines) {
        if (l.startsWith("id: ")) frame.id = l.slice(4);
        if (l.startsWith("data: ")) frame.data = l.slice(6);
      }
      frames.push(frame);
    }
  }
  return frames;
}

describe("chat (실제 Postgres, 실제 Nest)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  let other: string;
  let chat: ChatService;

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db);
    other = await insertUser(t.db);
    app = await startApp({
      imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET), tok2: authUser(other, WALLET) }), ChatModule],
      config: { databaseUrl: t.url },
    });
    chat = app.app.get(ChatService);
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const openStream = async (token: string, headers: Record<string, string> = {}) => {
    const controller = new AbortController();
    const res = await fetch(app.url + "/api/chat/stream", { headers: { authorization: "Bearer " + token, ...headers }, signal: controller.signal });
    const reader = res.body?.getReader();
    if (reader === undefined) throw new Error("본문이 없다");
    return { res, reader, abort: () => controller.abort() };
  };

  describe("GET /chat/history", () => {
    it("세션이 없으면 401", async () => {
      expect((await app.call("GET", "/chat/history")).status).toBe(401);
      expect((await app.call("GET", "/chat/stream")).status).toBe(401);
    });

    it("처음에는 빈 기록 (경로 스키마 통과)", async () => {
      const { data } = await callRoute(app, API_ROUTES.chatHistory, { token: "tok" });
      expect(data).toEqual({ messages: [] });
    });

    it("저장한 말과 사건이 오래된 순서로, 각각 eventId를 가진다 (token, done은 없다)", async () => {
      const user = await chat.saveUserMessage(me, { type: "user", text: "점심 시켜 줘", clientMessageId: "c1" });
      const a = await chat.publish(me, say("a"));
      const b = await chat.publish(me, say("b"));
      const { data } = await callRoute(app, API_ROUTES.chatHistory, { token: "tok" });
      expect(data.messages.map((m) => m.eventId)).toEqual([user.eventId, a.eventId, b.eventId]);
      expect(data.messages[0]?.event).toEqual({ type: "user", text: "점심 시켜 줘", clientMessageId: "c1" });
      expect(data.messages.every((m) => m.event.type !== ("token" as string) && m.atMs > 0)).toBe(true);
      expect(data.nextCursor).toBeUndefined();
      await expect(chat.publish(me, { type: "token", text: "x" })).rejects.toMatchObject({ code: "INTERNAL" });
      await expect(chat.publish(me, { type: "done", messageId: "m" })).rejects.toMatchObject({ code: "INTERNAL" });
    });

    it("같은 clientMessageId로 다시 저장해도 한 건 (멱등)", async () => {
      const first = await chat.saveUserMessage(me, { type: "user", text: "한 번만", clientMessageId: "dup" });
      const second = await chat.saveUserMessage(me, { type: "user", text: "한 번만", clientMessageId: "dup" });
      expect(first.created).toBe(true);
      expect(second).toEqual({ eventId: first.eventId, created: false });
      expect((await t.pool.query("select 1 from chat_messages where client_message_id = 'dup'")).rowCount).toBe(1);
    });

    it("확인 카드 바꾸기(DR-70): 그 심부름의 가장 최근 카드 사건 하나를 같은 자리에서 바꾼다. 사건 id와 순서는 그대로, 남의 기록과 다른 심부름은 그대로", async () => {
      const u = await insertUser(t.db);
      const v = await insertUser(t.db);
      const card = (errandId: string, say: string, total: string): ChatEvent => ({
        type: "confirm_card",
        card: { errandId, action: "pay", variant: "pay", say, lines: [{ label: "합계", value: total }], notes: [], consentToken: "tok-" + total, expiresAtMs: 4102444800000 },
      });
      const first = await chat.publish(u, card("e1", "처음", "7,000원"));
      const other1 = await chat.publish(u, card("e2", "다른 심부름", "1,000원"));
      const between = await chat.publish(u, say("사이 말"));
      const theirs = await chat.publish(v, card("e1", "남의 카드", "5,000원"));
      const replaced = card("e1", "바뀜", "9,500원");
      if (replaced.type !== "confirm_card") throw new Error("카드 사건이 아니다");
      await chat.onChatReplaceCard({ userId: u, card: replaced.card });
      const { messages } = await chat.history(u, {});
      expect(messages.map((m) => m.eventId)).toEqual([first.eventId, other1.eventId, between.eventId]);
      expect(messages[0]?.event).toEqual(replaced);
      expect(messages[1]?.event).toMatchObject({ card: { say: "다른 심부름" } });
      expect((await chat.history(v, {})).messages.map((m) => m.eventId)).toEqual([theirs.eventId]);
      expect((await chat.history(v, {})).messages[0]?.event).toMatchObject({ card: { say: "남의 카드" } });
      // 카드가 없는 심부름은 아무것도 만들지 않는다
      const none = card("e9", "없던 카드", "1원");
      if (none.type !== "confirm_card") throw new Error("카드 사건이 아니다");
      await chat.onChatReplaceCard({ userId: u, card: none.card });
      expect((await chat.history(u, {})).messages).toHaveLength(3);
    });

    it("남의 기록은 보이지 않는다", async () => {
      const { data } = await callRoute(app, API_ROUTES.chatHistory, { token: "tok2" });
      expect(data.messages).toEqual([]);
    });

    it("cursor로 위로 넘기고 since로 뒤를 메운다 (중복, 빠짐 없이)", async () => {
      const u = await insertUser(t.db);
      const ids: string[] = [];
      for (let i = 0; i < HISTORY_PAGE_SIZE + 10; i += 1) ids.push((await chat.publish(u, say("n" + i))).eventId);
      const first = await chat.history(u, {});
      expect(first.messages).toHaveLength(HISTORY_PAGE_SIZE);
      expect(first.messages.map((m) => m.eventId)).toEqual(ids.slice(10));
      expect(first.nextCursor).toBe(ids[10]);
      const older = await chat.history(u, { cursor: first.nextCursor ?? "" });
      expect(older.messages.map((m) => m.eventId)).toEqual(ids.slice(0, 10));
      expect(older.nextCursor).toBeUndefined();
      const since = await chat.history(u, { since: ids[54] ?? "" });
      expect(since.messages.map((m) => m.eventId)).toEqual(ids.slice(55));
      expect((await chat.history(u, { since: ids.at(-1) ?? "" })).messages).toEqual([]);
    });

    it("cursor와 since를 같이 주거나 eventId 모양이 아니면 VALIDATION 400", async () => {
      const both = await app.call("GET", "/chat/history?cursor=a&since=b", { token: "tok" });
      expect(both.status).toBe(400);
      const bad = await app.call("GET", "/chat/history?since=nope", { token: "tok" });
      expect(bad.status).toBe(400);
      expect(ErrorResponseSchema.parse(bad.json).error).toMatchObject({ code: "VALIDATION", field: "since" });
    });
  });

  describe("GET /chat/stream", () => {
    it("연결을 붙든다: text/event-stream, 헤더가 바로 오고 보낼 것이 없어도 끝나지 않는다", async () => {
      const s = await openStream("tok");
      expect(s.res.status).toBe(200);
      expect(s.res.headers.get("content-type")).toContain("text/event-stream");
      expect(s.res.headers.get("cache-control")).toContain("no-cache");
      const raced = await Promise.race([s.reader.read().then(() => "data"), sleep(400).then(() => "held")]);
      // 처음 오는 것은 주석 줄(연결됨)뿐이고 이어서 붙들고 있다
      expect(["data", "held"]).toContain(raced);
      const after = await Promise.race([s.reader.read().then((r) => (r.done ? "ended" : "data")), sleep(400).then(() => "held")]);
      expect(after).toBe("held");
      s.abort();
    });

    it("새 사건은 id: 줄(eventId)과 data: 줄(ChatEvent)로 온다, 기록에 같은 eventId가 있다", async () => {
      const s = await openStream("tok");
      await waitFor(() => app.app.get(ChatStreamHub).connections(me) === 1);
      const item = await chat.publish(me, say("live"));
      const [frame] = await readFrames(s.reader, 1);
      expect(frame?.id).toBe(item.eventId);
      expect(ChatEventSchema.parse(JSON.parse(frame?.data ?? "null"))).toEqual(say("live"));
      const history = await chat.history(me, { since: item.eventId });
      expect(history.messages).toEqual([]);
      const all = await chat.history(me, {});
      expect(all.messages.some((m) => m.eventId === item.eventId)).toBe(true);
      s.abort();
    });

    it("Last-Event-ID로 이어받으면 그 뒤에 저장된 사건을 먼저 보내고 새 사건을 잇는다 (한 번씩만)", async () => {
      const first = await chat.publish(me, say("r1"));
      const second = await chat.publish(me, say("r2"));
      const third = await chat.publish(me, say("r3"));
      const s = await openStream("tok", { "last-event-id": first.eventId });
      const replayed = await readFrames(s.reader, 2);
      expect(replayed.map((f) => f.id)).toEqual([second.eventId, third.eventId]);
      const fresh = await chat.publish(me, say("r4"));
      const [next] = await readFrames(s.reader, 1);
      expect(next?.id).toBe(fresh.eventId);
      s.abort();
    });

    it("다른 사용자의 사건은 오지 않는다", async () => {
      const mine = await openStream("tok");
      const theirs = await openStream("tok2");
      await waitFor(() => app.app.get(ChatStreamHub).connections(other) === 1);
      await chat.publish(other, say("for-other"));
      const [frame] = await readFrames(theirs.reader, 1);
      expect(JSON.parse(frame?.data ?? "{}").text).toBe("for-other");
      await expect(readFrames(mine.reader, 1, 600)).rejects.toThrow(/시간이 지났다/);
      mine.abort();
      theirs.abort();
    });

    it("잘못된 Last-Event-ID는 연결을 열기 전에 VALIDATION 400", async () => {
      const res = await fetch(app.url + "/api/chat/stream", { headers: { authorization: "Bearer tok", "last-event-id": "garbage" } });
      expect(res.status).toBe(400);
      expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("VALIDATION");
    });

    it("클라이언트가 끊으면 연결 목록에서 빠진다", async () => {
      const s = await openStream("tok2");
      await waitFor(() => app.app.get(ChatStreamHub).connections(other) >= 1);
      const before = app.app.get(ChatStreamHub).connections(other);
      s.abort();
      await waitFor(() => app.app.get(ChatStreamHub).connections(other) < before);
    });
  });

  it("account.deleted: 그 사용자의 대화만 지운다", async () => {
    const u = await insertUser(t.db);
    await chat.publish(u, say("x"));
    await chat.onAccountDeleted({ userId: u });
    expect((await t.pool.query("select 1 from chat_messages where user_id = $1", [u])).rowCount).toBe(0);
    expect((await chat.history(me, {})).messages.length).toBeGreaterThan(0);
  });

  it("붙든 연결이 있어도 앱을 닫을 수 있다 (연결을 끝낸다)", async () => {
    const local = await startApp({ imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET) }), ChatModule], config: { databaseUrl: t.url } });
    const res = await fetch(local.url + "/api/chat/stream", { headers: { authorization: "Bearer tok" } });
    const reader = res.body?.getReader();
    await reader?.read();
    await Promise.race([local.close(), sleep(8000).then(() => Promise.reject(new Error("앱이 닫히지 않는다"))) ]);
    const end = await reader?.read().catch(() => ({ done: true }));
    expect(end?.done).toBe(true);
  });
});
