import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config";

const base = { TELEPHONY: "mock", BRIDGE_SHARED_SECRET: "s3cret-for-test", API_EVENTS_URL: "http://127.0.0.1:3001/api/internal/calls/events" };

describe("loadConfig", () => {
  it("mock과 scripted는 필수 셋만 있으면 뜬다", () => {
    expect(loadConfig(base).telephony).toBe("mock");
    expect(loadConfig({ ...base, TELEPHONY: "scripted" }).telephony).toBe("scripted");
  });

  it.each(["TELEPHONY", "BRIDGE_SHARED_SECRET", "API_EVENTS_URL"])("%s가 비면 그 이름을 말한다", (name) => {
    const env: Record<string, string> = { ...base, [name]: "  " };
    expect(() => loadConfig(env)).toThrow(ConfigError);
    expect(() => loadConfig(env)).toThrow(name);
  });

  it("TELEPHONY 허용 값 밖이면 뜨지 않는다", () => {
    expect(() => loadConfig({ ...base, TELEPHONY: "domestic-sip" })).toThrow(/TELEPHONY.*twilio, mock, scripted/);
  });

  it("twilio는 조건 필수 변수 이름을 전부 말한다", () => {
    let message = "";
    try {
      loadConfig({ ...base, TELEPHONY: "twilio" });
    } catch (e) {
      message = (e as Error).message;
    }
    for (const n of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "VOICE_MODEL_API_KEY", "VOICE_MODEL", "BRIDGE_PUBLIC_URL"]) {
      expect(message).toContain(n);
    }
  });

  it("번호 목록을 읽고 비면 빈 목록이다, E.164가 아니면 뜨지 않는다 (오류 글에 번호 전문 없음)", () => {
    expect(loadConfig({ ...base, ALLOWED_NUMBERS: "+821012345678, +821099998888" }).allowedNumbers).toEqual(["+821012345678", "+821099998888"]);
    expect(loadConfig({ ...base, ALLOWED_NUMBERS: "" }).allowedNumbers).toEqual([]);
    let message = "";
    try {
      loadConfig({ ...base, ALLOWED_NUMBERS: "010-1234-5678" });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("ALLOWED_NUMBERS");
    expect(message).not.toContain("010-1234-5678");
  });
});
