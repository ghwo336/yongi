import { TextInput } from "../../Text";
import { color } from "../../tokens";
import { FieldShell } from "./FieldShell";
import { styles } from "./TextField.styles";

export type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  help?: string;
  error?: string;
  kind?: "text" | "date";
  multiline?: boolean;
  placeholder?: string;
};

/**
 * 라벨 있는 입력칸. 여러 줄은 라벨 없이 placeholder만 그리고 접근성 라벨은 label.
 * kind="date"의 글자는 17 / 600 (PermEdit, InputError 보드)이고, 고르는 모양은 보드에 없다 (디자인 요청 대상).
 */
export function TextField({ label, value, onChangeText, help, error, kind = "text", multiline, placeholder }: TextFieldProps) {
  return (
    <FieldShell label={label} hideLabel={multiline} help={help} error={error}>
      <TextInput
        testID={`text-field-${kind}`}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        multiline={multiline}
        style={[
          styles.input,
          kind === "date" ? styles.amount : null,
          multiline ? styles.multiline : null,
          error ? styles.inputError : null,
        ]}
      />
    </FieldShell>
  );
}
