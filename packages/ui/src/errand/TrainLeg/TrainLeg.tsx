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
  /** 읽을 때 붙이는 낱말 ("출발", "도착"). 쓰는 쪽(copy)이 준다. */
  depLabel: string;
  arrLabel: string;
};

/**
 * 출발 시각과 역, 가운데 열차 종류, 도착 시각과 역.
 * 읽을 때는 "역 시각, 역 시각, 열차 종류". 출발, 도착 같은 낱말은 props에 없어 못 붙인다 (디자인 요청 대상).
 */
export function TrainLeg({ dep, arr, trainType, size: legSize = "md", depLabel, arrLabel }: TrainLegProps) {
  const timeStyle = [styles.time, { fontSize: TIME_SIZE[legSize] }];
  return (
    <View
      testID="train-leg"
      accessible
      accessibilityLabel={`${dep.station} ${dep.time} ${depLabel}, ${arr.station} ${arr.time} ${arrLabel}, ${trainType}`}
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
