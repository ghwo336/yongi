import { Tabs } from "expo-router";
import { ChatTabBarContainer } from "../../features/chat/containers/ChatTabBarContainer";
import { emitTabRepress } from "../../features/layout/tab-press";
import { useTabsBack } from "../../features/layout/use-tabs-back";
import { useErrandSync } from "../../features/chat/hooks/use-errand-sync";
import { useResultHaptics } from "../../features/chat/hooks/use-result-haptics";

const ROUTE_OF = { chat: "index", errands: "errands", perms: "perms", me: "me" } as const;
type TabKey = keyof typeof ROUTE_OF;
const TAB_OF = (route: string | undefined): TabKey => (Object.keys(ROUTE_OF) as TabKey[]).find((tab) => ROUTE_OF[tab] === route) ?? "chat";

/** 탭 틀: 떠 있는 메뉴바, 결과 진동(한 곳), 스트림 사건으로 읽기 캐시 맞추기. 내 권한과 나 탭은 화면이 생기는 단계에서 더한다. */
export default function TabsLayout() {
  useResultHaptics();
  useErrandSync();
  useTabsBack();
  return (
    <Tabs
      tabBar={(props) => (
        <ChatTabBarContainer active={TAB_OF(props.state.routes[props.state.index]?.name)} onSelect={(tab) => {
            // 지금 탭을 다시 누르면 그 탭이 맨 위(대화는 맨 아래)로 스크롤한다
            if (tab === TAB_OF(props.state.routes[props.state.index]?.name)) {
              emitTabRepress(tab);
              return;
            }
            const route = props.state.routes.find((candidate) => candidate.name === ROUTE_OF[tab]);
            if (route) props.navigateToTab(route.key);
          }}
        />
      )}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="errands" />
      <Tabs.Screen name="perms" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
