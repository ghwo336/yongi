import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config";
import { createTelephony } from "../src/telephony";
import { TwilioNotAvailableError } from "../src/telephony/twilio";
import { FakeClock } from "./helpers";

const env = { BRIDGE_SHARED_SECRET: "s", API_EVENTS_URL: "http://127.0.0.1:3001/e" };

describe("전화 포트 고르기", () => {
  it("mock, scripted는 각자의 포트", () => {
    expect(createTelephony(loadConfig({ ...env, TELEPHONY: "mock" }), new FakeClock()).kind).toBe("mock");
    expect(createTelephony(loadConfig({ ...env, TELEPHONY: "scripted" }), new FakeClock()).kind).toBe("scripted");
  });

  it("twilio는 설정이 다 있어도 이 빌드에서는 시작을 거절한다 (진짜 전화 없음)", () => {
    const config = loadConfig({
      ...env,
      TELEPHONY: "twilio",
      TWILIO_ACCOUNT_SID: "a",
      TWILIO_AUTH_TOKEN: "b",
      TWILIO_FROM_NUMBER: "+15550000000",
      VOICE_MODEL_API_KEY: "c",
      VOICE_MODEL: "d",
      BRIDGE_PUBLIC_URL: "https://example.test",
    });
    expect(() => createTelephony(config, new FakeClock())).toThrow(TwilioNotAvailableError);
  });

  it("twilio에 설정이 모자라면 설정 단계에서 ConfigError", () => {
    expect(() => loadConfig({ ...env, TELEPHONY: "twilio" })).toThrow(ConfigError);
  });
});
