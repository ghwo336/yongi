// design: OrderDetail.dc.html 2026-12-07
import { useLocalSearchParams } from "expo-router";
import { OrderDetailSheetContainer } from "../../../features/chat/containers/OrderDetailSheetContainer";

/** 주문 옵션 시트 (formSheet, DR-70). 확인 카드의 "옵션 바꾸기"로 열린다. 글은 서버가 쓴다. 조립만. */
export default function OrderDetailRoute() {
  const { id, cardKey } = useLocalSearchParams<{ id: string; cardKey: string }>();
  return <OrderDetailSheetContainer errandId={id} cardKey={cardKey} />;
}
