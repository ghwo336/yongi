import { View } from "react-native";
import type { UiIconName } from "../Icon/Icon.paths";
import { color } from "../../tokens";
import { Icon } from "../Icon";
import { useYongiTheme } from "../theme";
import { ICON_IN_BOX, ICON_IN_BOX_LARGE, styles } from "./IconBox.styles";

export type IconBoxProps = {
  icon: UiIconName;
  tone?: "white" | "gray" | "accent";
  /** 48은 시트 머리 (PhotoCameraDenied: 모서리 14, 아이콘 24) */
  size?: 36 | 40 | 44 | 48;
};

/** 둥근 사각 상자 안 아이콘. 행 앞머리, 카드 머리. 장식이라 접근성에서 숨긴다. */
export function IconBox({ icon, tone = "gray", size = 40 }: IconBoxProps) {
  const theme = useYongiTheme();
  const background = tone === "white" ? color.bg : tone === "gray" ? color.surface : theme.accentTint;
  return (
    <View
      testID="icon-box"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size, backgroundColor: background }, size === 48 ? styles.large : null]}
    >
      <Icon name={icon} size={size === 48 ? ICON_IN_BOX_LARGE : ICON_IN_BOX} color={tone === "accent" ? "accent" : "ink"} />
    </View>
  );
}
