import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { PRESSED_OPACITY, SOURCE_EXTERNAL, SOURCE_GLOBE, styles } from "./SourceRow.styles";

export type SourceRowProps = {
  title: string;
  host: string;
  /** "오후 5:20에 봄" (아래 글은 "{host} · {seen}") */
  seen: string;
  last?: boolean;
  /** 앱 밖에서 열기를 읽어 줄 글 (접근성 라벨 끝에 붙는다). 글은 쓰는 쪽이 준다. */
  openLabel?: string;
  onPress: () => void;
};

/** 출처 시트 한 줄: 흰 아이콘 상자 36(지구), 제목 15 / 600, 회색 13 "주소 · 시각에 봄", 오른쪽 바깥 링크 아이콘 18. */
export function SourceRow({ title, host, seen, last, openLabel, onPress }: SourceRowProps) {
  const sub = `${host} · ${seen}`;
  return (
    <Pressable
      testID="source-row"
      accessibilityRole="link"
      accessibilityLabel={openLabel ? `${title}, ${sub}, ${openLabel}` : `${title}, ${sub}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, last ? styles.last : null, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      <View testID="source-row-box" style={styles.box}>
        <Icon name="globe" size={SOURCE_GLOBE} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.sub}>
          {sub}
        </Text>
      </View>
      <Icon name="external" size={SOURCE_EXTERNAL} color="muted" />
    </Pressable>
  );
}
