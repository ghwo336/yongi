import { StyleSheet } from "react-native";
import { color, elevation, radius, shadow, size } from "../../tokens";
import { s4, s6 } from "../../scale";

/** 시안 Home 보드: 칸 48 x 44 (모서리 22), 바깥 모서리 26, 안쪽 여백 4, 칸 사이 6, 테두리 1 line, 그림자는 tokens */
const [ITEM_WIDTH, ITEM_HEIGHT] = size.tabItem;
export const ICON_SIZE = 21;

export const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  bar: {
    flexDirection: "row",
    gap: s6,
    padding: s4,
    borderRadius: radius.tabBar,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    shadowColor: shadow.tabBar.color,
    shadowOffset: { width: shadow.tabBar.offsetX, height: shadow.tabBar.offsetY },
    shadowRadius: shadow.tabBar.blur / 2,
    shadowOpacity: 1,
    elevation: elevation.tabBar,
  },
  item: { width: ITEM_WIDTH, height: ITEM_HEIGHT, borderRadius: radius.tabItem, alignItems: "center", justifyContent: "center" },
  itemActive: { backgroundColor: color.ink },
});
