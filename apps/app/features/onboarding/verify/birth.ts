/** 생년월일 입력: 숫자만 모아 8자리까지, YYYY.MM.DD 모양으로 점을 넣는다 (Claude 제안: 8자리 숫자 자동 서식). */
export function formatBirth(text: string): string {
  const d = text.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return d.slice(0, 4) + "." + d.slice(4);
  return d.slice(0, 4) + "." + d.slice(4, 6) + "." + d.slice(6);
}

/** 전화번호 입력: 숫자만 모아 11자리까지, 010-1234-5678 모양으로 하이픈을 넣는다 (VerifyForm 보드의 값 모양). */
export function formatPhone(text: string): string {
  const d = text.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return d.slice(0, 3) + "-" + d.slice(3);
  return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
}

/** 지갑 주소 줄임 (0x9F3c…A17b) */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : address.slice(0, 6) + "…" + address.slice(-4);
}

const KST_OFFSET_MS = 9 * 60 * 60_000;

/** 오늘 날짜 (KST) YYYY.MM.DD. 생년월일은 한국 날짜로 비교한다. */
export function todayKst(nowMs: number): string {
  return new Date(nowMs + KST_OFFSET_MS).toISOString().slice(0, 10).replaceAll("-", ".");
}

function realDate(birth: string): boolean {
  if (!/^\d{4}\.\d{2}\.\d{2}$/.test(birth)) return false;
  const [y = 0, m = 0, d = 0] = birth.split(".").map(Number);
  if (y < 1900) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * 보내기 전에 앱이 잡는 형식 오류. 이름은 앞뒤 공백을 뺀 2~40자, 전화번호는 010 휴대전화 숫자 11자리(하이픈 있어도 없어도),
 * 생년월일은 실제 있는 날짜이고 1900년 이후, 오늘(KST) 이전. 입력값은 어디에도 남기지 않는다.
 */
export function validateForm(values: { name: string; phone: string; birth: string }, nowMs: number): { name?: true; phone?: true; birth?: true } {
  const errors: { name?: true; phone?: true; birth?: true } = {};
  const name = values.name.trim();
  if (name.length < 2 || name.length > 40) errors.name = true;
  if (!/^010-?\d{4}-?\d{4}$/.test(values.phone.replace(/\s/g, ""))) errors.phone = true;
  if (!realDate(values.birth) || values.birth > todayKst(nowMs)) errors.birth = true;
  return errors;
}
