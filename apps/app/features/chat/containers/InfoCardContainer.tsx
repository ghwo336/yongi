import type { ConfirmCard } from "@yongi/shared";
import { CardView } from "./CardView";

/**
 * 확인 토큰이 없는 카드 (`action: 'none'`): 막힘 카드 전부(체인 막힘 코드 모두, 잔액 부족 포함), 결과 카드 (blocked.md,
 * blocked-more.md, blocked-more-2.md, no-funds.md). 앱은 코드를 보고 모양을 고르지 않는다: 글과 버튼은 서버,
 * 버튼 동작은 `useCardAction` (open, decline, resume, unpause 등).
 */
export function InfoCardContainer({ itemKey, card }: { itemKey: string; card: ConfirmCard }) {
  return <CardView key={card.consentToken ?? itemKey} itemKey={itemKey} card={card} />;
}
