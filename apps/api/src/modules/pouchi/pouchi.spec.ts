import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import { CommonModule } from "../../common/common.module";
import type { Clock } from "../../common/clock";
import { testConfig } from "../../../test/config";
import { configModule } from "../../../test/harness";
import { POUCHI_MOCK_LOGIN_PREFIX, POUCHI_MOCK_RESULT_PREFIX } from "@yongi/shared";
import { MOCK_LOGIN_PREFIX, MOCK_RESULT_PREFIX, MockPouchiAdapter } from "./mock-pouchi.adapter";
import { PouchiModule } from "./pouchi.module";
import { POUCHI_PORT } from "./pouchi.port";
import type { PouchiPort } from "./pouchi.port";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as const;

function setup(): { port: MockPouchiAdapter; clock: { now: number } & Clock } {
  const clock = { now: 1_700_000_000_000, nowMs() { return this.now; } };
  return { port: new MockPouchiAdapter(clock), clock };
}

describe("서버 목과 앱 목이 같은 글 모양을 쓴다", () => {
  it("접두사가 shared 값과 같고, 앱 목이 만드는 로그인 결과(mock-login:dev-1)를 받는다", async () => {
    expect(MOCK_LOGIN_PREFIX).toBe(POUCHI_MOCK_LOGIN_PREFIX);
    expect(MOCK_RESULT_PREFIX).toBe(POUCHI_MOCK_RESULT_PREFIX);
    const { port } = setup();
    await expect(port.verifyLogin({ kind: "session_handle", value: POUCHI_MOCK_LOGIN_PREFIX + "dev-1" })).resolves.toMatchObject({ walletAddress: expect.stringMatching(/^0x/) });
  });
});

/** PouchiPort 계약 시험. beta8 구현도 같은 시험을 돌린다 (스파이크 N2 녹화로). */
function contract(make: () => { port: PouchiPort & { approve(id: string, tx: `0x${string}`): void; reject(id: string): void }; clock: { now: number } }): void {
  const tx = keccak256(toBytes("tx"));
  const req = { to: ROUTER, value: 9n * 10n ** 18n, data: "0x1234" as const, idempotencyKey: "errand-1", title: "결제" };

  it("로그인 결과 검증: 맞으면 지갑 정보, 같은 결과는 같은 지갑, 위조는 AUTH_REQUIRED", async () => {
    const { port } = make();
    const a = await port.verifyLogin({ kind: "session_handle", value: MOCK_LOGIN_PREFIX + "alice" });
    const again = await port.verifyLogin({ kind: "access_token", value: MOCK_LOGIN_PREFIX + "alice" });
    const bob = await port.verifyLogin({ kind: "session_handle", value: MOCK_LOGIN_PREFIX + "bob" });
    expect(a.walletAddress).toMatch(/^0x[0-9a-f]{40}$/);
    expect(again.walletAddress).toBe(a.walletAddress);
    expect(bob.walletAddress).not.toBe(a.walletAddress);
    await expect(port.verifyLogin({ kind: "session_handle", value: "forged" })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    await expect(port.verifyLogin({ kind: "session_handle", value: MOCK_LOGIN_PREFIX })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  });

  it("서명 요청: 같은 멱등 키는 같은 요청 하나", async () => {
    const { port } = make();
    const first = await port.createSignRequest(req);
    const second = await port.createSignRequest(req);
    const other = await port.createSignRequest({ ...req, idempotencyKey: "errand-2" });
    expect(second).toEqual(first);
    expect(other.requestId).not.toBe(first.requestId);
  });

  it("요청 상태: 처음엔 pending, 승인되면 approved와 txHash, 거절은 rejected", async () => {
    const { port } = make();
    const { requestId } = await port.createSignRequest(req);
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "pending", idempotencyKey: "errand-1" });
    port.approve(requestId, tx);
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "approved", txHash: tx });
    const r2 = await port.createSignRequest({ ...req, idempotencyKey: "errand-3" });
    port.reject(r2.requestId);
    expect(await port.getSigningRequest(r2.requestId)).toMatchObject({ status: "rejected" });
  });

  it("기한이 지나면 expired", async () => {
    const { port, clock } = make();
    const { requestId, expiresAtMs } = await port.createSignRequest(req);
    clock.now = expiresAtMs + 1;
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "expired" });
  });

  it("브리지 결과 핸들: 요청 상태를 돌려주고, 모르는 핸들은 POUCHI_SUBMISSION_FAILED", async () => {
    const { port } = make();
    const { requestId } = await port.createSignRequest(req);
    port.approve(requestId, tx);
    const handle = (port as unknown as MockPouchiAdapter).resultHandleFor(requestId);
    expect(await port.completeBridgeResult(handle)).toMatchObject({ requestId, status: "approved", txHash: tx });
    await expect(port.completeBridgeResult("garbage")).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    await expect(port.getSigningRequest("nope")).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
  });
}

describe("PouchiPort 계약 (mock 구현)", () => {
  contract(setup);
});

describe("POUCHI_ADAPTER 고르기", () => {
  async function build(adapter: "mock" | "beta8") {
    return Test.createTestingModule({
      imports: [configModule(testConfig({ pouchi: { adapter } })), CommonModule, PouchiModule],
    }).compile();
  }

  it("mock이면 목 구현이 포트가 된다", async () => {
    const mod = await build("mock");
    expect(mod.get(POUCHI_PORT)).toBeInstanceOf(MockPouchiAdapter);
  });

  it("beta8은 1a에 구현이 없어 조용히 목으로 바꾸지 않고 뜨지 않는다", async () => {
    await expect(build("beta8")).rejects.toThrow(/beta8/);
  });
});
