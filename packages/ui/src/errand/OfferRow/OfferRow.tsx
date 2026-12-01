import { Image, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { IconBox } from "../../base/IconBox";
import { styles } from "./OfferRow.styles";

export type OfferRowProps = {
  icon: IconName;
  iconSize?: 40 | 44;
  title: string;
  sub?: string;
  price?: string;
  note?: string;
  photo?: { url: string };
};

/** 상품, 장소, 일정 하나: 아이콘 상자(회색), 이름, 부가 설명, 오른쪽 금액(있으면), 아래 작은 출처. 한 덩어리로 읽힌다. */
export function OfferRow({ icon, iconSize = 44, title, sub, price, note, photo }: OfferRowProps) {
  const label = [title, sub, price, note].filter(Boolean).join(", ");
  return (
    <View testID="offer-row" accessible accessibilityLabel={label} style={[styles.row, price ? styles.rowCenter : null]}>
      {photo ? (
        <Image testID="offer-row-photo" source={{ uri: photo.url }} accessible={false} style={styles.photo} />
      ) : (
        <IconBox icon={icon} tone="gray" size={iconSize} />
      )}
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {sub ? <Text style={[styles.sub, price ? styles.subWithPrice : styles.subWithNote]}>{sub}</Text> : null}
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
      {price ? <Text style={styles.price}>{price}</Text> : null}
    </View>
  );
}
