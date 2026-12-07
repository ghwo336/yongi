import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { setDevScenario } from "./index";

/**
 * 개발 전용 (고정 데이터 모드, _layout이 __DEV__ 일 때만 놓는다): 컴퓨터에서 장면을 바꿔 가며 화면을 찍으려고
 * `http://localhost:8092/s`를 1초마다 읽는다. 내용 `이름|경로,경로`가 바뀌면 그 장면으로 바꾸고 첫 경로로 가고 나머지는 위에 쌓는다.
 * (시뮬레이터는 `yongi://` 열기마다 확인 창이 떠서 누를 수 없다.)
 */
export function DevWatcher() {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    let last = "";
    let alive = true;
    const tick = async (): Promise<void> => {
      try {
        const text = (await (await fetch("http://localhost:8092/s")).text()).trim();
        if (!alive || text === "" || text === last) return;
        last = text;
        const [name = "", paths = "/"] = text.split("|");
        setDevScenario(name);
        queryClient.clear();
        const [first = "/", ...rest] = paths.split(",");
        try {
          router.dismissAll();
        } catch {
          // 쌓인 것이 없다
        }
        router.replace(first as "/");
        rest.forEach((path) => setTimeout(() => router.push(path as "/"), 600));
      } catch {
        // 서버가 없으면 그대로 둔다
      }
    };
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [router, queryClient]);
  return null;
}
