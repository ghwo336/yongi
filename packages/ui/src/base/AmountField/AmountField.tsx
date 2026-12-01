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
        onChangeText={(next) => onChange(parseWonInput(next))}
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
