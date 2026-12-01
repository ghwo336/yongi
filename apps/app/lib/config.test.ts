import { ConfigError, readAppConfig } from "./config";

const FULL = {
  EXPO_PUBLIC_API_URL: "https://api.example/",
  EXPO_PUBLIC_POUCHI_API_URL: "https://pouchi.example",
  EXPO_PUBLIC_POUCHI_TENANT_ID: "tenant",
  EXPO_PUBLIC_POUCHI_RETURN_URL: "https://app.example/return",
};

describe("앱 설정", () => {
  it("공개값을 읽고 서버 주소 끝 슬래시를 뗀다", () => {
    expect(readAppConfig(FULL)).toEqual({
      apiUrl: "https://api.example",
      pouchi: { apiUrl: "https://pouchi.example", tenantId: "tenant", returnUrl: "https://app.example/return" },
    });
  });

  it("비면 비어 있는 이름을 말하고 멈춘다", () => {
    const attempt = () => readAppConfig({ ...FULL, EXPO_PUBLIC_POUCHI_TENANT_ID: "", EXPO_PUBLIC_API_URL: undefined });
    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow("EXPO_PUBLIC_API_URL, EXPO_PUBLIC_POUCHI_TENANT_ID");
  });
});
