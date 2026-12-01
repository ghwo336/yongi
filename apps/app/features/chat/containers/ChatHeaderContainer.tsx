import { ChatHeader } from "@yongi/ui";
import { home } from "../../../copy/Home";
import { useMe } from "../../me/hooks/use-me";

/**
 * 대화 머리 (home.md 컨테이너 절). 용이 이름과 종은 GET /me.
 * 메뉴 버튼은 ChatMenu(`chat-menu`)가 단계 1에 없어 `onMenu`를 넘기지 않는다 = 비활성 (Q-36 열림).
 */
export function ChatHeaderContainer() {
  const me = useMe();
  const user = me.data?.user;
  if (!user?.yongiName || !user.species) return null;
  return <ChatHeader name={user.yongiName} species={user.species} menuLabel={home.menuLabel} />;
}
