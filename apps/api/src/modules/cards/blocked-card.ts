import type { AppErrorCode, ConfirmCard, FactLine } from "@yongi/shared";
import { formatWon, withParticle } from "@yongi/shared";
import type { ErrandRecord, StoredQuote } from "./errand-record";

/**
 * 막힘 카드 (blocked.md, blocked-more.md, blocked-more-2.md, no-funds.md 보드 글 그대로). 돈은 안 나갔고 토큰이 없는 카드다(action none).
 * 숫자는 체인에서 읽은 값을 호출한 쪽이 `BlockedContext`로 준다 (LLM이 만들지 않는다). 시안에 줄이 없는 경우는 줄을 만들지 않는다.
 */
export type BlockedContext = {
  /** 서비스 기간 한도 (serviceStatus.periodLimit). */
  periodLimitAokrw?: bigint;
  /** 이번 창에서 지금까지 쓴 돈 (serviceStatus.used). */
  usedAokrw?: bigint;
  /** 한 번에 쓸 돈 (PCL 전역 한도). */
  perTxLimitAokrw?: bigint;
  /** 지갑 잔액. */
  balanceAokrw?: bigint;
  /** 용이 이름 (쉬는 중 카드). */
  yongiName?: string;
};

const CHAIN_NOTE = { icon: "shield", text: "보내기 전에 마루 체인에 물어봐서 돈은 안 나갔어요", chain: true } as const;
const QUIT = { label: "그만둘래", action: { do: "decline" } } as const;
const SEARCH_AGAIN = { label: "다시 찾기", action: { do: "send", text: "다시 찾아줘" } } as const;
const STOP = { label: "그만", action: { do: "decline" } } as const;

/**
 * 서비스 기간 한도 카드의 금액 줄 이름: 시안(blocked.md)은 주문의 "이번 주문"뿐이다. 다른 종류는 이름의 출처가 없어 줄을 만들지 않는다.
 * 한 번에 쓸 돈 카드(blocked-more.md)의 금액 줄은 "이번 {물건}"인데 화면 문서가 물건 이름의 출처를 정하지 않아 줄을 만들지 않는다 (시안 요청 대상).
 */
const PERIOD_ITEM: Partial<Record<ErrandRecord["kind"], string>> = { order: "이번 주문" };
/** 잔액 부족 카드의 첫 줄 이름: 시안(no-funds.md)은 예약의 "보증금"뿐이다. */
const DEPOSIT_ITEM: Partial<Record<ErrandRecord["kind"], string>> = { reservation: "보증금" };

function base(errand: ErrandRecord, say: string, lines: FactLine[], rest: Partial<ConfirmCard>): ConfirmCard {
  return { errandId: errand.id, action: "none", variant: "blocked", say, lines, notes: [], ...rest };
}

export function buildBlockedCard(errand: ErrandRecord, quote: StoredQuote, code: AppErrorCode, ctx: BlockedContext): ConfirmCard {
  const amount = BigInt(quote.amountAokrw);
  const service = quote.serviceName;
  switch (code) {
    case "CHAIN_SERVICE_PERIOD_LIMIT": {
      const lines: FactLine[] = [];
      if (ctx.periodLimitAokrw !== undefined) lines.push({ label: "합쳐서 쓸 돈", value: formatWon(ctx.periodLimitAokrw) });
      if (ctx.usedAokrw !== undefined) lines.push({ label: "지금까지 씀", value: formatWon(ctx.usedAokrw) });
      const periodItem = PERIOD_ITEM[errand.kind];
      if (periodItem !== undefined) lines.push({ label: periodItem, value: formatWon(amount), tone: "danger" });
      return base(errand, "못 갔어용. " + service + "에서 합쳐서 쓸 돈이 모자라용.", lines, {
        notes: [CHAIN_NOTE],
        primary: { label: "한도 늘리기", action: { do: "resume" } },
        secondary: QUIT,
      });
    }
    case "CHAIN_PER_TX_LIMIT": {
      const lines: FactLine[] = [];
      if (ctx.perTxLimitAokrw !== undefined) lines.push({ label: "한 번에 쓸 돈", value: formatWon(ctx.perTxLimitAokrw) });
      const say = ctx.perTxLimitAokrw === undefined ? "한 번에 쓸 돈을 넘어서 못 갔어용." : formatWon(amount) + "이라 한 번에 쓸 돈 " + formatWon(ctx.perTxLimitAokrw) + "을 넘어서 못 갔어용.";
      return base(errand, say, lines, { notes: [CHAIN_NOTE], primary: { label: "한도 늘리기", action: { do: "resume" } }, secondary: QUIT });
    }
    case "CHAIN_SERVICE_DISABLED":
      return base(errand, withParticle(service, "이/가") + " 꺼져 있어서 못 갔어용.", [{ label: service, value: "꺼짐" }], {
        notes: [CHAIN_NOTE],
        primary: errand.serviceId === null ? undefined : { label: "켜러 가기", action: { do: "open", to: "perms/[serviceId]", id: errand.serviceId } },
        secondary: QUIT,
      });
    case "CHAIN_PAUSED": {
      const name = ctx.yongiName ?? "용이";
      return base(errand, withParticle(name, "이/가") + " 쉬는 중이라 못 갔어용.", [{ label: name, value: "쉬는 중" }], {
        notes: [CHAIN_NOTE],
        primary: { label: "다시 깨우기", action: { do: "unpause" } },
        secondary: QUIT,
      });
    }
    case "CHAIN_KYC":
      return base(errand, "본인 인증을 해야 돈을 쓸 수 있어용.", [{ label: "본인 인증", value: "안 됨" }], {
        notes: [{ icon: "shield", text: "마루 체인이 막아서 돈은 안 나갔어요", chain: true }],
        primary: { label: "인증하러 가기", action: { do: "open", to: "verify-identity" } },
        secondary: { label: "나중에", action: { do: "decline" } },
      });
    case "CHAIN_INSUFFICIENT_FUNDS": {
      const lines: FactLine[] = [];
      const item = DEPOSIT_ITEM[errand.kind];
      if (item !== undefined) lines.push({ label: item, value: formatWon(amount) });
      if (ctx.balanceAokrw !== undefined) {
        lines.push({ label: "지갑에 있는 돈", value: formatWon(ctx.balanceAokrw) });
        const lack = amount > ctx.balanceAokrw ? amount - ctx.balanceAokrw : 0n;
        lines.push({ label: "모자란 돈", value: formatWon(lack), tone: "danger", divider: true });
      }
      return base(errand, "지갑에 돈이 모자라서 못 갔어용.", lines, {
        primary: { label: "지갑 채우기", action: { do: "open", to: "me/topup" } },
        secondary: QUIT,
      });
    }
    // 다 팔림, 없어진 후보 (DR-39, DECISIONS.md): 제목 없이 용이 말, 줄과 방패 없음, "다시 찾기"(주)와 "그만". 돈은 안 나갔고 체인이 막은 일도 아니다.
    // "다시 찾기"는 내 말 한 줄("다시 찾아줘")로 보낸다 (심부름을 새로 찾는 일은 용이가 하고, 결제는 그 뒤 확인 카드에서만)
    case "OFFER_SOLD_OUT":
      return base(errand, "방금 다 팔렸어용.", [], { primary: SEARCH_AGAIN, secondary: STOP });
    case "OFFER_NOT_FOUND":
      return base(errand, "이 후보가 사라졌어용. 다시 찾아볼까용?", [], { primary: SEARCH_AGAIN, secondary: STOP });
    // 시안에 카드가 없는 막힘: 줄과 주 버튼을 만들지 않고 errors.md의 용이 말과 공통 "그만둘래"만 둔다 (글은 errors.md 그대로, 시안 요청 대상).
    case "CHAIN_SERVICE_PER_TX":
      return base(errand, service + "에서 한 번에 쓸 돈을 넘어용", [], { secondary: QUIT });
    case "CHAIN_SERVICE_EXPIRED":
      return base(errand, service + " 권한이 끝났어용", [], { secondary: QUIT });
    case "CHAIN_NOT_ENROLLED":
      return base(errand, "용이 준비가 덜 끝났어용", [], { secondary: QUIT });
    case "CHAIN_LIMIT_UNSET":
      return base(errand, "한도 설정이 덜 끝났어용", [], { secondary: QUIT });
    default:
      return base(errand, "앗, 뭔가 꼬였어용", [], { secondary: QUIT });
  }
}
