/** Verify 보드들 (design/_incoming/2026-12-04: Verify, VerifyStacked, VerifyForm, VerifyFormError, VerifyWait, VerifyTaken, VerifyExpired). */
export const verify = {
  chip: "한 번만 하면 돼용",
  title: "본인 인증을 해 주세요",
  desc: "용이가 내 돈으로 심부름하려면 진짜 사람이라는 확인이 필요해요.",
  points: [
    { icon: "idCard", text: "카카오로 인증해요" },
    { icon: "link", text: "인증했다는 결과만 마루 체인에 남아요" },
    { icon: "shield", text: "인증 안 하면 심부름에 돈을 쓸 수 없어요" },
  ],
  cta: "카카오로 인증하기",
} as const;

/** VerifyForm, VerifyFormError 보드 */
export const verifyForm = {
  chip: "거의 다 왔어용",
  title: "인증 정보를 입력해 주세요",
  desc: "입력한 번호로 카카오 인증 요청을 보낼게요.",
  name: { label: "이름", hint: "실명으로 입력해 주세요", placeholder: "실명" },
  phone: { label: "전화번호", placeholder: "010-0000-0000" },
  birth: { label: "생년월일", placeholder: "YYYY.MM.DD" },
  noticeTitle: "이름, 전화번호, 생년월일을 마루 KYC 서버로 보내요",
  noticeDesc: "인증이 끝나면 ‘인증됨’이라는 결과만 마루 체인에 남아요. 입력한 정보는 남지 않아요.",
  cta: "인증 요청 보내기",
  /** 오류 글. 전화번호는 VerifyFormError 보드. 이름과 생년월일은 보드에 없어 같은 틀로 지었다 (디자인 확인 대기). */
  errors: {
    name: "이름 형식이 올바르지 않아요",
    phone: "전화번호 형식이 올바르지 않아요",
    birth: "생년월일 형식이 올바르지 않아요",
  },
} as const;

/** VerifyWait 보드 */
export const verifyWait = {
  title: "휴대폰에서 승인해 주세요",
  desc: "카카오 인증 알림을 보냈어요.\n휴대폰에서 확인하면 자동으로 넘어가요.",
  /** 보드의 "27초 후"는 예시 값이다. 실제 값은 서버가 준다 (기본 30초). */
  resendTemplate: "{seconds}초 후 다시 보낼 수 있어요",
  /** 대기 시간이 지난 뒤의 글자 버튼. 보드에는 이 상태가 없다 (verify.md 행동 표의 "다시 보내기", 디자인 확인 대기). */
  resend: "다시 보내기",
} as const;

/** VerifyTaken 보드 */
export const verifyTaken = {
  title: "이미 인증한 사람이에요",
  desc: "이 정보로는 다른 지갑에서 이미 인증했어요. 그 지갑으로 로그인하면 심부름에 돈을 쓸 수 있어요.",
  panelLabel: "이미 인증한 지갑",
  cta: "그 지갑으로 로그인",
} as const;

/** VerifyExpired 보드 */
export const verifyExpired = {
  title: "인증 요청이 만료됐어요",
  desc: "시간이 지났거나 요청을 찾지 못했어요.\n다시 요청해 주세요.",
  cta: "다시 요청하기",
} as const;
