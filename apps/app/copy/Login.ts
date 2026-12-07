/** Login 보드 (design/_incoming/2026-11-30b/Login.dc.html). */
export const login = {
  title: "파우치에서 로그인해 주세요",
  desc: "패스키로 로그인하면 바로 돌아와요.\n비밀번호는 필요 없어요.",
  retry: "파우치 다시 열기",
} as const;

/** LoginOffline 보드 (design/_incoming/2026-12-07/LoginOffline.dc.html, DR-53). 다시 시도 글은 common.retry. */
export const loginOffline = {
  banner: "연결이 끊겼어요",
  title: "연결을 기다리는 중이에요",
  desc: "인터넷이 돌아오면 파우치 로그인을\n이어서 할 수 있어요.",
} as const;
