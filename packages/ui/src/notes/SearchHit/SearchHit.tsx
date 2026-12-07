import { Pressable } from "react-native";
import { Text } from "../../Text";
import { PRESSED_OPACITY, styles } from "./SearchHit.styles";

export type SearchHitProps = {
  branch: string;
  title: string;
  snippet: string;
  /** snippet 안 굵게 [시작, 끝) 글자 번호 */
  ranges?: [number, number][];
  last?: boolean;
  onPress: () => void;
};

/** 겹치거나 범위를 벗어난 구간을 정리해 (글, 굵게 여부) 조각으로 자른다. */
function split(snippet: string, ranges: [number, number][]): { text: string; hit: boolean }[] {
  const sorted = ranges
    .map(([a, b]): [number, number] => [Math.max(0, a), Math.min(snippet.length, b)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const parts: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const [a, b] of sorted) {
    const from = Math.max(a, at);
    if (b <= from) continue;
    if (from > at) parts.push({ text: snippet.slice(at, from), hit: false });
    parts.push({ text: snippet.slice(from, b), hit: true });
    at = b;
  }
  if (at < snippet.length) parts.push({ text: snippet.slice(at), hit: false });
  return parts;
}

/** 찾기 결과 한 줄: 회색 12 가지, 15 / 600 제목, 회색 13 한 줄에서 찾은 말은 ink 600. 읽을 때는 "가지, 제목, 한 줄" (굵게는 따로 읽지 않는다). */
export function SearchHit({ branch, title, snippet, ranges = [], last, onPress }: SearchHitProps) {
  return (
    <Pressable
      testID="search-hit"
      accessibilityRole="button"
      accessibilityLabel={`${branch}, ${title}, ${snippet}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, last ? styles.last : null, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      <Text style={styles.branch}>{branch}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text testID="search-hit-snippet" style={styles.snippet}>
        {split(snippet, ranges).map((part, index) => (
          <Text key={index} style={part.hit ? styles.hit : undefined}>
            {part.text}
          </Text>
        ))}
      </Text>
    </Pressable>
  );
}
