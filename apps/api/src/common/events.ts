import type { CallEvent, ChatEvent } from "@yongi/shared";

/**
 * 모듈 사이 사건 (structure.md "사건"). 거꾸로 알려야 할 때 서비스 주입 대신 이것을 쓴다.
 * 사건은 같은 프로세스 안에서만 돈다. 사건 이름은 여기 한 곳에서만 정한다.
 */
export const EVENTS = {
  accountDeleted: "account.deleted",
  errandChanged: "errand.changed",
  /** 사용자에게 가는 대화 사건 (chat이 저장하고 스트림에 보낸다). errand-actions처럼 chat을 import할 수 없는 모듈이 쓴다. */
  chatPublish: "chat.publish",
  /** 사용자가 직접 한 말을 그 사용자의 대화에 저장한다 (통화 중 끼어들기). chat이 받는다. */
  chatUserMessage: "chat.userMessage",
  /** 브리지가 보낸 통화 사건 하나를 저장한 뒤 알린다 (받는 쪽이 있으면 쓴다). */
  callEvent: "call.event",
  walletFunded: "wallet.funded",
  permsChanged: "perms.changed",
  chainLimitChanged: "chain.limitChanged",
  chainPausedChanged: "chain.pausedChanged",
  /** 용이끼리 이야기에서 상대 용이의 차례 (peer가 내고 agent가 받는다, Y-16 5). */
  peerTurn: "peer.turn",
} as const;

/** 대화 사건 하나를 그 사용자의 대화에 싣는다 (chat이 받아 저장하고 스트림에 보낸다). */
export type ChatPublishEvent = { userId: string; event: ChatEvent };

/** 통화 중 끼어들기 같은, 사용자 말 저장 요청. */
export type ChatUserMessageEvent = { userId: string; message: { type: "user"; text: string; clientMessageId?: string; via?: "interject" } };

/** `call.event`: 저장한 통화 사건 하나 (callRef의 심부름과 사용자 포함). */
export type CallEventNotice = { callRef: string; errandId: string; userId: string; event: CallEvent };

/** 잔액을 읽었더니 잔액 부족으로 막힌 심부름이 풀릴 만큼 찼다 (wallet.md). 같은 일로 두 번 나가도 받는 쪽이 상태로 걸러 한 번만 이어간다. */
export type WalletFundedEvent = { userId: string; balance: bigint };

/** 사용자 한도나 멈춤이 서명 뒤 체인에서 바뀐 것이 확인됐다 (perms.md). 기다리던 심부름이 있으면 errand-actions가 새 확인 카드를 낸다. */
export type PermsChangedEvent = {
  userId: string;
  serviceId?: string;
  /** `false`면 체인 멈춤이 풀렸다 (멈춤 때문에 막힌 심부름이 새 확인 카드를 받는다). */
  paused?: boolean;
};

/** 인덱서가 읽은 체인 한도, 멈춤 바뀜. */
export type ChainLimitChangedEvent = { wallet: string; serviceId: string };
export type ChainPausedChangedEvent = { wallet: string; paused: boolean };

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

/** `peer.turn`: 용이끼리 이야기에 새 줄이 적혀 상대 용이 차례가 왔다. 숨기는 값은 싣지 않는다 (peer.md). */
export type PeerTurnEvent = {
  threadId: string;
  template: string;
  refId: string;
  /** 지금 차례인 쪽의 심부름. */
  toErrandId: string;
};
