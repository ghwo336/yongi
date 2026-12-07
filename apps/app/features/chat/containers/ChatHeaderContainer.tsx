import { useRouter } from "expo-router";
import { ChatHeader } from "@yongi/ui";
import { home } from "../../../copy/Home";
import { useMe } from "../../me/hooks/use-me";

/**
 * 대화 머리 (home.md 컨테이너 절). 용이 이름과 종은 GET /me.
 * 메뉴 버튼은 대화 메뉴 시트(`chat-menu`, ChatMenu 보드)를 연다.
 */
export function ChatHeaderContainer() {
  const router = useRouter();
  const me = useMe();
  const user = me.data?.user;
  if (!user?.yongiName || !user.species) return null;
  return <ChatHeader name={user.yongiName} species={user.species} menuLabel={home.menuLabel} onMenu={() => router.push("/chat-menu")} />;
}
