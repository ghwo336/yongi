import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s10, s12, s14 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Services 보드: 위아래 10, 사이 12, 연결됨 13 / 600 good + 체크 14 (선 2.2), "연결" 버튼 높이 34 흰 바탕 테두리 line */
export const BUTTON_HEIGHT = 34;
export const BUTTON_SLOP = 5;
export const CHECK_STROKE = 2.2;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12, paddingVertical: s10 },
  texts: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 1 },
  name: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  desc: { fontSize: fontSize.small, color: color.muted },
  /** 셋째 줄 (ServicesCatalog 보드): 12 / 600, 위 1. 등급은 회색, 만료는 danger (배지 아님) */
  access: { marginTop: 1, fontSize: fontSize.small, fontWeight: weight.semibold, color: color.muted },
  expired: { marginTop: 1, fontSize: fontSize.small, fontWeight: weight.semibold, color: color.danger },
  connected: { flexDirection: "row", alignItems: "center", gap: s4 },
  connectedText: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.good },
  button: {
    height: BUTTON_HEIGHT,
    paddingHorizontal: s14,
    justifyContent: "center",
    borderRadius: BUTTON_HEIGHT / 2,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
  },
  buttonText: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
});
