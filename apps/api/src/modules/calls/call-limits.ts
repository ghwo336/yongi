/**
 * 전화 상한 (consent.md "전화": 통화 최대 3분(가게), 15분(고객센터, 대기 제외), 대기 최대 40분, 하루 최대 20통, 같은 번호 다시 걸기 간격 2분).
 * 설정 키가 아직 없어 상수로 둔다 (위키는 "서버 설정값"이라 했다, 보고 대상).
 * 위키에 없는 값(고른 값): 가게 통화의 대기 상한 60초, 번호 누르기 횟수 상한 10.
 */
export const CALL_LIMITS = {
  dailyCap: 20,
  sameNumberGapMs: 2 * 60_000,
  shop: { maxDurationSec: 180, maxHoldSec: 60 },
  support: { maxDurationSec: 15 * 60, maxHoldSec: 40 * 60 },
  maxDigits: 10,
  /** 이 시간 안에 시작했고 끝났다는 사건이 없는 통화는 "진행 중"으로 센다 (사건이 영영 안 와도 번호가 영원히 막히지 않게, 통화 최대 길이 15분 + 대기 40분 + 여유). */
  activeWindowMs: 60 * 60_000,
} as const;

/** 미뤄 건 전화의 시각 작업 이름 (errand-actions의 `calls.scheduled`와 겹치지 않게 calls 모듈이 따로 등록한다). */
export const JOB_CALL_START_SCHEDULED = "calls.start_scheduled";

/** 동의한 정보 값이 남았는지 점검하는 작업 (10분마다): 끝난 심부름, 죽은 확인 카드, 끝났다는 사건이 안 온 통화의 값을 지운다. */
export const JOB_SHARE_SWEEP = "calls.share_sweep";
/** 보관 기간이 지난 통화 자막을 지우는 작업 (매일, 멱등: 같은 날 두 번 돌아도 결과가 같다). 요약(`summary_json`)과 통화 행은 남긴다. */
export const JOB_CALLS_RETENTION = "calls.retention";
/** 통화 자막 `call_lines` 보관 기간: 30일 (data-model.md 보관 표, privacy.md. Claude 제안, 법무 확인 전 기본값). */
export const CALL_LINE_RETENTION_MS = 30 * 24 * 3600_000;
/** 매일 KST 04:30 (UTC 19:30, 큐의 cron은 UTC). 통화가 드문 새벽. */
export const CALLS_RETENTION_CRON = "30 19 * * *";

/** 확인 카드가 이 시간(토큰 만료 5분 + 여유) 지나도 안 눌렸으면 값을 지운다. */
export const SHARE_CARD_STALE_MS = 60 * 60_000;

export type CallBlockCode = "CALL_NUMBER_NOT_ALLOWED" | "CALL_OUTSIDE_HOURS" | "CALL_DAILY_CAP" | "CALL_COOLDOWN";
