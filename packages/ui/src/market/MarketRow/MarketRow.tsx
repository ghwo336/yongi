import { Image, Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { size } from "../../tokens";
import { PRESSED_OPACITY, styles } from "./MarketRow.styles";

export type MarketRowProps = {
  photo?: { url: string };
  title: string;
  sub: string;
  status: { label: string; tone: "muted" | "danger" | "accent" };
  onPress: () => void;
};

/** 내 매물 행: 사진(56), 제목, 부제, 오른쪽 상태. 사진이 없으면 회색 상자에 tag 아이콘. 행 사이 Divider는 쓰는 쪽이. */
export function MarketRow({ photo, title, sub, status, onPress }: MarketRowProps) {
  const theme = useYongiTheme();
  return (
    <Pressable
      testID="market-row"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${sub}, ${status.label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      <View style={styles.photo}>
        {photo ? (
          <Image testID="market-row-photo" source={{ uri: photo.url }} accessible={false} style={styles.image} />
        ) : (
          <Icon name="tag" size={size.icon[7]} color="chevron" />
        )}
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Text style={[styles.status, status.tone === "accent" ? { color: theme.accent } : status.tone === "danger" ? styles.statusDanger : null]}>
        {status.label}
      </Text>
    </Pressable>
  );
}
