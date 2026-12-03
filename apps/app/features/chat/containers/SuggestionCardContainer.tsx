import type { SuggestionView } from "@yongi/shared";
import { CardView } from "./CardView";

/**
 * 용이가 먼저 거는 말 (Calendar, CalendarConnected, CalendarExpired): 확인 토큰이 없는 카드 (`action: none`).
 * 글, 줄, 상품(offer), 버튼은 서버가 쓴 그대로이고 버튼은 `accept`("잡아 줘"), `dismiss`("괜찮아", "나중에")를 제안 id로 부른다.
 * "다시 연결"(`connect`)은 기기 구글 로그인 창 뒤 교환을 부른다 (`useCardAction`, calendar-expired.md).
 */
export function SuggestionCardContainer({ itemKey, suggestion }: { itemKey: string; suggestion: SuggestionView }) {
  return <CardView key={suggestion.id} itemKey={itemKey} card={suggestion.card} suggestionId={suggestion.id} />;
}
