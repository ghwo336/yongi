import { ConfigError, MockModeRefusedError, readAppConfig } from "./config";

const FULL = {
  EXPO_PUBLIC_API_URL: "https://api.example/",
  EXPO_PUBLIC_POUCHI_API_URL: "https://pouchi.example",
  EXPO_PUBLIC_POUCHI_TENANT_ID: "tenant",
  EXPO_PUBLIC_POUCHI_RETURN_URL: "https://app.example/return",
};

describe("앱 설정", () => {
  it("공개값을 읽고 서버 주소 끝 슬래시를 뗀다", () => {
    expect(readAppConfig(FULL, true)).toEqual({
      pouchiMock: false,
      apiUrl: "https://api.example",
      pouchi: { apiUrl: "https://pouchi.example", tenantId: "tenant", returnUrl: "https://app.example/return" },
    });
  });

  it("구글 iOS 클라이언트 ID는 [선택]: 없어도 읽히고, 있으면 공백 없이 담긴다", () => {
    expect(readAppConfig(FULL, true).googleIosClientId).toBeUndefined();
    expect(readAppConfig({ ...FULL, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: "  " }, true)).not.toHaveProperty("googleIosClientId");
    expect(readAppConfig({ ...FULL, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: " 1-a.apps.googleusercontent.com " }, true).googleIosClientId).toBe("1-a.apps.googleusercontent.com");
  });

  it("마루 KYC 주소는 [선택]: 없으면 빈 채로, 있으면 공백과 끝 슬래시를 뗀다", () => {
    expect(readAppConfig(FULL, true)).not.toHaveProperty("marooKycUrl");
    expect(readAppConfig({ ...FULL, EXPO_PUBLIC_MAROO_KYC_URL: " " }, true)).not.toHaveProperty("marooKycUrl");
    expect(readAppConfig({ ...FULL, EXPO_PUBLIC_MAROO_KYC_URL: " https://kyc.example/ " }, true).marooKycUrl).toBe("https://kyc.example");
  });

  it("비면 비어 있는 이름을 말하고 멈춘다", () => {
    const attempt = () => readAppConfig({ ...FULL, EXPO_PUBLIC_POUCHI_TENANT_ID: "", EXPO_PUBLIC_API_URL: undefined });
    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow("EXPO_PUBLIC_API_URL, EXPO_PUBLIC_POUCHI_TENANT_ID");
  });

  it("개발 목 모드는 개발 빌드에서만 켠다 (그 밖에서는 거절)", () => {
    const env = { ...FULL, EXPO_PUBLIC_POUCHI_MOCK: "1" };
    expect(readAppConfig(env, true).pouchiMock).toBe(true);
    expect(() => readAppConfig(env, false)).toThrow(MockModeRefusedError);
    expect(readAppConfig(FULL, false).pouchiMock).toBe(false);
  });
});
