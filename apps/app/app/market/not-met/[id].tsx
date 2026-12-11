// design: DevAnswers1210.dc.html 2026-12-10
// design: MarketWithdrawStates.dc.html 2026-12-11b
import { useLocalSearchParams } from "expo-router";
import { NotMetSheetContainer } from "../../../features/market/containers/NotMetSheetContainer";

/** 판매자 "못 만났어" 시트 (formSheet, Y-40, DR-107): 다시 잡기 또는 거래 접기. 조립만. */
export default function NotMetSheetRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <NotMetSheetContainer id={id} />;
}
