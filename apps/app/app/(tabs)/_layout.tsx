import { Tabs } from "expo-router";
import { ChatTabBarContainer } from "../../features/chat/containers/ChatTabBarContainer";

/** 탭 틀: 떠 있는 메뉴바만 둔다. 단계 1은 대화 탭 하나 (useResultHaptics는 결과 사건이 생기는 1b). */
export default function TabsLayout() {
  return (
    <Tabs tabBar={() => <ChatTabBarContainer />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
    </Tabs>
  );
}
