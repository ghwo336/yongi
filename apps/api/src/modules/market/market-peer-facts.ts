import { formatWon } from "@yongi/shared";
import type { DealStatus, PeerSummaryView, PeerThreadStatus } from "@yongi/shared";

/**
 * 용이끼리 탭이 중고 거래 하나를 그릴 때 쓰는 글과 상태 (Y-36). 보는 사람의 눈으로만 만든다.
 * 한계 가격(최저가, 최고가)은 이 파일에 들어오지 않는다: 들어오는 값은 공개 가격(priceShown)과 성사 뒤 맞춘 가격(deal.price)뿐이다.
 */
export type PeerSide = "seller" | "buyer";

/**
 * 거래 상태 -> 이야기 상태. 확인할 차례가 내 쪽이면 needs_you (판매자는 성사 제안, 구매자는 판매자 확인 뒤 결제).
 * 결제(funded)부터는 이야기가 끝나고 거래가 진행되므로 done_deal로 본다 (돈과 건네기는 대화의 카드가 맡는다).
 */
export function peerStatusOf(side: PeerSide, dealStatus: string): PeerThreadStatus {
  const status = dealStatus === "matched" ? "matched" : (dealStatus as DealStatus);
  if (status === "matched") return "talking";
  if (status === "proposed") return side === "seller" ? "needs_you" : "talking";
  if (status === "seller_agreed") return side === "buyer" ? "needs_you" : "talking";
  if (status === "failed" || status === "refunded") return "done_off";
  return "done_deal";
}

export const PEER_COPY = {
  kind: {
    seller: { live: "중고 · 파는 중", deal: "중고 · 팔았음" },
    buyer: { live: "중고 · 사는 중", deal: "중고 · 샀음" },
    off: "중고 · 안 맞음",
  },
  tag: {
    seller: { live: "중고 · 내가 파는 중", deal: "중고 · 내가 팔았음" },
    buyer: { live: "중고 · 내가 사는 중", deal: "중고 · 내가 샀음" },
    off: "중고 · 안 맞음",
  },
  statusText: { talking: "이야기 중", needs_you: "내 확인 필요", done_deal: "거래했어요", done_off: "이야기가 끝났어요" },
  labels: { shownPrice: "공개 가격", agreedPrice: "맞춘 가격", place: "만날 곳", status: "상태" },
  privateNote: { seller: "내 최저가는 상대 용이에게 보이지 않아요", buyer: "내 최고가는 상대 용이에게 보이지 않아요" },
} as const;

export function kindLabelOf(side: PeerSide, status: PeerThreadStatus): string {
  return status === "done_off" ? PEER_COPY.kind.off : status === "done_deal" ? PEER_COPY.kind[side].deal : PEER_COPY.kind[side].live;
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
};

/** 요약 칸: 가격 한 줄(성사 뒤 맞춘 가격, 아니면 공개 가격), 만날 곳(있으면), 상태. 숨기는 값은 글로만 ("내 최저가는 ... 보이지 않아요"). */
export function buildPeerSummary(input: PeerSummaryInput): PeerSummaryView {
  const agreed = input.agreedAokrw !== null && input.status !== "done_off";
  const lines: { label: string; value: string }[] = [
    agreed ? { label: PEER_COPY.labels.agreedPrice, value: formatWon(input.agreedAokrw as bigint) } : { label: PEER_COPY.labels.shownPrice, value: formatWon(input.priceShownAokrw) },
  ];
  if (input.area.trim() !== "") lines.push({ label: PEER_COPY.labels.place, value: input.area.trim() });
  lines.push({ label: PEER_COPY.labels.status, value: PEER_COPY.statusText[input.status] });
  const tag = input.status === "done_off" ? PEER_COPY.tag.off : input.status === "done_deal" ? PEER_COPY.tag[input.side].deal : PEER_COPY.tag[input.side].live;
  return {
    title: input.title,
    ...(input.photoUrl === undefined ? {} : { photoUrl: input.photoUrl }),
    tag,
    lines,
    privateNote: PEER_COPY.privateNote[input.side],
  };
}
