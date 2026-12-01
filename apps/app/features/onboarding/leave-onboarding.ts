import type { useRouter } from "expo-router";

/** 가입이 끝나 대화 탭으로 갈 때: 쌓인 가입 화면을 모두 비우고 바꿔 놓는다 (navigation.md "가입 그룹", 가입 화면을 쌓아 두지 않는다). */
export function leaveOnboarding(router: ReturnType<typeof useRouter>): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace("/");
}
