import { useState } from "react";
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
  /** 오류 글 없이 danger 테두리만 (VerifyFormError 보드의 글 없는 칸). error가 있으면 그 글과 함께 같은 테두리. */
  invalid?: boolean;
  kind?: "text" | "date";
  multiline?: boolean;
  placeholder?: string;
  /** 키보드 종류 (모양이 아니라 입력 방식). 전화번호는 tel, 숫자만은 number. 기본은 글자. */
  keyboard?: "tel" | "number";
  /** 바꿀 수 없는 칸 (시안 ComponentStates): 글 #A3A9B0, 바탕과 테두리는 그대로. 입력과 초점이 없다. */
  disabled?: boolean;
  /** 여러 줄 칸이 남은 높이를 채운다 (NoteEdit, 키보드 위까지). multiline과 함께 쓴다. 부모가 높이를 가진 열이어야 한다. */
  grow?: boolean;
  /** 처음부터 초점 (하네스 Focused 장면에서 초점 모양을 보려고 둔다). 화면은 키보드가 불쑥 올라오지 않게 쓰지 않는다. */
  autoFocus?: boolean;
};

/**
 * 라벨 있는 입력칸. 여러 줄은 라벨 없이 placeholder만 그리고 접근성 라벨은 label.
 * 초점은 테두리 1.5 ink + 흰 바탕 (시안 ComponentStates). kind="date"의 글자는 17 / 600 (PermEdit, InputError 보드)이고, 고르는 모양은 보드에 없다 (디자인 요청 대상).
 */
export function TextField({ label, value, onChangeText, help, error, invalid, kind = "text", multiline, placeholder, keyboard, disabled, grow, autoFocus }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell label={label} hideLabel={multiline && !grow} help={help} error={error} grow={grow}>
      <TextInput
        testID={`text-field-${kind}`}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        multiline={multiline}
        autoFocus={autoFocus}
        editable={!disabled}
        accessibilityState={{ disabled: Boolean(disabled) }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType={keyboard === "tel" ? "phone-pad" : keyboard === "number" ? "number-pad" : "default"}
        style={[
          styles.input,
          kind === "date" ? styles.amount : null,
          multiline ? styles.multiline : null,
          multiline && grow ? styles.multilineGrow : null,
          disabled ? styles.inputDisabled : null,
          focused && !disabled ? styles.inputFocus : null,
          error || invalid ? styles.inputError : null,
        ]}
      />
    </FieldShell>
  );
}
