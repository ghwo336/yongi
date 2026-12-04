import { getChainConfig } from "@yongi/shared";
import { setPouchiNative } from "@yongi/pouchi-native";
import { createMockPouchi } from "@yongi/pouchi-native/mock";
import { configurePouchi, pouchi } from "./pouchi";

describe("pouchi 어댑터", () => {
  it("configure에 체인 ID를 shared 설정에서 채우고 로그인, 서명, 로그아웃을 넘긴다", async () => {
    const mock = createMockPouchi({ sign: ["cancelled"] });
    setPouchiNative(mock);
    configurePouchi({ apiUrl: "https://pouchi.example", tenantId: "t", returnUrl: "https://app.example/return" });
    expect(mock.calls.configure[0]).toEqual({ apiUrl: "https://pouchi.example", tenantId: "t", returnUrl: "https://app.example/return", chainId: getChainConfig().chainId });
    await expect(pouchi.login()).resolves.toMatchObject({ kind: "session_handle" });
    await expect(pouchi.openSignRequest({ requestId: "r", title: "t" })).resolves.toEqual({ status: "cancelled" });
    await expect(pouchi.signSiweMessage("m")).resolves.toMatch(/^0x/);
    expect(mock.calls.signSiweMessage).toEqual(["m"]);
    await pouchi.logout();
    expect(mock.calls.logout).toBe(1);
  });
});
