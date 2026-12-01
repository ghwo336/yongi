import { StyleSheet } from "react-native";
import { color, fontSize, radius, size, space } from "../../tokens";
import { weight } from "../../typography";

/**
 * 시안 Home 보드: 옆 16, 가운데 용이 테두리 원 56, 이름 알약은 원에 8 겹침(위 -8), 모서리 12, 글 12 / 600.
 * 왼쪽 메뉴 버튼 44 (모서리 22, 테두리 line, 두 줄 아이콘 18 / 2). 위쪽 안전 영역은 이 부품이 채운다.
 */
export const MENU_TOP_OFFSET = 4;
export const MENU_ICON = 18;
export const MENU_ICON_STROKE = 2;
export const AVATAR = 56;

export const styles = StyleSheet.create({
  header: { alignItems: "center", paddingHorizontal: space.screenChat },
  menu: {
    position: "absolute",
    left: space.screenChat,
    width: size.touchMin,
    height: size.touchMin,
    borderRadius: size.touchMin / 2,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    marginTop: -8,
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: radius.iconBox,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
  },
  nameText: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.ink },
});
