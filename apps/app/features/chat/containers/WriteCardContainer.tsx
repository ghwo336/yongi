// design: WriteConfirm.dc.html 2026-12-07b
// design: PhotoToCalendar.dc.html 2026-12-08c
import { WriteCard as WriteCardView } from "@yongi/ui";
import type { WriteCard } from "@yongi/shared";
import { formatKstTime } from "@yongi/shared";
import { photos } from "../../../copy/Photos";
import { write } from "../../../copy/Write";
import { fill } from "../../../lib/fill";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";
import { useChatState } from "../hooks/use-chat-state";
import { emptyChatState } from "../store/chat-state";
import { writeView } from "../store/write-state";

/**
 * 쓰기 확인 카드 하나 (일정 만들기, WriteConfirm 화면 문서). 글은 서버가 정규화한 내용에서 만든 것 그대로 (머리, 용이 말, 줄, 아래 줄, 실패 글).
 * 누름은 `useCardAction`의 `write_confirm`, `write_decline`: 확인은 토큰만 보내고 서버가 저장된 내용으로 쓴다. 누른 버튼 하나만 busy, 다른 버튼은 비활성,
 * 끊김이면 비활성. 자동 재시도는 없다 (실패, 결과 모름 뒤 다시 하려면 사람이 눌러야 하고 같은 writeId다).
 * 모양 상태(수명, 결과)는 `writeView`가 대화 상태에서 정한다.
 */
export function WriteCardContainer({ itemKey, card }: { itemKey: string; card: WriteCard }) {
  const state = useChatState() ?? emptyChatState;
  const online = useOnline();
  const run = useCardAction(card.writeId);
  const view = writeView(state, itemKey, card);

  const press = (button: "primary" | "secondary", label: string, action: Parameters<typeof run>[0], token?: string) => () =>
    void run(action, { cardKey: itemKey, button, label, ...(token !== undefined ? { card: { consentToken: token } } : {}) });
  /** 서버를 부르는 버튼: 끊김, 다른 버튼 진행 중이면 비활성 */
  const button = (kind: "primary" | "secondary", label: string, action: Parameters<typeof run>[0], token?: string) => {
    const busyButton = "busyButton" in view ? view.busyButton : undefined;
    const otherBusy = "otherBusy" in view ? view.otherBusy : false;
    return { label, busy: busyButton === kind, disabled: !online || otherBusy || (busyButton !== undefined && busyButton !== kind), onPress: press(kind, label, action, token) };
  };
  const base = { service: { icon: card.service.icon, label: card.service.label }, say: card.say, fields: card.fields, foot: card.foot, ...(card.body !== undefined ? { body: card.body } : {}), ...(card.source === "photo" ? { sourceNote: photos.sourceNote } : {}), ...(card.recipients !== undefined ? { recipients: card.recipients } : {}) };

  switch (view.kind) {
    case "sent":
      return <WriteCardView {...base} life="used" usedLabel={fill(write.sentTemplate, { time: formatKstTime(view.atMs) })} />;
    case "closed":
      return <WriteCardView {...base} life="used" usedLabel={view.label} />;
    case "expired":
      return <WriteCardView {...base} life="expired" expiredLabel={write.expiredLabel} />;
    case "failed":
      // 서비스가 받지 않았다: 빨강 줄과 "다시 만들기"(같은 writeId, 새 토큰, 사람이 누를 때만) / "그만"
      return (
        <WriteCardView
          {...base}
          life="live"
          {...(view.errorText !== undefined ? { error: view.errorText } : {})}
          {...(view.token !== undefined ? { primary: button("primary", write.retry, { do: "write_confirm" }, view.token) } : {})}
          secondary={button("secondary", write.stop, { do: "write_decline" })}
        />
      );
    case "unknown":
      // 보냈는지 모른다: 실패로 단정하지 않는다. 캘린더는 같은 writeId로 다시 만들 수 있다 (일정 id가 같아 두 번 들어가지 않는다)
      return (
        <WriteCardView
          {...base}
          life="unknown"
          unknownLabel={write.unknownLabel}
          {...(view.token !== undefined ? { primary: button("primary", write.retry, { do: "write_confirm" }, view.token) } : {})}
          secondary={button("secondary", write.gotIt, { do: "write_decline" })}
        />
      );
    case "live":
      return (
        <WriteCardView
          {...base}
          life="live"
          primary={button("primary", card.primaryLabel ?? "만들기", { do: "write_confirm" }, view.token)}
          secondary={button("secondary", write.edit, { do: "write_decline", reason: "edit" })}
        />
      );
  }
}
