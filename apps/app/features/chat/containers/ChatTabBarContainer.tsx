import { FloatingTabBar } from "@yongi/ui";
import { StyleSheet, View } from "react-native";
import { home } from "../../../copy/Home";

/** 시안 Home 보드: 메뉴바는 바닥에서 26 위, 가운데. */
const BOTTOM = 26;

/**
 * 떠 있는 메뉴바 (탭 틀). 단계 1은 대화 탭만 있어 다른 탭을 눌러도 갈 곳이 없다 (errands, perms, me 화면은 단계 2 이후).
 */
export function ChatTabBarContainer() {
  return (
    <View pointerEvents="box-none" style={styles.dock}>
      <FloatingTabBar active="chat" labels={home.tabLabels} onSelect={() => undefined} />
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ dock: { position: "absolute", left: 0, right: 0, bottom: BOTTOM } });
