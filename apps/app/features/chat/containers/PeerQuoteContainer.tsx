// design: AskSellerQuote.dc.html 2026-12-09f
// design: DevAnswers1209f.dc.html 2026-12-09f
import { nameForms } from "@yongi/shared";
import type { StoredChatEvent } from "@yongi/shared";
import { QuoteCard } from "@yongi/ui";
import { peerQuote } from "../../../copy/PeerQuote";
import { fill } from "../../../lib/fill";
import { useChatNavStore } from "../store/chat-nav-store";
import { useDraftStore } from "../store/draft-store";
import { usePhotoTrayStore } from "../store/photo-tray-store";

type PeerQuoteEvent = Extract<StoredChatEvent, { type: "peer_question" }>;

/**
 * 상대 용이의 물음 인용 카드 (DR-102). "답하기"를 누르면 입력칸 위에 "{상대}에게 답하는 중" 띠를 켜고 입력칸에 초점을 준다 (키보드).
 * 상태는 서버가 준다(`event.status`: open, answered, closed, DR-105). 이 세션에서 내가 답했거나(`answered`: 내 말 중 이 물음의 `replyTo`가 있다) 닫힌 물음에 답했다가 거절당했으면(`closed`) 그쪽이 먼저다.
 * answered는 버튼 자리가 "답을 {상대}에게 전했어요", closed는 "물음이 닫혔어요. 답하지 않아도 돼요" (둘 다 "답하기" 없음).
 * 띠를 켠 상태로 보낸 말만 상대에게 간다 (ComposerContainer). 다른 물음에 답하는 중이었으면 이 물음으로 바뀐다.
 */
export function PeerQuoteContainer({ event, answered, closed = false }: { event: PeerQuoteEvent; answered: boolean; closed?: boolean }) {
  const setReplyTo = useDraftStore((store) => store.setReplyTo);
  const status = answered ? "answered" : closed ? "closed" : event.status;
  return (
    <QuoteCard
      head={fill(peerQuote.headTemplate, { subject: nameForms(event.peerName).subject, item: event.itemTitle })}
      peerSpecies={event.peerSpecies}
      text={event.text}
      replyLabel={peerQuote.replyLabel}
      onReply={() => {
        // 답은 글만 상대에게 간다: 미리 보기에 올려 둔 사진은 비운다 (보낸 사진이 아니라서 되돌리지 않는다)
        usePhotoTrayStore.getState().clear();
        setReplyTo({ questionId: event.questionId, peerName: event.peerName });
        useChatNavStore.getState().requestComposerFocus();
      }}
      status={status}
      {...(status === "answered" ? { statusLabel: fill(peerQuote.answeredTemplate, { name: event.peerName }) } : status === "closed" ? { statusLabel: peerQuote.closedTail } : {})}
    />
  );
}
