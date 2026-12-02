import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { API_ROUTES, ErrandEventType, ErrandStatus, ErrorResponseSchema } from "@yongi/shared";
import type { Address, ErrandEvent, ErrandKind } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { CLOCK } from "../../common/clock";
import { uuidv7 } from "../../common/ids";
import { DbModule } from "../../db/db.module";
import type { ErrandChangedEvent } from "../../common/events";
import { ErrandsModule } from "./errands.module";
import { ErrandsRepository } from "./errands.repository";
import { ErrandsService } from "./errands.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const ALL_STATES = ErrandStatus.options;
const ALL_EVENTS = ErrandEventType.options;
const hash = (n: number): `0x${string}` => ("0x" + n.toString(16).padStart(64, "0")) as `0x${string}`;

/** product/errands/_index.md "사건과 이동표"의 사본 (시험이 가진 표). 코드의 표가 어긋나면 여기서 잡힌다. 위키는 읽지 않는다. */
type Row = {
  event: ErrandEventType;
  from: ErrandStatus;
  to: ErrandStatus;
  /** 조건: 심부름 종류, 지금 세부 단계. 없으면 order, null. */
  kind?: ErrandKind;
  substep?: string | null;
  /** 사건에 실을 값. */
  send?: Partial<ErrandEvent>;
  /** 이동 뒤 세부 단계 (정했을 때만 확인). */
  after?: string | null;
};
const CODE = { code: "SERVICE_UNAVAILABLE" } as const;
const TABLE: Row[] = [
  { event: "planning_started", from: "draft", to: "planning" },
  { event: "info_asked", from: "draft", to: "needs_info" },
  { event: "info_asked", from: "planning", to: "needs_info" },
  { event: "info_answered", from: "needs_info", to: "planning" },
  ...(["draft", "planning", "awaiting_confirm", "blocked", "failed"] as const).map((from): Row => ({ event: "card_issued", from, to: "awaiting_confirm" })),
  { event: "card_issued", from: "waiting_external", to: "awaiting_confirm", kind: "sell", substep: "matched" },
  { event: "card_issued", from: "waiting_external", to: "awaiting_confirm", kind: "buy", substep: "matched" },
  { event: "consent_used", from: "awaiting_confirm", to: "running" },
  { event: "consent_used", from: "failed", to: "running" },
  ...(["reservation", "subscription_charge", "train", "buy"] as const).map((kind): Row => ({ event: "consent_used", from: "failed", to: "running", kind })),
  { event: "consent_used", from: "awaiting_confirm", to: "running", kind: "call_shop" },
  { event: "call_scheduled", from: "awaiting_confirm", to: "waiting_external", kind: "call_shop", after: "call_scheduled" },
  { event: "call_started", from: "waiting_external", to: "running", kind: "call_shop", substep: "call_scheduled" },
  { event: "blocked", from: "awaiting_confirm", to: "blocked", send: CODE },
  { event: "blocked", from: "running", to: "blocked", send: CODE },
  { event: "blocked", from: "waiting_external", to: "blocked", kind: "call_shop", substep: "call_scheduled", send: CODE },
  { event: "failed", from: "planning", to: "failed", send: CODE },
  { event: "failed", from: "running", to: "failed", send: CODE },
  { event: "progressed", from: "running", to: "running", send: { substep: "submitted" }, after: "submitted" },
  { event: "progressed", from: "waiting_external", to: "waiting_external", send: { substep: "cooking" }, after: "cooking" },
  { event: "paid", from: "running", to: "waiting_external" },
  { event: "paid", from: "failed", to: "waiting_external" },
  { event: "paid", from: "running", to: "done", kind: "subscription_charge" },
  { event: "paid", from: "failed", to: "done", kind: "subscription_charge" },
  { event: "call_ended", from: "running", to: "done", kind: "call_shop" },
  { event: "call_ended", from: "running", to: "waiting_external", kind: "call_refund", send: { substep: "refund_pending" }, after: "refund_pending" },
  { event: "external_done", from: "waiting_external", to: "done" },
  { event: "market_opened", from: "awaiting_confirm", to: "waiting_external", kind: "sell", after: "listed" },
  { event: "market_opened", from: "awaiting_confirm", to: "waiting_external", kind: "buy", after: "wanting" },
  { event: "market_agreed", from: "awaiting_confirm", to: "waiting_external", kind: "sell", after: "deal_pending_pay" },
  { event: "market_reopened", from: "awaiting_confirm", to: "waiting_external", kind: "sell", after: "listed" },
  { event: "market_reopened", from: "waiting_external", to: "waiting_external", kind: "buy", after: "wanting" },
  { event: "market_closed", from: "awaiting_confirm", to: "cancelled", kind: "sell" },
  { event: "market_closed", from: "waiting_external", to: "cancelled", kind: "buy" },
  ...(["draft", "needs_info", "planning", "awaiting_confirm", "blocked", "failed"] as const).map((from): Row => ({ event: "declined", from, to: "cancelled" })),
  { event: "cancel_requested", from: "waiting_external", to: "waiting_external", after: "cancel_requested" },
  { event: "cancel_requested", from: "waiting_external", to: "cancelled", send: { payload: { refundable: false } } },
  { event: "refunded", from: "waiting_external", to: "cancelled" },
];

describe("ErrandsService 이동표 (실제 Postgres)", () => {
  let t: TestDb;
  let svc: ErrandsService;
  let userId: string;
  let logSeq = 0;
  const emitter = new EventEmitter2();
  const changed: ErrandChangedEvent[] = [];
  emitter.on("errand.changed", (e: ErrandChangedEvent) => changed.push(e));

  beforeAll(async () => {
    t = await createTestDb();
    svc = new ErrandsService(new ErrandsRepository(t.db), emitter);
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  const seed = (status: ErrandStatus, kind: ErrandKind = "order", substep: string | null = null) => insertErrand(t.db, userId, { status, kind, substep });
  const chainBits = (type: ErrandEventType): Partial<ErrandEvent> => (type === "paid" || type === "refunded" ? { source: "chain", txHash: hash(++logSeq), logIndex: 0 } : {});
  const evt = (type: ErrandEventType, extra: Partial<ErrandEvent> = {}): ErrandEvent => ({ type, source: "server", ...chainBits(type), ...extra }) as ErrandEvent;
  const stateOf = async (id: string) => (await svc.get(userId, id)).status;

  it("표는 사건 21개 중 created를 뺀 20개를 모두 쓴다 (빠진 사건이 없다)", () => {
    const used = new Set(TABLE.map((r) => r.event));
    expect(ALL_EVENTS.filter((e) => e !== "created" && !used.has(e))).toEqual([]);
  });

  it.each(TABLE.map((r, i) => ({ ...r, label: r.event + " : " + r.from + (r.kind ? " (" + r.kind + (r.substep ? "/" + r.substep : "") + ")" : "") + " -> " + r.to + (r.after ? " [" + r.after + "]" : ""), i })))(
    "허용 $label",
    async ({ event, from, to, kind, substep, send, after }) => {
      const id = await seed(from, kind ?? "order", substep ?? null);
      const result = await svc.applyEvent(id, evt(event, send));
      expect(result.applied).toBe(true);
      expect(result.errand.status).toBe(to);
      if (after !== undefined) expect(result.errand.substep).toBe(after);
      expect(await stateOf(id)).toBe(to);
    },
  );

  // 표에 없는 짝: 기본 조건(order, 세부 단계 없음)에서 허용되는 짝을 뺀 나머지 전부
  const allowedDefault = new Set(TABLE.filter((r) => (r.kind ?? "order") === "order" && (r.substep ?? null) === null).map((r) => r.event + "|" + r.from));
  const illegal: Array<{ event: ErrandEventType; from: ErrandStatus }> = [];
  for (const event of ALL_EVENTS) for (const from of ALL_STATES) if (!allowedDefault.has(event + "|" + from)) illegal.push({ event, from });

  it("표에 없는 짝이 있다 (시험 자체 점검)", () => {
    expect(illegal.length).toBeGreaterThan(100);
  });

  it("표에 없는 (사건, 상태) 짝은 모두 예외이고 상태와 사건 기록이 그대로다 (체인 사건 paid, refunded만 기록)", async () => {
    const logs = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const bad: string[] = [];
    for (const { event, from } of illegal) {
      const id = await seed(from);
      const before = await t.pool.query("select count(*)::int as n from errand_events where errand_id = $1", [id]);
      let threw = false;
      let applied = true;
      try {
        applied = (await svc.applyEvent(id, evt(event, event === "blocked" || event === "failed" ? CODE : {}))).applied;
      } catch (e) {
        threw = true;
        if ((e as { code?: string }).code !== "INTERNAL") bad.push(event + "|" + from + " 코드 " + String((e as { code?: string }).code));
      }
      const after = await t.pool.query("select count(*)::int as n from errand_events where errand_id = $1", [id]);
      const chain = event === "paid" || event === "refunded";
      if (chain) {
        if (threw || !applied) bad.push(event + "|" + from + " 체인 사건은 기록되어야 한다");
        if (after.rows[0].n !== before.rows[0].n + 1) bad.push(event + "|" + from + " 사건 기록이 없다");
      } else {
        if (!threw) bad.push(event + "|" + from + " 예외가 없다");
        if (after.rows[0].n !== before.rows[0].n) bad.push(event + "|" + from + " 사건이 기록되었다");
      }
      if ((await stateOf(id)) !== from) bad.push(event + "|" + from + " 상태가 바뀌었다");
    }
    expect(bad).toEqual([]);
    expect(logs).toHaveBeenCalled();
    logs.mockRestore();
    // 쌍마다 DB를 여러 번 오가서 부하가 있는 기계에서는 20초를 넘을 수 있다 (표가 커질수록 느려진다)
  }, 120_000);

  it("실패한 카드를 다시 누르는 길(failed -> running)은 결제만: 전화, 판매자(sell) 심부름은 예외", async () => {
    const logs = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    for (const kind of ["call_shop", "call_refund", "sell"] as const) {
      const id = await seed("failed", kind);
      await expect(svc.applyEvent(id, evt("consent_used")), kind).rejects.toMatchObject({ code: "INTERNAL" });
      expect(await stateOf(id)).toBe("failed");
    }
    logs.mockRestore();
  });

  it("waiting_external에서 카드를 새로 내는 것은 중고 성사 카드(세부 단계 matched)만", async () => {
    const logs = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    for (const [kind, substep] of [["sell", null], ["sell", "listed"], ["buy", "wanting"], ["order", "matched"], ["order", null]] as const) {
      const id = await seed("waiting_external", kind, substep);
      await expect(svc.applyEvent(id, evt("card_issued")), kind + "/" + String(substep)).rejects.toMatchObject({ code: "INTERNAL" });
    }
    logs.mockRestore();
  });

  it("created는 이미 있는 심부름에 올 수 없다 (create로만)", async () => {
    const id = await seed("draft");
    await expect(svc.applyEvent(id, evt("created"))).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("blocked, failed 사건은 code가 있어야 하고 errands.error_code에 적힌다, 벗어나면 지워진다", async () => {
    const id = await seed("running");
    await expect(svc.applyEvent(id, { type: "blocked", source: "server" } as ErrandEvent)).rejects.toThrow();
    const blocked = await svc.applyEvent(id, evt("blocked", { code: "CHAIN_INSUFFICIENT_FUNDS" }));
    expect(blocked.errand).toMatchObject({ status: "blocked", errorCode: "CHAIN_INSUFFICIENT_FUNDS" });
    const reissued = await svc.applyEvent(id, evt("card_issued"));
    expect(reissued.errand).toMatchObject({ status: "awaiting_confirm", errorCode: null });
  });

  it("create: draft 상태와 created 사건, errand.changed 사건", async () => {
    changed.length = 0;
    const rec = await svc.create({ userId, kind: "order", serviceId: "order-mock", amountAokrw: 9_500n * 10n ** 18n, quote: { title: "x" } });
    expect(rec).toMatchObject({ status: "draft", kind: "order", amountAokrw: 9_500n * 10n ** 18n, serviceId: "order-mock" });
    const events = await t.pool.query("select type, from_status, to_status, source from errand_events where errand_id = $1", [rec.id]);
    expect(events.rows).toEqual([{ type: "created", from_status: null, to_status: "draft", source: "server" }]);
    expect(changed).toEqual([{ errandId: rec.id, userId, from: null, to: "draft", eventType: "created", substep: null }]);
  });

  it("바뀔 때마다 errand.changed 사건 (세부 단계만 바뀌어도)", async () => {
    const id = await seed("running");
    changed.length = 0;
    await svc.applyEvent(id, evt("progressed", { substep: "submitted" }));
    await svc.applyEvent(id, evt("paid"));
    expect(changed.map((c) => [c.from, c.to, c.eventType, c.substep])).toEqual([
      ["running", "running", "progressed", "submitted"],
      ["running", "waiting_external", "paid", null],
    ]);
  });

  it("같은 체인 로그(txHash, logIndex)는 두 번 와도 한 번만 적용되고 사건도 하나, errand.changed도 한 번", async () => {
    const id = await seed("running");
    changed.length = 0;
    const same: ErrandEvent = { type: "paid", source: "chain", txHash: hash(9_999), logIndex: 4 };
    const first = await svc.applyEvent(id, same);
    const second = await svc.applyEvent(id, same);
    expect([first.applied, second.applied]).toEqual([true, false]);
    expect(second.errand.status).toBe("waiting_external");
    const rows = await t.pool.query("select 1 from errand_events where tx_hash = $1 and log_index = 4", [hash(9_999)]);
    expect(rows.rowCount).toBe(1);
    expect(changed).toHaveLength(1);
    expect((await svc.get(userId, id)).status).toBe("waiting_external");
  });

  it("paid가 표 밖 상태(awaiting_confirm)에 오면 상태는 두고 기록하고 운영 알림(로그)을 남긴다", async () => {
    const logs = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const id = await seed("awaiting_confirm");
    changed.length = 0;
    const r = await svc.applyEvent(id, { type: "paid", source: "chain", txHash: hash(7_777), logIndex: 1 });
    expect(r.errand.status).toBe("awaiting_confirm");
    expect(changed).toEqual([]);
    const rec = await t.pool.query("select type, from_status, to_status from errand_events where errand_id = $1", [id]);
    expect(rec.rows).toEqual([{ type: "paid", from_status: "awaiting_confirm", to_status: "awaiting_confirm" }]);
    expect(String(logs.mock.calls[0]?.[0])).toContain("운영 알림");
    logs.mockRestore();
  });

  it("동시에 같은 사건을 두 번 넣으면 한 번만 이동하고 나머지는 예외 (행을 잠근다)", async () => {
    const id = await seed("awaiting_confirm");
    const results = await Promise.allSettled([svc.applyEvent(id, evt("consent_used")), svc.applyEvent(id, evt("consent_used")), svc.applyEvent(id, evt("consent_used"))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stateOf(id)).toBe("running");
  });

  it("없는 심부름에 사건을 넣으면 NOT_FOUND", async () => {
    await expect(svc.applyEvent(uuidv7(), evt("planning_started"))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("ErrandsService 읽기 (실제 Postgres)", () => {
  let t: TestDb;
  let svc: ErrandsService;
  let me: string;
  let other: string;
  beforeAll(async () => {
    t = await createTestDb();
    svc = new ErrandsService(new ErrandsRepository(t.db), new EventEmitter2());
    me = await insertUser(t.db);
    other = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  it("탭: running은 planning, awaiting_confirm, running, waiting_external, needs_info / done / failed는 failed, blocked / all은 cancelled와 draft까지", async () => {
    const ids: Record<string, string> = {};
    for (const status of ALL_STATES) ids[status] = await insertErrand(t.db, me, { status });
    await insertErrand(t.db, other, { status: "done" });
    const tab = async (name: "all" | "running" | "done" | "failed") => (await svc.list(me, { tab: name })).errands.map((e) => e.status).sort();
    expect(await tab("running")).toEqual(["awaiting_confirm", "needs_info", "planning", "running", "waiting_external"]);
    expect(await tab("done")).toEqual(["done"]);
    expect(await tab("failed")).toEqual(["blocked", "failed"]);
    expect(await tab("all")).toHaveLength(ALL_STATES.length);
    expect((await svc.list(me)).errands).toHaveLength(ALL_STATES.length);
  });

  it("최신부터 보여 주고 cursor로 다음 쪽 (중복, 빠짐 없이)", async () => {
    const u = await insertUser(t.db);
    const made: string[] = [];
    for (let i = 0; i < 5; i += 1) made.push(await insertErrand(t.db, u, { status: "done" }));
    const p1 = await svc.list(u, { limit: 2 });
    expect(p1.errands.map((e) => e.id)).toEqual([made[4], made[3]]);
    expect(p1.nextCursor).toBe(made[3]);
    const p2 = await svc.list(u, { limit: 2, ...(p1.nextCursor === undefined ? {} : { cursor: p1.nextCursor }) });
    expect(p2.errands.map((e) => e.id)).toEqual([made[2], made[1]]);
    const p3 = await svc.list(u, { limit: 2, ...(p2.nextCursor === undefined ? {} : { cursor: p2.nextCursor }) });
    expect(p3.errands.map((e) => e.id)).toEqual([made[0]]);
    expect(p3.nextCursor).toBeUndefined();
    await expect(svc.list(u, { cursor: "nope" })).rejects.toMatchObject({ code: "VALIDATION", field: "cursor" });
  });

  it("남의 심부름과 모르는 id는 NOT_FOUND", async () => {
    const theirs = await insertErrand(t.db, other, { status: "done" });
    await expect(svc.get(me, theirs)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.getDetail(me, theirs)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.get(me, "not-a-uuid")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.get(me, uuidv7())).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("stats는 다녀온(done) 수, hasRunning은 running 탭 상태, listRecent는 같은 종류로 다녀온 것, listBlocked는 그 코드로 막힌 것", async () => {
    const u = await insertUser(t.db);
    expect(await svc.hasRunning(u)).toBe(false);
    await insertErrand(t.db, u, { status: "done", kind: "order" });
    await insertErrand(t.db, u, { status: "done", kind: "order" });
    await insertErrand(t.db, u, { status: "done", kind: "reservation" });
    await insertErrand(t.db, u, { status: "failed" });
    expect(await svc.hasRunning(u)).toBe(false);
    expect(await svc.stats(u)).toEqual({ doneCount: 3 });
    expect((await svc.listRecent(u, "order")).map((e) => e.kind)).toEqual(["order", "order"]);
    const blocked = await insertErrand(t.db, u, { status: "blocked", errorCode: "CHAIN_INSUFFICIENT_FUNDS", amount: 5n });
    await insertErrand(t.db, u, { status: "blocked", errorCode: "CHAIN_PAUSED" });
    expect((await svc.listBlocked(u, "CHAIN_INSUFFICIENT_FUNDS")).map((e) => [e.id, e.amountAokrw])).toEqual([[blocked, 5n]]);
    await insertErrand(t.db, u, { status: "waiting_external" });
    expect(await svc.hasRunning(u)).toBe(true);
  });

  it("getDetail: 영수증과 취소 가능 여부 (결제된 waiting_external만)", async () => {
    const receipt = { kind: "pay", amount: "9,500원", title: "t", proofs: ["a"], fromText: "f", toText: "to", atText: "at", txHashShort: "0x12…ab", explorerUrl: "https://x/tx/0x1" };
    const refund = { ...receipt, kind: "refund", amount: "+9,500원" };
    // 결제 확인 직후(세부 단계가 비어 있음)는 접수를 기다리는 중이라 취소할 수 없다. 접수 결과(accepted)가 나온 뒤에만 취소한다
    const justPaid = await insertErrand(t.db, me, { status: "waiting_external", receiptJson: { pay: receipt } });
    expect((await svc.getDetail(me, justPaid)).cancellable).toBe(false);
    const placing = await insertErrand(t.db, me, { status: "waiting_external", substep: "placing", receiptJson: { pay: receipt } });
    expect((await svc.getDetail(me, placing)).cancellable).toBe(false);
    const paid = await insertErrand(t.db, me, { status: "waiting_external", substep: "accepted", receiptJson: { pay: receipt, refund } });
    const detail = await svc.getDetail(me, paid);
    expect(detail.receipt?.kind).toBe("pay");
    expect(detail.refundReceipt?.kind).toBe("refund");
    expect(detail.cancellable).toBe(true);
    const asking = await insertErrand(t.db, me, { status: "waiting_external", substep: "cancel_requested", receiptJson: { pay: receipt } });
    expect((await svc.getDetail(me, asking)).cancellable).toBe(false);
    const unpaid = await insertErrand(t.db, me, { status: "awaiting_confirm" });
    expect(await svc.getDetail(me, unpaid)).toMatchObject({ cancellable: false });
  });

  it("listMoneyEvents: 결제와 환불 사건을 최신부터", async () => {
    const u = await insertUser(t.db);
    const id = await insertErrand(t.db, u, { status: "running" });
    await svc.applyEvent(id, { type: "paid", source: "chain", txHash: hash(100), logIndex: 0 });
    await svc.applyEvent(id, { type: "refunded", source: "chain", txHash: hash(101), logIndex: 0 });
    const events = await svc.listMoneyEvents(u);
    expect(events.map((e) => [e.type, e.txHash, e.errand.id])).toEqual([["refunded", hash(101), id], ["paid", hash(100), id]]);
  });

  it("account.deleted: 그 사용자의 심부름, 사건, 확인 토큰(외래 키 CASCADE)만 지운다", async () => {
    const u = await insertUser(t.db);
    const mine = await insertErrand(t.db, u, { status: "awaiting_confirm" });
    await svc.applyEvent(mine, { type: "declined", source: "user" });
    await t.pool.query("insert into consents (id, user_id, errand_id, action, token_hash, payload_hash, expires_at) values ($1,$2,$3,'pay','h','p', now())", [uuidv7(), u, mine]);
    const keep = await insertErrand(t.db, other, { status: "done" });
    await svc.onAccountDeleted({ userId: u });
    expect((await t.pool.query("select 1 from errands where user_id = $1", [u])).rowCount).toBe(0);
    expect((await t.pool.query("select 1 from errand_events where errand_id = $1", [mine])).rowCount).toBe(0);
    expect((await t.pool.query("select 1 from consents where errand_id = $1", [mine])).rowCount).toBe(0);
    expect((await t.pool.query("select 1 from errands where id = $1", [keep])).rowCount).toBe(1);
  });
});

describe("errands 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let me: string;
  let other: string;
  const clock = { nowMs: () => Date.now() };
  beforeAll(async () => {
    t = await createTestDb();
    me = await insertUser(t.db);
    other = await insertUser(t.db);
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(me, WALLET), tok2: authUser(other, WALLET) }), ErrandsModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(CLOCK).useValue(clock),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const quote = { title: "점심, 김밥 외 1개", sub: "주문 서비스", serviceName: "주문 서비스", amountAokrw: (9_500n * 10n ** 18n).toString(), quoteHash: hash(1), lines: [{ label: "김밥", qty: 1, unitAokrw: (9_500n * 10n ** 18n).toString(), amountAokrw: (9_500n * 10n ** 18n).toString() }] };

  it("세션이 없으면 401", async () => {
    for (const path of ["/errands", "/errands/stats", "/errands/" + uuidv7()]) expect((await app.call("GET", path)).status, path).toBe(401);
  });

  it("GET /errands: 탭과 cursor (응답이 경로 스키마를 통과), 화면 글은 cards가 만든다", async () => {
    const done = await insertErrand(t.db, me, { status: "done", amount: 9_500n * 10n ** 18n, quoteJson: quote });
    await insertErrand(t.db, me, { status: "running", quoteJson: quote });
    await insertErrand(t.db, other, { status: "done", quoteJson: quote });
    const all = await callRoute(app, API_ROUTES.errandsList, { token: "tok" });
    expect(all.data.errands).toHaveLength(2);
    const doneTab = await callRoute(app, API_ROUTES.errandsList, { token: "tok", query: { tab: "done" } });
    expect(doneTab.data.errands).toHaveLength(1);
    expect(doneTab.data.errands[0]).toMatchObject({ id: done, title: "점심, 김밥 외 1개", amount: "9,500원", statusTag: { label: "다녀옴", tone: "muted" } });
    const running = await callRoute(app, API_ROUTES.errandsList, { token: "tok", query: { tab: "running" } });
    expect(running.data.errands[0]?.live).toBeDefined();
  });

  it("틀린 탭, cursor는 VALIDATION 400", async () => {
    const a = await app.call("GET", "/errands?tab=bogus", { token: "tok" });
    expect(a.status).toBe(400);
    expect(ErrorResponseSchema.parse(a.json).error.code).toBe("VALIDATION");
    expect((await app.call("GET", "/errands?cursor=nope", { token: "tok" })).status).toBe(400);
  });

  it("GET /errands/stats", async () => {
    const { data } = await callRoute(app, API_ROUTES.errandsStats, { token: "tok" });
    expect(data.doneCount).toBe(1);
  });

  it("GET /errands/:id: 상세(detail 줄)와 cancellable, 남의 심부름은 404 NOT_FOUND", async () => {
    const mine = await insertErrand(t.db, me, { status: "waiting_external", quoteJson: quote, amount: 9_500n * 10n ** 18n });
    const { data } = await callRoute(app, API_ROUTES.errandsGet, { token: "tok", params: { id: mine } });
    expect(data.errand.detail?.lines).toEqual([{ label: "김밥", value: "9,500원" }]);
    expect(data.cancellable).toBe(false);
    const theirs = await insertErrand(t.db, other, { status: "done" });
    const res = await app.call("GET", "/errands/" + theirs, { token: "tok" });
    expect(res.status).toBe(404);
    expect(ErrorResponseSchema.parse(res.json).error.code).toBe("NOT_FOUND");
    expect((await app.call("GET", "/errands/not-a-uuid", { token: "tok" })).status).toBe(404);
  });
});
