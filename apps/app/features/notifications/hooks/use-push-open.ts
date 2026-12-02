import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useServices } from "../../../lib/services";
import { useGateStore } from "../../onboarding/gate-store";
import { routeForDeepLink } from "../deep-link";

/**
 * 푸시를 눌러 앱이 열리면 그 링크가 가리키는 화면을 연다 (켜져 있을 때와 꺼져 있다가 켜질 때 모두).
 * 문지기가 첫 행선지를 정하기 전에는 기다린다 (앞질러 이동하면 문지기의 replace가 덮는다). 정한 곳이 대화 탭("/")이 아니면
 * (가입이 덜 끝남, 세션 없음) 링크는 버린다. 로그인한 세션이 있을 때만. 꺼져 있다 켜진 알림은 한 번만 처리한다.
 * 연 화면은 서버에서 최신 상태를 다시 읽는다 (푸시 글을 사실로 쓰지 않는다). 앱 루트에서 한 번만 부른다.
 */
export function usePushOpen(): void {
  const { push, session } = useServices();
  const router = useRouter();
  const destination = useGateStore((store) => store.destination);
  const waiting = useRef<string[]>([]);
  const initialDone = useRef(false);

  const open = useRef((_link: string): void => undefined);
  open.current = (link: string): void => {
    if (session.get() === null) return;
    const target = routeForDeepLink(link);
    if (target.pathname === "/") router.navigate("/");
    else router.push(target as Parameters<typeof router.push>[0]);
  };

  const handle = useRef((_link: string): void => undefined);
  handle.current = (link: string): void => {
    const decided = useGateStore.getState().destination;
    if (decided === undefined) waiting.current.push(link);
    else if (decided === "/") open.current(link);
  };

  useEffect(() => {
    let alive = true;
    if (!initialDone.current) {
      initialDone.current = true;
      void push.initialOpened().then((link) => {
        if (alive && link !== undefined) handle.current(link);
      });
    }
    const stop = push.onOpened((link) => handle.current(link));
    return () => {
      alive = false;
      stop();
    };
  }, [push]);

  // 문지기가 정했다: 기다리던 링크를 연다 (대화 탭일 때만)
  useEffect(() => {
    if (destination === undefined) return;
    const links = waiting.current.splice(0);
    if (destination === "/") for (const link of links) open.current(link);
  }, [destination]);
}
