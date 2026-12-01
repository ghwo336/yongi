import { useContext } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { Species } from "@yongi/shared";
import { Icon } from "../../base/Icon";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { AVATAR, MENU_ICON, MENU_ICON_STROKE, MENU_TOP_OFFSET, styles } from "./ChatHeader.styles";

export type ChatHeaderProps = {
  name: string;
  species: Species;
  menuLabel: string;
  onMenu?: () => void;
};

/** 대화 화면 머리: 왼쪽 메뉴 버튼(두 줄 아이콘), 테두리 원 용이(56), 겹친 이름 알약. 메뉴 버튼은 대화 메뉴 시트를 연다. */
export function ChatHeader({ name, species, menuLabel, onMenu }: ChatHeaderProps) {
  const insets = useContext(SafeAreaInsetsContext);
  const top = insets?.top ?? 0;
  return (
    <View testID="chat-header" style={[styles.header, { paddingTop: top }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={menuLabel}
        disabled={!onMenu}
        accessibilityState={{ disabled: !onMenu }}
        onPress={onMenu}
        style={[styles.menu, { top: top + MENU_TOP_OFFSET }]}
      >
        <Icon name="menu" size={MENU_ICON} strokeWidth={MENU_ICON_STROKE} />
      </Pressable>
      <YongiAvatar species={species} size={AVATAR} backdrop="ring" />
      <View style={styles.name}>
        <Text style={styles.nameText}>{name}</Text>
      </View>
    </View>
  );
}
