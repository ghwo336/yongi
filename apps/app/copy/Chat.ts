import type { ActivityKind, IconName } from "@yongi/shared";

/**
 * 일하는 중 보이기 (DR-90, design/_incoming/2026-12-09/DECISIONS.md 2절과 보드). 하는 일 글은 이 목록에서만 고른다 (모델 글은 쓰지 않는다).
 * 새 도구를 더하면 `activity.kind`와 이 표에 한 줄 (모르는 kind는 thinking으로 그린다).
 */
export const chatWait = {
  /** {subject} = user.yongiNameForms.subject ("꽃용이가"). 기다림 점이 뜰 때 한 번 읽는다 */
  waitingLabelTemplate: "{subject} 답을 쓰는 중",
  /** 입력칸 마이크 자리 멈추기 버튼의 읽기 글 */
  stopLabel: "멈추기",
  /** 내 말풍선 아래 */
  stoppedLabel: "멈췄어요",
  failedLabel: "답을 받지 못했어요",
  retryLabel: "다시 보내기",
  /** 같은 거절이라 다시 보내도 소용없을 때 (DR-94): 이유 + "고쳐 쓰기". 이유 코드는 shared `ChatRejectReason`, 모르는 코드는 "다시 보내기" */
  fixLabel: "고쳐 쓰기",
  /** {max} = shared `CHAT_TEXT_MAX_CHARS` 천 단위 쉼표 ("2,000") */
  rejectReasonTemplates: { too_long: "말이 너무 길어요. {max}자까지 보낼 수 있어요" },
  /** 8초 동안 새 글도 새 일도 없을 때 한 줄 아래 */
  slowLabel: "시간이 조금 걸리고 있어요. 그만하려면 멈추기를 눌러 주세요.",
  activities: {
    thinking: { icon: "spark", label: "생각하는 중" },
    notes: { icon: "note", label: "노트 보는 중" },
    web: { icon: "globe", label: "웹에서 찾는 중" },
    search: { icon: "search", label: "알맞은 곳 찾는 중" },
    check: { icon: "search", label: "자리 확인하는 중" },
    calendar: { icon: "calendar", label: "일정 보는 중" },
    photo: { icon: "image", label: "사진 보는 중" },
  },
} as const satisfies { activities: Record<ActivityKind, { icon: IconName; label: string }> } & Record<string, unknown>;
