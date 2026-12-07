// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 폴더는 없어진다.
import { StyleSheet, Text } from "react-native";
import type { TextStyle } from "react-native";
import { color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";

/**
 * 시안의 제목(h1)과 설명(p). 보드마다 크기가 다르다 (Verify, Pick 24/32 -0.3, Wake, Notify 22/30, 설명 15/23).
 * packages/ui에 대응 부품이 없다 (보고에 적었다).
 */
export function ScreenTitle({ text, size = "title2", center }: { text: string; size?: "title2" | "title3"; center?: boolean }) {
  return (
    <Text accessibilityRole="header" style={[styles.title, size === "title2" ? styles.title2 : styles.title3, center ? styles.center : null]}>
      {text}
    </Text>
  );
}

export function ScreenDesc({ text, center, lineHeight = 23 }: { text: string; center?: boolean; lineHeight?: number }) {
  return <Text style={[styles.desc, { lineHeight }, center ? styles.center : null]}>{text}</Text>;
}

const bold: TextStyle["fontWeight"] = "700";

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  title: { fontFamily: fontFamilyFor(bold), fontWeight: bold, color: color.ink },
  title2: { fontSize: fontSize.title2, lineHeight: 32, letterSpacing: -0.3 },
  title3: { fontSize: fontSize.title3, lineHeight: 30 },
  desc: { fontFamily, fontSize: fontSize.body, color: color.muted },
  center: { textAlign: "center" },
});
