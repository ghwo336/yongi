import { formatWon } from "@yongi/shared";
import type { DealStatus, PeerSummaryView, PeerThreadStatus } from "@yongi/shared";

/**
 * 용이끼리 탭이 중고 거래 하나를 그릴 때 쓰는 글과 상태 (Y-36). 보는 사람의 눈으로만 만든다.
 * 한계 가격(최저가, 최고가)은 이 파일에 들어오지 않는다: 들어오는 값은 공개 가격(priceShown)과 성사 뒤 맞춘 가격(deal.price)뿐이다.
 */
export type PeerSide = "seller" | "buyer";

/**
 * 거래 상태 -> 이야기 상태 = 꼬리표 (DR-93 표, 흥정 중은 DR-109). 확인할 차례가 내 쪽이면 needs_you (판매자는 성사 제안, 구매자는 판매자 확인 뒤 결제).
 * 결제(funded), 건넴(handed), 받음(received)은 아직 거래가 도는 중이라 끝남이 아니라 trading, 문제 신고(disputed)는 checking (둘 다 진행 중 탭).
 * 거래가 끝나면(released) 내가 판 쪽은 sold, 산 쪽은 bought. 접힌 거래(failed)는 값이나 조건이 안 맞아 접혔으면(price, time) mismatch,
 * 그 밖(기한 지남, 한쪽이 그만, 건넬 기한을 못 지켜 접힘 `deadline`, 이유를 모르는 옛 행)은 closed. 환불(refunded)은 refunded "환불됐어요" (DR-97, 끝남 탭).
 */
export function peerStatusOf(side: PeerSide, dealStatus: string, failReason?: string | null): PeerThreadStatus {
  const status = dealStatus === "matched" ? "matched" : (dealStatus as DealStatus);
  // 흥정 중 (DR-109): 성사 전 이야기는 haggling "흥정 중". 판매자 확인을 기다리는 구매자는 거래가 시작된 쪽이라 trading "거래 중" (DR-111 묶음 순서)
  if (status === "matched") return "haggling";
  if (status === "proposed") return side === "seller" ? "needs_you" : "trading";
  if (status === "seller_agreed") return side === "buyer" ? "needs_you" : "trading";
  if (status === "funded" || status === "handed" || status === "received") return "trading";
  if (status === "disputed") return "checking";
  if (status === "released") return side === "seller" ? "sold" : "bought";
  if (status === "failed") return failReason === "price" || failReason === "time" ? "mismatch" : "closed";
  if (status === "refunded") return "refunded"; // 환불로 끝난 거래 (DR-97): "환불됐어요", 끝남 탭
  return "closed";
}

export const PEER_COPY = {
  kind: {
    seller: { live: "중고 · 파는 중", deal: "중고 · 팔았음" },
    buyer: { live: "중고 · 사는 중", deal: "중고 · 샀음" },
    /** DR-104: 종류 줄 상태 글. 값이나 조건이 안 맞음 / 기한이나 그만으로 이야기 끝 */
    mismatch: "중고 · 안 맞음",
    closed: "중고 · 이야기 끝",
    /** 환불로 끝난 거래 (DR-101): 파는 쪽, 사는 쪽 같은 글 */
    refunded: "중고 · 환불됨",
  },
  tag: {
    seller: { live: "중고 · 내가 파는 중", deal: "중고 · 내가 팔았음" },
    buyer: { live: "중고 · 내가 사는 중", deal: "중고 · 내가 샀음" },
    off: "중고 · 안 맞음",
  },
  statusText: { talking: "이야기 중", haggling: "흥정 중", needs_you: "내 확인 필요", trading: "거래 중", checking: "확인 중", sold: "팔았어요", bought: "샀어요", mismatch: "안 맞았어요", closed: "이야기가 끝났어요", refunded: "환불됐어요" },
  labels: { offerNow: "지금 제시", shownPrice: "공개 가격", agreedPrice: "맞춘 가격", place: "만날 곳", status: "상태" },
  privateNote: { seller: "내 최저가는 상대 용이에게 보이지 않아요", buyer: "내 최고가는 상대 용이에게 보이지 않아요" },
} as const;

/** 접힌 이야기(mismatch, closed)는 "안 맞음", 거래가 끝난 이야기(sold, bought)는 "팔았음", "샀음". 거래 중, 확인 중은 아직 파는 중, 사는 중이다. */
const isOff = (status: PeerThreadStatus): boolean => status === "mismatch" || status === "closed";
const isDealt = (status: PeerThreadStatus): boolean => status === "sold" || status === "bought";

export function kindLabelOf(side: PeerSide, status: PeerThreadStatus): string {
  if (status === "refunded") return PEER_COPY.kind.refunded;
  if (status === "mismatch") return PEER_COPY.kind.mismatch;
  if (status === "closed") return PEER_COPY.kind.closed;
  return isDealt(status) ? PEER_COPY.kind[side].deal : PEER_COPY.kind[side].live;
}

export type PeerSummaryInput = {
  side: PeerSide;
  status: PeerThreadStatus;
  title: string;
  /** 매물 공개 가격 (aokrw) */
  priceShownAokrw: bigint;
  /** 성사 뒤 맞춘 가격 (aokrw). 성사 전에는 없다 */
  agreedAokrw: bigint | null;
  area: string;
  photoUrl?: string;
  /** 흥정 중 지금 서로 부른 값 (aokrw, DR-109). 둘 중 하나라도 있으면 "지금 제시: 내 {x} · 상대 {y}" 줄을 맨 위에 둔다 */
  offers?: { mineAokrw?: bigint; theirsAokrw?: bigint };
};

/** 요약 칸: 가격 한 줄(성사 뒤 맞춘 가격, 아니면 공개 가격), 만날 곳(있으면), 상태. 숨기는 값은 글로만 ("내 최저가는 ... 보이지 않아요"). */
export function buildPeerSummary(input: PeerSummaryInput): PeerSummaryView {
  const agreed = input.agreedAokrw !== null && !isOff(input.status);
  const lines: { label: string; value: string }[] = [];
  const offers = input.status === "haggling" ? input.offers : undefined;
  if (offers !== undefined && (offers.mineAokrw !== undefined || offers.theirsAokrw !== undefined)) {
    const part = (who: string, v: bigint | undefined): string | undefined => (v === undefined ? undefined : who + " " + formatWon(v));
    const value = [part("내", offers.mineAokrw), part("상대", offers.theirsAokrw)].filter((x): x is string => x !== undefined).join(" · ");
    lines.push({ label: PEER_COPY.labels.offerNow, value });
  }
  lines.push(
    agreed ? { label: PEER_COPY.labels.agreedPrice, value: formatWon(input.agreedAokrw as bigint) } : { label: PEER_COPY.labels.shownPrice, value: formatWon(input.priceShownAokrw) },
  );
  if (input.area.trim() !== "") lines.push({ label: PEER_COPY.labels.place, value: input.area.trim() });
  lines.push({ label: PEER_COPY.labels.status, value: PEER_COPY.statusText[input.status] });
  const tag = isOff(input.status) ? PEER_COPY.tag.off : isDealt(input.status) ? PEER_COPY.tag[input.side].deal : PEER_COPY.tag[input.side].live;
  return {
    title: input.title,
    ...(input.photoUrl === undefined ? {} : { photoUrl: input.photoUrl }),
    tag,
    lines,
    privateNote: PEER_COPY.privateNote[input.side],
  };
}
