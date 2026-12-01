import type { ConfirmCard } from "@yongi/shared";
import { ConfirmCard as ConfirmCardView } from "@yongi/ui";
import { useCardProps } from "../hooks/use-card-props";
import { cardBody } from "./CardBody";

/**
 * 확인 토큰이 있는 카드 (결제, 전화, 한도: confirm.md, over-limit.md, no-funds-resume.md의 이어하기 카드).
 * 한 컨테이너가 카드 하나. 버튼은 서버가 준 `CardAction`을 `useCardAction`이 실행한다 (confirm이면 확인 토큰을 그대로 돌려보낸다).
 */
export function ConsentCardContainer({ itemKey, card }: { itemKey: string; card: ConfirmCard }) {
  const props = useCardProps(itemKey, card);
  return <ConfirmCardView {...props}>{cardBody(card)}</ConfirmCardView>;
}
