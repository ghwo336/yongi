import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { STAR, STAR_PATH, STROKE, styles } from "./StarRating.styles";

export type StarRatingProps = {
  value: 0 | 1 | 2 | 3 | 4 | 5;
  onRate: (stars: 1 | 2 | 3 | 4 | 5) => void;
  disabled?: boolean;
  starLabel: (n: number) => string;
};

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * 별 다섯. 누른 별까지 채운다 (중고 상대 평판에만 쓴다).
 * 채운 별은 강조색, 빈 별은 흰 바탕에 chevron 테두리 (MoreStates 보드, DR-42).
 * 별은 보드 크기 30이라 base Icon(최대 26, 채움 없음)으로 못 그려 직접 그린다.
 */
export function StarRating({ value, onRate, disabled, starLabel }: StarRatingProps) {
  const theme = useYongiTheme();
  return (
    <View testID="star-rating" accessibilityRole="radiogroup" style={styles.row}>
      {STARS.map((n) => {
        const filled = n <= value;
        return (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={starLabel(n)}
            accessibilityState={{ checked: n === value, disabled: Boolean(disabled) }}
            disabled={disabled}
            onPress={() => onRate(n)}
            style={styles.cell}
          >
            <Svg width={STAR} height={STAR} viewBox="0 0 24 24" fill={filled ? theme.accent : color.bg} stroke={filled ? theme.accent : color.chevron} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
              <Path d={STAR_PATH} />
            </Svg>
          </Pressable>
        );
      })}
    </View>
  );
}
