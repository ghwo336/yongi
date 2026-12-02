import type { CallTarget } from "../../calls/calls.service";
import type { ShareKey } from "../../calls/share-catalog";
import type { ConfirmCard } from "@yongi/shared";
import type { ToolDeps } from "./tool";

/** 한 줄 글로 (줄바꿈, 따옴표, 꺾쇠 없애고 길이 줄임). 이 글은 확인 카드와 통화 계획에 들어간다. */
export const oneLine = (text: string, max: number): string => text.replace(/[\r\n\t"'`<>{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * 전화 심부름 하나와 그 확인 카드를 만든다 (draft_call과 예약의 전화 확인 길이 같이 쓴다). 걸지는 않는다: 확인 토큰을 눌러야 건다.
 * `parentId`는 이 전화가 이어줄 심부름(전화로 자리를 확인한 뒤 보증금 카드를 낼 예약)이다.
 */
export async function createCallErrand(
  deps: ToolDeps,
  ctx: { userId: string },
  target: CallTarget,
  input: { placeRef: string; purpose: string; questions: string[]; share?: { key: ShareKey; value: string }[]; parentId?: string },
): Promise<{ errandId: string; card: ConfirmCard }> {
  const questions = input.questions.map((text, i) => ({ id: "q" + (i + 1), text: oneLine(text, 100) })).filter((q) => q.text !== "");
  const stored = {
    call: {
      placeRef: input.placeRef,
      numberId: target.numberId,
      label: target.label,
      numberDisplay: target.numberDisplay,
      mode: target.purpose === "refund" ? ("support" as const) : ("shop" as const),
      purpose: oneLine(input.purpose, 100),
      questions,
      ...((input.share ?? []).length === 0 ? {} : { share: deps.calls.sealShare(input.share ?? []) }),
      handoff: await deps.calls.handoffAvailable(ctx.userId),
    },
  };
  const created = await deps.errands.create({ userId: ctx.userId, kind: target.purpose === "refund" ? "call_refund" : "call_shop", quote: stored, source: "server", ...(input.parentId === undefined ? {} : { parentId: input.parentId }) });
  await deps.errands.applyEvent(created.id, { type: "card_issued", source: "server" });
  const card = await deps.cards.callConfirm(await deps.errands.get(ctx.userId, created.id));
  return { errandId: created.id, card };
}
