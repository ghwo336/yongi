import { keccak256, toBytes } from "viem";
import { expect, it } from "vitest";
import type { Hex } from "viem";
import type { PouchiPort } from "../src/modules/pouchi/pouchi.port";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as const;

/** 구현마다 시험 조작을 대 주는 틀. 목과 실제 어댑터(가짜 SDK)가 같은 계약 시험을 돈다. */
export type PouchiHarness = {
  port: PouchiPort;
  clock: { now: number };
  /** 이름마다 다른 지갑을 가리키는, 맞는 로그인 결과 글자. 같은 이름이면 같은 지갑. */
  loginValue(name: string): string;
  /** 파우치의 세션 핸들은 한 번만 교환된다 (실제 구현은 참). 목은 아니다. */
  oneTimeLogin: boolean;
  /** 이름이 비어 있는 로그인 결과 글자 (거절돼야 한다). */
  emptyLoginValue: string;
  approve(requestId: string, tx: Hex): void;
  reject(requestId: string): void;
  resultHandleFor(requestId: string): string;
};

/** PouchiPort 계약 시험 (mock과 beta8 구현이 같은 시험을 돈다). */
export function pouchiContract(make: () => PouchiHarness): void {
  const tx = keccak256(toBytes("tx"));
  const req = { to: ROUTER, value: 9n * 10n ** 18n, data: "0x1234" as const, idempotencyKey: "errand-1", title: "결제", walletId: "wallet-1" };

  it("로그인 결과 검증: 맞으면 지갑 정보, 같은 사람의 새 로그인은 같은 지갑, 위조는 AUTH_REQUIRED", async () => {
    const { port, loginValue, emptyLoginValue, oneTimeLogin } = make();
    const a = await port.verifyLogin({ kind: "session_handle", value: loginValue("alice") });
    const again = await port.verifyLogin({ kind: "session_handle", value: loginValue("alice") });
    const bob = await port.verifyLogin({ kind: "session_handle", value: loginValue("bob") });
    expect(a.walletAddress).toMatch(/^0x[0-9a-f]{40}$/);
    expect(again.walletAddress).toBe(a.walletAddress);
    expect(bob.walletAddress).not.toBe(a.walletAddress);
    if (oneTimeLogin) {
      // 한 번 교환한 핸들은 다시 쓰지 못한다 (훔쳐 본 로그인 결과로 다시 들어올 수 없다)
      const used = loginValue("carol");
      await port.verifyLogin({ kind: "session_handle", value: used });
      await expect(port.verifyLogin({ kind: "session_handle", value: used })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    }
    await expect(port.verifyLogin({ kind: "session_handle", value: "forged" })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    await expect(port.verifyLogin({ kind: "session_handle", value: emptyLoginValue })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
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
    const { port, approve, reject } = make();
    const { requestId } = await port.createSignRequest(req);
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "pending", idempotencyKey: "errand-1" });
    approve(requestId, tx);
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "approved", txHash: tx });
    const r2 = await port.createSignRequest({ ...req, idempotencyKey: "errand-3" });
    reject(r2.requestId);
    expect(await port.getSigningRequest(r2.requestId)).toMatchObject({ status: "rejected" });
  });

  it("기한이 지나면 expired", async () => {
    const { port, clock } = make();
    const { requestId, expiresAtMs } = await port.createSignRequest(req);
    clock.now = expiresAtMs + 1;
    expect(await port.getSigningRequest(requestId)).toMatchObject({ status: "expired" });
  });

  it("브리지 결과 핸들: 요청 상태를 돌려주고, 모르는 핸들은 POUCHI_SUBMISSION_FAILED", async () => {
    const { port, approve, resultHandleFor } = make();
    const { requestId } = await port.createSignRequest(req);
    approve(requestId, tx);
    expect(await port.completeBridgeResult(resultHandleFor(requestId))).toMatchObject({ requestId, status: "approved", txHash: tx, idempotencyKey: "errand-1" });
    await expect(port.completeBridgeResult("garbage")).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    await expect(port.getSigningRequest("nope")).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
  });
}
