import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { BOX, CHECK, CHECK_STROKE, styles } from "./OptionCheckRow.styles";

export type OptionCheckRowProps = {
  /** 서버가 쓴 옵션 이름 ("곱빼기") */
  label: string;
  /** 서버가 쓴 값 글 ("+1,000원"). 이 부품은 값 글을 만들지 않는다 */
  price: string;
  checked: boolean;
  /** 매진 (ChoiceRow 매진과 같은 모양): 상자와 글이 chevron 색, 값 자리에 `value`("매진"), 누름 없음, 글은 쓰는 쪽이 준다 */
  soldOut?: { value: string; hint: string };
  /** 진행 중 등으로 지금 못 누른다 (모양은 그대로) */
  disabled?: boolean;
  /** 줄 아래 나눔 줄 (마지막 줄만 끈다) */
  divider?: boolean;
  onPress: () => void;
};

/**
 * 값이 붙은 옵션 하나를 켜고 끄는 한 줄 (OrderDetail 보드, DR-70). 묶음은 쓰는 쪽이 만든다 (회색 판 안에 줄을 쌓는다).
 * 읽기: "곱빼기, +1,000원, 켜짐". 매진은 "치즈, 매진, 고를 수 없음".
 */
export function OptionCheckRow({ label, price, checked, soldOut, disabled, divider = true, onPress }: OptionCheckRowProps) {
  const theme = useYongiTheme();
  const off = soldOut !== undefined;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={soldOut !== undefined ? label + ", " + soldOut.value + ", " + soldOut.hint : label + ", " + price}
      accessibilityState={{ checked, disabled: Boolean(disabled) || off }}
      disabled={disabled || off}
      onPress={off ? undefined : onPress}
      style={[styles.row, divider ? styles.divider : null]}
    >
      <View
        testID="option-check-box"
        style={[styles.box, { width: BOX, height: BOX }, checked && !off ? { backgroundColor: theme.accent } : off ? styles.boxSoldOut : styles.boxOff]}
      >
        {checked && !off ? <Icon name="check" size={CHECK} color="bg" strokeWidth={CHECK_STROKE} /> : null}
      </View>
      <Text style={[styles.label, off ? styles.soldOutText : null]}>{label}</Text>
      <Text style={[styles.price, off ? styles.soldOutText : null]}>{soldOut !== undefined ? soldOut.value : price}</Text>
    </Pressable>
  );
}

