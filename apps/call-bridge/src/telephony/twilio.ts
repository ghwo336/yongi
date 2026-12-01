import type { Config } from "../config";
import type { Telephony } from "./port";

/**
 * Twilio 포트 자리 (3단계 구현). 지금은 인터페이스 자리만 두고 시작을 거절한다. 진짜 전화는 걸지 않는다.
 * 3단계에 필요한 것: Twilio 계정, 한국 발신 권한, 발신 번호, Media Streams 웹훅 서명 검증, 음성 모델 연결 (demo-twilio.md).
 */
export class TwilioNotAvailableError extends Error {
  constructor() {
    super("TELEPHONY=twilio는 이 빌드에 없다 (3단계에서 구현). mock 또는 scripted로 띄운다");
    this.name = "TwilioNotAvailableError";
  }
}

export function createTwilioTelephony(_config: Config): Telephony {
  throw new TwilioNotAvailableError();
}
