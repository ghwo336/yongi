// design: MarketWithdrawStates.dc.html 2026-12-11b
import { useLocalSearchParams } from "expo-router";
import { WithdrawSheetContainer } from "../../../features/errands/containers/WithdrawSheetContainer";

/** 중고 매물 내리기, 구하기 그만두기 확인 시트 (formSheet, DR-112). 조립만. */
export default function WithdrawRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <WithdrawSheetContainer id={id} />;
}
