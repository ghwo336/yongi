import Svg from "react-native-svg";
import type { ColorToken } from "../../tokens";
import { resolveColor, useYongiTheme } from "../theme";
import { ICON_PATHS } from "./Icon.paths";
import type { IconName } from "@yongi/shared";
import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE, ICON_VIEW_BOX } from "./Icon.styles";

export type IconProps = {
  name: IconName;
  /** 28, 30: 용이 소개 영상의 실패 alert, 멈춤 가운데 play (IntroVideoStates 보드, DR-113) */
  size?: 12 | 13 | 14 | 15 | 16 | 18 | 20 | 21 | 22 | 24 | 26 | 28 | 30 | 34;
  color?: ColorToken;
  strokeWidth?: number;
};

/** 선 아이콘 하나. 장식이라 접근성에서 숨긴다 (뜻이 있으면 쓰는 쪽이 라벨을 준다). */
export function Icon({ name, size = DEFAULT_ICON_SIZE, color = "ink", strokeWidth = DEFAULT_ICON_STROKE }: IconProps) {
  const theme = useYongiTheme();
  const Shape = ICON_PATHS[name];
  return (
    <Svg
      testID={`icon-${name}`}
      width={size}
      height={size}
      viewBox={ICON_VIEW_BOX}
      fill="none"
      stroke={resolveColor(color, theme)}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Shape />
    </Svg>
  );
}
