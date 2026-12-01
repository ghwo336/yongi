import { useEffect } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import { Text } from "../../Text";
import type { IconName } from "@yongi/shared";
import { size } from "../../tokens";
import { Icon } from "../Icon";
import { styles } from "./Banner.styles";

export type BannerProps = {
  icon?: IconName;
  text: string;
};

/** 화면 위 검정 띠 한 줄. 나타날 때 iOS는 announce, Android는 live region으로 읽는다. */
export function Banner({ icon, text }: BannerProps) {
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return (
    <View testID="banner" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.banner}>
      {icon ? <Icon name={icon} size={size.icon[3]} color="bg" /> : null}
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}
