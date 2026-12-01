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

  it("거는 번호 목록과 넘기기 번호 목록은 따로 읽고, 비면 빈 목록이다", () => {
    const c = loadConfig({ ...base, ALLOWED_CALL_NUMBERS: "+821012345678, +821099998888", ALLOWED_HANDOFF_NUMBERS: "+821077776666" });
    expect(c.allowedCallNumbers).toEqual(["+821012345678", "+821099998888"]);
    expect(c.allowedHandoffNumbers).toEqual(["+821077776666"]);
    const empty = loadConfig({ ...base, ALLOWED_CALL_NUMBERS: "" });
    expect(empty.allowedCallNumbers).toEqual([]);
    expect(empty.allowedHandoffNumbers).toEqual([]);
  });

  it("twilio의 TWILIO_FROM_NUMBER는 E.164여야 한다", () => {
    const twilio = { ...base, TELEPHONY: "twilio", TWILIO_ACCOUNT_SID: "a", TWILIO_AUTH_TOKEN: "b", VOICE_MODEL_API_KEY: "c", VOICE_MODEL: "d", BRIDGE_PUBLIC_URL: "https://example.test" };
    expect(() => loadConfig({ ...twilio, TWILIO_FROM_NUMBER: "02-1234-5678" })).toThrow(/TWILIO_FROM_NUMBER/);
    expect(loadConfig({ ...twilio, TWILIO_FROM_NUMBER: "+15550000000" }).twilio?.fromNumber).toBe("+15550000000");
  });

  it("E.164가 아니면 뜨지 않는다 (오류 글에 번호 전문 없음)", () => {
    let message = "";
    try {
      loadConfig({ ...base, ALLOWED_HANDOFF_NUMBERS: "010-1234-5678" });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("ALLOWED_HANDOFF_NUMBERS");
    expect(message).not.toContain("010-1234-5678");
  });
});
