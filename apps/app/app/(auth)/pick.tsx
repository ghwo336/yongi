// design: Pick.dc.html 2026-11-30b
// design: PickGate.dc.html 2026-11-30b
import { PickContainer } from "../../features/onboarding/containers/PickContainer";

/** 뒤로 갈 곳이 있으면 Pick, 게이트로 바로 왔으면 PickGate (컨테이너가 `router.canGoBack()`으로 가른다). */
export default function PickRoute() {
  return <PickContainer />;
}
