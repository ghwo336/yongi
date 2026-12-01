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
  children: ReactNode;
};

/** 입력칸 둘레: 라벨 위, 도움말이나 오류 글 아래. 오류가 나타나면 읽어 준다 (iOS announce, Android live region). */
export function FieldShell({ label, hideLabel, help, error, children }: FieldShellProps) {
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  return (
    <View style={styles.field}>
      {hideLabel ? null : <Text style={styles.label}>{label}</Text>}
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : help ? (
        <Text style={styles.help}>{help}</Text>
      ) : null}
    </View>
  );
}
