import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { weight } from "../../typography";

export const HEIGHT = { sm: size.pillSm, md: size.pillMd, lg: size.pillLg } as const;
/** 글 크기: sm 13, md와 lg 15 (시안 "설정 열기", "다녀와") */
export const FONT = { sm: fontSize.sub2, md: fontSize.body, lg: fontSize.body } as const;
export const PADDING_H = { sm: 14, md: 22, lg: 22 } as const;
export const ICON_SIZE = 16;
export const ICON_GAP = 6;

export const styles = StyleSheet.create({
  base: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: ICON_GAP },
  primary: { backgroundColor: color.ink },
  secondary: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.line },
  plain: { backgroundColor: color.bg },
  dangerSoft: { backgroundColor: color.surface },
  /** DR-89 SellDraftNoPhoto: 꺼진 버튼 바탕 #E9EBEE (회색 카드 껍데기 위에서도 보인다) */
  disabled: { backgroundColor: color.skeleton },
  labelDisabled: { color: color.chevron },
  label: { fontWeight: weight.semibold },
  labelOnInk: { color: color.bg },
  labelOnLight: { color: color.ink },
  labelDanger: { color: color.danger },
});
