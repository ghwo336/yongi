import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { PressableScale } from "../../press";
import { DOT_OPACITY, HEIGHT, RADIUS, styles } from "./BlockButton.styles";

export type BlockButtonProps = {
  label: string;
  /** inverse, inverseOutline: 어두운 바탕 위 (용이 소개 영상 끝, IntroVideoStates 보드 DR-113). inverse는 흰 바탕 ink 글, inverseOutline은 흰 테두리 1.5 (흰 0.7) 흰 글 */
  kind?: "primary" | "danger" | "inverse" | "inverseOutline";
  size?: "md" | "sheet";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** 글 왼쪽 그림 (장식, 접근성에서 숨김은 쓰는 쪽이). 글과 사이 6 (DevAnswers1209d "복사했어요": 복사 아이콘 18, 체크 16) */
  leading?: ReactNode;
};

/**
 * 넓은 버튼. 글자 16, 600. 진행 중, 비활성에서는 콜백을 부르지 않는다.
 * 시안 ComponentStates: 비활성은 회색 바탕에 흐린 글, 진행 중은 바탕 그대로에 글 0.7과 점 3개, 누름은 크기 0.97 (DR-91).
 */
export function BlockButton({ label, kind = "primary", size = "md", onPress, disabled, busy, leading }: BlockButtonProps) {
  const inactive = Boolean(disabled || busy);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      style={[
        styles.base,
        styles[kind],
        disabled && !busy ? styles.disabled : null,
        { height: HEIGHT[size], borderRadius: RADIUS[size] },
      ]}
    >
      {kind === "inverseOutline" ? <View testID="block-outline" pointerEvents="none" style={[styles.outline, { borderRadius: RADIUS[size] }]} /> : null}
      {leading !== undefined && leading !== null ? <View style={styles.leading}>{leading}</View> : null}
      <Text style={[styles.label, kind === "inverse" ? styles.labelInverse : null, disabled && !busy ? styles.labelDisabled : null, busy ? styles.labelBusy : null]}>{label}</Text>
      {busy ? (
        <View style={styles.dots}>
          {DOT_OPACITY.map((opacity) => (
            <View key={opacity} testID="block-dot" style={[styles.dot, { opacity }]} />
          ))}
        </View>
      ) : null}
    </PressableScale>
  );
}
