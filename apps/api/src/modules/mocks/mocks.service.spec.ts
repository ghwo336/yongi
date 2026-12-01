import type { MockServiceId } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import type { ChainReader } from "../chain/chain-reader";
import type { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "./mocks.repository";
import { DEFAULT_SWITCHES, MocksService } from "./mocks.service";

describe("MocksService (MockPort, Postgres)", () => {
  let t: TestDb;
  let mocks: MocksService;
  const make = (): MocksService => new MocksService({} as ChainReader, {} as JobsService, new MocksRepository(t.db));

  beforeAll(async () => {
    t = await createTestDb();
    mocks = make();
  });
  afterAll(async () => {
    await t.drop();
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

  it("환불은 아직 연결되지 않아 돈이 간 척하지 않고 던진다", async () => {
    await expect(mocks.refund("order-mock", "e1")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
