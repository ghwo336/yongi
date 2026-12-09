import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { DevSettings, StyleSheet, View } from "react-native";
import { VerifyGallery } from "./VerifyGallery";
import { WaitGallery } from "./WaitGallery";
import { chatKey } from "../../features/chat/hooks/use-chat-state";
import { chatReducer } from "../../features/chat/store/chat-state";
import type { ChatState } from "../../features/chat/store/chat-state";
import { isWaitScene, seedPhotoScene, waitSeed } from "./chat";
import { applied, readScenarioText } from "./index";

/**
 * 개발 전용 (고정 데이터 모드, _layout이 __DEV__ 일 때만 놓는다): 컴퓨터에서 장면을 바꿔 가며 화면을 찍으려고
 * `http://localhost:8092/s`를 1초마다 읽는다. 내용 `이름|경로,경로`가 바뀌면 앱을 다시 불러와(처음 상태) 첫 경로로 가고 나머지는 위에 쌓는다.
 * (시뮬레이터는 `yongi://` 열기마다 확인 창이 떠서 누를 수 없다.)
 */
/**
 * 일하는 중 장면 (DR-90): 대화 기록을 받은 뒤 답 쓰는 중 상태를 대화 캐시에 넣는다.
 * wait-start는 보드가 보내자마자 0.6초 전의 점만이라, 한 줄이 뜨지 않게 0.3초마다 새 말로 다시 시작한다.
 */
function seedWait(queryClient: ReturnType<typeof useQueryClient>, name: string): void {
  let round = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const apply = (): boolean => {
    const state = queryClient.getQueryData<ChatState>(chatKey);
    if (state === undefined) return false;
    queryClient.setQueryData<ChatState>(chatKey, waitSeed(name, round).reduce((acc, action) => chatReducer(acc, action), state));
    return true;
  };
  const wait = setInterval(() => {
    if (!apply()) return;
    clearInterval(wait);
    if (name !== "wait-start") return;
    timer = setInterval(() => {
      round += 1;
      apply();
    }, 300);
    void timer;
  }, 200);
}

export function DevWatcher() {
  const router = useRouter();
  const queryClient = useQueryClient();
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
      const sceneName = text.split("|")[0] ?? "";
      seedPhotoScene(sceneName);
      if (isWaitScene(sceneName)) seedWait(queryClient, sceneName);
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
  }, [router, queryClient]);
  return overlay === undefined ? null : (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
      {overlay.startsWith("wait") ? <WaitGallery name={overlay} /> : <VerifyGallery name={overlay} />}
    </View>
  );
}
