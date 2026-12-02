/**
 * 통화에서 상담원에게 말해도 되는 정보의 종류 (privacy.md, legal.md L-04). 이 목록 밖은 말할 수 없다:
 * 전화번호, 이메일, 주소, 지갑 주소, 카드 번호, 계좌, 비밀번호는 목록에 없고 앞으로도 넣지 않는다 (call-agent.md "하지 말 것").
 * - `profile`: 서버가 사용자 프로필에서 채운다 (이름). 모델이 준 값은 쓰지 않는다.
 * - `user`: 사용자가 대화에서 직접 쓴 말에 글자 그대로 있는 값만 쓴다 (모델이 지어낸 값은 거른다).
 * 글(label)은 RefundConfirm, RefundAsk 보드의 항목 이름이다 ("예약번호", "이름", "생년월일").
 */
export const SHARE_FIELDS = {
  name: { label: "이름", source: "profile" },
  reservationNumber: { label: "예약번호", source: "user" },
  birthDate: { label: "생년월일", source: "user" },
} as const;

export type ShareKey = keyof typeof SHARE_FIELDS;
export const SHARE_KEYS = Object.keys(SHARE_FIELDS) as ShareKey[];

export const isShareKey = (key: string): key is ShareKey => Object.hasOwn(SHARE_FIELDS, key);

/** 공백을 하나로 접어 비교한다 (사용자가 "AB 123"이라 썼고 모델이 "AB  123"을 넘겨도 같은 값). */
export const normalizeShareValue = (value: string): string => value.replace(/\s+/g, " ").trim();

/** 사용자가 직접 쓴 말들 안에 이 값이 글자 그대로 있는가 (너무 짧은 값은 우연히 들어 있을 수 있어 3자 이상만). */
export function appearsInUserTexts(value: string, userTexts: readonly string[]): boolean {
  const v = normalizeShareValue(value);
  return v.length >= 3 && v.length <= 60 && userTexts.some((t) => normalizeShareValue(t).includes(v));
}
