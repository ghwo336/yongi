/** 생년월일 입력: 숫자만 모아 8자리까지, YYYY.MM.DD 모양으로 점을 넣는다 (Claude 제안: 8자리 숫자 자동 서식). */
export function formatBirth(text: string): string {
  const d = text.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return d.slice(0, 4) + "." + d.slice(4);
  return d.slice(0, 4) + "." + d.slice(4, 6) + "." + d.slice(6);
}

/** 지갑 주소 줄임 (0x9F3c…A17b) */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : address.slice(0, 6) + "…" + address.slice(-4);
}
