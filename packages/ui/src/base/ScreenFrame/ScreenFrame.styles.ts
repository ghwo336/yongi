import { StyleSheet } from "react-native";
import { color, space } from "../../tokens";

/** 시안 Start, Login, Verify, Pick, Notify, Wake 보드의 같은 틀: 가운데 내용 옆 28, 위쪽 내용 옆 24 (space.screenOnboarding), 위 20, 아래 줄 옆 20 */
export const SIDE_CENTERED = 28;
export const TOP_CONTENT_PAD = 20;
export const BOTTOM_SIDE = space.screenList;
export const BOTTOM_PAD = 40;

export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { flex: 1 },
  centered: { justifyContent: "center", alignItems: "center", paddingHorizontal: SIDE_CENTERED },
  top: { paddingTop: TOP_CONTENT_PAD, paddingHorizontal: space.screenOnboarding },
  bottom: { paddingHorizontal: BOTTOM_SIDE },
});
