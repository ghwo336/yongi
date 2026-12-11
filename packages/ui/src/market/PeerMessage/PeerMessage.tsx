import { View } from "react-native";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { makeTheme } from "../../base/theme";
import { CHIP_ICON, SIZES, styles } from "./PeerMessage.styles";

export type PeerMessageProps = {
  from: "mine" | "theirs";
  text: string;
  name?: string;
  mineSpecies: Species;
  theirsSpecies: Species;
  /** card: 대화 카드 안 (글 13/19, 기본). full: 이야기 화면 (글 15/22, DR-88). 안쪽 9 13, 모서리 16, 최대 270은 둘 다 같다. */
  size?: "card" | "full";
  /**
   * 흥정 말의 제시가 칩 (DR-109, PeerHaggle 보드): 말풍선 안 아래, 흰 바탕 모서리 10, tag 13 + 13/600 가격. 글은 서버 것 ("80,000원").
   * past: 같은 쪽의 새 제시가 왔거나 받아들인 값과 다른 지난 제시 (투명도 0.5)
   */
  offer?: { price: string; past?: boolean };
};

/** 용이끼리 말 한 줄 (진행 카드 흰 판 안). 상대 말은 왼쪽(상대 종 연한 바탕), 내 용이 말은 오른쪽(내 종 연한 바탕). 한 덩어리 "이름: 글". */
export function PeerMessage({ from, text, name, mineSpecies, theirsSpecies, size = "card", offer }: PeerMessageProps) {
  const mine = from === "mine";
  // 연한 바탕은 YongiTheme의 종별 연한 색
  const tint = makeTheme(mine ? mineSpecies : theirsSpecies).accentTint;
  return (
    <View
      testID="peer-message"
      accessible
      accessibilityLabel={(name ? `${name}: ${text}` : text) + (offer ? ", " + offer.price : "")}
      style={[styles.wrap, mine ? styles.mine : styles.theirs]}
    >
      {name ? <Text style={styles.name}>{name}</Text> : null}
      <View style={[styles.bubble, { backgroundColor: tint }]}>
        <Text style={[styles.text, SIZES[size]]}>{text}</Text>
        {offer ? (
          <View testID="peer-message-offer" style={[styles.chip, offer.past === true ? styles.chipPast : null]}>
            <Icon name="tag" size={CHIP_ICON} color="ink" />
            <Text style={styles.chipText}>{offer.price}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
