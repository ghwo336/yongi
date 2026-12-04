# 2026-12-04 넘김 (DR-56 본인 인증 입력과 기다림)

- 보낸 곳: 디자인 세션.
- 푼 DR: DR-56 (`docs/wiki/log/design-requests.md`).
- 마루 KYC는 버튼 하나로 끝나지 않고 로그인 → 정보 입력 → 휴대폰 승인 → 확인으로 간다. 그 입력·기다림·실패 화면을 더한다.
- 근거: `docs/wiki/design/screens/onboarding/verify.md`. KYC 흐름은 kyc-testnet.maroo.io 웹 코드에서 읽었다 (공식 문서 아님, 미확인은 verify.md와 Q-11).
- `Verify.dc.html`은 기존 보드에서 "카카오로 인증하기"가 `VerifyForm`으로 가게만 바뀌었다 (전에는 `Pick`으로 건너뛰었다). 나머지 여섯 장은 새 보드다.

| 보드 | 화면 | 라우트 / 자리 | 화면 문서 |
| --- | --- | --- | --- |
| `Verify.dc.html` | 본인 인증 소개 (갱신) | `(auth)/verify` 소개 | `docs/wiki/design/screens/onboarding/verify.md` |
| `VerifyForm.dc.html` | 인증 정보 입력 (이름, 전화번호, 생년월일) | `(auth)/verify` 입력 | `.../verify.md` |
| `VerifyFormError.dc.html` | 입력 오류 | `(auth)/verify` 입력 오류 | `.../verify.md` |
| `VerifyWait.dc.html` | 휴대폰 승인 대기 | `(auth)/verify` 대기 | `.../verify.md` |
| `VerifyTaken.dc.html` | 이미 다른 지갑으로 인증함 (그 주소 표시) | `(auth)/verify` 실패 | `.../verify.md` |
| `VerifyExpired.dc.html` | 요청 없음 / 시간 지남 | `(auth)/verify` 실패 | `.../verify.md` |
| `VerifyStacked.dc.html` | 쌓이는 화면 소개 (나중에 없음) | `verify-identity` 소개 | `.../verify.md` |

- 쌓이는 `verify-identity`는 같은 보드들을 쓴다. 다른 점은 소개 화면뿐이다 (`VerifyStacked`): "나중에" 없음, 뒤로가 로그아웃이 아니라 `router.back()`. 입력·대기·실패 화면은 `verify-identity`에서도 그대로다.
- 하네스가 보여야 할 상태: verify.md "상태" 표.

## 결정이 필요한 것 (디자인이 정할 게 아님)
- 생년월일 입력 형식: 지금 시안은 `YYYY.MM.DD`. 8자리 숫자만 받을지, 달력 선택기를 쓸지.
- "다시 보내기" 대기 시간: 지금 시안 문구는 "27초 후". 실제 값은 KYC 서버 정책.
- 승인 확인: 지금 시안은 자동 확인(점 애니메이션)만 둔다. 수동 "확인" 버튼도 둘지. 폴링 주기도 미정.
- 입력값을 앱이 받는지, 카카오 인증 창이 받는지 (Q-11). 지금 시안은 앱이 세 칸을 받는 전제다.
