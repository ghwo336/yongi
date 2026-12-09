import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./ChoiceRow.styles";

export type ChoiceRowProps = {
  label: string;
  /** 오른쪽 굵은 글 (서버가 쓴 값 글) */
  price: string;
  /** 값 아래 작은 글 (남은 자리, 매진). 없으면 한 줄 */
  note?: string;
  selected: boolean;
  disabled?: boolean;
  /** 매진 (DR-70, DevAnswers1209d): 동그라미와 글이 chevron 색, 값 자리에 `value`("매진"), 아래 글 없음, 누름 없음. 읽기 "특실, 매진, 고를 수 없음" (`hint`는 "고를 수 없음"). 글은 쓰는 쪽이 준다 */
  soldOut?: { value: string; hint: string };
  onPress: () => void;
};

/**
 * 값과 함께 고르는 한 줄 (TrainDetail 보드의 좌석 등급). 고르면 검은 바탕에 흰 글. 묶음(radiogroup)은 쓰는 쪽이 만든다.
 * 값 글은 이 부품이 만들지 않는다 (숫자를 모른다).
 */
export function ChoiceRow({ label, price, note, selected, disabled, soldOut, onPress }: ChoiceRowProps) {
  const off = soldOut !== undefined;
  const shownPrice = soldOut !== undefined ? soldOut.value : price;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={soldOut !== undefined ? label + ", " + soldOut.value + ", " + soldOut.hint : [label, price, note].filter(Boolean).join(", ")}
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) || off }}
      disabled={disabled || off}
      onPress={off ? undefined : onPress}
      style={[styles.row, selected ? styles.rowSelected : styles.rowIdle]}
    >
      <View style={[styles.circle, selected ? styles.circleSelected : null, off ? styles.circleOff : null]}>{selected ? <View testID="choice-dot" style={styles.dot} /> : null}</View>
      <Text style={[styles.label, selected ? styles.onInk : off ? styles.soldOutText : disabled ? styles.mutedText : null]}>{label}</Text>
      <View style={styles.right}>
        <Text style={[styles.price, selected ? styles.onInk : off ? styles.soldOutText : disabled ? styles.mutedText : null]}>{shownPrice}</Text>
        {note && !off ? <Text style={[styles.note, selected ? styles.onInk : null]}>{note}</Text> : null}
      </View>
    </Pressable>
  );
}
