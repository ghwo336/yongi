// design: Errands.dc.html 2026-11-30b
import { ErrandListContainer } from "../../features/errands/containers/ErrandListContainer";

/** 심부름 내역 탭 (Errands, ErrandsEmpty, ErrandsTabEmpty, StateLoading, StateFail 갈래는 컨테이너 안). 조립만. */
export default function ErrandsRoute() {
  return <ErrandListContainer />;
}
