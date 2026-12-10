import Svg, { Path } from "react-native-svg";
import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { StarRating } from "../StarRating";
import { DONE_STAR, DONE_STROKE, STAR_PATH, styles } from "./RateGroup.styles";

export type RateGroupProps = {
  /** 내가 준 별점. 0이면 아직 안 줬다 (물음 묶음), 1에서 5면 한 줄 묶음 (바꿀 수 없다) */
  value: 0 | 1 | 2 | 3 | 4 | 5;
  /** "별용이와 거래는 어땠어요?" (조사까지 서버가 맞춘 글) */
  question: string;
  /** "별점은 별용이의 평판에 남아요" */
  hint: string;
  /** 매긴 뒤 한 줄의 글: "내 별점" */
  doneLabel: string;
  onRate: (stars: 1 | 2 | 3 | 4 | 5) => void;
  /** 끊김이나 보내는 중: 별을 눌러도 알리지 않는다 */
  disabled?: boolean;
  starLabel: (n: number) => string;
};

/**
 * 내 중고 거래 상세의 별점 묶음 (DR-106). 정산 패널 바로 아래 따로 묶고 (사이 12는 쓰는 쪽), 물음, 별 다섯, 평판 안내를 쌓는다.
 * 매긴 뒤에는 "내 별점" + 작은 별 한 줄로 바뀐다 (채운 별은 강조색, 바꿀 수 없다).
 */
export function RateGroup({ value, question, hint, doneLabel, onRate, disabled, starLabel }: RateGroupProps) {
  const theme = useYongiTheme();
  if (value > 0) {
    return (
      <View testID="rate-group-done" accessible accessibilityLabel={`${doneLabel}, ${starLabel(value)}`} style={styles.done}>
        <Text style={styles.doneLabel}>{doneLabel}</Text>
        <View style={styles.doneStars}>
          {([1, 2, 3, 4, 5] as const).map((n) => {
            const filled = n <= value;
            return (
              <Svg key={n} testID={filled ? "rate-star-filled" : "rate-star-empty"} width={DONE_STAR} height={DONE_STAR} viewBox="0 0 24 24" fill={filled ? theme.accent : "none"} stroke={filled ? theme.accent : color.chevron} strokeWidth={DONE_STROKE} strokeLinecap="round" strokeLinejoin="round">
                <Path d={STAR_PATH} />
              </Svg>
            );
          })}
        </View>
      </View>
    );
  }
  return (
    <View testID="rate-group" style={styles.group}>
      <Text style={styles.question}>{question}</Text>
      <StarRating compact value={value} onRate={onRate} disabled={disabled} starLabel={starLabel} />
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}
