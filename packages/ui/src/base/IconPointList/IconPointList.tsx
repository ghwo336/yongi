import { View } from "react-native";
import { Text } from "../../Text";
import type { IconName } from "@yongi/shared";
import { color } from "../../tokens";
import { Icon } from "../Icon";
import { PulseDots } from "../PulseDots";
import { useYongiTheme } from "../theme";
import { CHECK_SIZE, ICON_SIZE, styles } from "./IconPointList.styles";

export type IconPointListItem = { icon?: IconName; text: string; state?: "done" | "now" | "todo" };

export type IconPointListProps = {
  items: IconPointListItem[];
  marker?: "icon" | "dot";
  panel?: boolean;
  divided?: boolean;
};

/** 표시 + 한 줄 설명 목록. 표시는 아이콘 또는 꽃색 점(6). state가 있으면 단계 표시 (Waking 보드). */
export function IconPointList({ items, marker = "icon", panel, divided }: IconPointListProps) {
  const theme = useYongiTheme();

  const renderMarker = (item: IconPointListItem) => {
    if (item.state === "done") {
      return (
        <View style={styles.marker}>
          <Icon name="check" size={CHECK_SIZE} color="accent" strokeWidth={2} />
        </View>
      );
    }
    if (item.state === "now") {
      return (
        <View style={styles.marker}>
          <PulseDots size={4} count={3} tone="accent" />
        </View>
      );
    }
    if (item.state === "todo") {
      return (
        <View style={styles.marker}>
          <View style={[styles.dot, { backgroundColor: color.chevron }]} />
        </View>
      );
    }
    if (marker === "icon") {
      return item.icon ? <Icon name={item.icon} size={ICON_SIZE} /> : null;
    }
    const dot = <View style={[styles.dot, { backgroundColor: theme.accent }]} />;
    return panel ? dot : <View style={styles.marker}>{dot}</View>;
  };

  const iconMarker = marker === "icon";
  const containerStyle = panel
    ? [styles.panel, divided ? styles.panelDivided : styles.panelPlain]
    : styles.list;

  return (
    <View testID="icon-point-list" accessibilityRole="list" style={containerStyle}>
      {items.map((item, index) => {
        const stepped = item.state !== undefined;
        const last = index === items.length - 1;
        const useIconText = iconMarker && !stepped;
        return (
          <View
            key={index}
            testID="icon-point-row"
            style={[
              styles.row,
              useIconText ? styles.rowTop : styles.rowCenter,
              panel && divided ? styles.rowDivided : null,
              panel && divided && !last ? styles.rowLine : null,
            ]}
          >
            {renderMarker(item)}
            <Text
              style={[
                useIconText ? styles.textIcon : styles.textDot,
                item.state === "now" ? styles.textNow : null,
                item.state === "todo" ? styles.textTodo : null,
              ]}
            >
              {item.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
