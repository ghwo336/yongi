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
  let subViews: Array<{ id: string; serviceId: string; status: "active" | "paused" | "ended"; nextAtMs: number | null; remaining: number | null; label: string }> = [];
  const subs = { list: async () => subViews };
  const agents = { buildGlobalLimitCalls: vi.fn(), agentIdsOf: async () => limits.map((_, i) => BigInt(i + 1)) };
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
    subViews = [];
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
    svc = new PermsService(new PaymentService(chain, pouchi), chain, users, callsStub as unknown as CallsService, agents as unknown as AgentsService, subs as unknown as SubscriptionsService, events, clock);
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

  it("GET /perms: 켜진 구독은 보드 모양 (이름 '커피 구독', 위 '매주 월요일', 메모 '다음 결제 12월 7일'). 구독이 없으면 다른 서비스와 같은 모양", async () => {
    status["subscription-mock"] = { ...unset, enabled: true, perTxCap: 0n, periodLimit: 4_500n * WON, windowSec: 604_800, expiresAtMs: Date.UTC(2026, 11, 28), used: 4_500n * WON };
    const none = await svc.read("u");
    expect(none.services[0]).toMatchObject({ name: "구독 서비스", text: { until: "12월 28일까지", memo: "한 번에 5만 원까지" } });
    subViews = [{ id: "s1", serviceId: "subscription-mock", status: "active", nextAtMs: Date.UTC(2026, 11, 6, 23, 0), remaining: null, label: "커피" }];
    const view = await svc.read("u");
    expect(view.services[0]).toMatchObject({ name: "커피 구독", text: { until: "매주 월요일", used: "4,500원 씀", limit: "4,500원까지", memo: "다음 결제 12월 7일" } });
    paused = true;
    expect((await svc.read("u")).services[0]?.text.until).toBe("매주 월요일, 멈춤");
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

  it("GET /perms/:serviceId: 전역 한 번에 한도가 기본값보다 낮으면 기본 한 번에 쓸 돈을 그 값으로 낮춘다 (보인 값 그대로 보내면 통과)", async () => {
    limits = [30_000n * WON];
    const perm = await svc.get("u", "reservation-mock");
    expect(perm.perTxCap).toBe((30_000n * WON).toString());
    const res = await svc.prepare("u", "reservation-mock", { enabled: true, perTxCap: perm.perTxCap, periodLimit: perm.periodLimit, windowSec: perm.windowSec, expiresAtMs: perm.expiresAtMs });
    expect(res.next).toBe("sign");
  });
  it("prepare: 안 켠 서비스를 값 없이 켜면 grant, 서명 지시를 만들지 않는다", async () => {
    expect(await svc.prepare("u", "reservation-mock", { enabled: true })).toEqual({ next: "grant" });
    expect(pouchi.list()).toHaveLength(0);
  });

  it("prepare: 값을 주면 setServiceLimit 전체 인자를 채운 서명 지시 (호출 데이터를 풀면 그 값), 서버는 아무것도 쓰지 않는다", async () => {
    const res = await svc.prepare("u", "reservation-mock", { enabled: true, perTxCap: (40_000n * WON).toString(), periodLimit: (150_000n * WON).toString(), windowSec: 604_800, expiresAtMs: Date.UTC(2026, 11, 7) });
    if (res.next !== "sign") throw new Error("서명이 아니다");
    expect(res.step.sign.mode).toBe("request");
    // 서명 창 제목은 "{서비스}에 쓸 돈 정하기" (DR-39), 줄 이름은 PermEdit 보드의 칸 이름
    expect(res.step.sign).toMatchObject({ title: "예약 서비스에 쓸 돈 정하기" });
    expect(res.step.summary).toEqual([
      { label: "한 번에 쓸 돈", value: "40,000원까지" },
      { label: "합쳐서 쓸 돈", value: "7일에 150,000원까지" },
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

  it("끝나는 날이 없는 서비스는 기간 글이 \"계속\"이다 (DR-39: 줄을 빼지 않는다), 멈춤이면 \"계속, 멈춤\"", async () => {
    status["order-mock"] = { ...unset, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604_800, expiresAtMs: 0 };
    expect((await svc.get("u", "order-mock")).text.until).toBe("계속");
  });

  it("끝나는 날 없이 서명하면 서명 창 줄도 \"끝나는 날: 계속\" (DR-39)", async () => {
    const res = await svc.prepare("u", "order-mock", { enabled: true, perTxCap: (40_000n * WON).toString(), periodLimit: (150_000n * WON).toString(), windowSec: 604_800, expiresAtMs: 0 });
    if (res.next !== "sign") throw new Error("서명이 아니다");
    expect(res.step.sign).toMatchObject({ title: "주문 서비스에 쓸 돈 정하기" });
    expect(res.step.summary).toContainEqual({ label: "끝나는 날", value: "계속" });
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

  it("같은 Idempotency-Key로 다시 물으면 같은 서명 요청 (새 요청 없음). 키가 없으면 예전처럼 매번 새 요청, 키나 내용이 다르면 다른 요청", async () => {
    const a = await svc.pausePrepare("u", true, "key-0000001");
    const b = await svc.pausePrepare("u", true, "key-0000001");
    expect(b.sign).toEqual(a.sign);
    expect(pouchi.list()).toHaveLength(1);
    const other = await svc.pausePrepare("u", true, "key-0000002");
    expect(other.sign.mode === "request" && a.sign.mode === "request" && other.sign.requestId !== a.sign.requestId).toBe(true);
    // 같은 키라도 내용(멈추기 대 깨우기)이 다르면 옛 내용의 요청을 돌려주지 않는다
    const wake = await svc.pausePrepare("u", false, "key-0000001");
    expect(wake.sign.mode === "request" && a.sign.mode === "request" && wake.sign.requestId !== a.sign.requestId).toBe(true);
    const n = pouchi.list().length;
    await svc.pausePrepare("u", true);
    await svc.pausePrepare("u", true);
    expect(pouchi.list()).toHaveLength(n + 2);
    // 한도 서명도 같은 규칙
    status["order-mock"] = { ...unset, enabled: true, perTxCap: 1n * WON, periodLimit: 10n * WON, windowSec: 60, expiresAtMs: NOW + DAY };
    const p1 = await svc.prepare("u", "order-mock", { enabled: false }, "key-0000003");
    const p2 = await svc.prepare("u", "order-mock", { enabled: false }, "key-0000003");
    expect(p2).toEqual(p1);
    const g1 = await svc.buildPauseSign("u", "key-0000004");
    expect(await svc.buildPauseSign("u", "key-0000004")).toEqual(g1);
  });

  it("HTTP: Idempotency-Key를 실은 prepare, complete는 다시 실행하지 않고 첫 결과 (멈춤: 통화 끊기와 서버 멈춤은 한 번, 한도: 알림 한 번). 키 없이는 매번 실행", async () => {
    const app = await startApp({ controllers: [PermsController], providers: [{ provide: PermsService, useValue: svc }], imports: [fakeSessionModule({ tok: authUser("u", WALLET) })] });
    try {
      const headers = { "Idempotency-Key": "press-0000001" };
      callsStub.hangupAll.mockClear();
      const first = await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers });
      const again = await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers });
      expect(again.status).toBe(200);
      expect(again.json).toEqual(first.json);
      // 서버 상태(통화 끊기)는 매번, 서명 요청은 하나
      expect(callsStub.hangupAll).toHaveBeenCalledTimes(2);
      expect(pouchi.list()).toHaveLength(1);
      // 키 없이 두 번: 매번 실행 (예전 동작)
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true } });
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true } });
      expect(callsStub.hangupAll).toHaveBeenCalledTimes(4);
      // 모양이 이상한 키는 없는 것으로 본다 (실행은 한다)
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers: { "Idempotency-Key": "x" } });
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers: { "Idempotency-Key": "x" } });
      expect(callsStub.hangupAll).toHaveBeenCalledTimes(6);
      // 시나리오: 멈춤 응답을 잃은 앱이 키를 쥔 채 깨우고, 같은 키로 다시 멈춤을 누른다. 캐시된 서명 지시가 와도 서버 멈춤은 다시 켜진다
      const pauseKey = { "Idempotency-Key": "press-pause-001" };
      const p1 = await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers: pauseKey });
      expect(serverPaused).toBe(true);
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: false }, headers: { "Idempotency-Key": "press-wake-0001" } });
      await app.call("POST", "/perms/pause/complete", { token: "tok", body: { result: {} } });
      expect(serverPaused).toBe(false);
      const p2 = await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true }, headers: pauseKey });
      expect(p2.json).toEqual(p1.json);
      expect(serverPaused).toBe(true);
      // 늦게 온 같은 키의 깨우기 다시 묻기는 그 뒤의 멈춤 다음에 깨우기 의도를 되살리지 못한다 (서버 멈춤이 체인 해제만으로 풀리지 않는다)
      const wakeKey = { "Idempotency-Key": "press-wake-0002" };
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: false }, headers: wakeKey });
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: true } });
      await app.call("POST", "/perms/pause/prepare", { token: "tok", body: { paused: false }, headers: wakeKey }); // 다시 묻기 (기억된 결과)
      paused = false;
      expect((await app.call("POST", "/perms/pause/complete", { token: "tok", body: { result: {} } })).status).toBe(200);
      expect(serverPaused).toBe(true);
      // complete: 한도가 서명으로 바뀐 것을 처음 본 응답이 첫 결과다. 같은 키로 다시 물으면 알림도 한 번
      status["order-mock"] = { ...unset, enabled: true, perTxCap: 1n * WON, periodLimit: 10n * WON, windowSec: 60, expiresAtMs: NOW + DAY };
      const h2 = { "Idempotency-Key": "press-0000002" };
      const c1 = await app.call("POST", "/perms/order-mock/complete", { token: "tok", body: { result: {} }, headers: h2 });
      const c2 = await app.call("POST", "/perms/order-mock/complete", { token: "tok", body: { result: {} }, headers: h2 });
      expect(c2.json).toEqual(c1.json);
      expect(changed).toHaveLength(1);
      // 서버가 오류로 답한 일은 기억하지 않는다 (사람이 같은 키로 다시 누르면 다시 실행)
      const bad = await app.call("POST", "/perms/order-mock/prepare", { token: "tok", body: { enabled: true, perTxCap: "999999999999999999999999999999999999999999" }, headers: { "Idempotency-Key": "press-0000003" } });
      expect(bad.status).toBeGreaterThanOrEqual(400);
    } finally {
      await app.close();
    }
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
