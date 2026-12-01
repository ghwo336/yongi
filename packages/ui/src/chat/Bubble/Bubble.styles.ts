import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";

/** 시안 Home, Confirm 보드: 모서리 20, 안쪽 11 / 16, 글 15 / 22. 나는 최대 280, 용이는 글만이면 300, 안에 부품이 있으면 320 */
export const MAX_WIDTH = { me: 280, yongi: 300, yongiWithChildren: 320 } as const;

export const styles = StyleSheet.create({
  wrap: { gap: 4 },
  wrapMe: { alignSelf: "flex-end", alignItems: "flex-end" },
  wrapYongi: { alignSelf: "flex-start", alignItems: "flex-start" },
  bubble: { gap: 10, paddingVertical: 11, paddingHorizontal: 16, borderRadius: radius.bubble },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  textMe: { color: color.bg },
  textYongi: { color: color.ink },
  footnote: { fontSize: fontSize.small, color: color.muted },
});
