import type { ErrandKind, PeerMoney, PeerTemplateId, Reputation } from "@yongi/shared";

/**
 * 용이끼리 심부름 하나 = 템플릿 하나 (product/peer.md "템플릿 계약"). peer는 이 값만 보고 이름으로 분기하지 않는다.
 * 숨기는 값은 템플릿 모듈 밖으로 나가지 않는다: 여기에는 "무엇이 숨겨지나"의 이름만 있다.
 */
export type PeerTemplate = {
  id: PeerTemplateId;
  kinds: readonly ErrandKind[];
  counterpart: "match" | "known";
  /** 상대 사람이 무엇을 눌러야 참여인가 (설명). */
  consent: string;
  /** 상대 용이에게 넘겨도 되는 정보 이름들. */
  shareable: readonly string[];
  /** 숨기는 값 이름들 (값은 템플릿 모듈 안에서만). */
  secrets: readonly string[];
  agreement: string;
  money: PeerMoney;
  afterwards: string;
  /** 상대에게 보이는 평판 (peerView 재료). */
  reputationOf(userId: string): Promise<Reputation>;
  /**
   * 이야기(`refId`)에 참여한 두 사용자. 막기가 이미 열린 이야기에도 먹도록 peer가 쓴다 (`isBlocked`). 모르면 undefined (막기를 보지 않는다).
   * 한쪽이 상대를 막으면 그 이야기의 말은 양쪽 어디로도 가지 않는다.
   */
  participantsOf?(refId: string): Promise<readonly [string, string] | undefined>;
};
