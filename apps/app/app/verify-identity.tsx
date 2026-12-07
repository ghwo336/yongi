// design: VerifyStacked.dc.html 2026-12-04
// design: VerifyForm.dc.html 2026-12-04
// design: VerifyFormError.dc.html 2026-12-04
// design: VerifyWait.dc.html 2026-12-04
// design: VerifyTaken.dc.html 2026-12-04
// design: VerifyExpired.dc.html 2026-12-04
// design: VerifySignFail.dc.html 2026-12-07
// design: VerifyServerError.dc.html 2026-12-07
// design: VerifyChainUnconfirmed.dc.html 2026-12-07
import { VerifyContainer } from "../features/onboarding/containers/VerifyContainer";

/** 쌓이는 본인 인증 (막힘 카드, 나 탭). 가입 흐름의 `(auth)/verify`와 같은 보드, 같은 컨테이너 (verify.md 메모). */
export default function VerifyIdentityRoute() {
  return <VerifyContainer stacked />;
}
