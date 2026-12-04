import { configure, login, logout, openSignRequest, signSiweMessage, PouchiError, setPouchiNative, unavailablePouchi } from "./index";
import { createMockPouchi } from "./mock";

const FAKE_CHAIN = 7;
const CONFIG = { apiUrl: "https://pouchi.example", tenantId: "tenant", returnUrl: "https://app.example/return", chainId: FAKE_CHAIN };

describe("목 파우치", () => {
  it("configure 전에는 쓸 수 없다", async () => {
    const mock = createMockPouchi();
    await expect(mock.login()).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    expect(() => mock.configure(CONFIG)).not.toThrow();
    await expect(mock.login()).resolves.toMatchObject({ kind: "session_handle" });
  });

  it("로그인: 기본은 새 세션 핸들, 정해 둔 결과, 창 닫음", async () => {
    const mock = createMockPouchi({ login: [{ kind: "access_token", value: "t" }, "cancelled"] });
    mock.configure(CONFIG);
    await expect(mock.login()).resolves.toEqual({ kind: "access_token", value: "t" });
    await expect(mock.login()).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    const a = await mock.login();
    const b = await mock.login();
    expect(a.value).not.toBe(b.value);
  });

  it("서명: 승인, 거절, 닫음, 시간 초과(unknown), 오류", async () => {
    const mock = createMockPouchi({ sign: ["approved", "rejected", "cancelled", "unknown", "throw"] });
    mock.configure(CONFIG);
    const input = { requestId: "r1", title: "t" };
    await expect(mock.openSignRequest(input)).resolves.toEqual({ status: "approved", resultHandle: "mock-result:r1" });
    await expect(mock.openSignRequest(input)).resolves.toEqual({ status: "rejected" });
    await expect(mock.openSignRequest(input)).resolves.toEqual({ status: "cancelled" });
    await expect(mock.openSignRequest(input)).resolves.toEqual({ status: "unknown" });
    await expect(mock.openSignRequest(input)).rejects.toThrow("mock sign failure");
    expect(mock.calls.sign).toHaveLength(5);
  });

  it("창이 열려 있는 동안 두 번째 작업은 BUSY, 끝나면 다시 열 수 있다", async () => {
    const mock = createMockPouchi({}, true);
    mock.configure(CONFIG);
    const first = mock.login();
    await expect(mock.openSignRequest({ requestId: "r", title: "t" })).rejects.toBeInstanceOf(PouchiError);
    mock.settle();
    await expect(first).resolves.toMatchObject({ kind: "session_handle" });
    const second = mock.login();
    mock.settle();
    await expect(second).resolves.toBeDefined();
  });

  it("로그아웃을 센다", async () => {
    const mock = createMockPouchi();
    mock.configure(CONFIG);
    await mock.logout();
    expect(mock.calls.logout).toBe(1);
  });
});

describe("기본 구현", () => {
  it("네이티브가 없으면 모든 호출이 NOT_IMPLEMENTED (목으로 승인되지 않는다)", async () => {
    setPouchiNative(unavailablePouchi);
    configure(CONFIG);
    await expect(login()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    await expect(openSignRequest({ requestId: "r", title: "t" })).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    await expect(logout()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    await expect(signSiweMessage("m")).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
  });
});

describe("목 문장 서명", () => {
  it("configure 먼저, 가짜 서명을 주고 부른 기록을 남긴다", async () => {
    const mock = createMockPouchi();
    await expect(mock.signSiweMessage("m")).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    mock.configure(CONFIG);
    await expect(mock.signSiweMessage("m")).resolves.toMatch(/^0x[0-9a-f]+$/);
    expect(mock.calls.signSiweMessage).toEqual(["m"]);
  });
});

describe("모듈 함수", () => {
  it("끼운 구현으로 보낸다", async () => {
    const mock = createMockPouchi({ sign: ["rejected"] });
    setPouchiNative(mock);
    configure(CONFIG);
    await login();
    await expect(openSignRequest({ requestId: "x", title: "t" })).resolves.toEqual({ status: "rejected" });
    await logout();
    expect(mock.calls).toMatchObject({ login: 1, logout: 1 });
    expect(mock.calls.configure).toEqual([CONFIG]);
  });
});
