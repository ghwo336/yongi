import { EventEmitter2 } from "@nestjs/event-emitter";
import { makePaid } from "@yongi/connectors/testing";
import type { Candidate, Quote } from "@yongi/connectors";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import type { Clock } from "../../common/clock";
import type { ChainReader } from "../chain/chain-reader";
import type { JobsService } from "../jobs/jobs.service";
import type { NotificationsService } from "../notifications/notifications.service";
import { MocksRepository } from "../mocks/mocks.repository";
import { MocksService } from "../mocks/mocks.service";
import { CONNECTOR_TIMEOUT_MS, ConnectorsService } from "./connectors.service";

const noRefund = { addressOf: () => "0x" + "00".repeat(20), refund: () => Promise.reject(new Error("보내면 안 된다")) } as never;
// 2026-12-05 12:00 KST (토요일). 연결 패키지 시험의 기준 시각과 같다
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);

describe("ConnectorsService (실제 Postgres에 목 상태를 둔다)", () => {
  let t: TestDb;
  const clock = { ms: NOW, nowMs(): number { return this.ms; } } as Clock & { ms: number };
  const mocksOf = (): MocksService => new MocksService({} as ChainReader, {} as JobsService, new MocksRepository(t.db), testConfig(), noRefund, new EventEmitter2());
  const serviceOf = (mocks: MocksService = mocksOf()): ConnectorsService => new ConnectorsService(mocks, {} as NotificationsService, {} as JobsService, clock);
  let svc: ConnectorsService;
  const USER = "u1";

  beforeAll(async () => {
    t = await createTestDb();
    svc = serviceOf();
  });
  afterAll(async () => {
    await t.drop();
  });
  afterEach(() => {
    clock.ms = NOW;
    vi.useRealTimers();
  });

  async function firstOrderQuote(): Promise<{ candidate: Candidate; quote: Quote }> {
    const [candidate] = await svc.search(USER, { kind: "order", query: "김밥", constraints: {} });
    if (candidate === undefined) throw new Error("김밥 후보가 없다");
    const quote = await svc.quote(USER, "order-mock", candidate.offerRef, { kind: "order", qty: 2, optionIds: [] });
    return { candidate, quote };
  }

  it("레지스트리: 기능으로 찾고, 없는 서비스와 기능이 다른 서비스는 OFFER_NOT_FOUND", () => {
    expect(svc.byCapability("payable").map((c) => c.id).sort()).toEqual(["order-mock", "reservation-mock", "subscription-mock", "transport-mock"]);
    expect(svc.get("order-mock").id).toBe("order-mock");
    expect(() => svc.get("nope")).toThrowError(expect.objectContaining({ code: "OFFER_NOT_FOUND" }));
    expect(svc.payableFor("train", "transport-timetable").id).toBe("transport-mock");
    expect(svc.payableFor("order", "order-mock").id).toBe("order-mock");
    expect(() => svc.payableFor("sell")).toThrowError(expect.objectContaining({ code: "OFFER_NOT_FOUND" }));
  });

  it("찾기와 견적: 종류를 맡은 연결에 묻고, 금액은 연결의 견적이 정한다 (줄 합 = 합계, bigint)", async () => {
    const { candidate, quote } = await firstOrderQuote();
    expect(candidate.serviceId).toBe("order-mock");
    expect(typeof quote.amountAokrw).toBe("bigint");
    expect(quote.lines.reduce((s, l) => s + l.amountAokrw, 0n)).toBe(quote.amountAokrw);
    expect(quote.expiresAtMs).toBe(NOW + 10 * 60 * 1000);
    const offer = await svc.getOffer(USER, "order-mock", candidate.offerRef);
    expect(offer.offerRef).toBe(candidate.offerRef);
    // 찾기 서비스가 아닌 것에는 getOffer를 부를 수 없다
    await expect(svc.getOffer(USER, "transport-mock", "x")).rejects.toMatchObject({ code: "OFFER_NOT_FOUND" });
  });

  it("없는 메뉴는 연결 오류가 AppError(OFFER_NOT_FOUND)로 바뀐다", async () => {
    await expect(svc.getOffer(USER, "order-mock", "no-such-menu")).rejects.toMatchObject({ code: "OFFER_NOT_FOUND" });
  });

  it("목 상태는 Postgres에 남는다: 접수 뒤 다른 서비스 인스턴스(다른 프로세스)가 같은 진행을 읽고, 같은 errandRef로 다시 접수해도 첫 결과다", async () => {
    const { quote } = await firstOrderQuote();
    const errandRef = "0190c0de-0000-7000-8000-000000000001";
    const placed = await svc.place(USER, "order-mock", errandRef, quote, makePaid(errandRef, quote, NOW));
    expect(placed.externalRef).toMatch(/^OM-/);
    expect(placed.substep).toBe("accepted");
    const { rows } = await t.pool.query("SELECT service_id, errand_ref FROM mock_orders WHERE errand_ref = $1", [errandRef]);
    expect(rows).toEqual([{ service_id: "order-mock", errand_ref: errandRef }]);

    const other = serviceOf();
    clock.ms = NOW + 10 * 60 * 1000;
    expect(await other.status(USER, "order-mock", errandRef)).toMatchObject({ outcome: "done" });
    clock.ms = NOW;
    const again = await other.place(USER, "order-mock", errandRef, quote, makePaid(errandRef, quote, NOW));
    expect(again.externalRef).toBe(placed.externalRef);
    expect((await t.pool.query("SELECT 1 FROM mock_orders WHERE errand_ref = $1", [errandRef])).rowCount).toBe(1);
  });

  it("스위치는 다음 호출부터 적용된다 (서비스 꺼짐 -> SERVICE_UNAVAILABLE, 가격 바뀜 -> 견적 금액이 달라진다)", async () => {
    const mocks = mocksOf();
    const s = serviceOf(mocks);
    const before = await firstOrderQuote();
    await mocks.setSwitches("order-mock", { priceChanged: true });
    const bumped = await s.quote(USER, "order-mock", before.candidate.offerRef, { kind: "order", qty: 2, optionIds: [] });
    expect(bumped.amountAokrw).toBeGreaterThan(before.quote.amountAokrw);
    await mocks.setSwitches("order-mock", { priceChanged: false, enabled: false });
    await expect(s.search(USER, { kind: "order", query: "김밥", constraints: {} })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await mocks.setSwitches("order-mock", { enabled: true });
  });

  it("취소: 환불이 안 가면(목 환불은 아직 없다) 취소했다고 하지 않고 오류를 그대로 준다", async () => {
    const { quote } = await firstOrderQuote();
    const errandRef = "0190c0de-0000-7000-8000-000000000002";
    await svc.place(USER, "order-mock", errandRef, quote, makePaid(errandRef, quote, NOW));
    clock.ms = NOW + 10 * 1000;
    await expect(svc.cancel(USER, "order-mock", errandRef)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await svc.status(USER, "order-mock", errandRef)).not.toMatchObject({ outcome: "done" });
  });

  it("열차: 찾기는 transport-timetable, 견적은 transport-mock이 ctx.lookup으로 그 열차를 받는다", async () => {
    const [train] = await svc.search(USER, { kind: "train", constraints: { depStation: "서울", arrStation: "부산", date: "2026-12-06", time: "08:00" } });
    if (train === undefined) throw new Error("열차 후보가 없다");
    expect(train.serviceId).toBe("transport-timetable");
    const quote = await svc.quote(USER, "transport-mock", train.offerRef, { kind: "train", seatClass: "일반실", seatCount: 1, together: false });
    expect(quote.amountAokrw).toBeGreaterThan(0n);
  });

  it("연결이 8초 안에 답하지 않으면 SERVICE_UNAVAILABLE (중단 신호도 보낸다)", async () => {
    vi.useFakeTimers();
    const hanging = { switches: () => new Promise<never>(() => undefined), state: mocksOf().state, refund: () => Promise.resolve() } as unknown as MocksService;
    const s = serviceOf(hanging);
    const pending = s.search(USER, { kind: "order", query: "김밥", constraints: {} });
    const assertion = expect(pending).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await vi.advanceTimersByTimeAsync(CONNECTOR_TIMEOUT_MS + 1);
    await assertion;
  });
});
