import { Banner } from "@yongi/ui";
import { StyleSheet, View } from "react-native";

/**
 * LoginOffline 보드(DR-53, DR-67)의 화면 맨 위 검정 띠. 모양은 Banner `variant="band"`가 그리고
 * (끝에서 끝, 높이 40 + 위 안전 영역, 가운데 아이콘 14 + 글 13 / 600), 이 파일은 맨 위에 붙이는 자리만 정한다.
 */
export function OfflineBand({ text }: { text: string }) {
  return (
    <View testID="offline-band" style={styles.place}>
      <Banner variant="band" icon="offline" text={text} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: 0, right: 0, top: 0, zIndex: 2 },
});
