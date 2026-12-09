import { Module } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES, ChatEventSchema, WriteConfirmResponseSchema } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { authUser, fakeSessionModule } from "../../../test/session";
import { IdempotencyStore } from "../../common/idempotency";
import { CLOCK } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import type { CalendarCreating, CalendarService } from "../connectors/calendar.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { JobsService } from "../jobs/jobs.service";
import { WritesController } from "./writes.controller";
import { WritesRepository } from "./writes.repository";
import { WRITE_COPY, WritesService } from "./writes.service";

const W = ("0x" + "00".repeat(19) + "c4") as Address;
const EVENT = { title: "웃기", allDay: true as const, startDate: "2026-12-12" };

/** 구글을 부르지 않는 가짜 캘린더: 받은 일정 만들기 요청을 적고, 정해 둔 결과를 준다. */
class FakeCalendar {
  access: "not_connected" | "expired" | "read" | "read_write" = "read_write";
  created: Array<{ userId: string; writeId: string; title: string; when: unknown }> = [];
  next: CalendarCreating["status"] | Error = "created";
  /** 구글이 늦게 답하는 척 (동시 누름 시험) */
  hold: Promise<void> | undefined;
  async createEvent(userId: string, draft: { writeId: string; title: string; when: unknown }): Promise<CalendarCreating> {
    this.created.push({ userId, writeId: draft.writeId, title: draft.title, when: draft.when });
    if (this.hold !== undefined) await this.hold;
    if (this.next instanceof Error) throw this.next;
    return { status: this.next };
  }
}

describe("WritesService (실제 Postgres, 구글은 가짜)", () => {
  let t: TestDb;
  let jobs: JobsService;
  let svc: WritesService;
  let consent: ConsentService;
  let repo: WritesRepository;
  let events: EventEmitter2;
  const cal = new FakeCalendar();
  const published: ChatPublishEvent[] = [];
  const clock = { now: Date.UTC(2026, 11, 8, 3, 0, 0), nowMs() { return this.now; } };
  let userA: string;
  let userB: string;

  beforeAll(async () => {
    t = await createTestDb();
    jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    repo = new WritesRepository(t.db);
    events = new EventEmitter2();
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => void published.push(e));
    const calendar = { access: async () => cal.access, createEvent: (u: string, d: never) => cal.createEvent(u, d) } as unknown as CalendarService;
    svc = new WritesService(repo, consent, calendar, events, clock);
    userA = await insertUser(t.db);
    userB = await insertUser(t.db);
  });
  afterAll(async () => {
    await jobs.onApplicationShutdown();
    await t.drop();
  });
  beforeEach(async () => {
    cal.access = "read_write";
    cal.next = "created";
    cal.created = [];
    cal.hold = undefined;
    published.length = 0;
    clock.now = Date.UTC(2026, 11, 8, 3, 0, 0);
    await t.pool.query("delete from writes");
  });

  const propose = async (userId = userA, params: unknown = EVENT) => {
    const out = await svc.propose(userId, { serviceId: "google-calendar", action: "create_event", params }, 30_000);
    if (out.kind !== "card") throw new Error("카드가 아니다: " + out.kind);
    return out;
  };
  const results = () => published.flatMap((p) => (p.event.type === "write_result" ? [p.event.result] : []));
  const rowOf = async (id: string) => (await t.pool.query("select * from writes where id = $1", [id])).rows[0];

  describe("propose (카드만, 서비스에 쓰지 않는다)", () => {
    it("카드: 서버가 만든 글, 확인 토큰, 저장된 행. 구글은 부르지 않는다", async () => {
      const { writeId, card } = await propose();
      expect(card).toMatchObject({
        writeId,
        service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더에 만들기" },
        action: "create_event",
        foot: "내 구글 캘린더에 들어가요",
        primaryLabel: "만들기",
        fields: [{ label: "제목", value: "웃기" }, { label: "언제", value: "12월 12일(토) 하루종일" }],
      });
      expect(card.consentToken.length).toBeGreaterThan(20);
      expect(card.expiresAtMs).toBe(clock.now + 10 * 60_000);
      expect(ChatEventSchema.safeParse({ type: "write_card", card }).success).toBe(true);
      const row = await rowOf(writeId);
      expect(row).toMatchObject({ state: "proposed", user_id: userA, service_id: "google-calendar", action: "create_event" });
      expect(row.payload).toEqual({ allDay: true, title: "웃기", startDate: "2026-12-12", endDate: "2026-12-12" });
      expect(cal.created).toEqual([]);
      // 토큰 원문은 DB 어디에도 없다
      expect(JSON.stringify((await t.pool.query("select * from consents")).rows)).not.toContain(card.consentToken);
      expect(JSON.stringify(row)).not.toContain(card.consentToken);
    });

    it("사진에서 읽은 값이면 카드에 source: photo가 붙고, 보낼 내용과 해시는 그대로다 (Y-35)", async () => {
      const plain = await svc.propose(userA, { serviceId: "google-calendar", action: "create_event", params: EVENT }, 30_000);
      if (plain.kind !== "card") throw new Error("카드가 아니다");
      expect(plain.card.source).toBeUndefined();
      await t.pool.query("delete from writes");
      clock.now += 60_000;
      const photo = await svc.propose(userA, { serviceId: "google-calendar", action: "create_event", params: EVENT, source: "photo" }, 30_000);
      if (photo.kind !== "card") throw new Error("카드가 아니다");
      expect(photo.card.source).toBe("photo");
      expect(ChatEventSchema.safeParse({ type: "write_card", card: photo.card }).success).toBe(true);
      // 출처는 저장된 내용(해시)에 들어가지 않는다: 확인 토큰이 묶는 값은 일정 내용뿐이다
      expect(await rowOf(photo.writeId)).toMatchObject({ payload: { allDay: true, title: "웃기", startDate: "2026-12-12", endDate: "2026-12-12" } });
    });

    it("장소가 있으면 어디서 줄이 생긴다", async () => {
      const { card } = await propose(userA, { title: "송년회", allDay: false, start: "2026-12-12T19:00", end: "2026-12-12T21:00", location: "강남 화로" });
      expect(card.fields.map((f) => f.label)).toEqual(["제목", "언제", "어디서"]);
      expect(card.fields[1]?.value).toBe("12월 12일(토) 오후 7:00~오후 9:00");
    });

    it("허용 밖 서비스와 행동, 금액 칸이 든 입력은 거절하고 행을 만들지 않는다", async () => {
      for (const input of [
        { serviceId: "gmail", action: "send_mail", params: {} },
        { serviceId: "google-calendar", action: "delete_event", params: EVENT },
        { serviceId: "google-calendar", action: "create_event", params: { ...EVENT, amount: "10000" } },
        { serviceId: "google-calendar", action: "create_event", params: { ...EVENT, payment: { to: "x" } } },
      ]) await expect(svc.propose(userA, input, 30_000)).rejects.toMatchObject({ code: "VALIDATION" });
      expect((await t.pool.query("select count(*)::int as n from writes")).rows[0].n).toBe(0);
    });

    it("연결 없음, 만료, 읽기만이면 쓰기 카드 대신 연결 카드. 행도 토큰도 없다", async () => {
      const expected = { not_connected: ["need", "연결하기"], expired: ["expired", "다시 연결"], read: ["scope", "권한 더 주기"] } as const;
      for (const [access, [reason, primary]] of Object.entries(expected)) {
        cal.access = access as FakeCalendar["access"];
        const out = await svc.propose(userA, { serviceId: "google-calendar", action: "create_event", params: EVENT }, 30_000);
        expect(out.kind).toBe("connect");
        if (out.kind !== "connect") continue;
        expect(out.card).toMatchObject({ reason, serviceId: "google-calendar", primaryLabel: primary, secondaryLabel: "다음에" });
        expect(ChatEventSchema.safeParse({ type: "connect_card", card: out.card }).success).toBe(true);
        // 연결이 없거나 만료여도 한 번의 동의에 쓰기 권한까지 받는다
        expect(out.card).toMatchObject({ level: "read_write" });
        if (reason === "scope") expect(out.card).toMatchObject({ level: "read_write", lines: [{ label: "더 받는 권한", value: "일정 만들기 (쓸 때마다 물어봐요)" }] });
      }
      expect((await t.pool.query("select count(*)::int as n from writes")).rows[0].n).toBe(0);
      expect((await t.pool.query("select count(*)::int as n from consents")).rows[0].n).toBe(0);
    });

    it("쿨다운: 아직 떠 있는 카드가 있으면 30초 안에 또 만들지 않는다. 거절한 뒤나 30초 뒤에는 만든다", async () => {
      const first = await propose();
      await expect(svc.propose(userA, { serviceId: "google-calendar", action: "create_event", params: { ...EVENT, title: "또" } }, 30_000)).rejects.toMatchObject({ code: "VALIDATION" });
      await svc.decline(userA, first.writeId);
      await expect(propose(userA, { ...EVENT, title: "고친 것" })).resolves.toBeDefined();
      clock.now += 31_000;
      await expect(propose(userA, { ...EVENT, title: "나중 것" })).resolves.toBeDefined();
      // 다른 사용자는 서로 막지 않는다
      await expect(propose(userB)).resolves.toBeDefined();
    });
  });

  describe("confirm (사용자가 누른 뒤에만, 저장된 내용으로만)", () => {
    it("누르면 구글에 한 번, 저장된 내용으로, 일정 id는 쓰기 id에서. 결과 사건이 올라간다 (토큰은 없다)", async () => {
      const { writeId, card } = await propose();
      expect(cal.created).toEqual([]); // 눌러 보기 전에는 아무것도 쓰지 않았다
      const res = WriteConfirmResponseSchema.parse(await svc.confirm(userA, writeId, card.consentToken));
      expect(res).toMatchObject({ writeId, state: "sent" });
      expect(res).not.toHaveProperty("consentToken");
      expect(cal.created).toEqual([{ userId: userA, writeId, title: "웃기", when: { allDay: true, startDate: "2026-12-12", endDateExclusive: "2026-12-13" } }]);
      expect((await rowOf(writeId)).state).toBe("sent");
      expect(results()).toEqual([{ writeId, state: "sent", atMs: clock.now }]);
    });

    it("같은 토큰을 다시 누르면 첫 결과를 돌려주고 두 번 만들지 않는다 (네트워크 오류 뒤 같은 키로 한 번 더 묻는 경우)", async () => {
      const { writeId, card } = await propose();
      const first = await svc.confirm(userA, writeId, card.consentToken);
      const again = await svc.confirm(userA, writeId, card.consentToken);
      expect(again).toMatchObject({ writeId, state: "sent" });
      expect(again).toEqual(first);
      expect(cal.created).toHaveLength(1);
    });

    it("동시에 같은 토큰으로 여럿이 눌러도 구글은 한 번만, 나머지는 첫 결과나 executing", async () => {
      const { writeId, card } = await propose();
      let release!: () => void;
      cal.hold = new Promise<void>((r) => (release = r));
      const all = Promise.all(Array.from({ length: 5 }, () => svc.confirm(userA, writeId, card.consentToken)));
      await new Promise((r) => setTimeout(r, 150));
      release();
      const out = await all;
      expect(cal.created).toHaveLength(1);
      // 150ms 안에 닿은 누름은 executing, 늦게 닿은 누름(기계가 바쁠 때)은 첫 결과를 그대로 받는다. 어느 쪽이든 실행은 한 번
      const sent = out.filter((r) => r.state === "sent");
      expect(sent.length).toBeGreaterThanOrEqual(1);
      expect(sent.length + out.filter((r) => r.state === "executing").length).toBe(5);
      for (const r of sent) expect(r).toEqual(sent[0]);
    });

    it("다른 사용자와 없는 쓰기는 NOT_FOUND, 구글은 안 부른다", async () => {
      const { writeId, card } = await propose();
      await expect(svc.confirm(userB, writeId, card.consentToken)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(svc.confirm(userA, "0198a3c4-5b6d-7e8f-9a0b-1c2d3e4f5a6b", card.consentToken)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(svc.confirm(userA, "not-a-uuid", card.consentToken)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(cal.created).toEqual([]);
    });

    it("틀린 토큰은 CONSENT_INVALID (남의 시도가 카드를 태우지 않는다)", async () => {
      const { writeId, card } = await propose();
      await expect(svc.confirm(userA, writeId, "nope")).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      const other = await propose(userB);
      await expect(svc.confirm(userA, writeId, other.card.consentToken)).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      expect(cal.created).toEqual([]);
      await expect(svc.confirm(userA, writeId, card.consentToken)).resolves.toMatchObject({ state: "sent" });
    });

    it("10분이 지나면 CONSENT_EXPIRED, 구글은 안 부른다", async () => {
      const { writeId, card } = await propose();
      clock.now = card.expiresAtMs;
      await expect(svc.confirm(userA, writeId, card.consentToken)).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
      expect(cal.created).toEqual([]);
    });

    it("저장된 내용이 바뀌었으면 해시가 맞지 않아 CONSENT_INVALID, 아무것도 쓰지 않는다 (보낼 내용은 요청에 없다)", async () => {
      const { writeId, card } = await propose();
      await t.pool.query("update writes set payload = jsonb_set(payload, '{title}', '\"바꿔치기\"') where id = $1", [writeId]);
      await expect(svc.confirm(userA, writeId, card.consentToken)).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      expect(cal.created).toEqual([]);
    });

    it("교차 행동: 결제, 전화, 취소, 한도 토큰으로 쓰기를 못 한다. 쓰기 토큰은 심부름에 쓰지 못한다", async () => {
      const { writeId } = await propose();
      const errand = await insertErrand(t.db, userA);
      const row = await rowOf(writeId);
      for (const action of ["pay", "call", "cancel", "limit", "peer"] as const) {
        const { token } = await consent.issue({ userId: userA, errandId: errand, action, payloadHash: row.payload_hash });
        await expect(svc.confirm(userA, writeId, token), action).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      }
      expect(cal.created).toEqual([]);
      const fresh = await propose(userB);
      const errandB = await insertErrand(t.db, userB);
      await expect(consent.consume(fresh.card.consentToken, { userId: userB, errandId: errandB, payloadHash: (await rowOf(fresh.writeId)).payload_hash, action: "pay" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    });
  });

  describe("실패와 결과 모름 (자동 재시도 없음, 사람이 같은 writeId로)", () => {
    it("구글이 거절하면 failed와 서버 글, 구글은 한 번만 불렀다. 새 토큰으로 사람이 다시 누르면 같은 writeId로 한 번 더", async () => {
      const { writeId, card } = await propose();
      cal.next = "rejected";
      const failed = await svc.confirm(userA, writeId, card.consentToken);
      expect(failed).toMatchObject({ writeId, state: "failed", errorText: WRITE_COPY.failed });
      if (failed.state === "executing" || failed.consentToken === undefined) throw new Error("새 토큰이 없다");
      expect(cal.created).toHaveLength(1);
      // 시간이 지나도 서버는 혼자 다시 하지 않는다
      clock.now += 5 * 60_000;
      await new Promise((r) => setTimeout(r, 50));
      expect(cal.created).toHaveLength(1);
      cal.next = "created";
      const again = await svc.confirm(userA, writeId, failed.consentToken);
      expect(again).toMatchObject({ writeId, state: "sent" });
      expect(cal.created.map((c) => c.writeId)).toEqual([writeId, writeId]);
      expect((await rowOf(writeId)).state).toBe("sent");
    });

    it("받았는지 모르면 unknown (실패로 단정하지 않는다). 새 토큰이 와서 같은 writeId로 다시 만들 수 있다", async () => {
      const { writeId, card } = await propose();
      cal.next = "unknown";
      const res = await svc.confirm(userA, writeId, card.consentToken);
      expect(res).toMatchObject({ writeId, state: "unknown" });
      expect(res).not.toHaveProperty("errorText");
      expect((res as { consentToken?: string }).consentToken).toBeDefined();
      expect(results().at(-1)).toMatchObject({ state: "unknown" });
      cal.next = "exists"; // 앞서 들어갔던 일정: 같은 id라 구글이 이미 있다고 답한다 = 만들어졌다
      const again = await svc.confirm(userA, writeId, (res as { consentToken: string }).consentToken);
      expect(again).toMatchObject({ state: "sent" });
    });

    it("연결이 없거나 만료, 권한이 없으면 failed이고 연결 카드 사건도 올라간다", async () => {
      const { writeId, card } = await propose();
      cal.next = "scope_missing";
      await expect(svc.confirm(userA, writeId, card.consentToken)).resolves.toMatchObject({ state: "failed" });
      const connect = published.flatMap((p) => (p.event.type === "connect_card" ? [p.event.card] : []));
      expect(connect).toHaveLength(1);
      expect(connect[0]).toMatchObject({ reason: "scope", level: "read_write" });
    });

    it("보내기 전에 막힌 오류(AppError)는 failed, 알 수 없는 오류는 보냈는지 모르니 unknown", async () => {
      const { AppError } = await import("@yongi/shared");
      const a = await propose(userA);
      cal.next = new AppError("SERVICE_UNAVAILABLE", "설정 없음");
      await expect(svc.confirm(userA, a.writeId, a.card.consentToken)).resolves.toMatchObject({ state: "failed" });
      const b = await propose(userB);
      cal.next = new Error("버그");
      await expect(svc.confirm(userB, b.writeId, b.card.consentToken)).resolves.toMatchObject({ state: "unknown" });
    });

    it("서버가 실행 중에 멈춰 오래 남은 쓰기는 다음 누름에서 결과 모름으로 풀린다 (새 토큰)", async () => {
      const { writeId, card } = await propose();
      let release!: () => void;
      cal.hold = new Promise<void>((r) => (release = r));
      const running = svc.confirm(userA, writeId, card.consentToken);
      await new Promise((r) => setTimeout(r, 100));
      await expect(svc.confirm(userA, writeId, card.consentToken)).resolves.toEqual({ writeId, state: "executing" });
      clock.now += 3 * 60_000;
      const stale = await svc.confirm(userA, writeId, card.consentToken);
      expect(stale).toMatchObject({ writeId, state: "unknown" });
      release();
      await running;
    });
    it("토큰을 쓰는 중에 행 갱신이 실패하면 토큰 사용도 되돌려진다 (proposed인데 토큰만 쓴 상태가 남지 않는다)", async () => {
      const { writeId, card } = await propose();
      const original = repo.markExecuting.bind(repo);
      repo.markExecuting = async () => {
        throw new Error("db 끊김");
      };
      await expect(svc.confirm(userA, writeId, card.consentToken)).rejects.toThrow("db 끊김");
      repo.markExecuting = original;
      expect((await rowOf(writeId)).state).toBe("proposed");
      expect(cal.created).toEqual([]);
      // 같은 토큰으로 사람이 다시 누르면 그대로 된다
      await expect(svc.confirm(userA, writeId, card.consentToken)).resolves.toMatchObject({ writeId, state: "sent" });
      expect(cal.created).toHaveLength(1);
    });

    it("토큰 사용과 실행 중으로 바꾸기는 한 트랜잭션이다: 실행 중으로 바꾼 뒤 실패하면 둘 다 되돌려진다 (일정은 만들지 않는다)", async () => {
      const { writeId, card } = await propose();
      const original = repo.markExecuting.bind(repo);
      let seenTx = false;
      repo.markExecuting = async (id, at, tx) => {
        seenTx = tx !== undefined;
        const moved = await original(id, at, tx); // 행은 executing으로 바뀐다 (이 트랜잭션 안에서)
        expect(moved).toBe(true);
        throw new Error("바꾼 뒤 끊김");
      };
      try {
        await expect(svc.confirm(userA, writeId, card.consentToken)).rejects.toThrow("바꾼 뒤 끊김");
      } finally {
        repo.markExecuting = original;
      }
      expect(seenTx).toBe(true);
      expect((await rowOf(writeId)).state).toBe("proposed"); // 다른 연결로 했다면 executing이 남는다
      expect(cal.created).toEqual([]);
      await expect(svc.confirm(userA, writeId, card.consentToken)).resolves.toMatchObject({ writeId, state: "sent" });
      expect(cal.created).toHaveLength(1);
    });

    it("끝을 적으려는데 행이 이미 옮겨졌으면(finish가 false) 새 결과도 새 토큰도 올리지 않고 지금 상태를 돌려준다", async () => {
      const { writeId, card } = await propose();
      const original = repo.finish.bind(repo);
      repo.finish = async (id, ...rest) => {
        // 구글이 답하는 사이 다른 쪽이 먼저 끝냈다
        await original(id, "unknown", new Date(clock.now));
        return original(id, ...rest);
      };
      const res = await svc.confirm(userA, writeId, card.consentToken);
      repo.finish = original;
      expect(res).toMatchObject({ writeId, state: "unknown" });
      expect(res).not.toHaveProperty("consentToken");
      expect(results()).toEqual([]);
      expect((await rowOf(writeId)).state).toBe("unknown");
    });
  });

  describe("decline (고칠래, 그만)", () => {
    it("거절하면 토큰이 만료돼 그 카드로 쓸 수 없고, edit이면 어떻게 고칠까용 말이 한 번 올라간다", async () => {
      const { writeId, card } = await propose();
      await svc.decline(userA, writeId, "edit");
      await svc.decline(userA, writeId, "edit"); // 두 번 와도 말은 한 번
      const says = published.flatMap((p) => (p.event.type === "say" ? [p.event.text] : []));
      expect(says).toEqual(["어떻게 고칠까용?"]);
      expect((await rowOf(writeId)).state).toBe("declined");
      await expect(svc.confirm(userA, writeId, card.consentToken)).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
      expect(cal.created).toEqual([]);
    });

    it("이유 없는 거절은 말을 올리지 않는다. 남의 쓰기는 NOT_FOUND. 보낸 뒤 거절은 아무것도 바꾸지 않는다", async () => {
      const a = await propose();
      await svc.decline(userA, a.writeId);
      expect(published).toEqual([]);
      const b = await propose(userB);
      await expect(svc.decline(userA, b.writeId)).rejects.toMatchObject({ code: "NOT_FOUND" });
      clock.now += 60_000;
      const c = await propose(userA, { ...EVENT, title: "보낸 것" });
      await svc.confirm(userA, c.writeId, c.card.consentToken);
      await svc.decline(userA, c.writeId, "edit");
      expect((await rowOf(c.writeId)).state).toBe("sent");
      expect(published.filter((p) => p.event.type === "say")).toEqual([]);
    });
  });

  it("계정을 지우면 그 사용자의 쓰기와 토큰이 사라진다 (멱등)", async () => {
    const { writeId } = await propose(userB);
    await svc.onAccountDeleted({ userId: userB });
    await svc.onAccountDeleted({ userId: userB });
    expect(await rowOf(writeId)).toBeUndefined();
    expect((await t.pool.query("select count(*)::int as n from consents where write_id = $1", [writeId])).rows[0].n).toBe(0);
  });

  describe("HTTP 경로 (실제 컨트롤러와 가드)", () => {
    let app: TestApp;
    beforeAll(async () => {
      @Module({ controllers: [WritesController], providers: [{ provide: WritesService, useValue: svc }, { provide: CLOCK, useValue: clock }, IdempotencyStore] })
      class TestModule {}
      app = await startApp({ imports: [TestModule, fakeSessionModule({ tokA: authUser(userA, W) , tokB: authUser(userB, W) })] });
    });
    afterAll(async () => {
      await app.close();
    });

    it("세션이 없으면 401", async () => {
      expect((await app.call("POST", "/writes/x/confirm", { body: { consentToken: "t" } })).status).toBe(401);
      expect((await app.call("POST", "/writes/x/decline", { body: {} })).status).toBe(401);
    });

    it("confirm은 consentToken만 받는다 (보낼 내용을 같이 보내도 쓰지 않는다). 스키마 왕복", async () => {
      const { writeId, card } = await propose();
      const bad = await app.call("POST", "/writes/" + writeId + "/confirm", { token: "tokA", body: {} });
      expect(bad.status).toBe(400);
      const res = await callRoute(app, API_ROUTES.writesConfirm, { token: "tokA", params: { writeId }, body: { consentToken: card.consentToken, payload: { title: "해킹" }, title: "해킹" } as never });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ state: "sent" });
      expect(cal.created.map((c) => c.title)).toEqual(["웃기"]);
    });

    it("응답을 못 받아 같은 Idempotency-Key로 다시 물으면 새 토큰이 든 첫 응답을 그대로 받는다 (구글은 한 번)", async () => {
      const { writeId, card } = await propose();
      cal.next = "rejected";
      const headers = { "Idempotency-Key": "press-w-0000001" };
      const call = () => app.call("POST", "/writes/" + writeId + "/confirm", { token: "tokA", body: { consentToken: card.consentToken }, headers });
      const first = await call();
      expect(first.json).toMatchObject({ state: "failed" });
      expect((first.json as { consentToken?: string }).consentToken).toBeTruthy();
      const again = await call();
      expect(again.status).toBe(200);
      expect(again.json).toEqual(first.json);
      expect(cal.created).toHaveLength(1);
    });

    it("남의 쓰기는 404, 토큰이 틀리면 409 CONSENT_INVALID, decline은 204", async () => {
      const { writeId, card } = await propose();
      expect((await app.call("POST", "/writes/" + writeId + "/confirm", { token: "tokB", body: { consentToken: card.consentToken } })).status).toBe(404);
      const wrong = await app.call("POST", "/writes/" + writeId + "/confirm", { token: "tokA", body: { consentToken: "nope" } });
      expect(wrong.status).toBe(409);
      expect(wrong.json).toMatchObject({ error: { code: "CONSENT_INVALID" } });
      const d = await callRoute(app, API_ROUTES.writesDecline, { token: "tokA", params: { writeId }, body: { reason: "edit" } });
      expect(d.status).toBe(204);
      expect(published.some((p) => p.event.type === "say")).toBe(true);
    });
  });
});
