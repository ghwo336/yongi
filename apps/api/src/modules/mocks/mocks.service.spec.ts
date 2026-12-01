import { EventEmitter2 } from "@nestjs/event-emitter";
import type { MockServiceId } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import type { ChainReader } from "../chain/chain-reader";
import type { JobsService } from "../jobs/jobs.service";
import { testConfig } from "../../../test/config";
import { MocksRepository } from "./mocks.repository";
import type { MockRefundSender } from "./refund-sender";
import { DEFAULT_SWITCHES, MocksService } from "./mocks.service";

describe("MocksService (MockPort, Postgres)", () => {
  let t: TestDb;
  let mocks: MocksService;
  const ROUTER = "0x" + "11".repeat(20);
  const SHOP = "0x" + "22".repeat(20);
  const KEY = "0x" + "33".repeat(32);
  const events = new EventEmitter2();
  const sent: { key: string; router: string; ref: string; amount: bigint }[] = [];
  const sender: MockRefundSender = {
    addressOf: () => SHOP as never,
    refund: async (key, router, ref, amount) => { sent.push({ key, router, ref, amount }); return ("0x" + "44".repeat(32)) as never; },
  };
  let payment: { status: "none" | "paid" | "refunded"; payee: string; amount: bigint } = { status: "paid", payee: SHOP, amount: 7n };
  const chain = { router: { payment: async () => payment }, routerAddress: () => ROUTER } as unknown as ChainReader;
  const make = (config = testConfig(), c: ChainReader = {} as ChainReader): MocksService => new MocksService(c, {} as JobsService, new MocksRepository(t.db), config, sender, events);

  beforeAll(async () => {
    t = await createTestDb();
    mocks = make();
  });
  afterAll(async () => {
    await t.drop();
  });

  it("progressed: mock.progressed 사건에 심부름 id만 싣는다", async () => {
    const got: unknown[] = [];
    events.on("mock.progressed", (e: unknown) => got.push(e));
    await mocks.progressed("e-1");
    expect(got).toEqual([{ errandId: "e-1" }]);
  });

  it("스위치 행이 없으면 기본값 (켜짐, 거절과 매진 없음)", async () => {
    expect(await mocks.switches("order-mock")).toEqual(DEFAULT_SWITCHES);
    expect(DEFAULT_SWITCHES.enabled).toBe(true);
  });

  it("스위치를 일부만 바꾸면 나머지는 그대로고, 다른 서비스에는 닿지 않는다. 다른 인스턴스(다른 프로세스)도 같은 값을 읽는다", async () => {
    await mocks.setSwitches("reservation-mock", { soldOutRate: 0.5 });
    await mocks.setSwitches("reservation-mock", { priceChanged: true });
    expect(await make().switches("reservation-mock")).toEqual({ ...DEFAULT_SWITCHES, soldOutRate: 0.5, priceChanged: true });
    expect(await mocks.switches("order-mock")).toEqual(DEFAULT_SWITCHES);
  });

  it("범위를 벗어난 스위치 값은 저장하지 않는다", async () => {
    await expect(mocks.setSwitches("order-mock", { rejectRate: 2 })).rejects.toBeDefined();
    expect(await mocks.switches("order-mock")).toEqual(DEFAULT_SWITCHES);
  });

  it("모양이 깨진 저장소 값은 기본값으로 읽는다", async () => {
    await t.pool.query("INSERT INTO mock_switches (service_id, switches_json) VALUES ('transport-mock', '{\"enabled\":\"yes\"}')");
    expect(await mocks.switches("transport-mock")).toEqual(DEFAULT_SWITCHES);
  });

  it("진행 상태는 (서비스, 심부름)마다 따로, JSON 그대로 저장되고 덮어쓸 수 있다", async () => {
    const id: MockServiceId = "order-mock";
    expect(await mocks.state.get(id, "e1")).toBeNull();
    await mocks.state.put(id, "e1", { placedAtMs: 1, tag: "a" });
    await mocks.state.put(id, "e2", { placedAtMs: 2 });
    await mocks.state.put("reservation-mock", "e1", { other: true });
    expect(await make().state.get(id, "e1")).toEqual({ placedAtMs: 1, tag: "a" });
    await mocks.state.put(id, "e1", { placedAtMs: 1, tag: "b" });
    expect(await mocks.state.get(id, "e1")).toEqual({ placedAtMs: 1, tag: "b" });
    expect(await mocks.state.get(id, "e2")).toEqual({ placedAtMs: 2 });
    expect(await mocks.state.get("reservation-mock", "e1")).toEqual({ other: true });
  });

  describe("환불 (목 가게 키, 설정 뒤에서)", () => {
    const REF = "0190c0de-0000-7000-8000-000000000009";
    const withKey = (): MocksService => make(testConfig({ mockShopKeys: { "order-mock": KEY } }), chain);

    it("키가 비어 있으면 설정 없음 오류로 거절하고 아무것도 보내지 않는다", async () => {
      sent.length = 0;
      await expect(make(testConfig(), chain).refund("order-mock", REF)).rejects.toThrow(/MOCK_SHOP_KEYS/);
      expect(sent).toHaveLength(0);
    });

    it("결제된 건은 그 결제의 금액으로 ErrandRouter 환불을 보낸다 (받는 곳은 코드가 정하지 않는다)", async () => {
      sent.length = 0;
      payment = { status: "paid", payee: SHOP, amount: 7n };
      await withKey().refund("order-mock", REF);
      expect(sent).toEqual([{ key: KEY, router: ROUTER, ref: "0x" + "0".repeat(32) + REF.replace(/-/g, ""), amount: 7n }]);
    });

    it("이미 환불됨(두 번째 환불)이면 NotPaid처럼 거절하고 다시 보내지 않으며, 결제가 없거나 다른 가게의 결제도 거절한다", async () => {
      sent.length = 0;
      payment = { status: "refunded", payee: SHOP, amount: 7n };
      await expect(withKey().refund("order-mock", REF)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("이미 환불") });
      payment = { status: "none", payee: SHOP, amount: 0n };
      await expect(withKey().refund("order-mock", REF)).rejects.toMatchObject({ code: "INTERNAL" });
      payment = { status: "paid", payee: "0x" + "99".repeat(20), amount: 7n };
      await expect(withKey().refund("order-mock", REF)).rejects.toMatchObject({ code: "INTERNAL" });
      expect(sent).toHaveLength(0);
    });
  });
});
