/** Services 보드 (design/_incoming/2026-11-30b/Services.dc.html). 묶음 제목, 이름, 설명은 서버 글. */
export const services = {
  title: "연결된 서비스",
  back: "뒤로",
  /** {subject} = user.yongiNameForms.subject ("꽃용이가") */
  descTemplate: "연결하면 {subject} 일정을 보고 먼저 챙기거나, 그 서비스에서 대신 해 줘요.",
  connected: "연결됨",
  connect: "연결",
} as const;

/** ServiceDisconnect 보드 (design/_incoming/2026-11-30b/ServiceDisconnect.dc.html). 제목과 줄은 서버 글. */
export const serviceDisconnect = {
  /** 용이 한마디: 서버 `disconnect`에 아직 이 글 칸이 없어 보드 글을 쓴다 (1차는 구글 캘린더만, 보고) */
  chip: "끊으면 일정을 못 봐용",
  confirm: "연결 끊기",
  keep: "그대로 둘래",
} as const;
