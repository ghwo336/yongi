import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./KindTag.styles";

export type KindTagProps = {
  /** 종류 글. 서버가 준다 (`kindLabel`): 중고 팔기, 중고 구하기, 주문, 예약, 기차, 전화, 구독, 일정, 환불 전화 */
  label: string;
  /** 회색 판(진행 카드) 위: 흰 바탕 (DR-110). 없으면 바탕 없음 */
  onSurface?: boolean;
};

/**
 * 심부름 종류 꼬리표 (DR-110, 시안 ErrandsMarket, MarketListStates 보드). 줄 제목 앞. 색은 모두 같다 (색은 상태 꼬리표만 쓴다).
 * 11/16 600 muted, 선 1 line, 모서리 6, 옆 5. 줄지 않는다 (제목이 대신 줄어든다).
 */
export function KindTag({ label, onSurface }: KindTagProps) {
  return (
    <View testID="kind-tag" style={[styles.tag, onSurface ? styles.onSurface : null]}>
      <Text numberOfLines={1} style={styles.label}>
        {label}
      </Text>
    </View>
  );
}
