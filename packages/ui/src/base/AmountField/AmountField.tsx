import { TextInput } from "react-native";
import { formatWon, wonToAokrw } from "@yongi/shared";
import { color } from "../../tokens";
import { FieldShell } from "../TextField/FieldShell";
import { styles as fieldStyles } from "../TextField/TextField.styles";
import { styles } from "./AmountField.styles";

export type AmountFieldProps = {
  label: string;
  value: bigint | null;
  onChange: (v: bigint | null) => void;
  help?: string;
  error?: string;
  variant?: "field" | "hero";
};

/** 입력 글에서 숫자만 뽑아 원 단위 정수로. 숫자가 없으면 null. */
export function parseWonInput(text: string): bigint | null {
  const digits = text.replace(/\D/g, "");
  return digits === "" ? null : BigInt(digits);
}

/**
 * 입력 글이 바뀌었을 때 다음 값. 표시 글("50,000원")에서 "원"만 지우면 숫자가 그대로라
 * 글이 줄었는데 숫자가 같으면 마지막 숫자를 지운 것으로 본다 (backspace).
 */
export function nextWonValue(previous: bigint | null, text: string): bigint | null {
  if (previous !== null && text === formatWon(wonToAokrw(previous)).slice(0, -1)) {
    const digits = previous.toString();
    return digits.length > 1 ? BigInt(digits.slice(0, -1)) : null;
  }
  return parseWonInput(text);
}

/** 원 단위 금액 입력. 값은 원 단위 정수 bigint (aokrw 변환은 쓰는 쪽). 숫자 키패드, 읽을 때 "N원". */
export function AmountField({ label, value, onChange, help, error, variant = "field" }: AmountFieldProps) {
  const text = value === null ? "" : formatWon(wonToAokrw(value));
  const hero = variant === "hero";
  return (
    <FieldShell label={label} hideLabel={hero} help={help} error={error}>
      <TextInput
        testID={`amount-field-${variant}`}
        accessibilityLabel={label}
        accessibilityValue={{ text: value === null ? undefined : text }}
        keyboardType="number-pad"
        value={text}
        onChangeText={(next) => onChange(nextWonValue(value, next))}
        placeholderTextColor={color.muted}
        style={
          hero
            ? styles.hero
            : [fieldStyles.input, fieldStyles.amount, styles.field, error ? fieldStyles.inputError : null]
        }
      />
    </FieldShell>
  );
}
