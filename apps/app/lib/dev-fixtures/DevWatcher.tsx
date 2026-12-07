import { useRouter } from "expo-router";
import { useEffect } from "react";
import { DevSettings } from "react-native";
import { applied, readScenarioText } from "./index";

/**
 * 개발 전용 (고정 데이터 모드, _layout이 __DEV__ 일 때만 놓는다): 컴퓨터에서 장면을 바꿔 가며 화면을 찍으려고
 * `http://localhost:8092/s`를 1초마다 읽는다. 내용 `이름|경로,경로`가 바뀌면 앱을 다시 불러와(처음 상태) 첫 경로로 가고 나머지는 위에 쌓는다.
 * (시뮬레이터는 `yongi://` 열기마다 확인 창이 떠서 누를 수 없다.)
 */
export function DevWatcher() {
  const router = useRouter();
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
      const [first = "/", ...rest] = (text.split("|")[1] ?? "/").split(",");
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
  return null;
}
