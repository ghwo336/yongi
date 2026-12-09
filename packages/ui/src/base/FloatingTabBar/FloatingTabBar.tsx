import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import type { IconName } from "@yongi/shared";
import { color } from "../../tokens";
import { Icon } from "../Icon";
import { useYongiTheme } from "../theme";
import { ICON_SIZE, styles } from "./FloatingTabBar.styles";
import { usePressScale } from "./usePressScale";

export type Tab = "chat" | "errands" | "peers" | "perms" | "me";

export type FloatingTabBarProps = {
  active: Tab;
  onSelect: (tab: Tab) => void;
  labels: Record<Tab, string>;
  /** 이 칸 오른쪽 위에 꽃색 점 (내 확인 필요가 있을 때: 용이끼리 칸). 켜진 칸이면 점 테두리는 ink. */
  badge?: Tab;
  /** 점이 있을 때 그 칸을 읽는 글 ("용이끼리, 확인할 것 있음") */
  badgeLabel?: string;
  /**
   * 칸의 자리를 읽는 글 ("5개 중 2번째"). iOS는 tablist 안 칸의 자리를 스스로 읽지 않아 칸의 접근성 값으로 준다
   * (iOS만. Android는 TalkBack이 tablist 칸의 자리를 읽는다).
   */
  positionLabel?: (position: number, count: number) => string;
};

/** 칸 아이콘은 부품 안에 고정 (Icon 문서 메뉴바 다섯 아이콘) */
const TAB_ICON: Record<Tab, IconName> = { chat: "chat", errands: "errands", peers: "peers", perms: "shield", me: "me" };
const TAB_ORDER: Tab[] = ["chat", "errands", "peers", "perms", "me"];

type SlotProps = { tab: Tab; selected: boolean; label: string; badge: boolean; position?: string; onPress: () => void };

function Slot({ tab, selected, label, badge, position, onPress }: SlotProps) {
  const theme = useYongiTheme();
  const press = usePressScale();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      {...(position !== undefined ? { accessibilityValue: { text: position } } : {})}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      <Animated.View testID={"tab-" + tab} style={[styles.item, selected ? styles.itemActive : null, press.style]}>
        <Icon name={TAB_ICON[tab]} size={ICON_SIZE} color={selected ? "bg" : "muted"} />
        {badge ? <View testID="tab-badge" style={[styles.badge, { backgroundColor: theme.accent, borderColor: selected ? color.ink : color.bg }]} /> : null}
      </Animated.View>
    </Pressable>
  );
}

/** 화면 아래 떠 있는 메뉴바. 지금 탭은 검정 알약 안 흰 선 아이콘. 키보드가 올라오면 숨긴다. */
export function FloatingTabBar({ active, onSelect, labels, badge, badgeLabel, positionLabel }: FloatingTabBarProps) {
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
        {TAB_ORDER.map((tab, index) => (
          <Slot
            key={tab}
            tab={tab}
            selected={tab === active}
            label={tab === badge && badgeLabel ? badgeLabel : labels[tab]}
            badge={tab === badge}
            {...(positionLabel !== undefined && Platform.OS === "ios" ? { position: positionLabel(index + 1, TAB_ORDER.length) } : {})}
            onPress={() => onSelect(tab)}
          />
        ))}
      </View>
    </View>
  );
}
