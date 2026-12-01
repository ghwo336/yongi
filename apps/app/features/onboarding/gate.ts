import type { Me } from "../me/hooks/use-me";

/** 가입 흐름에서 갈 수 있는 곳 (apps/app/app의 주소). */
export type OnboardingRoute = "/verify" | "/pick" | "/notify" | "/wake" | "/";

/**
 * navigation.md "처음 열 때 어디로" 표 (세션 없음은 호출하는 쪽이 `/start`로). 위에서부터 첫 번째로 걸린 곳.
 * `notificationsAsked`: OS 알림 권한을 이미 물었는가 (lib/push).
 */
export function nextOnboardingRoute(me: Me, notificationsAsked: boolean): OnboardingRoute {
  if (!me.identity.verified && !me.user.verifyDeferred) return "/verify";
  if (me.user.species === undefined) return "/pick";
  if (!notificationsAsked) return "/notify";
  if (!me.agent.awake && !me.user.wakeDeferred) return "/wake";
  return "/";
}
