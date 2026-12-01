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

const styles = StyleSheet.create({ dock: { position: "absolute", left: 0, right: 0, bottom: BOTTOM } });
