// design: ConnectNeeded.dc.html 2026-12-07b
import { ConfirmCard as ConfirmCardView, KvRow } from "@yongi/ui";
import type { ConnectCard } from "@yongi/shared";
import { write } from "../../../copy/Write";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";
import { useChatDispatch, useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";

/**
 * 연결 카드 (연결 필요, 만료, 권한 더 필요, 장애: ConnectNeeded, ConnectCardStates 화면 문서). 글은 서버가 쓴 그대로.
 * "연결하기", "다시 연결", "권한 더 주기"는 구글 동의 창을 연다 (`connect`: 권한 더 주기는 `level: read_write`로 calendar.events만 더 요청).
 * 창이 떠 있는 동안 busy, 닫거나 실패하면 카드 그대로 busy만 푼다. "다음에"는 서버를 부르지 않고 카드를 씀으로 접는다.
 */
export function ConnectCardContainer({ itemKey, card }: { itemKey: string; card: ConnectCard }) {
  const state = useChatState() ?? emptyChatState;
  const online = useOnline();
  const dispatch = useChatDispatch();
  const run = useCardAction(card.cardId);
  const life = cardLife(state, itemKey);

  const busy = life.busyButton === "primary";
  const primary = {
    label: card.primaryLabel,
    busy,
    disabled: !online || life.otherBusy,
    onPress: () => void run({ do: "connect", serviceId: card.serviceId, ...(card.level !== undefined ? { level: card.level } : {}) }, { cardKey: itemKey, button: "primary", label: write.connected }),
  };
  const secondary = {
    label: card.secondaryLabel,
    disabled: busy || life.otherBusy,
    onPress: () => {
      dispatch({ type: "pressed", key: itemKey, errandId: card.cardId, button: "secondary", label: card.secondaryLabel, busy: false });
      dispatch({ type: "pressEnd", key: itemKey, outcome: "used" });
    },
  };
  return (
    <ConfirmCardView
      say={card.say}
      life={life.life}
      {...(life.pressedLabel !== undefined && life.life === "used" ? { usedLabel: life.pressedLabel } : {})}
      primary={primary}
      secondary={secondary}
    >
      {card.lines.length > 0 ? card.lines.map((line) => <KvRow key={line.label} label={line.label} value={line.value} />) : null}
    </ConfirmCardView>
  );
}
