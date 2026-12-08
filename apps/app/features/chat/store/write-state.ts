import type { WriteCard, WriteResult } from "@yongi/shared";
import { cardLife } from "./chat-state";
import type { ChatState } from "./chat-state";

/**
 * 쓰기 확인 카드(write_card) 하나의 모양을 대화 상태에서 정한다 (tool-grades.md, WriteConfirm 화면 문서).
 * 결과는 같은 `writeId`의 가장 나중 `write_result` 사건(스트림, 기록, 누른 응답)이 정한다: sent는 씀, failed는 살아 있는 채 실패 줄과 새 토큰,
 * unknown은 결과 모름과 새 토큰. 눌러서 끝낸 것(고칠래, 그만, 알겠어)은 씀 + 누른 글. 서버가 만료나 이미 쓴 확인으로 답하면 지남.
 * 시간으로 스스로 끄지 않는다 (만료는 서버가 정한다, conversation.md "카드 수명").
 */
export type WriteView =
  | { kind: "live"; token: string; busyButton?: "primary" | "secondary"; otherBusy: boolean }
  | { kind: "failed"; token: string | undefined; errorText: string | undefined; busyButton?: "primary" | "secondary"; otherBusy: boolean }
  | { kind: "unknown"; token: string | undefined; busyButton?: "primary" | "secondary"; otherBusy: boolean }
  | { kind: "sent"; atMs: number }
  | { kind: "closed"; label: string }
  | { kind: "expired" };

/** 이 카드 뒤에 온, 같은 쓰기의 가장 나중 결과 (없으면 undefined) */
export function latestResult(state: ChatState, itemKey: string, writeId: string): WriteResult | undefined {
  const index = state.items.findIndex((item) => item.key === itemKey);
  let found: WriteResult | undefined;
  for (const later of state.items.slice(index + 1)) {
    if (later.kind === "user" || later.event.type !== "write_result" || later.event.result.writeId !== writeId) continue;
    // 새 토큰이 없는 실패, 결과 모름 응답(같은 토큰을 다시 물은 응답 등)이 이미 가진 새 토큰을 덮어 "다시 만들기"를 없애지 않게 한다. 보냄은 늘 이긴다
    if (found?.consentToken !== undefined && later.event.result.consentToken === undefined && later.event.result.state !== "sent") continue;
    found = later.event.result;
  }
  return found;
}

export function writeView(state: ChatState, itemKey: string, card: WriteCard): WriteView {
  const life = cardLife(state, itemKey);
  const result = latestResult(state, itemKey, card.writeId);
  const busy: { busyButton?: "primary" | "secondary" } =
    life.busyButton === "primary" ? { busyButton: "primary" } : life.busyButton === "secondary" ? { busyButton: "secondary" } : {};
  const otherBusy = life.otherBusy;
  if (result?.state === "sent") return { kind: "sent", atMs: result.atMs };
  // 누른 글이 남은 채 씀: 고칠래, 그만, 알겠어 (결과 뒤에 눌렀어도 마지막 누름이 이긴다)
  if (life.life === "used" && life.pressedLabel !== undefined) return { kind: "closed", label: life.pressedLabel };
  if (life.life === "expired") return { kind: "expired" };
  if (result?.state === "failed") return { kind: "failed", token: result.consentToken, errorText: result.errorText, ...busy, otherBusy };
  if (result?.state === "unknown") return { kind: "unknown", token: result.consentToken, ...busy, otherBusy };
  return { kind: "live", token: card.consentToken, ...busy, otherBusy };
}
