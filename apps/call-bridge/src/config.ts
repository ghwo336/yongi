import { z } from "zod";

/**
 * 환경 변수 이름의 원본은 apps/call-bridge/call.env.example이다. 이 스키마는 그 이름을 검증한다.
 * [필수]가 비면 변수 이름을 말하고 뜨지 않는다. TELEPHONY가 허용 값 밖이어도 뜨지 않는다.
 * TELEPHONY=twilio는 [조건 필수] 변수가 다 있어야 하고, 그래도 이 빌드에는 twilio 포트가 없다 (telephony/twilio.ts).
 */
export const TELEPHONY_VALUES = ["twilio", "mock", "scripted"] as const;
export type TelephonyKind = (typeof TELEPHONY_VALUES)[number];

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const blank = (v: unknown): unknown => (typeof v === "string" && v.trim() === "" ? undefined : v);
const required = z.preprocess(blank, z.string({ error: "필수 값이 비어 있다" }));
const optional = z.preprocess(blank, z.string().optional());

const shape = z.object({
  TELEPHONY: z.preprocess(
    blank,
    z.enum(TELEPHONY_VALUES, { error: "허용 값 밖이거나 비어 있다 (허용: " + TELEPHONY_VALUES.join(", ") + ")" }),
  ),
  BRIDGE_SHARED_SECRET: required,
  API_EVENTS_URL: z.preprocess(blank, z.url({ error: "필수이고 http(s) 주소여야 한다", protocol: /^https?$/ })),
  /** 쉼표로 나눈 E.164 목록. 이 브리지 쪽 번호 목록 확인(서버 검사와 별개로 한 번 더). 비면 어떤 번호도 걸지 않는다. */
  ALLOWED_NUMBERS: optional,
  TWILIO_ACCOUNT_SID: optional,
  TWILIO_AUTH_TOKEN: optional,
  TWILIO_FROM_NUMBER: optional,
  VOICE_MODEL_API_KEY: optional,
  VOICE_MODEL: optional,
  BRIDGE_PUBLIC_URL: optional,
});

const TWILIO_REQUIRED = [
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
  "VOICE_MODEL_API_KEY",
  "VOICE_MODEL",
  "BRIDGE_PUBLIC_URL",
] as const;

const E164 = /^\+[1-9]\d{6,14}$/;

export type Config = {
  telephony: TelephonyKind;
  sharedSecret: string;
  apiEventsUrl: string;
  allowedNumbers: readonly string[];
  twilio?: { accountSid: string; authToken: string; fromNumber: string; voiceModelApiKey: string; voiceModel: string; publicUrl: string };
};

/** 환경에서 설정을 읽는다. 틀리면 변수 이름을 담은 ConfigError를 던진다. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = shape.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => String(i.path[0] ?? "?") + ": " + i.message);
    throw new ConfigError("call-bridge 설정 오류\n" + lines.join("\n"));
  }
  const e = parsed.data;
  const allowedNumbers = (e.ALLOWED_NUMBERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  const badNumber = allowedNumbers.find((n) => !E164.test(n));
  if (badNumber !== undefined) {
    throw new ConfigError("call-bridge 설정 오류\nALLOWED_NUMBERS: E.164 모양이 아닌 항목이 있다 (끝 4자리 " + badNumber.slice(-4) + ")");
  }
  const config: Config = { telephony: e.TELEPHONY, sharedSecret: e.BRIDGE_SHARED_SECRET, apiEventsUrl: e.API_EVENTS_URL, allowedNumbers };
  if (e.TELEPHONY === "twilio") {
    const missing = TWILIO_REQUIRED.filter((name) => e[name] === undefined);
    if (missing.length > 0) {
      throw new ConfigError("call-bridge 설정 오류 (TELEPHONY=twilio)\n" + missing.map((n) => n + ": 필수 값이 비어 있다").join("\n"));
    }
    config.twilio = {
      accountSid: e.TWILIO_ACCOUNT_SID as string,
      authToken: e.TWILIO_AUTH_TOKEN as string,
      fromNumber: e.TWILIO_FROM_NUMBER as string,
      voiceModelApiKey: e.VOICE_MODEL_API_KEY as string,
      voiceModel: e.VOICE_MODEL as string,
      publicUrl: e.BRIDGE_PUBLIC_URL as string,
    };
  }
  return config;
}
