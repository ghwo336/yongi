import { useRouter } from "expo-router";
import { useEffect } from "react";
import { useServices } from "../../../lib/services";
import { routeForDeepLink } from "../deep-link";

/**
 * 푸시를 눌러 앱이 열리면 그 링크가 가리키는 화면을 연다 (켜져 있을 때와 꺼져 있다가 켜질 때 모두). 로그인한 세션이 있을 때만 (문지기가 먼저).
 * 연 화면은 서버에서 최신 상태를 다시 읽는다 (푸시 글을 사실로 쓰지 않는다). 앱 루트에서 한 번만 부른다.
 */
export function usePushOpen(): void {
  const { push, session } = useServices();
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    const open = (link: string): void => {
      if (!alive || session.get() === null) return;
      const target = routeForDeepLink(link);
      if (target.pathname === "/") router.navigate("/");
      else router.push(target as Parameters<typeof router.push>[0]);
    };
    void push.initialOpened().then((link) => {
      if (link !== undefined) open(link);
    });
    const stop = push.onOpened(open);
    return () => {
      alive = false;
      stop();
    };
  }, [push, session, router]);
}
