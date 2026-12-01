/** 영수증에 찍는 짧은 글: `0x9c2e…41ab` (앞 6자, 뒤 4자). 앱은 자르지 않는다 (서버가 다 만든다). */
export function shortHex(value: string): string {
  return value.length <= 12 ? value : value.slice(0, 6) + "…" + value.slice(-4);
}
