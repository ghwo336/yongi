import type { ErrandKind, PeerMoney, PeerSummaryView, PeerTemplateId, PeerThreadStatus, PeerWaitingView, Reputation, Species } from "@yongi/shared";

/**
 * 용이끼리 탭이 한 이야기를 그리려고 템플릿 모듈에게 받는 재료 (Y-36). 보는 사람의 눈으로 본 것이고,
 * 숨기는 값(최저가, 최고가)은 여기에 없다. `summary.lines`는 템플릿이 정하는 `{ label, value }` 글이라 peer는 값을 해석하지 않는다.
 */
export type PeerThreadFacts = {
  /** 보는 사람 쪽 심부름 */
  viewerErrandId: string;
  /** 템플릿이 정한 내 역할 이름 */
  role: string;
  theirs: { name: string; species: Species };
  status: PeerThreadStatus;
  /** "중고 · 파는 중" (끝나면 "중고 · 팔았음", "중고 · 안 맞음") */
  kindLabel: string;
  /** 물건 이름. 목록 줄은 만날 곳이 있으면 " · {만날 곳}"을 붙인다 */
  itemTitle: string;
  place?: string;
  summary: PeerSummaryView;
  /** 끝남 탭 마지막 말 자리에 대신 쓰는 까닭 (DR-111: 내가 확인을 안 눌러 끝났을 때) */
  endReason?: string;
};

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
  /** 이 사용자가 참여한 이야기의 참조 id들 (용이끼리 탭 목록). 없으면 탭에 나오지 않는다. */
  threadRefsOf?(userId: string): Promise<readonly string[]>;
  /** 보는 사람의 눈으로 본 이야기 재료. 이 사용자가 참여자가 아니면 undefined (있는지 알 수 없게 같은 값). */
  factsOf?(refId: string, viewerUserId: string): Promise<PeerThreadFacts | undefined>;
  /** 이야기가 아직 없는 내 일 (상대 찾는 중, DR-111). 진행 중 탭 맨 아래 묶음. 없으면 묶음이 없다 */
  waitingOf?(userId: string): Promise<PeerWaitingView[]>;
};
