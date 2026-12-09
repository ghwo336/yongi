import { Image, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { LOCK_ICON, styles } from "./PeerSummary.styles";

export type PeerSummaryProps = {
  title: string;
  /** "중고 · 내가 파는 중" */
  tag: string;
  /** 있으면 56 사진 */
  photoUrl?: string;
  /** 서버가 주는 줄 그대로 (1~4). 숨기는 값(최저가, 최고가)은 서버가 넣지 않는다. */
  lines: { label: string; value: string }[];
  /** "내 최저가는 상대 용이에게 보이지 않아요" (글만, 숫자 없음) */
  privateNote?: string;
};

/** 이야기 화면 맨 위 요약 칸: 무엇을 정하는 중인지. 템플릿이 달라도 같은 모양이고 줄만 다르다. 한 묶음으로 읽는다. */
export function PeerSummary({ title, tag, photoUrl, lines, privateNote }: PeerSummaryProps) {
  const label = [title, tag, ...lines.map((line) => line.label + ", " + line.value), privateNote].filter(Boolean).join(", ");
  return (
    <View testID="peer-summary" accessible accessibilityLabel={label} style={styles.card}>
      <View style={styles.head}>
        {photoUrl ? <Image testID="peer-summary-photo" source={{ uri: photoUrl }} accessibilityIgnoresInvertColors style={styles.photo} /> : null}
        <View style={styles.titles}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          </View>
        </View>
      </View>
      <View style={styles.lines}>
        {lines.map((line, index) => (
          <View key={String(index) + line.label} testID="peer-summary-line" style={styles.line}>
            <Text style={styles.label}>{line.label}</Text>
            <Text style={styles.value}>{line.value}</Text>
          </View>
        ))}
      </View>
      {privateNote ? (
        <View style={styles.note}>
          <Icon name="lock" size={LOCK_ICON} color="muted" />
          <Text style={styles.noteText}>{privateNote}</Text>
        </View>
      ) : null}
    </View>
  );
}
