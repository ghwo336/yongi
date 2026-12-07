// design: Detail.dc.html 2026-11-30b
// design: TrainTicket.dc.html 2026-11-30b
// design: DetailRefund.dc.html 2026-12-07
import { useLocalSearchParams } from "expo-router";
import { ErrandDetailContainer } from "../../features/errands/containers/ErrandDetailContainer";

/** 심부름 상세 (Detail, TrainTicket 갈래는 그 단계에서). 조립만: 컨테이너를 놓고 파라미터를 넘긴다. */
export default function ErrandDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ErrandDetailContainer id={id} />;
}
