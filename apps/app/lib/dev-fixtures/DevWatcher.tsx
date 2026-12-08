import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { DevSettings, StyleSheet, View } from "react-native";
import { VerifyGallery } from "./VerifyGallery";
import { seedPhotoScene } from "./chat";
import { applied, readScenarioText } from "./index";

/**
 * 개발 전용 (고정 데이터 모드, _layout이 __DEV__ 일 때만 놓는다): 컴퓨터에서 장면을 바꿔 가며 화면을 찍으려고
 * `http://localhost:8092/s`를 1초마다 읽는다. 내용 `이름|경로,경로`가 바뀌면 앱을 다시 불러와(처음 상태) 첫 경로로 가고 나머지는 위에 쌓는다.
 * (시뮬레이터는 `yongi://` 열기마다 확인 창이 떠서 누를 수 없다.)
 */
export function DevWatcher() {
  const router = useRouter();
  const [overlay, setOverlay] = useState<string | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const tick = async (): Promise<void> => {
      const text = await readScenarioText();
      if (!alive || text === applied.text) return;
      if (applied.text !== undefined) {
        DevSettings.reload(); // 다시 불러온 뒤 첫 확인에서 이 장면을 적용한다
        return;
      }
      applied.text = text;
      seedPhotoScene(text.split("|")[0] ?? "");
      const all = (text.split("|")[1] ?? "/").split(",");
      // `@verify:form` 같은 칸은 라우트가 아니라 화면 위에 덮어 그리는 보기 (눌러야 닿는 상태를 찍으려고)
      setOverlay(all.find((path) => path.startsWith("@"))?.slice(1));
      const [first = "/", ...rest] = all.filter((path) => !path.startsWith("@"));
      if (router.canDismiss()) router.dismissAll();
      router.replace(first as "/");
      rest.forEach((path) => setTimeout(() => router.push(path as "/"), 600));
    };
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [router]);
  return overlay === undefined ? null : (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
      <VerifyGallery name={overlay} />
    </View>
  );
}
