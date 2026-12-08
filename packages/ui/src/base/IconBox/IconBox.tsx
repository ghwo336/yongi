import { View } from "react-native";
import type { UiIconName } from "../Icon/Icon.paths";
import { color } from "../../tokens";
import { Icon } from "../Icon";
import { useYongiTheme } from "../theme";
import { ICON_IN_BOX, styles } from "./IconBox.styles";

export type IconBoxProps = {
  icon: UiIconName;
  tone?: "white" | "gray" | "accent";
  size?: 36 | 40 | 44;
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
      style={[styles.box, { width: size, height: size, backgroundColor: background }]}
    >
      <Icon name={icon} size={ICON_IN_BOX} color={tone === "accent" ? "accent" : "ink"} />
    </View>
  );
}
