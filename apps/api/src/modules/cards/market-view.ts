import { formatKstDay, formatKstTime, formatWon, formatWonShort, kstDayStartMs, withParticle } from "@yongi/shared";
import type { ErrandKind, ErrandView, FactLine, PhotoRef } from "@yongi/shared";

/**
 * 심부름 목록의 종류 꼬리표 글 (DR-110, 2026-12-11b DECISIONS 1절 "종류 글"). 모든 줄과 진행 카드 제목 앞.
 * 보드의 "일정"은 심부름 종류가 아니라(캘린더 쓰기는 심부름 행이 없다) 여기 없다.
 */
export const KIND_LABEL: Record<ErrandKind, string> = {
  sell: "중고 팔기",
  buy: "중고 구하기",
  order: "주문",
  reservation: "예약",
  train: "기차",
  call_shop: "전화",
  subscription_charge: "구독",
  call_refund: "환불 전화",
};

/** 타이머가 있는 짧은 심부름 (DR-110): 진행 카드(`live`)는 이 종류에만. 중고와 구독 줄에는 없다. */
export const TIMED_KINDS: ReadonlySet<ErrandKind> = new Set(["order", "reservation", "call_shop", "call_refund", "train"]);

export type MarketStage = NonNullable<ErrandView["market"]>["stage"];

/**
 * 심부름 목록이 중고 줄 하나를 그리는 재료 (market이 만든다, 보는 사람 = 심부름 주인). 한계 가격은 주인 자기 구하기의 최고가(`ceiling`)만 들어온다:
 * 그 값은 내 화면에만 보인다 (DR-110 "내 최고가는 내 화면에만"). 상대 한계 가격은 이 모양에 없다.
 */
export type MarketErrandFacts = {
  side: "seller" | "buyer";
  /** 물건 이름 (매물 제목, 짝이 없는 구하기는 구하기 요약) */
  title: string;
  stage: MarketStage;
  needsYou: boolean;
  /** 오른쪽 위 가격: 공개 가격, 맞춘 가격, 또는 내 최고가(`ceiling`이면 "N만 원까지") */
  priceAokrw?: bigint;
  ceiling?: boolean;
  peerName?: string;
  /** 흥정 중 상대의 마지막 제시가 */
  theirOfferAokrw?: bigint;
  meetAtMs?: number;
  place?: string;
  /** 올린 때 (N일째) */
  openedAtMs: number;
  changedAtMs: number;
  thumb?: PhotoRef;
  threadId?: string;
  listingId?: string;
  wantId?: string;
  /** 내리기 시트 (매물, 구하기가 열려 있을 때만) */
  withdrawable: boolean;
  /** 성사 제안 뒤라 못 내린다 */
  locked: boolean;
  /** 서버가 접은 거래가 환불로 끝났다 (노쇼 환불, 판정 환불, 늦은 결제 환불). 닫힌 줄 부제가 "환불됐어요" */
  refunded?: true;
};

const dot = " · ";
const DAY_MS = 86_400_000;

/** "N일째": 올린 날이 1일째 (한국 날짜로 센다). */
export function daysLabel(openedAtMs: number, nowMs: number): string {
  return String(daysSinceOpened(openedAtMs, nowMs)) + "일째";
}

/** 올린 뒤 몇째 날인가 (한국 날짜, 올린 날 = 1). "N일째"와 내리기 카드 "올린 지 N일"이 같이 쓴다. */
export function daysSinceOpened(openedAtMs: number, nowMs: number): number {
  return Math.max(0, Math.round((kstDayStartMs(nowMs) - kstDayStartMs(openedAtMs)) / DAY_MS)) + 1;
}

/** 구하기 가격 자리 "30만 원까지" (DR-110). 원 단위 줄임 표기 + "까지". */
export const ceilingText = (ceilingAokrw: bigint): string => formatWonShort(ceilingAokrw) + "까지";

/** 상태 글 (부제), 꼬리표 (DR-110 표). 꽃색(pill)은 내 확인 필요에만. */
export function marketRowText(f: MarketErrandFacts, nowMs: number): { sub: string; tag: ErrandView["statusTag"] } {
  const peer = f.peerName ?? "상대";
  const trading = { label: "거래 중", tone: "muted" as const };
  const needs = { label: "내 확인 필요", tone: "accent" as const, shape: "pill" as const };
  switch (f.stage) {
    case "searching":
      return { sub: (f.side === "seller" ? "사려는 사람 찾는 중" : "파는 사람 찾는 중") + dot + daysLabel(f.openedAtMs, nowMs), tag: { label: "찾는 중", tone: "muted", shape: "dot" } };
    case "haggling":
      return { sub: withParticle(peer, "과/와") + " 흥정 중" + (f.theirOfferAokrw === undefined ? "" : dot + "상대 " + formatWon(f.theirOfferAokrw)), tag: { label: "흥정 중", tone: "muted", shape: "dot" } };
    case "agreed":
      return { sub: withParticle(peer, "과/와") + " " + (f.priceAokrw === undefined ? "" : formatWon(f.priceAokrw) + "에 ") + "맞췄어요", tag: f.needsYou ? needs : trading };
    case "funded":
      return { sub: "돈 맡김" + (f.meetAtMs === undefined ? "" : dot + formatKstDay(f.meetAtMs) + (f.place === undefined || f.place.trim() === "" ? "" : " " + f.place.trim())), tag: trading };
    case "dealday":
      return { sub: "오늘" + (f.meetAtMs === undefined ? "" : " " + formatKstTime(f.meetAtMs)) + (f.place === undefined || f.place.trim() === "" ? "" : " " + f.place.trim()), tag: f.needsYou ? needs : trading };
    case "handed":
      return { sub: f.side === "seller" ? "건넸어요" + dot + "3일 뒤 들어와요" : "받았어요", tag: trading };
    case "checking":
      return { sub: "확인 중이에요", tag: { label: "확인 중", tone: "muted" } };
    case "done":
      return { sub: (f.side === "seller" ? "팔았어요" : "샀어요") + (f.priceAokrw === undefined ? "" : dot + formatWon(f.priceAokrw)), tag: { label: "다녀옴", tone: "muted" } };
    case "withdrawn":
      return { sub: "그만둠", tag: { label: "내렸어요", tone: "muted" } };
    case "draft":
      return { sub: "초안", tag: { label: "확인 기다림", tone: "muted" } };
    case "closed":
      // 꼬리표는 쓰는 쪽(cards.view)이 심부름 상태 꼬리표로 바꾼다
      return { sub: f.refunded === true ? "환불됐어요" : "그만둠", tag: { label: "그만둠", tone: "muted" } };
  }
}

/** 오른쪽 위 가격 글: 내 구하기 최고가는 "N만 원까지", 그 밖은 "95,000원". */
export function marketAmountText(f: MarketErrandFacts): string | undefined {
  if (f.priceAokrw === undefined) return undefined;
  return f.ceiling === true ? ceilingText(f.priceAokrw) : formatWon(f.priceAokrw);
}

/** 내리기 시트 글 (DR-112 4절): 제목 "{물건}을 내릴까요?" (구하기 "{물건} 구하기를 그만둘까요?"), 본문 + 흥정 중이면 "{상대}와 하던 흥정도 접혀요." */
export function withdrawSheet(f: MarketErrandFacts): { title: string; body: string } {
  const title = f.side === "seller" ? withParticle(f.title, "을/를") + " 내릴까요?" : f.title + " 구하기를 그만둘까요?";
  const stop = (f.side === "seller" ? "사려는 사람" : "파는 사람") + " 찾기를 멈춰요. 돈은 움직이지 않아요.";
  const haggle = f.stage === "haggling" && f.peerName !== undefined ? " " + withParticle(f.peerName, "과/와") + " 하던 흥정도 접혀요." : "";
  return { title, body: stop + haggle };
}

/** 상세 줄 (MarketWithdrawStates 1번 타일): 가격 한 줄과 상태 한 줄. */
export function marketDetailLines(f: MarketErrandFacts, sub: string): FactLine[] {
  const lines: FactLine[] = [];
  const amount = marketAmountText(f);
  if (amount !== undefined) lines.push({ label: f.ceiling === true ? "최고가" : f.stage === "searching" || f.stage === "haggling" || f.stage === "draft" ? "보여 줄 가격" : "가격", value: amount, tone: "strong" });
  lines.push({ label: "상태", value: sub });
  return lines;
}
