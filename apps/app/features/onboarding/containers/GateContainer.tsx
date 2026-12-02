import { useQueryClient } from "@tanstack/react-query";
import { API_ROUTES, AppError } from "@yongi/shared";
import { useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useServices } from "../../../lib/services";
import { meKey } from "../../me/hooks/use-me";
import type { Me } from "../../me/hooks/use-me";
import { nextOnboardingRoute } from "../gate";
import { useGateStore } from "../gate-store";

/**
 * 세션 문지기 (`_layout.tsx`가 놓는다). 앱을 처음 열 때 한 번 어디로 갈지 정한다 (navigation.md "처음 열 때 어디로"):
 * 세션 없음 → Start, 있으면 GET /me로 표대로. 가입 화면이 아닌 곳에 놓일 때는 replace라 가입 화면이 쌓이지 않는다.
 * 정한 뒤에 스플래시를 내린다. `/me`를 못 읽으면(네트워크) 대화 탭에 둔다 (읽기 실패 화면은 단계 1 시안에 없다).
 */
export function GateContainer() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api, session, push } = useServices();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let destination: string = "/";
      try {
        const token = await session.load();
        if (!token) destination = "/start";
        else {
          const me = await queryClient.fetchQuery<Me>({ queryKey: meKey, queryFn: () => api.call(API_ROUTES.meGet) });
          destination = nextOnboardingRoute(me, await push.hasAsked());
        }
      } catch (error) {
        // 저장된 세션이 만료됐으면(AUTH_REQUIRED) Start에 둔다 (onAuthRequired가 세션을 지웠다). 그 밖의 읽기 실패는 대화 탭
        if (error instanceof AppError && error.code === "AUTH_REQUIRED") destination = "/start";
      }
      if (cancelled) return;
      router.replace(destination as "/");
      useGateStore.getState().decide(destination);
      await SplashScreen.hideAsync();
    })();
    return () => {
      cancelled = true;
    };
  }, [api, session, push, queryClient, router]);

  return null;
}
