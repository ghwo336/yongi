import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { PressableRow } from "../../press";
import { size } from "../../tokens";
import { Icon } from "../Icon";
import { styles } from "./ActionRow.styles";

export type ActionRowProps = {
  /** reserve(다시 잡기), repeat(거래 접기) 등 */
  icon: IconName;
  title: string;
  /** 둘째 줄 설명 ("꽃용이가 별용이와 새 날을 맞춰요. 돈은 그대로 맡겨 둬요") */
  sub?: string;
  onPress: () => void;
  disabled?: boolean;
  /** 하네스 전용: 눌린 모양으로 시작한다. 앱 화면은 쓰지 않는다 */
  held?: boolean;
};

/**
 * 시트 안에서 고르는 테두리 줄 하나 (DR-107, MarketWithdrawStates 6번 타일): 아이콘 20(상자 없음), 제목 15/600, 설명 12/17 muted, 꺾쇠 16.
 * 누름은 덮개 6%가 모서리 14 안에만 (PressableRow가 테두리 안쪽 모서리를 맞춘다). 꺼짐은 투명도 0.4, 누름 없음.
 * 줄 하나가 버튼이고 라벨은 "제목, 설명".
 */
export function ActionRow({ icon, title, sub, onPress, disabled, held }: ActionRowProps) {
  const inactive = Boolean(disabled);
  // 꺼짐의 흐림은 바깥 틀에 둔다 (동작 줄이기의 누름 투명도가 줄 자체의 투명도를 덮어쓰지 않게)
  return (
    <View testID="action-row" style={inactive ? styles.disabled : null}>
      <PressableRow
        accessibilityRole="button"
        accessibilityLabel={sub ? `${title}, ${sub}` : title}
        accessibilityState={{ disabled: inactive }}
        disabled={inactive}
        held={held}
        onPress={inactive ? undefined : onPress}
        style={styles.row}
      >
        <Icon name={icon} size={size.icon[5]} color="ink" />
        <View style={styles.texts}>
          <Text style={styles.title}>{title}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
        <Icon name="chevron" size={size.icon[3]} color="chevron" />
      </PressableRow>
    </View>
  );
}
