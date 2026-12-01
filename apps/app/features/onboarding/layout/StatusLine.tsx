// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 폴더는 없어진다.
import { StyleSheet, Text, View } from "react-native";
import { color, fontFamily, fontSize, size } from "@yongi/ui";

/** Waking 보드의 버튼 자리 상태 글 (높이 52, 15 회색, role=status) 아래 "나중에" 자리 44는 비운다. */
export function StatusLine({ text }: { text: string }) {
  return (
    <>
      <View style={styles.status} role="status" accessibilityLiveRegion="polite">
        <Text style={styles.text}>{text}</Text>
      </View>
      <View style={styles.spacer} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
    </>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  status: { height: size.blockHeight, alignItems: "center", justifyContent: "center" },
  text: { fontFamily, fontSize: fontSize.body, color: color.muted },
  spacer: { height: size.touchMin },
});
