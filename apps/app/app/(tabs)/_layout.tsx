import { useRouter, useSegments } from "expo-router";
import { TabList, TabSlot, TabTrigger, Tabs } from "expo-router/ui";
import { useEffect, useRef } from "react";
import { ChatTabBarContainer } from "../../features/chat/containers/ChatTabBarContainer";
import { TabPagerScene, TabPagerSync } from "../../features/layout/tab-pager/pager-context";
import { TabPager } from "../../features/layout/tab-pager/TabPager";
import { emitTabRepress } from "../../features/layout/tab-press";
import { useTabsBack } from "../../features/layout/use-tabs-back";
import { useErrandSync } from "../../features/chat/hooks/use-errand-sync";
import { usePeerSync } from "../../features/peers/hooks/use-peers";
import { useResultHaptics } from "../../features/chat/hooks/use-result-haptics";

const ROUTE_OF = { chat: "index", errands: "errands", peers: "peers", perms: "perms", me: "me" } as const;
const HREF_OF = { chat: "/", errands: "/errands", peers: "/peers", perms: "/perms", me: "/me" } as const;
type TabKey = keyof typeof ROUTE_OF;
const TAB_ORDER = Object.keys(ROUTE_OF) as TabKey[];
const TAB_OF = (route: string | undefined): TabKey => TAB_ORDER.find((tab) => ROUTE_OF[tab] === (route ?? "index")) ?? "chat";

/** 메뉴바: 지금 탭은 주소에서 읽고, 누르면 그 탭 주소로 간다. 지금 탭을 다시 누르면 그 탭이 맨 위(대화는 맨 아래)로 스크롤한다. */
function TabBarHost() {
  const router = useRouter();
  const segments = useSegments() as string[];
  // 탭 위에 다른 화면이 쌓여 있는 동안은 마지막으로 본 탭을 그대로 둔다
  const last = useRef<TabKey>("chat");
  if (segments[0] === "(tabs)") last.current = TAB_OF(segments[1]);
  const active = last.current;
  // 옆 탭은 첫 그리기 뒤 미리 그려 둔다 (밀 때 옆 탭이 이미 있어야 한다)
  useEffect(() => {
    const timer = setTimeout(() => TAB_ORDER.filter((tab) => tab !== last.current).forEach((tab) => router.prefetch(HREF_OF[tab])), 400);
    return () => clearTimeout(timer);
  }, [router]);
  return (
    <>
      <TabPagerSync index={TAB_ORDER.indexOf(active)} go={(next) => router.navigate(HREF_OF[TAB_ORDER[next] ?? "chat"])} />
      <ChatTabBarContainer
        active={active}
        onSelect={(tab) => {
          if (tab === active) {
            emitTabRepress(tab);
            return;
          }
          router.navigate(HREF_OF[tab]);
        }}
      />
    </>
  );
}

/**
 * 탭 틀: 떠 있는 메뉴바, 결과 진동(한 곳), 스트림 사건으로 읽기 캐시 맞추기. 
 * 탭 내용은 좌우 밀기 틀(TabPager, DR-87)이 감싼다. 기본 Tabs는 안 보이는 탭을 숨겨(display none) 밀 때 옆 탭을 보여 줄 수 없어
 * expo-router/ui의 TabSlot으로 다섯 화면을 모두 붙여 두고 화면마다 위치를 옮긴다. 주소는 그대로 (/, /errands, /peers, /perms, /me).
 */
export default function TabsLayout() {
  useResultHaptics();
  useErrandSync();
  usePeerSync();
  useTabsBack();
  return (
    <TabPager count={TAB_ORDER.length}>
      <Tabs>
        <TabSlot detachInactiveScreens={false} renderFn={(descriptor, { index, isFocused }) => <TabPagerScene key={descriptor.route.key} index={index} focused={isFocused}>{descriptor.render()}</TabPagerScene>} />
        <TabList style={{ display: "none" }}>
          {TAB_ORDER.map((tab) => (
            <TabTrigger key={tab} name={ROUTE_OF[tab]} href={HREF_OF[tab]} />
          ))}
        </TabList>
        <TabBarHost />
      </Tabs>
    </TabPager>
  );
}
