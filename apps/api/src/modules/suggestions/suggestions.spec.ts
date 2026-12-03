import { Module } from "@nestjs/common";
import { API_ROUTES, AppError, ConfirmCardSchema } from "@yongi/shared";
import type { Address, ConfirmCard } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { authUser, fakeSessionModule } from "../../../test/session";
import { suggestions } from "../../db/schema";
import { SuggestionsController } from "./suggestions.controller";
import { SuggestionsRepository } from "./suggestions.repository";
import { SuggestionsService } from "./suggestions.service";

const card = (errandId = "e0"): ConfirmCard => ConfirmCardSchema.parse({ errandId, action: "none", variant: "suggest", say: "금요일 저녁 모임, 자리 잡아 둘까용?", lines: [], notes: [], primary: { label: "잡아 줘", action: { do: "accept" } }, secondary: { label: "괜찮아", action: { do: "dismiss" } } });
const W = ("0x" + "00".repeat(19) + "d4") as Address;
const errandView = (id: string) => ({ id, kind: "reservation", status: "planning", icon: "reserve", title: "t", sub: "", statusTag: { label: "x", tone: "muted" }, struck: false, dayLabel: "오늘" });

describe("suggestions (실제 Postgres, 심부름 만들기는 가짜)", () => {
  let t: TestDb;
  let svc: SuggestionsService;
  let userId: string;
  const started: Array<{ userId: string; input: unknown }> = [];
  let failStart = false;
  const errandActions = {
    startFromSuggestion: async (u: string, input: unknown) => {
      if (failStart) throw new AppError("SERVICE_UNAVAILABLE", "x");
      started.push({ userId: u, input });
      return { errand: errandView("11111111-1111-4111-8111-111111111111") };
    },
    viewOf: async (_u: string, id: string) => ({ errand: errandView(id) }),
  };

  beforeAll(async () => {
    t = await createTestDb();
    svc = new SuggestionsService({} as never, errandActions as never, {} as never, {} as never, new SuggestionsRepository(t.db));
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    await t.db.delete(suggestions);
    started.length = 0;
    failStart = false;
    userId = await insertUser(t.db);
  });

  const add = (key = "k1", u = userId) => svc.add(u, { sourceKey: key, kind: "reservation", card: card(), errand: { kind: "reservation" } });

  it("처음에는 비어 있고, 제안을 더하면 카드가 보인다. 같은 일정에는 한 번만", async () => {
    expect(await svc.list(userId)).toEqual([]);
    const id = await add();
    expect(id).toBeDefined();
    expect(await add()).toBeUndefined();
    const list = await svc.list(userId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, card: { variant: "suggest" } });
    expect(await add("k1", await insertUser(t.db))).toBeDefined();
  });

  it("다른 사람 제안은 보이지 않고, 수락과 거절은 NOT_FOUND", async () => {
    const other = await insertUser(t.db);
    const id = (await add()) ?? "";
    expect(await svc.list(other)).toEqual([]);
    await expect(svc.accept(other, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.dismiss(other, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.accept(userId, "not-a-uuid")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(started).toEqual([]);
  });

  it("수락: 종류대로 심부름을 시작하고 목록에서 빠진다. 또 수락하면 같은 심부름 (한 번만 시작)", async () => {
    const id = (await add()) ?? "";
    const first = await svc.accept(userId, id);
    expect(started).toEqual([{ userId, input: { kind: "reservation" } }]);
    expect(first.errand.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(await svc.list(userId)).toEqual([]);
    const second = await svc.accept(userId, id);
    expect(second.errand.id).toBe(first.errand.id);
    expect(started).toHaveLength(1);
    await expect(svc.dismiss(userId, id)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("심부름을 만들지 못하면 제안은 그대로 남아 다시 누를 수 있다", async () => {
    const id = (await add()) ?? "";
    failStart = true;
    await expect(svc.accept(userId, id)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await svc.list(userId)).toHaveLength(1);
    failStart = false;
    await svc.accept(userId, id);
    expect(started).toHaveLength(1);
  });

  it("거절: 목록에서 빠지고 또 거절해도 성공, 수락은 NOT_FOUND, 같은 일정은 다시 제안하지 않는다", async () => {
    const id = (await add()) ?? "";
    await svc.dismiss(userId, id);
    await svc.dismiss(userId, id);
    expect(await svc.list(userId)).toEqual([]);
    await expect(svc.accept(userId, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await add()).toBeUndefined();
    expect(started).toEqual([]);
  });

  it("동시에 두 번 수락해도 심부름은 한 번만 시작한다", async () => {
    const id = (await add()) ?? "";
    const results = await Promise.allSettled([svc.accept(userId, id), svc.accept(userId, id)]);
    expect(started).toHaveLength(1);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
  });

  it("카드 모양이 suggest가 아니면 저장하지 않는다. 계정 삭제는 그 사용자의 행만 지운다 (멱등)", async () => {
    await expect(svc.add(userId, { sourceKey: "x", kind: "reservation", card: { ...card(), variant: "pay" }, errand: { kind: "reservation" } })).rejects.toThrow();
    const other = await insertUser(t.db);
    await add("a");
    await svc.add(other, { sourceKey: "a", kind: "reservation", card: card(), errand: { kind: "reservation" } });
    await svc.onAccountDeleted({ userId });
    await svc.onAccountDeleted({ userId });
    expect(await svc.list(userId)).toEqual([]);
    expect(await svc.list(other)).toHaveLength(1);
  });
});

describe("suggestions 경로 (가짜 서비스)", () => {
  let app: TestApp;
  const seen: Array<[string, unknown[]]> = [];
  beforeAll(async () => {
    const fake = {
      list: async (...a: unknown[]) => (seen.push(["list", a]), [{ id: "s1", card: card() }]),
      accept: async (...a: unknown[]) => (seen.push(["accept", a]), { errand: errandView("e1") }),
      dismiss: async (...a: unknown[]) => void seen.push(["dismiss", a]),
    };
    @Module({ controllers: [SuggestionsController], providers: [{ provide: SuggestionsService, useValue: fake }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
  });
  afterAll(async () => {
    await app.close();
  });

  it("세션이 없으면 401", async () => {
    for (const [m, p] of [["GET", "/suggestions"], ["POST", "/suggestions/x/accept"], ["POST", "/suggestions/x/dismiss"]] as const) expect((await app.call(m, p)).status).toBe(401);
  });

  it("목록, 수락(심부름), 거절(204)", async () => {
    const list = await callRoute(app, API_ROUTES.suggestionsList, { token: "tok" });
    expect(list.status).toBe(200);
    expect(list.data.suggestions).toHaveLength(1);
    const acc = await callRoute(app, API_ROUTES.suggestionsAccept, { token: "tok", params: { id: "s1" } });
    expect(acc.status).toBe(200);
    expect(seen.find(([n]) => n === "accept")?.[1]).toEqual(["u1", "s1"]);
    const dis = await app.call("POST", "/suggestions/s1/dismiss", { token: "tok" });
    expect(dis.status).toBe(204);
    expect(seen.find(([n]) => n === "dismiss")?.[1]).toEqual(["u1", "s1"]);
  });
});
