import { useContext } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { HELPER_SIZE, LOCK_ICON, styles } from "./WebTopBar.styles";

export type WebTopBarProps = {
  closeLabel: string;
  host: string;
  species: Species;
  helping: string;
  privacy: string;
  onClose: () => void;
};

/** 폰 안 웹뷰 위 틀. 위 안전 영역은 이 부품이 맡는다. 끝내기 버튼, 주소(header), 돕는 중 안내 두 줄 순서로 읽힌다. */
export function WebTopBar({ closeLabel, host, species, helping, privacy, onClose }: WebTopBarProps) {
  const insets = useContext(SafeAreaInsetsContext);
  return (
    <View testID="web-top-bar" style={[styles.bar, { paddingTop: insets?.top ?? 0 }]}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={styles.close}>
          <Text style={styles.closeLabel}>{closeLabel}</Text>
        </Pressable>
        <View style={styles.center}>
          <Icon name="lock" size={LOCK_ICON} color="muted" />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.host}>
            {host}
          </Text>
        </View>
        <View style={styles.side} />
      </View>
      <View testID="web-top-bar-notice" accessible accessibilityLabel={`${helping}, ${privacy}`} style={styles.notice}>
        <YongiAvatar species={species} size={HELPER_SIZE} />
        <View style={styles.noticeTexts}>
          <Text style={styles.helping}>{helping}</Text>
          <Text style={styles.privacy}>{privacy}</Text>
        </View>
      </View>
    </View>
  );
}
