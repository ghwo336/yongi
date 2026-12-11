import type { CallEvent, ChatEvent, ConfirmCard } from "@yongi/shared";
import type { ErrandRecord, SubscriptionPlan } from "../modules/cards/errand-record";

/**
 * 모듈 사이 사건 (structure.md "사건"). 거꾸로 알려야 할 때 서비스 주입 대신 이것을 쓴다.
 * 사건은 같은 프로세스 안에서만 돈다. 사건 이름은 여기 한 곳에서만 정한다.
 */
export const EVENTS = {
  accountDeleted: "account.deleted",
  errandChanged: "errand.changed",
  /** 사용자에게 가는 대화 사건 (chat이 저장하고 스트림에 보낸다). errand-actions처럼 chat을 import할 수 없는 모듈이 쓴다. */
  chatPublish: "chat.publish",
  /** 이미 저장된 확인 카드를 같은 자리에서 새 값으로 바꾼다 (주문 옵션 바꾸기, DR-70). 새 사건을 만들지 않는다. chat이 받는다. */
  chatReplaceCard: "chat.replaceCard",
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
  /** 용이끼리 이야기에 줄이 하나 적혔다 (용이끼리 탭의 실시간 말, Y-36). peer가 내고 peer 안의 스트림이 받는다. */
  peerLine: "peer.line",
  /** 사용자가 `needs_info` 심부름의 물음에 답했다 (후보 고르기 `pick`, 글). 대화를 이어가는 쪽(agent)이 받는다. */
  errandAnswered: "errand.answered",
  /** 심부름의 확인이 끝나 다른 모듈이 이어갈 일이 있다 (구독 시작 카드: 구독 행을 만든다). */
  errandConfirmed: "errand.confirmed",
  /**
   * 심부름 목록과 상세가 중고 줄(판매, 구매 심부름)의 재료를 묻는다 (DR-110). errands가 `emitAsync`로 내고 market이 `Map<심부름 id, MarketErrandFacts>`를 돌려준다.
   * errands는 market을 주입받지 못한다 (market이 errands를 쓴다): 거꾸로 묻는 길이라 사건이다. 받는 쪽이 없으면 중고 줄은 지금 모양 그대로다.
   */
  errandMarketFacts: "errand.marketFacts",
} as const;

/** `errand.marketFacts`: 이 사용자의 이 심부름들 (중고만 답한다). */
export type ErrandMarketFactsQuery = { userId: string; errands: readonly ErrandRecord[] };

/** 대화 사건 하나를 그 사용자의 대화에 싣는다 (chat이 받아 저장하고 스트림에 보낸다). */
export type ChatPublishEvent = { userId: string; event: ChatEvent };

/** 그 심부름의 가장 최근 확인 카드 사건을 `card`로 바꾼다. */
export type ChatReplaceCardEvent = { userId: string; card: ConfirmCard };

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
/** `peer.line`: 저장한 줄 하나 (줄 내용은 싣지 않고 id만, 받는 쪽이 읽는다). */
export type PeerLineEvent = { threadId: string; lineId: string };
/** `POST /errands/:id/answer`가 받은 답. optionId는 카드의 줄(`pick`), text는 글. */
export type ErrandAnsweredEvent = { userId: string; errandId: string; answer: { optionId: string } | { text: string } };

/** 확인이 끝난 심부름. `subscription_start`: 구독 시작 카드의 한도 서명이 체인에서 확인됐다. */
export type ErrandConfirmedEvent = { userId: string; errandId: string; what: "subscription_start"; serviceId: string; plan: SubscriptionPlan };
