import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Icon } from "../Icon";
import { ICON_SIZE, styles } from "./FloatingTabBar.styles";

export type Tab = "chat" | "errands" | "perms" | "me";

export type FloatingTabBarProps = {
  active: Tab;
  onSelect: (tab: Tab) => void;
  labels: Record<Tab, string>;
};

/** 칸 아이콘은 부품 안에 고정 (Icon 문서 메뉴바 네 아이콘) */
const TAB_ICON: Record<Tab, IconName> = { chat: "chat", errands: "errands", perms: "shield", me: "me" };
const TAB_ORDER: Tab[] = ["chat", "errands", "perms", "me"];

/** 화면 아래 떠 있는 메뉴바. 지금 탭은 검정 알약 안 흰 선 아이콘. 키보드가 올라오면 숨긴다. */
export function FloatingTabBar({ active, onSelect, labels }: FloatingTabBarProps) {
  const [keyboardShown, setKeyboardShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardShown(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (keyboardShown) return null;
  return (
    <View testID="floating-tab-bar" style={styles.wrap}>
      <View accessibilityRole="tablist" style={styles.bar}>
        {TAB_ORDER.map((tab) => {
          const selected = tab === active;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityLabel={labels[tab]}
              accessibilityState={{ selected }}
              onPress={() => onSelect(tab)}
              style={[styles.item, selected ? styles.itemActive : null]}
            >
              <Icon name={TAB_ICON[tab]} size={ICON_SIZE} color={selected ? "bg" : "muted"} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
