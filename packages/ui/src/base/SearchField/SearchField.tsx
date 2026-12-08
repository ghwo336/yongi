import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "../../Text";
import { color } from "../../tokens";
import { Icon } from "../Icon";
import { useYongiTheme } from "../theme";
import { PRESSED_OPACITY, SEARCH_ICON_SIZE, styles } from "./SearchField.styles";

export type SearchFieldProps = {
  value: string;
  placeholder: string;
  onChangeText?: (t: string) => void;
  /** 입력 없이 누르면 다른 화면으로 (NotesHome). 있으면 칸은 글을 받지 않고 누르기만 한다. */
  onPress?: () => void;
  autoFocus?: boolean;
};

/** 둥근 찾기 칸: 돋보기, 글 또는 안내 글. 쉬는 때는 회색 바탕, 초점은 1.5 ink 테두리. 커서는 종 강조색. */
export function SearchField({ value, placeholder, onChangeText, onPress, autoFocus }: SearchFieldProps) {
  const theme = useYongiTheme();
  const [focused, setFocused] = useState(false);
  const icon = <Icon name="search" size={SEARCH_ICON_SIZE} color="muted" />;
  if (onPress) {
    return (
      <Pressable
        testID="search-field"
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        onPress={onPress}
        style={({ pressed }) => [styles.field, pressed ? { opacity: PRESSED_OPACITY } : null]}
      >
        {icon}
        <Text numberOfLines={1} style={value ? styles.valueText : styles.placeholderText}>
          {value || placeholder}
        </Text>
      </Pressable>
    );
  }
  return (
    <View testID="search-field" accessibilityRole="search" style={[styles.field, focused ? styles.focused : null]}>
      {icon}
      <TextInput
        testID="search-field-input"
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.chevron}
        autoFocus={autoFocus}
        returnKeyType="search"
        cursorColor={theme.accent}
        selectionColor={theme.accent}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.input}
      />
    </View>
  );
}
