import { StyleSheet } from "react-native";
import { space } from "../../tokens";

/**
 * 시안 Home 보드 대화 영역: padding 14 16 170 (위, 옆, 아래). 아래 170은 떠 있는 입력창과 메뉴바 자리다.
 * FlatList가 inverted라 내용 칸이 뒤집혀 있다: paddingTop이 화면 아래, paddingBottom이 화면 위다.
 * 짧은 대화는 보드처럼 화면 위에 붙인다 (뒤집힌 칸의 flex-end = 화면 위). DR-34, 부품 문서 고침은 디자인 세션.
 */
export const LIST_TOP_PAD = 14;
export const LIST_BOTTOM_PAD = 170;

/** 같은 메시지의 사진과 글 사이 (PhotoSent, PhotoAsk 보드, DR-86). 다른 항목 사이는 space.chatUnit 16 */
export const SAME_MESSAGE_GAP = 4;

export const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingHorizontal: space.screenChat,
    paddingTop: LIST_BOTTOM_PAD,
    paddingBottom: LIST_TOP_PAD,
  },
  separator: { height: space.chatUnit },
  separatorSame: { height: SAME_MESSAGE_GAP },
});
