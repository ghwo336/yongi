import { SignWait, TextButton } from "@yongi/ui";
import { useEffect, useRef } from "react";
import { login } from "../../../copy/Login";
import { useMe } from "../../me/hooks/use-me";
import { useGoNext } from "../hooks/use-go-next";
import { useLogin } from "../hooks/use-session";
import { useServices } from "../../../lib/services";
import { OnboardingFrame } from "../layout/OnboardingFrame";

/**
 * Login: 파우치 로그인 대기 (login.md). 화면이 뜨자마자 파우치 창을 한 번 연다 (Start가 아니라 이 화면이 연다).
 * 창을 닫았거나 서버 검증이 실패하면 화면 그대로 두고 "파우치 다시 열기"로 다시 한다 (안내 줄은 시안에 없다).
 */
export function LoginContainer() {
  const { pouchi } = useServices();
  const loginMutation = useLogin();
  const me = useMe({ enabled: false });
  const goNext = useGoNext();
  const opening = useRef(false);

  const open = async (): Promise<void> => {
    if (opening.current) return;
    opening.current = true;
    try {
      const result = await pouchi.login();
      await loginMutation.mutateAsync(result);
      await me.refetch();
      await goNext({ replace: true });
    } catch {
      // 창을 닫음, 서버 검증 실패: 화면 그대로
    } finally {
      opening.current = false;
    }
  };

  useEffect(() => {
    void open();
    // 화면이 뜰 때 한 번만 연다 (open은 매 렌더 새로 만들어지지만 opening으로 겹쳐 열지 않는다)
  }, []);

  return (
    <OnboardingFrame centered gap={24} bottom={<TextButton tone="muted" label={login.retry} onPress={() => void open()} />}>
      <SignWait species="flower" title={login.title} desc={login.desc} />
    </OnboardingFrame>
  );
}
