import { Banner } from "@yongi/ui";
import { StyleSheet, View } from "react-native";
import { offline } from "../../../copy/Offline";
import { useOnline } from "../../net/use-online";

/**
 * 연결 끊김 띠 (offline.md): 끊기면 대화 위에 바로 나타나고(움직임 없음) 다시 이어지면 내려간다. 글은 보드 글.
 * Composer `submitBlocked`와 서버를 부르는 버튼 비활성은 각 컨테이너가 같은 `useOnline()`로 한다.
 * 멈춤 LiveCard(돈은 아직 안 나갔어요 / 결과는 다시 연결되면 알려 드릴게요)는 `LiveCardContainer`의 `PausedLiveCardContainer`가 대화 목록 안에서 그린다 (offline.md).
 */
export function OfflineBannerContainer() {
  const online = useOnline();
  if (online) return null;
  return (
    <View style={styles.wrap}>
      <Banner icon="offline" text={offline.banner} />
    </View>
  );
}

// Offline 보드: 띠는 머리 아래 12, 옆 16 띄운 둥근 띠 (margin: 12px 16px 0). DR-34 임시, 시안 값 그대로.
const styles = StyleSheet.create({ wrap: { marginTop: 12, marginHorizontal: 16 } });
