/** 내 말풍선을 서버 저장과 맞추는 id (clientMessageId). 비밀이 아니라 겹치지만 않으면 된다. */
export function newClientMessageId(): string {
  const hex = (n: number): string => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}
