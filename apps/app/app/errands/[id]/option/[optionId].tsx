// design: ReserveDetail.dc.html 2026-12-07
// design: TrainDetail.dc.html 2026-12-07
import { useLocalSearchParams } from "expo-router";
import { OptionDetailSheetContainer } from "../../../../features/chat/containers/OptionDetailSheetContainer";

/** 후보 세부 시트 (formSheet, DR-63). 식당과 열차가 같은 길이고 글은 서버가 쓴다. 조립만. */
export default function OptionDetailRoute() {
  const { id, optionId, cardKey, label } = useLocalSearchParams<{ id: string; optionId: string; cardKey: string; label: string }>();
  return <OptionDetailSheetContainer errandId={id} optionId={optionId} cardKey={cardKey} label={label} />;
}
