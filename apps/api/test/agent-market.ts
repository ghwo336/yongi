/**
 * 용이 에이전트 시험에서 중고 모듈 자리에 넣는 것: 사용자 말의 차례가 판매자에게 열린 물음이 있는지 읽는데(openOwnerQuestions),
 * 이 시험들은 중고와 상관이 없어서 늘 "없다"로 답하고 나머지(결제, 전화, 지갑 쪽)는 건드리면 던진다.
 */
export const idleMarket = (): never =>
  new Proxy(
    { openOwnerQuestions: async () => [], ownerQuestionOf: async () => undefined },
    { get: (target, prop) => { if (prop in target) return (target as Record<string | symbol, unknown>)[prop]; throw new Error("market에 닿았다: " + String(prop)); } },
  ) as never;
