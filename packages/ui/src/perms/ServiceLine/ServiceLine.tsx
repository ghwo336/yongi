import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { ICON, styles } from "./ServiceLine.styles";

export type ServiceLineProps = {
  icon: IconName;
  name: string;
  /** 등급 줄. 두 줄까지 ("읽기만: 메일 제목, 보낸 사람, 확인 메일 본문") */
  line: string;
};

/** 흰 판 안의 서비스 한 줄: 회색 아이콘 상자, 이름, 등급 줄. "이름, 줄"을 한 번에 읽는다. */
export function ServiceLine({ icon, name, line }: ServiceLineProps) {
  return (
    <View testID="service-line" accessible accessibilityLabel={`${name}, ${line}`} style={styles.row}>
      <View testID="service-line-box" style={styles.box}>
        <Icon name={icon} size={ICON} color="ink" />
      </View>
      <View style={styles.texts}>
        <Text style={styles.name}>{name}</Text>
        <Text numberOfLines={2} style={styles.line}>
          {line}
        </Text>
      </View>
    </View>
  );
}
