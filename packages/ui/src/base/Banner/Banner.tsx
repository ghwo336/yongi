import { useEffect } from "react";
import { useContext } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../../Text";
import type { IconName } from "@yongi/shared";
import { size } from "../../tokens";
import { Icon } from "../Icon";
import { BAND_HEIGHT, BAND_ICON, styles } from "./Banner.styles";

export type BannerProps = {
  icon?: IconName;
  text: string;
  /**
   * card(기본): 모서리 14 둥근 검정 칸, 왼쪽부터 (Offline 보드).
   * band (DR-67, LoginOffline 보드): 끝에서 끝, 높이 40 + 위 안전 영역, 모서리 없음, 가운데 아이콘 14 + 글 13 / 600.
   * 위 안전 영역만큼 키운다. 자리(맨 위에 붙이기)는 쓰는 쪽이 정한다.
   */
  variant?: "card" | "band";
};

/** 화면 위 검정 띠 한 줄. 나타날 때 iOS는 announce, Android는 live region으로 읽는다. */
export function Banner({ icon, text, variant = "card" }: BannerProps) {
  const insets = useContext(SafeAreaInsetsContext);
  const top = insets?.top ?? 0;
  const band = variant === "band";
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return (
    <View testID="banner" accessibilityRole="alert" accessibilityLiveRegion="polite" style={band ? [styles.band, { paddingTop: top, height: BAND_HEIGHT + top }] : styles.banner}>
      {icon ? <Icon name={icon} size={band ? BAND_ICON : size.icon[3]} color="bg" /> : null}
      <Text style={[styles.text, band ? styles.bandText : null]}>{text}</Text>
    </View>
  );
}
