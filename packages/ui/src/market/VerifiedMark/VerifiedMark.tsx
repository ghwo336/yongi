import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { size } from "../../tokens";
import { styles } from "./VerifiedMark.styles";

export type VerifiedMarkProps = {
  label: string;
};

/** 작은 방패 아이콘(13) + 인증 글(12). 오른쪽 정렬. "안 됨" 모양은 없다 (인증 안 된 사람은 중고에 못 들어온다). 글로 읽힌다. */
export function VerifiedMark({ label }: VerifiedMarkProps) {
  return (
    <View style={styles.row}>
      <Icon name="shield" size={size.icon[0]} color="muted" />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}
