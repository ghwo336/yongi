import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES, onchainServiceId } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { decodeFunctionData } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import type { ChainReader, RouterServiceStatus } from "../chain/chain-reader";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { PaymentService } from "../payment/payment.service";
import type { AgentsService } from "../agents/agents.service";
import type { CallsService } from "../calls/calls.service";
import type { SubscriptionsService } from "../subscriptions/subscriptions.service";
import type { UsersService } from "../users/users.service";
import { PermsController } from "./perms.controller";
import { PermsService } from "./perms.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const WON = 10n ** 18n;
const NOW = Date.UTC(2026, 11, 1, 3, 0, 0); // KST 12월 1일 정오
const DAY = 86_400_000;

const unset: RouterServiceStatus = { active: true, enabled: false, perTxCap: 0n, periodLimit: 0n, windowSec: 0, expiresAtMs: 0, used: 0n, resetAtMs: 0 };

/** 멈출 때 진행 중 통화를 끊는지 본다 (calls.hangupAll). */
const callsStub = { hangupAll: vi.fn(async () => undefined) };

describe("PermsService (체인 읽기는 가짜, 서명 지시는 목 파우치)", () => {
  let status: Record<string, RouterServiceStatus>;
  let paused: boolean;
  let serverPaused: boolean;
  let limits: Array<bigint | null>;
  let pouchi: MockPouchiAdapter;
  let events: EventEmitter2;
  let changed: unknown[];
  let svc: PermsService;
  const clock = { nowMs: () => NOW };
  const setServerPaused = vi.fn(async (_u: string, v: boolean) => void (serverPaused = v));
  const agents = { buildGlobalLimitCalls: vi.fn() };
  const usersStub = {
    walletOf: async () => WALLET,
    pouchiWalletIdOf: async () => "wallet-1",
    pouchiAppIdOf: async (): Promise<string | undefined> => "app-1",
    isServerPaused: async () => serverPaused,
    setServerPaused,
    userIdOfWallet: async (): Promise<string | null> => "u",
  };

  beforeEach(() => {
    status = {};
    paused = false;
    serverPaused = false;
    limits = [50_000n * WON];
    setServerPaused.mockClear();
    agents.buildGlobalLimitCalls.mockReset();
    pouchi = new MockPouchiAdapter(clock);
    events = new EventEmitter2();
    changed = [];
    events.on(EVENTS.permsChanged, (e) => changed.push(e));
    const chain = {
      routerAddress: () => ROUTER,
      router: { serviceStatus: async (_w: Address, id: string) => status[id] ?? unset, paused: async () => paused },
      identity: { agentIds: async () => limits.map((_, i) => BigInt(i + 1)), transferLimit: async (id: bigint) => limits[Number(id) - 1] ?? null },
    } as unknown as ChainReader;
    const users = usersStub as unknown as UsersService;
    svc = new PermsService(new PaymentService(chain, pouchi), chain, users, callsStub as unknown as CallsService, agents as unknown as AgentsService, {} as SubscriptionsService, events, clock);
  });

  it("GET /perms: 체인 값 그대로. 켜진 서비스, 끝난 서비스, 안 켠 서비스는 빠진다. 글은 보드 모양", async () => {
    status["reservation-mock"] = { ...unset, enabled: true, perTxCap: 50_000n * WON, periodLimit: 150_000n * WON, windowSec: 604_800, expiresAtMs: Date.UTC(2026, 11, 7), used: 20_000n * WON, resetAtMs: NOW + DAY };
    status["order-mock"] = { ...unset, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604_800, expiresAtMs: NOW - 3 * DAY, used: 9_500n * WON };
    const view = await svc.read("u");
    expect(view.global).toEqual({ perTxLimit: (50_000n * WON).toString() });
    expect(view.paused).toEqual({ chain: false, server: false });
    expect(view.services.map((s) => s.serviceId)).toEqual(["reservation-mock"]);
    expect(view.services[0]).toMatchObject({
      name: "예약 서비스",
      enabled: true,
      used: (20_000n * WON).toString(),
      ratio: 0.133,
      text: { until: "12월 7일까지", used: "20,000원 씀", limit: "150,000원까지", memo: "한 번에 5만 원까지", usedHelp: "지금까지 20,000원 씀" },
    });
    expect(view.ended).toHaveLength(1);
    expect(view.ended[0]).toMatchObject({ serviceId: "order-mock", enabled: false, text: { ended: "주문 서비스, 11월 28일에 끝남" } });
  });

  it("전역 한도는 id마다 다르면 가장 낮은 값, 없으면 0. 멈춤이면 until에 ', 멈춤'", async () => {
    limits = [50_000n * WON, 30_000n * WON, null];
    status["reservation-mock"] = { ...unset, enabled: true, periodLimit: 1n * WON, windowSec: 60, expiresAtMs: Date.UTC(2026, 11, 7) };
    paused = true;
    const view = await svc.read("u");
    expect(view.global.perTxLimit).toBe((30_000n * WON).toString());
    expect(view.paused.chain).toBe(true);
    expect(view.services[0]?.text.until).toBe("12월 7일까지, 멈춤");
    limits = [];
    expect((await svc.read("u")).global.perTxLimit).toBe("0");
  });

  it("GET /perms/:serviceId: 안 켠 서비스는 서버 기본 한도로 채운다", async () => {
    const perm = await svc.get("u", "reservation-mock");
    expect(perm).toMatchObject({ enabled: false, perTxCap: (50_000n * WON).toString(), periodLimit: (150_000n * WON).toString(), windowSec: 604_800, expiresAtMs: NOW + 7 * DAY });
  });

  it("prepare: 안 켠 서비스를 값 없이 켜면 grant, 서명 지시를 만들지 않는다", async () => {
    expect(await svc.prepare("u", "reservation-mock", { enabled: true })).toEqual({ next: "grant" });
    expect(pouchi.list()).toHaveLength(0);
  });

  it("prepare: 값을 주면 setServiceLimit 전체 인자를 채운 서명 지시 (호출 데이터를 풀면 그 값), 서버는 아무것도 쓰지 않는다", async () => {
    const res = await svc.prepare("u", "reservation-mock", { enabled: true, perTxCap: (40_000n * WON).toString(), periodLimit: (150_000n * WON).toString(), windowSec: 604_800, expiresAtMs: Date.UTC(2026, 11, 7) });
    if (res.next !== "sign") throw new Error("서명이 아니다");
    expect(res.step.sign.mode).toBe("request");
    // 서명 창 제목은 서비스 이름, 줄 이름은 PermEdit 보드의 칸 이름 (시안 없는 글을 지어 쓰지 않는다)
    expect(res.step.sign).toMatchObject({ title: "예약 서비스" });
    expect(res.step.summary).toEqual([
      { label: "한 번에 쓸 돈", value: "40,000원까지" },
      { label: "합쳐서 쓸 돈", value: "150,000원까지" },
      { label: "끝나는 날", value: "12월 7일까지" },
    ]);
    const [sent] = pouchi.list();
    expect(sent?.to).toBe(ROUTER);
    expect(sent?.value).toBe(0n);
    const decoded = decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: sent?.data ?? "0x" });
    expect(decoded.functionName).toBe("setServiceLimit");
    expect(decoded.args).toEqual([onchainServiceId("reservation-mock"), true, 40_000n * WON, 150_000n * WON, 604_800n, BigInt(Math.floor(Date.UTC(2026, 11, 7) / 1000))]);
    expect(setServerPaused).not.toHaveBeenCalled();
  });

  it("prepare: 끄기는 체인 현재 값으로 나머지를 채운다", async () => {
    status["order-mock"] = { ...unset, enabled: true, perTxCap: 30_000n * WON, periodLimit: 100_000n * WON, windowSec: 604_800, expiresAtMs: NOW + 5 * DAY };
    await svc.prepare("u", "order-mock", { enabled: false });
    const decoded = decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: pouchi.list()[0]?.data ?? "0x" });
    expect(decoded.args).toEqual([onchainServiceId("order-mock"), false, 30_000n * WON, 100_000n * WON, 604_800n, BigInt(Math.floor((NOW + 5 * DAY) / 1000))]);
  });

  it("prepare 검증: 서비스 한 번에 한도가 전역 한도보다 크면, 기간 한도가 0이면, 끝나는 날이 지났으면 거절 (VALIDATION, 칸 이름)", async () => {
    await expect(svc.prepare("u", "order-mock", { enabled: true, perTxCap: (60_000n * WON).toString(), periodLimit: (1n * WON).toString() })).rejects.toMatchObject({ code: "VALIDATION", field: "perTxCap" });
    await expect(svc.prepare("u", "subscription-mock", { enabled: true, perTxCap: "0", windowSec: 60 })).rejects.toMatchObject({ code: "VALIDATION", field: "periodLimit" });
    await expect(svc.prepare("u", "order-mock", { enabled: true, periodLimit: (1n * WON).toString(), expiresAtMs: NOW - 1 })).rejects.toMatchObject({ code: "VALIDATION", field: "expiresAtMs" });
  });

  it("complete: 체인 값을 다시 읽어 주고 perms.changed를 낸다 (앱이 보낸 값은 쓰지 않는다)", async () => {
    status["reservation-mock"] = { ...unset, enabled: true, perTxCap: 50_000n * WON, periodLimit: 150_000n * WON, windowSec: 604_800, expiresAtMs: NOW + 7 * DAY };
    const { perm } = await svc.complete("u", "reservation-mock");
    expect(perm.enabled).toBe(true);
    expect(changed).toEqual([{ userId: "u", serviceId: "reservation-mock" }]);
  });

  it("complete: 체인 값이 서명 전과 같으면(서명 취소, 거래 전) perms.changed를 내지 않는다. 바뀌었으면 한 번 낸다", async () => {
    status["reservation-mock"] = { ...unset, enabled: true, perTxCap: 50_000n * WON, periodLimit: 150_000n * WON, windowSec: 604_800, expiresAtMs: NOW + 7 * DAY };
    await svc.prepare("u", "reservation-mock", { periodLimit: (200_000n * WON).toString() });
    await svc.complete("u", "reservation-mock");
    expect(changed).toEqual([]);
    status["reservation-mock"] = { ...(status["reservation-mock"] as RouterServiceStatus), periodLimit: 200_000n * WON };
    await svc.complete("u", "reservation-mock");
    expect(changed).toEqual([{ userId: "u", serviceId: "reservation-mock" }]);
  });

  it("인덱서가 알린 체인 한도 바뀜, 멈춤 풀림은 사용자와 서비스를 찾아 perms.changed로 이어진다 (우리 사용자가 아니면 건너뜀)", async () => {
    const lookup = vi.spyOn(usersStub, "userIdOfWallet");
    lookup.mockResolvedValueOnce("u").mockResolvedValueOnce(null).mockResolvedValueOnce("u").mockResolvedValueOnce("u");
    await svc.onChainLimitChanged({ wallet: WALLET, serviceId: onchainServiceId("order-mock") });
    await svc.onChainLimitChanged({ wallet: WALLET, serviceId: onchainServiceId("order-mock") });
    await svc.onChainPausedChanged({ wallet: WALLET, paused: false });
    await svc.onChainPausedChanged({ wallet: WALLET, paused: true });
    expect(changed).toEqual([{ userId: "u", serviceId: "order-mock" }, { userId: "u", paused: false }]);
  });

  it("끝나는 날이 없는 서비스는 글을 지어내지 않고 비운다", async () => {
    status["order-mock"] = { ...unset, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604_800, expiresAtMs: 0 };
    expect((await svc.get("u", "order-mock")).text.until).toBe("");
  });

  it("모두 멈추기: 서버 멈춤을 즉시 켜고 setPaused(true) 서명을 청한다. 서명을 취소해도 서버 멈춤은 남는다", async () => {
    const step = await svc.pausePrepare("u", true);
    expect(step.sign.mode).toBe("request");
    expect(serverPaused).toBe(true);
    // 진행 중 통화도 같이 끊는다 (stop-and-refund.md)
    expect(callsStub.hangupAll).toHaveBeenCalledWith("u");
    expect(decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: pouchi.list()[0]?.data ?? "0x" })).toMatchObject({ functionName: "setPaused", args: [true] });
    // 체인 멈춤이 아직 안 걸렸다 (서명 전): "체인에서 멈췄다"고 하지 않는다
    expect((await svc.pauseComplete("u")).paused).toEqual({ chain: false, server: true });
    expect(await svc.pauseCancel("u")).toEqual({ paused: { chain: false, server: false } });
  });

  it("체인 멈춤이 걸려 있으면 pause/cancel은 거절, 깨우기는 체인 해제를 본 뒤에만 서버 멈춤을 푼다", async () => {
    paused = true;
    serverPaused = true;
    await expect(svc.pauseCancel("u")).rejects.toMatchObject({ code: "VALIDATION" });
    await svc.pausePrepare("u", false);
    expect((await svc.pauseComplete("u")).paused).toEqual({ chain: true, server: true });
    await svc.pausePrepare("u", false);
    paused = false;
    expect((await svc.pauseComplete("u")).paused).toEqual({ chain: false, server: false });
  });

  it("깨우기를 청하지 않았으면 complete가 서버 멈춤을 풀지 않는다", async () => {
    serverPaused = true;
    expect((await svc.pauseComplete("u")).paused).toEqual({ chain: false, server: true });
  });

  it("전역 한도: 호출 하나는 서명 지시, 둘 이상은 묶음 서명이 필요해 거절", async () => {
    agents.buildGlobalLimitCalls.mockResolvedValueOnce([{ to: ROUTER, value: 0n, data: "0x1234" }]);
    expect((await svc.globalPrepare("u", 30_000n * WON)).summary).toEqual([{ label: "한 번에", value: "30,000원까지", tone: "strong" }]);
    agents.buildGlobalLimitCalls.mockResolvedValueOnce([{ to: ROUTER, value: 0n, data: "0x1234" }, { to: ROUTER, value: 0n, data: "0x5678" }]);
    await expect(svc.globalPrepare("u", 30_000n * WON)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("HTTP: GET /perms가 경로 스키마를 통과하고 고정 경로(pause)가 :serviceId에 걸리지 않는다, 세션 없으면 401", async () => {
    const app = await startApp({ controllers: [PermsController], providers: [{ provide: PermsService, useValue: svc }], imports: [fakeSessionModule({ tok: authUser("u", WALLET) })] });
    try {
      expect((await app.call("GET", "/perms")).status).toBe(401);
      status["reservation-mock"] = { ...unset, enabled: true, periodLimit: 1n * WON, windowSec: 60, expiresAtMs: NOW + DAY };
      expect((await callRoute(app, API_ROUTES.permsList, { token: "tok" })).data.services).toHaveLength(1);
      expect((await callRoute(app, API_ROUTES.permsPausePrepare, { token: "tok", body: { paused: true } })).data.sign.mode).toBe("request");
      expect((await callRoute(app, API_ROUTES.permsPrepare, { token: "tok", params: { serviceId: "order-mock" }, body: { enabled: true } })).data).toEqual({ next: "grant" });
      expect((await app.call("POST", "/perms/nope/prepare", { token: "tok", body: { enabled: true } })).status).toBe(400);
    } finally {
      await app.close();
    }
  });
});
