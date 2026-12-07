// design: Home.dc.html 2026-11-30b
// design: Offline.dc.html 2026-11-30b
// design: OfflinePaid.dc.html 2026-11-30b
// design: AskCard.dc.html 2026-12-07
// design: Checking.dc.html 2026-12-07
// design: StoreConfirmed.dc.html 2026-12-07
import { ChatHeaderContainer } from "../../features/chat/containers/ChatHeaderContainer";
import { OfflineBannerContainer } from "../../features/chat/containers/OfflineBannerContainer";
import { ChatScreenContainer } from "../../features/chat/containers/ChatScreenContainer";
import { ChatThreadContainer } from "../../features/chat/containers/ChatThreadContainer";
import { ComposerContainer } from "../../features/chat/containers/ComposerContainer";

/** 대화 탭: 머리, 목록, 입력창 (home.md 부품 트리 순서). 메뉴바는 탭 틀이 둔다. */
export default function ChatRoute() {
  return (
    <ChatScreenContainer>
      <ChatHeaderContainer />
      <OfflineBannerContainer />
      <ChatThreadContainer />
      <ComposerContainer />
    </ChatScreenContainer>
  );
}
