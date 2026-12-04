import { API_ROUTES, DEFAULT_PER_TX_LIMIT_AOKRW, TESTNET } from "@yongi/shared";
import { mockRpc } from "../../../test/mock-rpc";
import type { Address } from "@yongi/shared";
import { decodeAbiParameters, decodeFunctionData } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { ERRAND_ROUTER_ABI, IDENTITY_REGISTRY_ABI } from "../chain/abi";
import { ChainReader } from "../chain/chain-reader";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { PaymentService } from "../payment/payment.service";
import { AgentsModule } from "./agents.module";
import { AgentsRepository } from "./agents.repository";
import { AgentsService } from "./agents.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const REGISTRY = "0x00000000000000000000000000000000000000e5" as Address;

/** 체인 상태를 시험이 바꿀 수 있는 가짜 읽기. 서명 요청이 승인되면 이 상태를 바꿔 주는 것은 시험이다. */
function fakeChain() {
  const hints: bigint[][] = [];
  const state = { ids: [] as bigint[], limits: new Map<bigint, bigint>(), enrolled: false };
  const chain = {
    routerAddress: () => ROUTER,
    identityRegistryAddress: () => REGISTRY,
    identity: {
      agentIds: async (_w: Address, hint?: readonly bigint[]) => (hints.push([...(hint ?? [])]), [...state.ids]),
      transferLimit: async (id: bigint) => state.limits.get(id) ?? null,
    },
    router: { enrolled: async () => state.enrolled },
  };
  return { state, hints, chain: chain as unknown as ChainReader };
}

function decodeRequest(pouchi: MockPouchiAdapter, index = -1): { to: Address; data: Hex; value: bigint } {
  const reqs = pouchi.list();
  const r = reqs.at(index);
  if (r === undefined) throw new Error("요청 없음");
  return { to: r.to, data: r.data, value: r.value };
}

describe("AgentsService (깨우기)", () => {
  let t: TestDb;
  let userId: string;
  let svc: AgentsService;
  let pouchi: MockPouchiAdapter;
  let fake: ReturnType<typeof fakeChain>;

  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(async () => {
    fake = fakeChain();
    pouchi = new MockPouchiAdapter({ nowMs: () => 1_800_000_000_000 });
    svc = new AgentsService(new AgentsRepository(t.db), new PaymentService(fake.chain, pouchi), fake.chain);
    userId = await insertUser(t.db);
    await svc.init(userId, WALLET);
  });
  afterAll(async () => {
    await t.drop();
  });

  const stateOf = async (): Promise<string[]> => (await svc.status(userId)).wakeSteps.map((s) => s.id + ":" + s.state);

  it("init은 두 번 불러도 행 하나, 처음 상태는 첫 단계가 now이고 아직 안 깨어남", async () => {
    await svc.init(userId, WALLET);
    expect((await t.pool.query("select 1 from agents where user_id = $1", [userId])).rowCount).toBe(1);
    const view = await svc.status(userId);
    expect(view.awake).toBe(false);
    expect(await stateOf()).toEqual(["register:now", "transferLimit:todo", "enroll:todo"]);
    expect(view.wakeSteps.map((s) => s.label)).toEqual(["신분증 만들기", "한 번에 쓸 돈 정하기 (50,000원)", "심부름 길 열기"]);
  });

  it("1단계 prepare: 8004 register() 호출 서명 요청 하나 (같은 단계를 다시 불러도 같은 요청)", async () => {
    const step = await svc.prepareWake(userId);
    expect(step.sign.mode).toBe("request");
    const call = decodeRequest(pouchi);
    expect(call).toMatchObject({ to: REGISTRY, value: 0n });
    expect(decodeFunctionData({ abi: IDENTITY_REGISTRY_ABI, data: call.data }).functionName).toBe("register");
    const again = await svc.prepareWake(userId);
    expect(again.sign).toEqual(step.sign);
    expect(pouchi.list()).toHaveLength(1);
  });

  it("단계마다 이어서: 등록 -> 한도 -> 라우터 묶기, complete는 체인 값을 읽어 행을 맞춘다", async () => {
    await svc.prepareWake(userId);
    fake.state.ids = [7n];
    expect((await svc.completeWake(userId)).wakeSteps.map((s) => s.state)).toEqual(["done", "now", "todo"]);

    await svc.prepareWake(userId);
    const limitCall = decodeRequest(pouchi);
    expect(limitCall.to).toBe(REGISTRY);
    const decoded = decodeFunctionData({ abi: IDENTITY_REGISTRY_ABI, data: limitCall.data });
    expect(decoded.functionName).toBe("setMetadata");
    const [id, key, value] = decoded.args as [bigint, string, Hex];
    expect([id, key]).toEqual([7n, "TransferLimit"]);
    expect(decodeAbiParameters([{ type: "uint256" }], value)[0]).toBe(DEFAULT_PER_TX_LIMIT_AOKRW);

    fake.state.limits.set(7n, DEFAULT_PER_TX_LIMIT_AOKRW);
    expect((await svc.completeWake(userId)).wakeSteps.map((s) => s.state)).toEqual(["done", "done", "now"]);
    await svc.prepareWake(userId);
    const enroll = decodeRequest(pouchi);
    expect(enroll.to).toBe(ROUTER);
    expect(decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: enroll.data }).functionName).toBe("enroll");

    fake.state.enrolled = true;
    const done = await svc.completeWake(userId);
    expect(done.awake).toBe(true);
    expect(done.wakeSteps.every((s) => s.state === "done")).toBe(true);
    expect((await svc.status(userId)).awake).toBe(true);
    await expect(svc.prepareWake(userId)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("agentIdsOf: agents 행의 agentIds를 힌트로 넘기고, 체인에서 찾은 값이 다르면 행의 agentIds만 맞춘다", async () => {
    await t.pool.query("update agents set agent_ids = $2 where user_id = $1", [userId, ["3"]]);
    fake.state.ids = [3n, 8n];
    expect(await svc.agentIdsOf(userId)).toEqual([3n, 8n]);
    expect(fake.hints.at(-1)).toEqual([3n]);
    expect((await t.pool.query("select agent_ids, limit_set from agents where user_id = $1", [userId])).rows[0]).toEqual({ agent_ids: ["3", "8"], limit_set: false });
    fake.state.ids = [3n, 8n];
    expect(await svc.agentIdsOf(userId)).toEqual([3n, 8n]);
    expect(fake.hints.at(-1)).toEqual([3n, 8n]);
  });

  it("id가 둘이면 한도가 없는 id마다 서명한다 (모든 id에 있어야 단계가 끝난다, CHAIN_LIMIT_UNSET 방지)", async () => {
    fake.state.ids = [1n, 2n];
    fake.state.limits.set(1n, DEFAULT_PER_TX_LIMIT_AOKRW);
    expect((await svc.completeWake(userId)).wakeSteps.map((s) => s.state)).toEqual(["done", "now", "todo"]);
    await svc.prepareWake(userId);
    const decoded = decodeFunctionData({ abi: IDENTITY_REGISTRY_ABI, data: decodeRequest(pouchi).data });
    expect((decoded.args as unknown as [bigint])[0]).toBe(2n);
    fake.state.limits.set(2n, DEFAULT_PER_TX_LIMIT_AOKRW);
    expect((await svc.completeWake(userId)).wakeSteps.map((s) => s.state)).toEqual(["done", "done", "now"]);
  });

  it("중간에 끊긴 뒤 이어하기: 등록과 한도가 끝난 상태에서 다시 열면 남은 단계(라우터 묶기)만 준다", async () => {
    fake.state.ids = [3n];
    fake.state.limits.set(3n, 1n);
    await svc.completeWake(userId);
    await svc.prepareWake(userId);
    expect(decodeRequest(pouchi).to).toBe(ROUTER);
    expect(pouchi.list()).toHaveLength(1);
  });

  it("step을 정하면 그 단계만. 끝난 단계나 앞 단계가 남은 단계는 VALIDATION", async () => {
    await expect(svc.prepareWake(userId, "enroll")).rejects.toMatchObject({ code: "VALIDATION", field: "step" });
    await expect(svc.prepareWake(userId, "transferLimit")).rejects.toMatchObject({ code: "VALIDATION" });
    const ok = await svc.prepareWake(userId, "register");
    expect(ok.sign.mode).toBe("request");
    fake.state.ids = [1n];
    await expect(svc.prepareWake(userId, "register")).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("서명을 거절하고 다시 누르면 새 서명 요청이 나간다 (앞 요청은 그대로)", async () => {
    const first = await svc.prepareWake(userId);
    if (first.sign.mode !== "request") throw new Error("request여야 한다");
    pouchi.reject(first.sign.requestId);
    const second = await svc.prepareWake(userId);
    if (second.sign.mode !== "request") throw new Error("request여야 한다");
    expect(second.sign.requestId).not.toBe(first.sign.requestId);
    expect(pouchi.list()).toHaveLength(2);
    // 거절되지 않은 요청은 다시 눌러도 같은 요청
    expect((await svc.prepareWake(userId)).sign).toEqual(second.sign);
  });

  it("buildGlobalLimitCalls: 모든 agent id에 TransferLimit을 쓰는 호출 (id가 없으면 거절)", async () => {
    await expect(svc.buildGlobalLimitCalls(userId, 10n)).rejects.toMatchObject({ code: "CHAIN_NOT_ENROLLED" });
    fake.state.ids = [4n, 5n];
    const calls = await svc.buildGlobalLimitCalls(userId, 123n);
    expect(calls).toHaveLength(2);
    calls.forEach((c, i) => {
      expect(c).toMatchObject({ to: REGISTRY, value: 0n });
      const [id, key, value] = decodeFunctionData({ abi: IDENTITY_REGISTRY_ABI, data: c.data }).args as [bigint, string, Hex];
      expect([id, key]).toEqual([i === 0 ? 4n : 5n, "TransferLimit"]);
      expect(decodeAbiParameters([{ type: "uint256" }], value)[0]).toBe(123n);
    });
  });

  it("8004 시작 블록이 shared 설정에 없으면 깨우기 상태를 읽지 못하고 설정 없음 오류로 실패한다 (0블록부터 훑지 않는다)", async () => {
    const real = new ChainReader({ config: { ...TESTNET, identityRegistryFromBlock: null }, errandRouter: ROUTER }, mockRpc({}));
    const s = new AgentsService(new AgentsRepository(t.db), new PaymentService(real, pouchi), real);
    await expect(s.prepareWake(userId)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("설정 없음") });
    await expect(s.completeWake(userId)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("시작 블록") });
  });

  it("행이 없는 사용자는 NOT_FOUND, account.deleted는 그 사용자의 행만 지운다", async () => {
    const stranger = await insertUser(t.db);
    await expect(svc.status(stranger)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await svc.init(stranger, WALLET);
    await svc.onAccountDeleted({ userId });
    await expect(svc.status(userId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await svc.status(stranger)).awake).toBe(false);
  });
});

describe("agents 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let userId: string;
  let fake: ReturnType<typeof fakeChain>;
  beforeAll(async () => {
    t = await createTestDb();
    userId = await insertUser(t.db);
    fake = fakeChain();
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(userId, WALLET) }), AgentsModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(ChainReader).useValue(fake.chain),
    );
    await app.app.get(AgentsService).init(userId, WALLET);
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    expect((await app.call("POST", "/agent/wake/prepare", { body: {} })).status).toBe(401);
    expect((await app.call("POST", "/agent/wake/complete", { body: { result: {} } })).status).toBe(401);
  });

  it("prepare는 SignStep(스키마 통과), complete는 AgentView", async () => {
    const prepared = await callRoute(app, API_ROUTES.agentWakePrepare, { token: "tok", body: {} });
    expect(prepared.data.sign.mode).toBe("request");
    expect(prepared.data.summary.length).toBeGreaterThan(0);
    fake.state.ids = [9n];
    const completed = await callRoute(app, API_ROUTES.agentWakeComplete, { token: "tok", body: { result: {} } });
    expect(completed.data.agent.wakeSteps.map((s) => s.state)).toEqual(["done", "now", "todo"]);
  });

  it("모르는 단계 이름은 VALIDATION 400, 순서가 어긋난 단계도 400", async () => {
    expect((await app.call("POST", "/agent/wake/prepare", { token: "tok", body: { step: "bogus" } })).status).toBe(400);
    expect((await app.call("POST", "/agent/wake/prepare", { token: "tok", body: { step: "enroll" } })).status).toBe(400);
  });
});
