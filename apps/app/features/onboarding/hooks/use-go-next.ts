import { useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { meKey } from "../../me/hooks/use-me";
import type { Me } from "../../me/hooks/use-me";
import { useServices } from "../../../lib/services";
import { nextOnboardingRoute } from "../gate";
import { leaveOnboarding } from "../leave-onboarding";
import type { OnboardingRoute } from "../gate";

export type GoNextOptions = {
  /** 이 화면이 알림 권한 화면(Notify)이면 참: 물었든 나중에든 다음으로 간다. */
  notificationsAsked?: boolean;
  /** Login에서 오면 replace. 그 밖에는 이어지는 화면(Pick, Notify)은 쌓고 나머지는 바꿔 놓는다 (navigation.md). */
  replace?: boolean;
  /** 이 화면을 지우는 이동(replace, 스택 비우기) 직전에 부른다 (뒤로 막기를 풀기). 쌓기(push)에는 부르지 않는다. */
  beforeLeave?: () => void;
};

/** 가입 단계 하나를 마친 뒤 다음 곳으로 간다 (navigation.md "처음 열 때 어디로"와 같은 표). */
export function useGoNext() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api, push } = useServices();
  return useCallback(
    async (options: GoNextOptions = {}): Promise<OnboardingRoute> => {
      const cached = queryClient.getQueryData<Me>(meKey);
      const me: Me = cached ?? (await queryClient.fetchQuery<Me>({ queryKey: meKey, queryFn: () => api.call(API_ROUTES.meGet) }));
      const asked = options.notificationsAsked ?? (await push.hasAsked());
      const route = nextOnboardingRoute(me, asked);
      const stack = !options.replace && (route === "/pick" || route === "/notify");
      if (!stack) options.beforeLeave?.();
      if (route === "/") leaveOnboarding(router);
      else if (stack) router.push(route);
      else router.replace(route);
      return route;
    },
    [api, push, queryClient, router],
  );
}
