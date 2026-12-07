// design: Cancel.dc.html 2026-11-30b
// design: CancelLate.dc.html 2026-12-07
import { useLocalSearchParams } from "expo-router";
import { CancelSheetContainer } from "../../../features/errands/containers/CancelSheetContainer";

/** 예약 취소 시트 (formSheet). 조립만. */
export default function CancelRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CancelSheetContainer id={id} />;
}
