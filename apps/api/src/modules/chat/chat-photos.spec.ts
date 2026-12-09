import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES, ChatEventSchema, ChatPhotoUploadSchema, ErrorResponseSchema } from "@yongi/shared";
import type { Address, ChatEvent, ChatHistoryItem } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryChatStore, hasMetadataTraces, jpegMarkers, realJpeg, withMetadata } from "../../../test/chat-photo-kit";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { fakeJobs } from "../../../test/market-kit";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { cleanPhoto } from "../market/photo-image";
import { AppError } from "@yongi/shared";
import { DbModule } from "../../db/db.module";
import { LLM_PROVIDER } from "../agent/llm/llm-provider";
import type { LlmChunk, LlmProvider, LlmRequest } from "../agent/llm/llm-provider";
import { ChatPhotosRepository } from "./chat-photos.repository";
import {
  CHAT_PHOTO_SENT_TTL_MS,
  CHAT_PHOTO_STORE,
  CHAT_PHOTO_UNATTACHED_TTL_MS,
  CHAT_PHOTOS_PER_DAY,
  CHAT_PHOTOS_PER_HOUR,
  ChatPhotosService,
  JOB_CHAT_PHOTO_CLEANUP,
  chatPhotoKey,
} from "./chat-photos.service";
import { ChatModule } from "./chat.module";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000d4" as Address;

class ScriptedLlm implements LlmProvider {
  readonly requests: LlmRequest[] = [];
  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    this.requests.push(request);
    yield { type: "text", text: "봤어용" };
    yield { type: "done" };
  }
}

async function upload(app: TestApp, token: string | undefined, bytes: Uint8Array, type = "image/jpeg"): Promise<{ status: number; json: unknown }> {
  const form = new FormData();
  form.append("file", new Blob([Uint8Array.from(bytes)], { type }), "a.jpg");
  const res = await fetch(app.url + "/api" + API_ROUTES.chatPhotos.path, { method: "POST", headers: token === undefined ? {} : { authorization: "Bearer " + token }, body: form });
  const text = await res.text();
  return { status: res.status, json: text === "" ? null : JSON.parse(text) };
}
async function send(app: TestApp, token: string, body: unknown): Promise<{ status: number; events: ChatEvent[]; json: unknown }> {
  const res = await fetch(app.url + "/api" + API_ROUTES.chatMessages.path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify(body) });
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (!type.startsWith("text/event-stream")) return { status: res.status, events: [], json: JSON.parse(text) };
  const events = text
    .split("\n\n")
    .filter((raw) => raw.trim() !== "")
    .map((raw) => ChatEventSchema.parse(JSON.parse((raw.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6))));
  return { status: res.status, events, json: null };
}
const errorCode = (json: unknown): string => ErrorResponseSchema.parse(json).error.code;

describe("대화 사진 (실제 Postgres, 가짜 사진 저장소, 가짜 모델)", () => {
  let t: TestDb;
  let app: TestApp;
  let store: MemoryChatStore;
  let llm: ScriptedLlm;
  let me: string;
  let other: string;
  let n = 0;
  const cid = (): string => "cp-" + ++n;
  const rows = async (userId = me): Promise<{ id: string; message_id: string | null; object_key: string; expires_at: Date; created_at: Date }[]> =>
    (await t.pool.query("select id, message_id, object_key, expires_at, created_at from chat_photos where user_id = $1 order by id", [userId])).rows;
  const up = async (): Promise<string> => {
    const res = await upload(app, "tok", await realJpeg(200 + (n += 1), 120));
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return ChatPhotoUploadSchema.parse(res.json).photoId;
  };
  const history = async (): Promise<ChatHistoryItem[]> => ((await app.call("GET", "/chat/history", { token: "tok" })).json as { messages: ChatHistoryItem[] }).messages;

  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    other = await insertUser(t.db);
    store = new MemoryChatStore();
    llm = new ScriptedLlm();
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET), tok2: authUser(other, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(LLM_PROVIDER).useValue(llm).overrideProvider(CHAT_PHOTO_STORE).useValue(store),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe("올리기 (POST /chat/photos)", () => {
    it("세션이 없으면 401", async () => {
      expect((await upload(app, undefined, await realJpeg(50, 50))).status).toBe(401);
    });

    it("위치 정보(GPS EXIF)와 XMP, IPTC, 주석이 든 사진: 저장본에는 흔적이 없고, 원본은 어디에도 없고, 키는 chat/{userId}/ 아래다", async () => {
      const original = withMetadata(await realJpeg(2400, 1600), { gps: true });
      expect(hasMetadataTraces(original)).toBe(true);
      const before = store.objects.size;
      const res = await upload(app, "tok", original);
      expect(res.status).toBe(200);
      const out = ChatPhotoUploadSchema.parse(res.json);
      expect({ w: out.w, h: out.h }).toEqual({ w: 1600, h: 1067 });
      expect(out.url).toContain("chat/" + me + "/");
      // 저장소에 늘어난 것은 서버 사본 하나뿐이다
      expect(store.objects.size).toBe(before + 1);
      const key = chatPhotoKey(me, out.photoId);
      const saved = store.objects.get(key);
      expect(saved?.contentType).toBe("image/jpeg");
      expect(saved?.bytes.equals(original)).toBe(false);
      expect(hasMetadataTraces(saved?.bytes ?? Buffer.alloc(0))).toBe(false);
      expect(jpegMarkers(saved?.bytes ?? Buffer.alloc(0))).not.toContain(0xe1);
      // 모델 입력 사본도 같은 바이트다 (아래 "모델 입력"에서 base64가 이 바이트인지 본다)
      const row = (await rows()).find((r) => r.id === out.photoId);
      expect(row?.object_key).toBe(key);
      expect(row?.message_id).toBeNull();
      // 안 보낸 사진은 올린 뒤 24시간
      expect(row === undefined ? 0 : row.expires_at.getTime() - row.created_at.getTime()).toBe(CHAT_PHOTO_UNATTACHED_TTL_MS);
    });

    it("JPEG가 아니면 CHAT_PHOTO_INVALID(409), 파일이 없어도 INVALID, 5MB를 넘으면 CHAT_PHOTO_TOO_LARGE(409)", async () => {
      const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
      const a = await upload(app, "tok", png, "image/png");
      expect([a.status, errorCode(a.json)]).toEqual([409, "CHAT_PHOTO_INVALID"]);
      const empty = await fetch(app.url + "/api" + API_ROUTES.chatPhotos.path, { method: "POST", headers: { authorization: "Bearer tok" }, body: new FormData() });
      expect(errorCode(await empty.json())).toBe("CHAT_PHOTO_INVALID");
      const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(6 * 1024 * 1024)]);
      const b = await upload(app, "tok", big);
      expect([b.status, errorCode(b.json)]).toEqual([409, "CHAT_PHOTO_TOO_LARGE"]);
    });

    it("속도 제한: 한 시간 30장이면 CHAT_PHOTO_LIMIT, 하루 100장이어도 같다 (저장소에는 아무것도 늘지 않는다)", async () => {
      expect([CHAT_PHOTOS_PER_HOUR, CHAT_PHOTOS_PER_DAY]).toEqual([30, 100]);
      const limited = await insertUser(t.db);
      const tokenApp = await startApp(
        { imports: [DbModule, fakeSessionModule({ lim: authUser(limited, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
        (b) => b.overrideProvider(LLM_PROVIDER).useValue(new ScriptedLlm()).overrideProvider(CHAT_PHOTO_STORE).useValue(store),
      );
      try {
        const seed = async (count: number, ageMs: number): Promise<void> => {
          for (let i = 0; i < count; i += 1) {
            await t.pool.query("insert into chat_photos (id, user_id, object_key, w, h, created_at, expires_at) values (gen_random_uuid(), $1, 'chat/x/' || gen_random_uuid(), 10, 10, now() - ($2 || ' milliseconds')::interval, now() + interval '1 day')", [limited, String(ageMs)]);
          }
        };
        // 하루 안, 한 시간 밖으로 100장
        await seed(CHAT_PHOTOS_PER_DAY, 5 * 3_600_000);
        const objects = store.objects.size;
        const day = await upload(tokenApp, "lim", await realJpeg(50, 50));
        expect([day.status, errorCode(day.json)]).toEqual([409, "CHAT_PHOTO_LIMIT"]);
        await t.pool.query("delete from chat_photos where user_id = $1", [limited]);
        // 한 시간 안으로 30장
        await seed(CHAT_PHOTOS_PER_HOUR, 60_000);
        const hour = await upload(tokenApp, "lim", await realJpeg(50, 50));
        expect([hour.status, errorCode(hour.json)]).toEqual([409, "CHAT_PHOTO_LIMIT"]);
        expect(store.objects.size).toBe(objects);
        // 29장이면 한 장은 올라간다
        await t.pool.query("delete from chat_photos where id in (select id from chat_photos where user_id = $1 limit 1)", [limited]);
        expect((await upload(tokenApp, "lim", await realJpeg(50, 50))).status).toBe(200);
      } finally {
        await tokenApp.close();
      }
    });
  });

  describe("보내기 (POST /chat/messages photoIds)", () => {
    it("사진과 글을 같이: 말에 사진이 붙고(보낸 뒤 30일), 기록에는 서명 주소가 오고, 모델은 그림 둘을 받는다", async () => {
      const [a, b] = [await up(), await up()];
      const before = llm.requests.length;
      const res = await send(app, "tok", { text: "이 둘 중에 뭐가 나아?", clientMessageId: cid(), photoIds: [a, b] });
      expect(res.status).toBe(200);
      expect(res.events.at(-1)?.type).toBe("done");
      const attached = (await rows()).filter((r) => [a, b].includes(r.id));
      expect(attached.every((r) => r.message_id !== null)).toBe(true);
      expect(new Set(attached.map((r) => r.message_id)).size).toBe(1);
      const sentAt = attached[0]?.expires_at.getTime() ?? 0;
      expect(sentAt - Date.now()).toBeGreaterThan(CHAT_PHOTO_SENT_TTL_MS - 60_000);
      expect(sentAt - Date.now()).toBeLessThanOrEqual(CHAT_PHOTO_SENT_TTL_MS);
      // 기록
      const user = (await history()).filter((m) => m.event.type === "user").at(-1)?.event;
      expect(user).toMatchObject({ type: "user", text: "이 둘 중에 뭐가 나아?" });
      const photos = (user as { photos?: { id: string; w: number; h: number; url: string | null }[] }).photos ?? [];
      expect(photos.map((p) => p.id)).toEqual([a, b]);
      expect(photos.every((p) => typeof p.url === "string" && p.url.includes("chat/" + me + "/") && p.w > 0 && p.h > 0)).toBe(true);
      // 모델: 마지막 사용자 줄에 그림 둘 (서버 사본 바이트 그대로)
      const last = llm.requests[before]?.messages.at(-1);
      expect(last?.role).toBe("user");
      expect(last?.images?.map((i) => i.photoId)).toEqual([a, b]);
      expect(last?.images?.[0]?.base64).toBe(store.objects.get(chatPhotoKey(me, a))?.bytes.toString("base64"));
      // 서버 사본은 위치 정보가 없다 (모델 입력도)
      expect(hasMetadataTraces(Buffer.from(last?.images?.[0]?.base64 ?? "", "base64"))).toBe(false);
    });

    it("글 없이 사진만 보내도 된다 (text 빈 글)", async () => {
      const a = await up();
      const res = await send(app, "tok", { text: "", clientMessageId: cid(), photoIds: [a] });
      expect(res.status).toBe(200);
      expect((await history()).filter((m) => m.event.type === "user").at(-1)?.event).toMatchObject({ type: "user", text: "" });
    });

    it("글도 사진도 없으면 VALIDATION, 사진 5장이나 같은 사진 둘도 VALIDATION", async () => {
      const ids = [await up(), await up()];
      for (const body of [{ text: "", clientMessageId: cid() }, { text: "x", clientMessageId: cid(), photoIds: ["abc"] }, { text: "x", clientMessageId: cid(), photoIds: ["a", "b", "c", "d", "e"] }, { text: "x", clientMessageId: cid(), photoIds: [ids[0], ids[0]] }]) {
        const res = await send(app, "tok", body);
        expect([res.status, errorCode(res.json)]).toEqual([400, "VALIDATION"]);
      }
    });

    it("남의 사진, 없는 사진, 이미 보낸 사진은 CHAT_PHOTO_INVALID이고 말도 저장되지 않으며 모델도 안 부른다", async () => {
      const mine = await up();
      const theirs = ChatPhotoUploadSchema.parse((await upload(app, "tok2", await realJpeg(80, 80))).json).photoId;
      const sentBefore = await up();
      await send(app, "tok", { text: "처음", clientMessageId: cid(), photoIds: [sentBefore] });
      const calls = llm.requests.length;
      const userMessages = (await history()).filter((m) => m.event.type === "user").length;
      for (const photoIds of [[theirs], [mine, theirs], ["0190a2b2-0000-7000-8000-000000000000"], [sentBefore]]) {
        const res = await send(app, "tok", { text: "이거", clientMessageId: cid(), photoIds });
        expect([res.status, errorCode(res.json)]).toEqual([409, "CHAT_PHOTO_INVALID"]);
      }
      expect(llm.requests.length).toBe(calls);
      expect((await history()).filter((m) => m.event.type === "user")).toHaveLength(userMessages);
      // 실패한 말에 쓰려던 내 사진은 아직 안 붙었다
      expect((await rows()).find((r) => r.id === mine)?.message_id).toBeNull();
    });

    it("보관 기간이 지난 (안 보낸 채 24시간 넘은) 사진은 붙일 수 없다", async () => {
      const a = await up();
      await t.pool.query("update chat_photos set expires_at = now() - interval '1 minute' where id = $1", [a]);
      const res = await send(app, "tok", { text: "늦었다", clientMessageId: cid(), photoIds: [a] });
      expect(errorCode(res.json)).toBe("CHAT_PHOTO_INVALID");
    });

    it("같은 clientMessageId와 같은 사진은 첫 결과를 다시 주고 모델은 한 번, 다른 사진이면 VALIDATION", async () => {
      const [a, b] = [await up(), await up()];
      const clientMessageId = cid();
      await send(app, "tok", { text: "한 번", clientMessageId, photoIds: [a] });
      const calls = llm.requests.length;
      const again = await send(app, "tok", { text: "한 번", clientMessageId, photoIds: [a] });
      expect(again.status).toBe(200);
      expect(again.events.map((e) => e.type)).toEqual(["say", "done"]);
      expect(llm.requests.length).toBe(calls);
      const diff = await send(app, "tok", { text: "한 번", clientMessageId, photoIds: [b] });
      expect([diff.status, errorCode(diff.json)]).toEqual([400, "VALIDATION"]);
      expect((await rows()).find((r) => r.id === b)?.message_id).toBeNull();
    });
  });

  describe("주소 다시 받기 (GET /chat/photos/:id)", () => {
    it("내 사진은 새 서명 주소(10분), 남의 사진과 없는 사진은 NOT_FOUND", async () => {
      const a = await up();
      const ok = await app.call("GET", "/chat/photos/" + a, { token: "tok" });
      expect(ok.status).toBe(200);
      expect((ok.json as { url: string }).url).toContain("ttl=600");
      expect((await app.call("GET", "/chat/photos/" + a, { token: "tok2" })).status).toBe(404);
      expect((await app.call("GET", "/chat/photos/0190a2b2-0000-7000-8000-000000000000", { token: "tok" })).status).toBe(404);
      expect((await app.call("GET", "/chat/photos/not-an-id", { token: "tok" })).status).toBe(404);
      expect((await app.call("GET", "/chat/photos/abc", { token: "tok" })).status).toBe(404);
      expect((await app.call("GET", "/chat/photos/" + "-".repeat(36), { token: "tok" })).status).toBe(404);
      expect((await app.call("GET", "/chat/photos/" + a)).status).toBe(401);
    });
  });

  describe("모델 입력: 가장 최근 사진 묶음만 그림, 오래된 것은 자리 글", () => {
    it("묶음 A(2장) -> 글 -> 묶음 B(1장) -> 글: 마지막 글의 차례에는 B만 그림이고 A는 [사진 2장, 날짜] 자리 글. 새 사진 C를 보내면 C만 그림", async () => {
      const user = await insertUser(t.db);
      const isolatedLlm = new ScriptedLlm();
      const iso = await startApp(
        { imports: [DbModule, fakeSessionModule({ iso: authUser(user, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
        (b) => b.overrideProvider(LLM_PROVIDER).useValue(isolatedLlm).overrideProvider(CHAT_PHOTO_STORE).useValue(store),
      );
      try {
        const upIso = async (): Promise<string> => ChatPhotoUploadSchema.parse((await upload(iso, "iso", await realJpeg(120 + (n += 1), 90))).json).photoId;
        const [a1, a2, b1, c1] = [await upIso(), await upIso(), await upIso(), await upIso()];
        await send(iso, "iso", { text: "첫 사진들", clientMessageId: cid(), photoIds: [a1, a2] });
        await send(iso, "iso", { text: "그냥 글", clientMessageId: cid() });
        await send(iso, "iso", { text: "둘째 사진", clientMessageId: cid(), photoIds: [b1] });
        isolatedLlm.requests.length = 0;
        await send(iso, "iso", { text: "방금 사진 어때", clientMessageId: cid() });
        const msgs = isolatedLlm.requests[0]?.messages ?? [];
        const withImages = msgs.filter((m) => m.images !== undefined && m.images.length > 0);
        expect(withImages.map((m) => m.images?.map((i) => i.photoId))).toEqual([[b1]]);
        // 오래된 묶음은 자리 글 (그림 없음). 날짜는 한국 날짜
        const first = msgs.find((m) => m.content.startsWith("첫 사진들"));
        expect(first?.images).toBeUndefined();
        expect(first?.content).toMatch(/^첫 사진들\n\[사진 2장, \d+월 \d+일\]$/);
        // 새 사진 C를 보내면 C만 그림, B와 A는 자리 글
        isolatedLlm.requests.length = 0;
        await send(iso, "iso", { text: "또 사진", clientMessageId: cid(), photoIds: [c1] });
        const msgs2 = isolatedLlm.requests[0]?.messages ?? [];
        expect(msgs2.filter((m) => (m.images?.length ?? 0) > 0).map((m) => m.images?.map((i) => i.photoId))).toEqual([[c1]]);
        expect(msgs2.filter((m) => /\[사진 \d+장, \d+월 \d+일\]/.test(m.content)).map((m) => m.content.split("\n").at(-1)?.replace(/\d+월 \d+일/, "D"))).toEqual(["[사진 2장, D]", "[사진 1장, D]"]);
      } finally {
        await iso.close();
      }
    });

    it("보관 기간이 지난 묶음은 그림 대신 자리 글이 가고, 기록에는 url null로 온다 (행이 지워진 뒤에도 같다)", async () => {
      const user = await insertUser(t.db);
      const isolatedLlm = new ScriptedLlm();
      const iso = await startApp(
        { imports: [DbModule, fakeSessionModule({ iso: authUser(user, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
        (b) => b.overrideProvider(LLM_PROVIDER).useValue(isolatedLlm).overrideProvider(CHAT_PHOTO_STORE).useValue(store),
      );
      try {
        const a = ChatPhotoUploadSchema.parse((await upload(iso, "iso", await realJpeg(90, 70))).json).photoId;
        await send(iso, "iso", { text: "옛 사진", clientMessageId: cid(), photoIds: [a] });
        await t.pool.query("update chat_photos set expires_at = now() - interval '1 minute' where id = $1", [a]);
        isolatedLlm.requests.length = 0;
        await send(iso, "iso", { text: "그 사진 뭐였지", clientMessageId: cid() });
        const old = isolatedLlm.requests[0]?.messages.find((m) => m.content.startsWith("옛 사진"));
        expect(old?.images).toBeUndefined();
        expect(old?.content).toMatch(/\[사진 1장, \d+월 \d+일\]/);
        const viewOf = async (): Promise<unknown> => ((await iso.call("GET", "/chat/history", { token: "iso" })).json as { messages: ChatHistoryItem[] }).messages.find((m) => m.event.type === "user" && m.event.text === "옛 사진")?.event;
        expect(await viewOf()).toMatchObject({ photos: [{ id: a, url: null }] });
        // 지우기 작업이 행과 저장본을 지운 뒤에도 같은 모양이다 (id, w, h는 말에 적혀 있다)
        await iso.app.get(ChatPhotosService).cleanExpired();
        expect((await t.pool.query("select 1 from chat_photos where id = $1", [a])).rowCount).toBe(0);
        expect(await viewOf()).toMatchObject({ photos: [{ id: a, w: 90, h: 70, url: null }] });
      } finally {
        await iso.close();
      }
    });
  });

  describe("지우기: chat.photoCleanup 작업, 계정 삭제", () => {
    it("보낸 것은 30일, 안 보낸 것은 24시간 뒤 지워진다 (저장본과 행). 아직 기간 안인 것은 남는다", async () => {
      const unattachedOld = await up();
      const unattachedNew = await up();
      const sent = await up();
      await send(app, "tok", { text: "보낸다", clientMessageId: cid(), photoIds: [sent] });
      const keep = await up();
      await send(app, "tok", { text: "남는다", clientMessageId: cid(), photoIds: [keep] });
      await t.pool.query("update chat_photos set expires_at = now() - interval '1 hour' where id = any($1)", [[unattachedOld, sent]]);
      const service = app.app.get(ChatPhotosService);
      const deleted = await service.cleanExpired();
      expect(deleted).toBeGreaterThanOrEqual(2);
      const left = new Set((await rows()).map((r) => r.id));
      expect([unattachedOld, sent].some((id) => left.has(id))).toBe(false);
      expect([unattachedNew, keep].every((id) => left.has(id))).toBe(true);
      expect(store.objects.has(chatPhotoKey(me, unattachedOld))).toBe(false);
      expect(store.objects.has(chatPhotoKey(me, sent))).toBe(false);
      expect(store.objects.has(chatPhotoKey(me, keep))).toBe(true);
    });

    it("작업 chat.photoCleanup이 크론으로 등록되고, 돌리면 기간 지난 사진을 지운다", async () => {
      const fj = fakeJobs();
      const local = new MemoryChatStore();
      const service = new ChatPhotosService(new ChatPhotosRepository(t.db), local, { nowMs: () => Date.now() }, fj.jobs);
      expect(JOB_CHAT_PHOTO_CLEANUP).toBe("chat.photoCleanup");
      expect(fj.options.get("chat.photoCleanup")?.cron).toBeDefined();
      const user = await insertUser(t.db);
      const id = ChatPhotoUploadSchema.parse(await service.upload(user, await realJpeg(60, 60))).photoId;
      expect(local.objects.size).toBe(1);
      await t.pool.query("update chat_photos set expires_at = now() - interval '1 minute' where id = $1", [id]);
      await fj.run("chat.photoCleanup", {});
      expect(local.objects.size).toBe(0);
      expect((await t.pool.query("select 1 from chat_photos where id = $1", [id])).rowCount).toBe(0);
    });

    it("행을 못 넣고 던지면 저장소에 올린 사본을 지운다 (지우기도 실패하면 원래 오류 그대로)", async () => {
      const local = new MemoryChatStore();
      const repo = new ChatPhotosRepository(t.db);
      repo.insertWithinLimit = async () => {
        throw new Error("DB 오류");
      };
      const service = new ChatPhotosService(repo, local, { nowMs: () => Date.now() }, fakeJobs().jobs);
      await expect(service.upload(me, await realJpeg(60, 60))).rejects.toThrow("DB 오류");
      expect(local.objects.size).toBe(0);
      local.delete = async () => {
        throw new Error("저장소 오류");
      };
      await expect(service.upload(me, await realJpeg(60, 60))).rejects.toThrow("DB 오류");
    });

    it("저장소 삭제가 실패한 사진은 행이 남아 다음 작업이 다시 지운다", async () => {
      const flaky = new MemoryChatStore();
      let failing = true;
      const realDelete = flaky.delete.bind(flaky);
      flaky.delete = async (key: string): Promise<void> => {
        if (failing) throw new Error("저장소 오류");
        await realDelete(key);
      };
      const service = new ChatPhotosService(new ChatPhotosRepository(t.db), flaky, { nowMs: () => Date.now() }, fakeJobs().jobs);
      const user = await insertUser(t.db);
      const { photoId } = await service.upload(user, await realJpeg(60, 60));
      await t.pool.query("update chat_photos set expires_at = now() - interval '1 minute' where id = $1", [photoId]);
      expect(await service.cleanExpired()).toBe(0);
      expect((await t.pool.query("select 1 from chat_photos where id = $1", [photoId])).rowCount).toBe(1);
      failing = false;
      expect(await service.cleanExpired()).toBe(1);
      expect(flaky.objects.size).toBe(0);
    });

    it("account.deleted: 그 사람의 사진만 저장본과 행이 모두 지워진다", async () => {
      const gone = await insertUser(t.db);
      const goneApp = await startApp(
        { imports: [DbModule, fakeSessionModule({ gone: authUser(gone, WALLET) }), ChatModule], config: { databaseUrl: t.url } },
        (b) => b.overrideProvider(LLM_PROVIDER).useValue(new ScriptedLlm()).overrideProvider(CHAT_PHOTO_STORE).useValue(store),
      );
      try {
        const g1 = ChatPhotoUploadSchema.parse((await upload(goneApp, "gone", await realJpeg(70, 70))).json).photoId;
        await send(goneApp, "gone", { text: "지울 사진", clientMessageId: cid(), photoIds: [g1] });
        const g2 = ChatPhotoUploadSchema.parse((await upload(goneApp, "gone", await realJpeg(72, 70))).json).photoId;
        const mineBefore = (await rows()).length;
        const objectsBefore = store.objects.size;
        await goneApp.app.get(EventEmitter2).emitAsync(EVENTS.accountDeleted, { userId: gone });
        expect((await rows(gone)).length).toBe(0);
        expect(store.objects.has(chatPhotoKey(gone, g1))).toBe(false);
        expect(store.objects.has(chatPhotoKey(gone, g2))).toBe(false);
        expect(store.objects.size).toBe(objectsBefore - 2);
        expect((await rows()).length).toBe(mineBefore);
      } finally {
        await goneApp.close();
      }
    });
  });

  describe("저장소 설정이 없을 때", () => {
    it("올리기는 INTERNAL로 분명히 거절하고, 말은 사진 없이 글로만 간다", async () => {
      const service = new ChatPhotosService(new ChatPhotosRepository(t.db), null, { nowMs: () => Date.now() }, fakeJobs().jobs);
      await expect(service.upload(me, await realJpeg(50, 50))).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("PHOTO_STORE") });
      expect(await service.imagesFor(me, ["0190a2b2-0000-7000-8000-000000000000"])).toEqual([]);
    });
  });
  describe("중고 매물 사진으로 복사 (Y-35, draft_listing)", () => {
    let service: ChatPhotosService;
    let local: MemoryChatStore;
    const NOW = Date.now();
    const hoursAgo = (h: number): Date => new Date(NOW - h * 3_600_000);
    let seq = 0;
    /** 사진 한 장을 직접 넣는다. messageAt이 null이면 말에 안 붙인 사진, role로 말 종류를 정한다. */
    const seed = async (userId: string, o: { messageAt: Date | null; role?: string; marketPhotoId?: string; expiresInH?: number }): Promise<string> => {
      const id = uuidv7(NOW + ++seq);
      const key = chatPhotoKey(userId, id);
      local.objects.set(key, { bytes: await realJpeg(64 + seq, 48), contentType: "image/jpeg" });
      let messageId: string | null = null;
      if (o.messageAt !== null) {
        messageId = uuidv7(NOW + 1000 + seq);
        await t.pool.query("insert into chat_messages (id, user_id, role, content_json, created_at) values ($1, $2, $3, '{}'::jsonb, $4)", [messageId, userId, o.role ?? "user", o.messageAt]);
      }
      await t.pool.query(
        "insert into chat_photos (id, user_id, object_key, w, h, message_id, market_photo_id, created_at, expires_at) values ($1, $2, $3, 64, 48, $4, $5, $6, $7)",
        [id, userId, key, messageId, o.marketPhotoId ?? null, o.messageAt ?? new Date(NOW), new Date(NOW + (o.expiresInH ?? 700) * 3_600_000)],
      );
      return id;
    };
    const importer = (made: string[]) => async (bytes: Uint8Array): Promise<{ id: string }> => {
      cleanPhoto(bytes); // 중고 사진 검사를 그대로 지난다 (대화 사진 JPEG가 통과해야 한다)
      const id = uuidv7(NOW + 5000 + made.length);
      made.push(id);
      return { id };
    };

    beforeAll(() => {
      local = new MemoryChatStore();
      service = new ChatPhotosService(new ChatPhotosRepository(t.db), local, { nowMs: () => NOW }, fakeJobs().jobs);
    });

    it("보낸 지 24시간 안의 내 사진만 후보다: 남의 사진, 24시간 지난 말의 사진, 안 보낸 사진, 사용자 말이 아닌 것은 빠진다. 가장 최근 말의 사진이 앞이다", async () => {
      const user = await insertUser(t.db);
      const stranger = await insertUser(t.db);
      const older = await seed(user, { messageAt: hoursAgo(5) });
      const recent1 = await seed(user, { messageAt: hoursAgo(1) });
      await seed(user, { messageAt: hoursAgo(25) });
      await seed(user, { messageAt: null });
      await seed(user, { messageAt: hoursAgo(1), role: "agent" });
      await seed(stranger, { messageAt: hoursAgo(1) });
      await seed(user, { messageAt: hoursAgo(2), expiresInH: -1 });
      expect(await service.eligibleForMarket(user)).toEqual([recent1, older]);
    });

    it("복사하면 중고 사진 id가 표시되고 같은 사진은 두 번 복사되지 않는다. 남의 사진 id, 모르는 id는 복사하지 않는다", async () => {
      const user = await insertUser(t.db);
      const stranger = await insertUser(t.db);
      const mine = await seed(user, { messageAt: hoursAgo(1) });
      const theirs = await seed(stranger, { messageAt: hoursAgo(1) });
      const made: string[] = [];
      const got = await service.copyToMarket(user, [mine, theirs, "0190a2b2-0000-7000-8000-000000000000"], importer(made));
      expect(got).toEqual(made);
      expect(made).toHaveLength(1);
      expect((await t.pool.query("select market_photo_id from chat_photos where id = $1", [mine])).rows[0]).toEqual({ market_photo_id: made[0] });
      expect((await t.pool.query("select market_photo_id from chat_photos where id = $1", [theirs])).rows[0]).toEqual({ market_photo_id: null });
      expect(await service.eligibleForMarket(user)).toEqual([]);
      expect(await service.copyToMarket(user, [mine], importer(made))).toEqual([]);
      expect(made).toHaveLength(1);
    });

    it("중고 쪽이 거절하면(한도 등) 거기서 멈추고 그 전까지 복사한 것만 돌려준다. 못 복사한 사진은 표시가 없어 다음에 다시 후보다", async () => {
      const user = await insertUser(t.db);
      const a = await seed(user, { messageAt: hoursAgo(1) });
      const b = await seed(user, { messageAt: hoursAgo(1) });
      const c = await seed(user, { messageAt: hoursAgo(1) });
      let calls = 0;
      const limited = async (bytes: Uint8Array): Promise<{ id: string }> => {
        cleanPhoto(bytes);
        calls += 1;
        if (calls >= 2) throw new AppError("MARKET_PHOTO_INVALID", "한 시간에 올릴 수 있는 사진 수를 넘었다");
        return { id: uuidv7(NOW + 9000) };
      };
      expect(await service.copyToMarket(user, [a, b, c], limited)).toHaveLength(1);
      expect(calls).toBe(2);
      expect(await service.eligibleForMarket(user)).toEqual([b, c]);
    });

    it("대화 사진을 지워도 중고 사본 표시는 따로다: cleanExpired와 계정 삭제는 복사한 행에도 그대로 돌고, 중고 사진 자리(market/)는 건드리지 않는다", async () => {
      const user = await insertUser(t.db);
      const copied = await seed(user, { messageAt: hoursAgo(1), marketPhotoId: uuidv7(NOW + 7000) });
      const copiedOld = await seed(user, { messageAt: hoursAgo(1), marketPhotoId: uuidv7(NOW + 7001), expiresInH: -1 });
      local.objects.set("market/keep.jpg", { bytes: Buffer.from([1]), contentType: "image/jpeg" });
      expect(await service.cleanExpired()).toBeGreaterThanOrEqual(1);
      expect((await t.pool.query("select 1 from chat_photos where id = $1", [copiedOld])).rowCount).toBe(0);
      expect((await t.pool.query("select 1 from chat_photos where id = $1", [copied])).rowCount).toBe(1);
      await service.onAccountDeleted({ userId: user } as never);
      expect((await t.pool.query("select 1 from chat_photos where user_id = $1", [user])).rowCount).toBe(0);
      expect(local.objects.has("market/keep.jpg")).toBe(true);
    });

    it("저장소 설정이 없으면 후보도 복사도 없다", async () => {
      const none = new ChatPhotosService(new ChatPhotosRepository(t.db), null, { nowMs: () => NOW }, fakeJobs().jobs);
      expect(await none.eligibleForMarket(me)).toEqual([]);
      expect(await none.copyToMarket(me, ["x"], async () => ({ id: "y" }))).toEqual([]);
    });
  });
});

