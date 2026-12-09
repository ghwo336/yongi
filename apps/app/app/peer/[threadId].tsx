// design: PeerThread.dc.html 2026-12-08e
// design: PeerThreadAgreed.dc.html 2026-12-08e
import { useLocalSearchParams } from "expo-router";
import { PeerThreadContainer } from "../../features/peers/containers/PeerThreadContainer";

/** 용이끼리 이야기 화면 (PeerThread, PeerThreadAgreed). 조립만: 컨테이너를 놓고 파라미터를 넘긴다. */
export default function PeerThreadRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <PeerThreadContainer threadId={threadId} />;
}
