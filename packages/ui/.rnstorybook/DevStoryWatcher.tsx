import { useEffect } from "react";
import { view } from "./storybook.requires";

/**
 * 개발 전용 (index.ts가 __DEV__ 일 때만 놓는다): 컴퓨터에서 이야기를 바꿔 가며 하네스 화면을 찍으려고
 * `http://localhost:8093/story`를 1초마다 읽는다. 내용(이야기 id, 예 `base-searchfield--resting`)이 바뀌면 그 이야기로 간다.
 * (시뮬레이터는 딥링크 열기마다 확인 창이 떠서 누를 수 없다.) 출시 번들에는 들어가지 않는다.
 */
const STORY_URL = "http://localhost:8093/story";

export function DevStoryWatcher() {
  useEffect(() => {
    let alive = true;
    let last = "";
    const tick = async (): Promise<void> => {
      try {
        const text = (await (await fetch(STORY_URL)).text()).trim();
        if (!alive || text === "" || text === last) return;
        last = text;
        view._channel.emit("setCurrentStory", { storyId: text });
      } catch {
        // 서버가 없으면 조용히 다시 본다
      }
    };
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return null;
}
