/** 푸시 보내기 (바꿔 끼우는 것: Expo 푸시, 목). 1a는 목만 있다 (EXPO_ACCESS_TOKEN은 실제 구현 때). */
export const PUSH_SENDER = "PUSH_SENDER";

export type PushMessage = { to: string; title: string; body: string; data: { deepLink: string } };

export interface PushSender {
  send(messages: readonly PushMessage[]): Promise<void>;
}

/** 목 구현: 보낸 것을 모아 둔다. 네트워크 호출이 없다. */
export class MockPushSender implements PushSender {
  readonly sent: PushMessage[] = [];
  /** 시험에서 보내기 실패를 흉내 낸다. */
  failNext = false;

  async send(messages: readonly PushMessage[]): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("목 푸시 보내기 실패");
    }
    this.sent.push(...messages);
  }
}
