import type { ConfirmCard } from "@yongi/shared";
import { useRouter } from "expo-router";
import type { ConfirmCardProps } from "@yongi/ui";
import { cardStates } from "../../../copy/CardStates";
import { useOnline } from "../../net/use-online";
import { callsServer, useCardAction } from "./use-card-action";
import { useChatState } from "./use-chat-state";
import { cardLife } from "../store/chat-state";
import { emptyChatState } from "../store/chat-state";

/**
 * 확인 카드와 막힘 카드가 같이 쓰는 ConfirmCard props (읽기: 대화 상태의 수명과 busy, 바꾸기: useCardAction).
 * 서버 값(`say`, 버튼 글과 동작, `order`)은 그대로, 수명과 누른 글과 서명 취소 줄은 리듀서에서, 끊김은 서버를 부르는 버튼만 비활성.
 */
export function useCardProps(itemKey: string, card: ConfirmCard, extra: { shared?: string[]; suggestionId?: string; photoIds?: string[] } = {}): Omit<ConfirmCardProps, "children"> {
  const state = useChatState() ?? emptyChatState;
  const online = useOnline();
  const run = useCardAction(card.errandId);
  const router = useRouter();
  const life = cardLife(state, itemKey);

  const button = (which: "primary" | "secondary") => {
    const source = which === "primary" ? card.primary : card.secondary;
    if (!source) return undefined;
    const busy = life.busyButton === which;
    const blocked = (!online && callsServer(source.action)) || life.otherBusy || (life.busyButton !== undefined && !busy);
    return {
      label: source.label,
      busy,
      disabled: blocked,
      onPress: () => void run(source.action, { cardKey: itemKey, button: which, label: source.label, card, ...(extra.shared !== undefined && source.action.do === "confirm" ? { shared: extra.shared } : {}), ...(extra.photoIds !== undefined && source.action.do === "confirm" ? { photoIds: extra.photoIds } : {}), ...(extra.suggestionId !== undefined ? { suggestionId: extra.suggestionId } : {}) }),
    };
  };

  const primary = button("primary");
  const secondary = button("secondary");
  // 주문 카드의 글자 버튼 (DR-70): 옵션 시트를 연다. 서버를 부르는 일이 진행 중이거나 끊김이면 못 누른다 (시트가 서버를 읽는다)
  const textButton =
    card.editOptions !== undefined && card.hasOptions !== false && life.life === "live"
      ? {
          label: card.editOptions.label,
          disabled: !online || life.otherBusy || life.busyButton !== undefined,
          onPress: () => router.push({ pathname: "/errands/[id]/order-options", params: { id: card.errandId, cardKey: itemKey } }),
        }
      : undefined;
  return {
    say: card.say,
    life: life.life,
    ...(life.pressedLabel !== undefined && life.life === "used" ? { usedLabel: life.pressedLabel } : {}),
    ...(life.life === "expired" ? { expiredLabel: cardStates.expiredLabel } : {}),
    ...(life.signCancelled ? { signCancelNote: cardStates.signCancelNote } : {}),
    ...(primary ? { primary } : {}),
    ...(secondary ? { secondary } : {}),
    ...(textButton ? { textButton } : {}),
    ...(card.order !== undefined ? { order: card.order } : {}),
    // 확인 토큰 없는 카드에 버튼이 하나뿐이면 보조 모양 (CallBlocked "알겠어")
    ...(card.action === "none" && primary && !secondary ? { primaryKind: "secondary" as const } : {}),
  };
}
