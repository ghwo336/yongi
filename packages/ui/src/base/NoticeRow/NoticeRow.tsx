import { View } from "react-native";
import { Text } from "../../Text";
import { PillButton } from "../PillButton";
import { styles } from "./NoticeRow.styles";

export type NoticeRowProps = {
  text: string;
  actionLabel: string;
  onAction: () => void;
};

/** 안내 한 줄과 오른쪽 작은 알약 버튼 (AlertsOff의 "기기 설정에서 알림이 꺼져 있어요" + "설정 열기"). Panel과 별개. */
export function NoticeRow({ text, actionLabel, onAction }: NoticeRowProps) {
  return (
    <View testID="notice-row" style={styles.row}>
      <Text style={styles.text}>{text}</Text>
      <PillButton kind="secondary" size="sm" label={actionLabel} onPress={onAction} />
    </View>
  );
}
