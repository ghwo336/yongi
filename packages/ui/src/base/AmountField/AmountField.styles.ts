import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { tabularNums, weight } from "../../typography";

/** 큰 밑줄형 (지갑 채우기, TopUp 보드): 글 34 / 700, 아래 2짜리 검정 줄, 라벨 안 보임 */
export const styles = StyleSheet.create({
  hero: {
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: color.ink,
    fontSize: fontSize.display34,
    lineHeight: 44,
    fontWeight: weight.bold,
    color: color.ink,
    ...tabularNums,
  },
  field: { ...tabularNums },
});
