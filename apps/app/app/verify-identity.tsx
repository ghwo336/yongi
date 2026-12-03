// design: Verify.dc.html 2026-11-30b
import { VerifyContainer } from "../features/onboarding/containers/VerifyContainer";

/** 쌓이는 본인 인증 (막힘 카드, 나 탭). 가입 흐름의 `(auth)/verify`와 같은 보드, 같은 컨테이너 (verify.md 메모). */
export default function VerifyIdentityRoute() {
  return <VerifyContainer stacked />;
}
