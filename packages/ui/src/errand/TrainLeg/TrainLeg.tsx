import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { size } from "../../tokens";
import { TIME_SIZE, styles } from "./TrainLeg.styles";

export type TrainLegProps = {
  dep: { time: string; station: string };
  arr: { time: string; station: string };
  trainType: string;
  size?: "md" | "lg";
};

/**
 * 출발 시각과 역, 가운데 열차 종류, 도착 시각과 역.
 * 읽을 때는 "역 시각, 역 시각, 열차 종류". 출발, 도착 같은 낱말은 props에 없어 못 붙인다 (디자인 요청 대상).
 */
export function TrainLeg({ dep, arr, trainType, size: legSize = "md" }: TrainLegProps) {
  const timeStyle = [styles.time, { fontSize: TIME_SIZE[legSize] }];
  return (
    <View
      testID="train-leg"
      accessible
      accessibilityLabel={`${dep.station} ${dep.time}, ${arr.station} ${arr.time}, ${trainType}`}
      style={styles.row}
    >
      <View>
        <Text style={timeStyle}>{dep.time}</Text>
        <Text style={styles.station}>{dep.station}</Text>
      </View>
      <View style={styles.middle}>
        <Icon name="train" size={size.icon[3]} color="muted" />
        <Text style={styles.type}>{trainType}</Text>
      </View>
      <View style={styles.end}>
        <Text style={timeStyle}>{arr.time}</Text>
        <Text style={styles.station}>{arr.station}</Text>
      </View>
    </View>
  );
}
