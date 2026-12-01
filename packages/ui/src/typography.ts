import type { TextStyle } from "react-native";

/** 시안의 글자 굵기 (design/tokens.json font.weights). 글꼴 파일은 앱이 싣는다. */
export const weight = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const satisfies Record<string, TextStyle["fontWeight"]>;

/** 숫자는 고정폭 (tokens.json font.tabularNumbers) */
export const tabularNums: Pick<TextStyle, "fontVariant"> = { fontVariant: ["tabular-nums"] };
