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

/**
 * 글 안에 동의한 정보의 값이 있으면 끝 4자리만 남기고 가린다 (call-refund.md: 요약에는 끝 4자리만, privacy.md: 값은 저장하지 않는다). 4자 이하 값은 통째로 가린다.
 * 값 사이에 공백, 하이픈이 끼어 읽혀도(예: "AB 12-CD") 찾는다. 대소문자는 가리지 않는다.
 */
export function maskShared(text: string, values: readonly string[]): string {
  let out = text;
  for (const raw of values) {
    const v = raw.replace(/[\s-]+/g, "");
    if (v.length === 0) continue;
    const chars = [...v].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const re = new RegExp(chars.join("[\\s-]*"), "giu");
    const keep = v.length > 4 ? v.slice(-4) : "";
    out = out.replace(re, "*".repeat(Math.max(v.length - keep.length, 1)) + keep);
  }
  return out;
}
