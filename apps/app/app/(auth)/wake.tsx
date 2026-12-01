// design: Wake.dc.html 2026-11-30b
// design: Waking.dc.html 2026-11-30b
import { WakeContainer } from "../../features/onboarding/containers/WakeContainer";

/** 깨우기 전(Wake)과 승인 기다림(Waking)은 같은 화면이다 (컨테이너의 진행 중 표시가 가른다). */
export default function WakeRoute() {
  return <WakeContainer />;
}
