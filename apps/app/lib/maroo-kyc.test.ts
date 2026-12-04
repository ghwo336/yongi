import { attestationUidOf, createMarooKyc, MarooKycError } from "./maroo-kyc";
import { createMockMarooKyc, MOCK_ATTESTATION_UID } from "./maroo-kyc-mock";

const UID = "0x" + "cd".repeat(32);
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const OTHER = "0x00000000000000000000000000000000000000c3";

type Reply = { status: number; body?: unknown };
function make(reply: Reply | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const doFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (reply instanceof Error) throw reply;
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
  return { kyc: createMarooKyc("https://kyc.example/", doFetch), calls };
}

describe("attestation id 꺼내기 (미확인, Q-11)", () => {
  it("본문, data, result 안의 알려진 키에서 Hex32 모양만 받는다", () => {
    expect(attestationUidOf({ attestationUid: UID })).toBe(UID);
    expect(attestationUidOf({ data: { attestationId: UID } })).toBe(UID);
    expect(attestationUidOf({ result: { uid: UID } })).toBe(UID);
  });
  it("모양이 틀리거나 없으면 null (모르는 응답은 양성이 아니다)", () => {
    for (const body of [null, {}, { success: true }, { uid: "0x12" }, { attestationUid: 5 }, "ok", [UID]]) expect(attestationUidOf(body)).toBeNull();
  });
});

describe("마루 KYC 클라이언트 (fetch 가짜, 실제 서버를 부르지 않는다)", () => {
  it("주소가 없으면 모든 호출이 unconfigured (닫힌 쪽)", async () => {
    const kyc = createMarooKyc(undefined, (() => Promise.reject(new Error("부르면 안 된다"))) as typeof fetch);
    await expect(kyc.login("a", async () => "s")).rejects.toMatchObject({ kind: "unconfigured" });
    await expect(kyc.request({ name: "n", phone: "p", birthdate: "b" })).rejects.toMatchObject({ kind: "unconfigured" });
    await expect(kyc.verify()).rejects.toMatchObject({ kind: "unconfigured" });
  });

  it("login: 문장 받기, 서명, 로그인 순서이고 쿠키를 싣는다(credentials include)", async () => {
    const m = make({ status: 200, body: { message: "SIWE" } });
    const signed: string[] = [];
    await m.kyc.login("0xabc", async (message) => {
      signed.push(message);
      return "0xsig";
    });
    expect(signed).toEqual(["SIWE"]);
    expect(m.calls.map((c) => c.url)).toEqual(["https://kyc.example/api/v1/auth/message", "https://kyc.example/api/v1/auth/signin"]);
    expect(JSON.parse(String(m.calls[0]?.init.body))).toEqual({ address: "0xabc" });
    expect(JSON.parse(String(m.calls[1]?.init.body))).toEqual({ message: "SIWE", signature: "0xsig" });
    expect(m.calls.every((c) => c.init.credentials === "include")).toBe(true);
  });

  it("login: 서명이 던지면 로그인하지 않는다, 문장 응답 모양이 틀리면 unavailable", async () => {
    const m = make({ status: 200, body: { message: "SIWE" } });
    await expect(m.kyc.login("a", async () => Promise.reject(new Error("UNSUPPORTED")))).rejects.toThrow("UNSUPPORTED");
    expect(m.calls).toHaveLength(1);
    await expect(make({ status: 200, body: {} }).kyc.login("a", async () => "s")).rejects.toMatchObject({ kind: "unavailable" });
    await expect(make({ status: 400 }).kyc.login("a", async () => "s")).rejects.toMatchObject({ kind: "rejected" });
  });

  it("request: name, phone, birthdate 본문, 이미 인증은 taken, 401은 unauthorized", async () => {
    const ok = make({ status: 200, body: {} });
    expect(await ok.kyc.request({ name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "sent" });
    expect(JSON.parse(String(ok.calls[0]?.init.body))).toEqual({ name: "n", phone: "p", birthdate: "b" });
    const taken = make({ status: 409, body: { error: { code: "KYC_ALREADY_COMPLETED", existingAddress: OTHER } } });
    expect(await taken.kyc.request({ name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "taken", address: OTHER });
    await expect(make({ status: 401 }).kyc.request({ name: "n", phone: "p", birthdate: "b" })).rejects.toMatchObject({ kind: "unauthorized" });
    await expect(make({ status: 400 }).kyc.request({ name: "n", phone: "p", birthdate: "b" })).rejects.toMatchObject({ kind: "rejected" });
  });

  it("verify: id가 있는 2xx만 verified, 모르는 2xx와 모르는 오류는 pending", async () => {
    expect(await make({ status: 200, body: { attestationUid: UID } }).kyc.verify()).toEqual({ kind: "verified", attestationUid: UID });
    expect(await make({ status: 200, body: { success: true } }).kyc.verify()).toEqual({ kind: "pending" });
    expect(await make({ status: 200 }).kyc.verify()).toEqual({ kind: "pending" });
    expect(await make({ status: 400, body: { code: "SOMETHING_NEW" } }).kyc.verify()).toEqual({ kind: "pending" });
    expect(await make({ status: 409 }).kyc.verify()).toEqual({ kind: "pending" });
  });

  it("verify: 아는 오류 코드와 401, 5xx, 끊김", async () => {
    expect(await make({ status: 400, body: { code: "KYC_ALREADY_COMPLETED", existingAddress: OTHER } }).kyc.verify()).toEqual({ kind: "taken", address: OTHER });
    expect(await make({ status: 400, body: { error: { code: "KYC_NOT_IN_PROGRESS" } } }).kyc.verify()).toEqual({ kind: "expired" });
    await expect(make({ status: 401 }).kyc.verify()).rejects.toMatchObject({ kind: "unauthorized" });
    await expect(make({ status: 503 }).kyc.verify()).rejects.toMatchObject({ kind: "unavailable" });
    await expect(make(new Error("boom 비밀")).kyc.verify()).rejects.toMatchObject({ kind: "unavailable", message: "KYC 서버에 닿지 않았다" });
    expect(new MarooKycError("rejected", "x")).toBeInstanceOf(Error);
  });
});

describe("clear (쿠키 정리, best effort)", () => {
  it("POST /api/v1/auth/logout을 쿠키와 함께 부른다", async () => {
    const { kyc, calls } = make({ status: 200 });
    await kyc.clear();
    expect(calls.map((c) => c.url)).toEqual(["https://kyc.example/api/v1/auth/logout"]);
    expect(calls[0]?.init.credentials).toBe("include");
  });
  it("실패, 끊김, 주소 없음이어도 던지지 않는다 (주소가 없으면 부르지도 않는다)", async () => {
    await expect(make({ status: 500 }).kyc.clear()).resolves.toBeUndefined();
    await expect(make(new Error("x")).kyc.clear()).resolves.toBeUndefined();
    await expect(createMarooKyc(undefined).clear()).resolves.toBeUndefined();
  });
});

describe("목 KYC (개발 목 모드, 시험)", () => {
  it("로그인에서 서명을 받고, 요청은 받고, 확인은 가짜 id를 준다", async () => {
    const kyc = createMockMarooKyc();
    let signed = 0;
    await kyc.login("a", async () => (signed += 1, "0xsig"));
    expect(signed).toBe(1);
    expect(await kyc.request({ name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "sent" });
    expect(await kyc.verify()).toEqual({ kind: "verified", attestationUid: MOCK_ATTESTATION_UID });
  });
});
