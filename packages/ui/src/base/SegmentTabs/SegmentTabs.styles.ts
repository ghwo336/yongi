import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { s2, s6, s18, s20 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Errands 보드: 탭 높이 44, 사이 18, 지금 탭은 600과 아래 2짜리 검정 줄, 아래 전체 줄은 line */
export const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: s18, borderBottomWidth: 1, borderBottomColor: color.line },
  /** 시안: 높이 44 안에 밑줄 2(안쪽 그림자)가 들어가고 그 아래 줄 1이 따로 있다. 글은 44 한가운데 (위 2를 비워 맞춘다) */
  tab: { minHeight: size.touchMin, paddingHorizontal: s2, paddingTop: s2, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  /** 시안 Errands: padding 6px 20px 0 (밑줄은 이 줄의 아래 테두리라 화면 끝까지) */
  stripEdge: { paddingTop: s6, paddingHorizontal: s20 },
  tabActive: { borderBottomColor: color.ink },
  label: { fontSize: fontSize.body, color: color.muted },
  labelActive: { fontWeight: weight.semibold, color: color.ink },
});
