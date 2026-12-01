/**
 * 모듈 사이 사건 (structure.md "사건"). 거꾸로 알려야 할 때 서비스 주입 대신 이것을 쓴다.
 * 사건은 같은 프로세스 안에서만 돈다. 사건 이름은 여기 한 곳에서만 정한다.
 */
export const EVENTS = {
  accountDeleted: "account.deleted",
  errandChanged: "errand.changed",
} as const;

/** `account.purge` 작업이 낸다. 받는 모듈은 자기 테이블의 그 사용자 행만 지운다 (data-model.md). */
export type AccountDeletedEvent = { userId: string };

/** errands가 `applyEvent`로 상태나 세부 단계가 바뀔 때마다 낸다 (받는 모듈: chat, market). */
export type ErrandChangedEvent = {
  errandId: string;
  userId: string;
  /** 바뀌기 전 상태. 처음 만들 때는 null. */
  from: string | null;
  to: string;
  eventType: string;
  substep: string | null;
};
