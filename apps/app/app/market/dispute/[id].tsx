// design: DisputeSheet.dc.html 2026-11-30b
import { useLocalSearchParams } from "expo-router";
import { DisputeSheetContainer } from "../../../features/market/containers/DisputeSheetContainer";

/** 중고 이의 걸기 시트 (formSheet). 조립만. */
export default function DisputeSheetRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DisputeSheetContainer id={id} />;
}
