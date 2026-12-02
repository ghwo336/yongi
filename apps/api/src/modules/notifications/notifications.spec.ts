import { API_ROUTES, ErrorResponseSchema, kstDateToMs } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { JobsService } from "../jobs/jobs.service";
import { testConfig } from "../../../test/config";
import { NotificationsModule } from "./notifications.module";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import type { PushPayload } from "./notifications.service";
import { MockPushSender } from "./push-sender";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const kst = (h: number, m = 0): number => kstDateToMs(2026, 12, 1) + h * 3_600_000 + m * 60_000;
const payload = (extra: Partial<PushPayload> = {}): PushPayload => ({ title: "용이", body: "다녀왔어용", deepLink: "yongi://errands/1", ...extra });

describe("NotificationsService (실제 Postgres, 가짜 시계, 목 PushSender)", () => {
  let t: TestDb;
  let svc: NotificationsService;
  let sender: MockPushSender;
  let userId: string;
  const clock = { now: kst(14), nowMs() { return this.now; } };
  let n = 0;
  const key = (): string => "k" + ++n;

  beforeAll(async () => {
    t = await createTestDb();
    const jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    sender = new MockPushSender();
    svc = new NotificationsService(new NotificationsRepository(t.db), sender, clock, jobs);
  });
  beforeEach(async () => {
    clock.now = kst(14);
    sender.sent.length = 0;
    userId = await insertUser(t.db);
    await svc.registerToken(userId, "tok-1", "ios");
  });
  afterAll(async () => {
    await t.drop();
  });

  it("낮에는 바로 보낸다 (제목, 본문, 딥링크, 기기 토큰)", async () => {
    expect(await svc.send(userId, "suggestion", key(), payload())).toBe("sent");
    expect(sender.sent).toEqual([{ to: "tok-1", title: "용이", body: "다녀왔어용", data: { deepLink: "yongi://errands/1" } }]);
  });

  it("딥링크는 yongi:// 한 모양으로 나간다 (스킴이 빠진 옛 모양도 맞춘다)", async () => {
    await svc.send(userId, "deal_confirm", key(), payload({ deepLink: "errands/7" }));
    await svc.send(userId, "subscription_reminder", key(), payload({ deepLink: "yongi://chat" }));
    expect(sender.sent.map((m) => m.data.deepLink)).toEqual(["yongi://errands/7", "yongi://chat"]);
  });

  it("같은 키는 한 번만 보낸다 (중복 제거), 키가 다르면 따로", async () => {
    const k = key();
    expect(await svc.send(userId, "suggestion", k, payload())).toBe("sent");
    expect(await svc.send(userId, "suggestion", k, payload())).toBe("duplicate");
    expect(await svc.send(userId, "suggestion", key(), payload())).toBe("sent");
    expect(sender.sent).toHaveLength(2);
  });

  it("기기가 여럿이면 모두에 보낸다. 토큰이 없으면 보낼 곳이 없어도 보낸 것으로 센다", async () => {
    await svc.registerToken(userId, "tok-2", "android");
    await svc.registerToken(userId, "tok-2", "android");
    await svc.send(userId, "suggestion", key(), payload());
    expect(sender.sent.map((m) => m.to).sort()).toEqual(["tok-1", "tok-2"]);
    const lonely = await insertUser(t.db);
    expect(await svc.send(lonely, "suggestion", key(), payload())).toBe("sent");
    expect(sender.sent).toHaveLength(2);
  });

  it("조용한 시간(22시~8시)에는 모아 두고, 끝나는 8시 정각에 보낸다 (7시 59분에는 안 나간다)", async () => {
    clock.now = kst(23, 30);
    expect(await svc.send(userId, "suggestion", key(), payload())).toBe("deferred");
    expect(sender.sent).toHaveLength(0);
    clock.now = kst(23, 30) + 8 * 3_600_000 + 29 * 60_000; // 다음 날 7:59
    expect(await svc.flushDue()).toBe(0);
    clock.now += 60_000; // 8:00
    expect(await svc.flushDue()).toBe(1);
    expect(sender.sent).toHaveLength(1);
    expect(await svc.flushDue()).toBe(0);
  });

  it("자정을 지난 새벽(2시)에 온 것도 그날 8시에 보낸다", async () => {
    clock.now = kst(2);
    expect(await svc.send(userId, "suggestion", key(), payload())).toBe("deferred");
    clock.now = kst(7, 59);
    expect(await svc.flushDue()).toBe(0);
    clock.now = kst(8);
    expect(await svc.flushDue()).toBe(1);
  });

  it("조용한 시간에도 바로 보내는 종류: 통화, 한도 질문, 약속 30분 전, 못 감", async () => {
    clock.now = kst(23);
    for (const [kind, extra] of [
      ["call_ended", {}],
      ["call_ask", {}],
      ["limit_question", {}],
      ["deal_meet_soon", {}],
      ["errand_update", { errandUpdate: "failed" as const }],
    ] as const) {
      expect(await svc.send(userId, kind, key(), payload(extra)), kind).toBe("sent");
    }
    // 같은 시간에 가게 확정과 다녀옴은 모은다
    expect(await svc.send(userId, "errand_update", key(), payload({ errandUpdate: "done" }))).toBe("deferred");
    expect(await svc.send(userId, "errand_update", key(), payload({ errandUpdate: "accepted" }))).toBe("deferred");
  });

  it("꺼진 스위치는 보내지 않고 키도 쓰지 않는다 (다시 켜면 같은 키로 보낼 수 있다)", async () => {
    await svc.updateSettings(userId, { done: false });
    const k = key();
    expect(await svc.send(userId, "errand_update", k, payload({ errandUpdate: "done" }))).toBe("suppressed");
    expect(await svc.send(userId, "errand_update", key(), payload({ errandUpdate: "accepted" }))).toBe("sent");
    await svc.updateSettings(userId, { done: true });
    expect(await svc.send(userId, "errand_update", k, payload({ errandUpdate: "done" }))).toBe("sent");
    await svc.updateSettings(userId, { subscriptionReminder: false });
    expect(await svc.send(userId, "subscription_reminder", key(), payload())).toBe("suppressed");
  });

  it("limit_question은 설정으로 끌 수 없다 (스위치가 없다)", async () => {
    const all = await svc.updateSettings(userId, { storeAccepted: false, done: false, failed: false, subscriptionReminder: false });
    expect(all).toMatchObject({ storeAccepted: false, done: false, failed: false, subscriptionReminder: false });
    expect(Object.keys(all)).not.toContain("limitQuestion");
    expect(await svc.send(userId, "limit_question", key(), payload())).toBe("sent");
  });

  it("보내기가 실패하면 던지고, 키는 남아 있어 flush가 한 번만 다시 보낸다", async () => {
    sender.failNext = true;
    await expect(svc.send(userId, "suggestion", key(), payload())).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
    expect(await svc.flushDue()).toBe(1);
    expect(await svc.flushDue()).toBe(0);
    expect(sender.sent).toHaveLength(1);
  });

  it("설정: 기본값, 일부만 바꾸기, 조용한 시간 바꾸기", async () => {
    expect(await svc.getSettings(userId)).toEqual({ storeAccepted: true, done: true, failed: true, subscriptionReminder: true, quietHours: { startMin: 1320, endMin: 480 } });
    const patched = await svc.updateSettings(userId, { failed: false, quietHours: { startMin: 0, endMin: 360 } });
    expect(patched).toEqual({ storeAccepted: true, done: true, failed: false, subscriptionReminder: true, quietHours: { startMin: 0, endMin: 360 } });
    expect(await svc.getSettings(userId)).toEqual(patched);
    // 시작과 끝이 같으면 조용한 시간이 없다
    await svc.updateSettings(userId, { quietHours: { startMin: 600, endMin: 600 } });
    clock.now = kst(23);
    expect(await svc.send(userId, "suggestion", key(), payload())).toBe("sent");
  });

  it("account.deleted: 그 사용자의 토큰, 기록, 설정만 지운다", async () => {
    const other = await insertUser(t.db);
    await svc.registerToken(other, "tok-o", "ios");
    await svc.updateSettings(userId, { done: false });
    await svc.send(userId, "suggestion", key(), payload());
    await svc.onAccountDeleted({ userId });
    for (const table of ["push_tokens", "notifications", "notify_settings"]) {
      const r = await t.pool.query("select 1 from " + table + " where user_id = $1", [userId]);
      expect(r.rowCount, table).toBe(0);
    }
    expect((await t.pool.query("select 1 from push_tokens where user_id = $1", [other])).rowCount).toBe(1);
  });

  it("작업 notifications.flush를 매분으로 등록한다", () => {
    const registered: Array<{ name: string; cron?: string }> = [];
    const fake = { register: (name: string, _h: unknown, o?: { cron?: string }) => registered.push({ name, ...(o?.cron === undefined ? {} : { cron: o.cron }) }) } as unknown as JobsService;
    new NotificationsService(new NotificationsRepository(t.db), sender, clock, fake).onModuleInit();
    expect(registered).toEqual([{ name: "notifications.flush", cron: "* * * * *" }]);
  });
});

describe("notifications 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let userId: string;
  beforeAll(async () => {
    t = await createTestDb();
    userId = await insertUser(t.db);
    app = await startApp({
      imports: [DbModule, fakeSessionModule({ tok: authUser(userId, WALLET) }), NotificationsModule],
      config: { databaseUrl: t.url },
    });
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    expect((await app.call("GET", "/notifications/settings")).status).toBe(401);
    expect((await app.call("PATCH", "/notifications/settings", { body: {} })).status).toBe(401);
    expect((await app.call("POST", "/push/token", { body: { token: "x", platform: "ios" } })).status).toBe(401);
  });

  it("푸시 토큰 등록은 204, 같은 토큰을 다시 보내도 된다", async () => {
    await callRoute(app, API_ROUTES.pushToken, { token: "tok", body: { token: "ExponentPushToken[abc]", platform: "ios" } });
    await callRoute(app, API_ROUTES.pushToken, { token: "tok", body: { token: "ExponentPushToken[abc]", platform: "android" } });
    const rows = await t.pool.query("select platform from push_tokens where user_id = $1", [userId]);
    expect(rows.rows).toEqual([{ platform: "android" }]);
  });

  it("설정 읽기와 일부 바꾸기 (응답이 경로 스키마를 통과)", async () => {
    const before = await callRoute(app, API_ROUTES.notificationsGet, { token: "tok" });
    expect(before.data.done).toBe(true);
    const after = await callRoute(app, API_ROUTES.notificationsPatch, { token: "tok", body: { done: false, quietHours: { startMin: 60, endMin: 120 } } });
    expect(after.data).toMatchObject({ done: false, failed: true, quietHours: { startMin: 60, endMin: 120 } });
    expect((await callRoute(app, API_ROUTES.notificationsGet, { token: "tok" })).data).toEqual(after.data);
  });

  it("틀린 값은 VALIDATION 400 (조용한 시간 범위, 모르는 플랫폼)", async () => {
    const a = await app.call("PATCH", "/notifications/settings", { token: "tok", body: { quietHours: { startMin: 2000, endMin: 0 } } });
    expect(a.status).toBe(400);
    expect(ErrorResponseSchema.parse(a.json).error.code).toBe("VALIDATION");
    const b = await app.call("POST", "/push/token", { token: "tok", body: { token: "x", platform: "web" } });
    expect(b.status).toBe(400);
  });
});
