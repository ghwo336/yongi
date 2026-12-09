import { StyleSheet } from "react-native";
import { radius } from "../../tokens";

/**
 * DevAnswers1209 보드 "확인하러 가기" (DR-93): 대화로 간 뒤 그 확인 카드에 꽃색 테두리 2를 1초 켰다 끈다.
 * 테두리는 카드 모서리(20)를 따라 카드 안쪽 가장자리에 겹쳐 그린다 (카드 크기와 자리는 그대로).
 */
export const FLASH_BORDER = 2;
/** 켜 두는 시간 (ms) */
export const FLASH_MS = 1000;

export const styles = StyleSheet.create({
  /** 카드 폭만큼만 차지한다 (테두리가 카드 가장자리에 붙는다). 카드의 자리는 그대로: 카드가 왼쪽 위에 앉고 최대 폭은 카드가 정한다 */
  wrap: { alignSelf: "flex-start", maxWidth: "100%" },
  frame: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: FLASH_BORDER, borderRadius: radius.card },
});
