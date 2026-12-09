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
  /** 카드가 가진 매물 사진 (진행 카드는 사진이 없다) */
  photoUrl?: string;
  /** 있으면 용이끼리 이야기 화면으로, 없으면 이 심부름 상세로 */
  threadId?: string;
  errandId: string;
};

export type FoldDecision = { mode: "hide" } | { mode: "big" } | { mode: "fold"; line: FoldLine };

type Part = { index: number; itemKey: string; line: FoldLine; fromLive: boolean; big: boolean };

function partOf(state: ChatState, item: ChatItem, index: number): Part | undefined {
  if (item.kind === "user") return undefined;
  const event: StoredChatEvent = item.event;
  if (event.type === "live_card") {
    const { live } = event;
    if (live.itemKey === undefined || live.fold === undefined) return undefined;
    return {
      index,
      itemKey: live.itemKey,
      fromLive: true,
      big: false,
      line: {
        // 이야기 카드는 제목이 "별용이와 이야기 중"이고 물건 제목은 sub다. 접힌 줄만 싣는 진행 카드는 title이 물건 제목이다
        title: live.sub ?? live.title,
        status: live.fold.status,
        tone: live.fold.tone ?? "muted",
        live: live.state === "waiting",
        ...(live.market?.threadId !== undefined ? { threadId: live.market.threadId } : {}),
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
      big: life === "used" || (life === "live" && card.primary !== undefined),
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
  state.items.forEach((item, index) => {
    const part = partOf(state, item, index);
    if (part === undefined) return;
    const list = byKey.get(part.itemKey);
    if (list === undefined) byKey.set(part.itemKey, [part]);
    else list.push(part);
  });
  const plan = new Map<number, FoldDecision>();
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
