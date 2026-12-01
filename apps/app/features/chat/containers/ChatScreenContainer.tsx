import { color } from "@yongi/ui";
import { StyleSheet, View } from "react-native";
import type { ReactNode } from "react";
import { KeyboardAvoider } from "../../../lib/keyboard";

/** 대화 화면 바탕 (흰색, 위에서 아래로 머리, 목록). 키보드가 올라오면 목록과 입력창을 같이 올린다 (screens/_index.md "대화 화면 공통"). */
export function ChatScreenContainer({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoider>
      <View style={styles.screen}>{children}</View>
    </KeyboardAvoider>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.bg } });
