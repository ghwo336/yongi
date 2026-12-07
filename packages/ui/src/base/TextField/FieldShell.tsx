import { useEffect } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./TextField.styles";

export type FieldShellProps = {
  label: string;
  /** 라벨을 화면에 그리지 않는다 (접근성 라벨은 입력칸이 가진다) */
  hideLabel?: boolean;
  help?: string;
  error?: string;
  /** 남은 높이를 채우는 칸 (NoteEdit): 칸 둘레도 늘어나고 라벨과 도움말은 13 */
  grow?: boolean;
  children: ReactNode;
};

/** 입력칸 둘레: 라벨 위, 도움말이나 오류 글 아래. 오류가 나타나면 읽어 준다 (iOS announce, Android live region). */
export function FieldShell({ label, hideLabel, help, error, grow, children }: FieldShellProps) {
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  return (
    <View style={[styles.field, grow ? styles.fieldGrow : null]}>
      {hideLabel ? null : <Text style={[styles.label, grow ? styles.labelGrow : null]}>{label}</Text>}
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : help ? (
        <Text style={[styles.help, grow ? styles.helpGrow : null]}>{help}</Text>
      ) : null}
    </View>
  );
}
