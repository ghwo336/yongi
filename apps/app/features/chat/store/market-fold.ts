import type { StoredChatEvent } from "@yongi/shared";
import { cardLife } from "./chat-state";
import type { ChatItem, ChatState } from "./chat-state";

/**
 * 대화 속 중고 카드 접기 (DR-98, 2026-12-09e DECISIONS 1절): 물건 키(`itemKey`)마다 마지막 사건 하나만 그린다.
 * 옛 사건은 빠지고(hide), 마지막 사건이 지금 눌러야 할 카드(살아 있고 버튼이 있다)면 크게(big), 아니면 한 줄(fold, CardFold)로 그린다.
 * 기록을 다시 읽어도 같은 규칙이다 (이 계획은 항목 목록만 보고 정해진다). 키가 없거나 접힌 줄 글(`fold`)이 없는 사건(옛 서버, 중고가 아닌 카드)은 건드리지 않는다.
 */
export type FoldLine = {
  title: string;
  status: string;
  tone: "muted" | "good";
  /** 진행 중이면 상태 앞 점 (진행 카드가 waiting) */
  live: boolean;
  /** 매물 사진 한 장: 확인 카드는 카드의 사진, 진행 카드는 서버가 싣는 `thumb` (같은 물건은 같은 그림, DR-103). 없으면 tag 아이콘 상자 */
  photoUrl?: string;
  /** 있으면 용이끼리 이야기 화면으로, 없으면 이 심부름 상세로 */
  threadId?: string;
  errandId: string;
};

export type FoldDecision = { mode: "hide" } | { mode: "big" } | { mode: "fold"; line: FoldLine };

/** `talk`: 이야기 중 줄(진행 카드가 waiting이고 이야기 화면이 있다). `deal`: 거래가 살아 있는 단계 줄 (서버 fold.deal) */
type Part = { index: number; itemKey: string; line: FoldLine; fromLive: boolean; big: boolean; talk: boolean; deal: boolean; /** 지금 눌릴 수 있는 확인 카드 (살아 있고 버튼이 있다) */ pending?: boolean };

function partOf(state: ChatState, item: ChatItem, index: number): Part | undefined {
  if (item.kind === "user") return undefined;
  const event: StoredChatEvent = item.event;
  if (event.type === "live_card") {
    const { live } = event;
    if (live.itemKey === undefined || live.fold === undefined) return undefined;
    const talk = live.state === "waiting" && live.market?.threadId !== undefined && live.market.ended === undefined;
    return {
      index,
      itemKey: live.itemKey,
      fromLive: true,
      // 거래 날 큰 카드 (DR-103): 서버가 `big`을 주면 이 카드가 물건의 지금 눌러야 할 카드다. 같은 물건의 다음 사건이 오면 그 사건이 이 카드를 줄로 접는다
      big: live.big === true,
      talk,
      deal: live.fold.deal === true,
      line: {
        // 이야기 카드는 제목이 "별용이와 이야기 중"이고 물건 제목은 sub다. 접힌 줄만 싣는 진행 카드는 title이 물건 제목이다
        title: live.sub ?? live.title,
        status: live.fold.status,
        tone: live.fold.tone ?? "muted",
        live: live.state === "waiting",
        ...(live.thumb !== undefined ? { photoUrl: live.thumb.url } : {}),
        // 이야기 중 줄만 이야기 화면으로 간다. 끝난 이야기 줄과 거래 줄은 이 심부름 상세로 간다 (DR-98)
        ...(talk && live.market?.threadId !== undefined ? { threadId: live.market.threadId } : {}),
        errandId: live.errandId,
      },
    };
  }
  if (event.type === "confirm_card") {
    const { card } = event;
    if (card.itemKey === undefined || card.fold === undefined) return undefined;
    // 눌러서 결과를 기다리는 카드(씀)는 결과 줄이 올 때까지 크게 남는다 (CardStates 씀 모양). 지난 카드는 줄로, 살아 있어도 버튼이 없으면 줄로
    const life = cardLife(state, item.key).life;
    const photoUrl = card.market?.thumb?.url ?? card.market?.photos?.[0]?.url;
    return {
      index,
      itemKey: card.itemKey,
      fromLive: false,
      // 정산 끝 카드는 별점을 매기기 전(살아 있음)까지 크게 둔다. 별점은 서버가 기억한다: 매기면(`myRating`) 서버가 같은 물건의 줄을 보내 바로 접히고, 3일이 지나도 안 매기면 서버가 줄 끝에 "별점 남기기"를 붙여 접는다 (DR-103)
      pending: life === "live" && card.primary !== undefined && card.fold.deal === true,
      big: life === "used" ? card.primary !== undefined : life === "live" && (card.primary !== undefined || (card.market?.rateFor !== undefined && card.market.myRating === undefined)),
      talk: false,
      deal: card.fold.deal === true,
      line: {
        title: card.market?.title ?? card.offer?.title ?? card.title ?? "",
        status: card.fold.status,
        tone: card.fold.tone ?? "muted",
        live: false,
        ...(photoUrl !== undefined ? { photoUrl } : {}),
        errandId: card.errandId,
      },
    };
  }
  return undefined;
}

const sameLine = (a: Part, b: Part): boolean => a.fromLive && b.fromLive && a.line.status === b.line.status && a.line.tone === b.line.tone && a.line.live === b.line.live;

/**
 * 항목 번호 -> 결정. 중고 접기 대상이 아닌 항목은 없다. 마지막 사건이 놓인 자리는 보통 그 사건의 자리(새 소식은 맨 아래)지만,
 * 같은 줄 글의 진행 카드가 이어 오면(이야기 중에 말이 오가는 것) 처음 그 줄이 놓인 자리를 지킨다: 새 줄이 생기지 않고 같은 줄이 바뀔 뿐이다 (DECISIONS 1절 4번).
 */
export function planMarketFolds(state: ChatState): Map<number, FoldDecision> {
  const byKey = new Map<string, Part[]>();
  const plan = new Map<number, FoldDecision>();
  state.items.forEach((item, index) => {
    const part = partOf(state, item, index);
    if (part === undefined) return;
    // 이야기 중 줄은 거래 단계 줄(성사 확인 카드, 팔기로, 돈 맡김 ...) 뒤에 늦게 와도 그 줄을 가리거나 되돌리지 않는다. 이야기 줄은 이야기 줄만 바꾼다
    const list0 = byKey.get(part.itemKey);
    const lastOther = list0?.filter((p) => !p.talk).at(-1);
    if (part.talk && lastOther?.deal === true) {
      plan.set(index, { mode: "hide" });
      return;
    }
    // 지금 눌릴 수 있는 확인 카드는 뒤에 온 진행 줄(거래 줄이 아닌 것)이 가리지 않는다 (DR-103): 결제 서명을 취소하거나 막혀서 카드가 다시 눌리게 돌아와도 보인다.
    // 그 카드 자신의 결과 줄(눌린 뒤 `used`, 결제가 확인된 뒤의 `deal` 줄, 시간이 지나 `expired`)만 카드를 줄로 접는다
    if (lastOther?.pending === true && part.fromLive && !part.deal) {
      plan.set(index, { mode: "hide" });
      return;
    }
    const list = byKey.get(part.itemKey);
    if (list === undefined) byKey.set(part.itemKey, [part]);
    else list.push(part);
  });
  for (const parts of byKey.values()) {
    const last = parts[parts.length - 1];
    if (last === undefined) continue;
    let anchor = parts.length - 1;
    while (anchor > 0) {
      const before = parts[anchor - 1];
      const current = parts[anchor];
      if (before === undefined || current === undefined || !sameLine(before, current)) break;
      anchor -= 1;
    }
    for (const part of parts) plan.set(part.index, { mode: "hide" });
    // 크게 둘 마지막 카드는 자기 자리에서 그린다. 줄은 같은 줄 글이 이어진 처음 자리를 지킨다
    if (last.big) plan.set(last.index, { mode: "big" });
    else plan.set(parts[anchor]?.index ?? last.index, { mode: "fold", line: last.line });
  }
  return plan;
}
