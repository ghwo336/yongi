/** Verify 보드 (design/_incoming/2026-11-30b/Verify.dc.html). */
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
