import type { Candidate, RecentErrand, SearchConstraints } from "@yongi/connectors";
import { AppError, formatWon, wonToAokrw } from "@yongi/shared";
import type { ConfirmCard, ErrandKind } from "@yongi/shared";
import { z } from "zod";
import { StoredQuoteSchema } from "../../cards/errand-record";
import { kstText } from "./format";
import { whenText } from "./reservation-flow";
import { defineTool, wrapData } from "./tool";
import type { ToolDeps } from "./tool";

const KST_DATE = /^\d{4}-\d{2}-\d{2}$/;
const KST_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** 찾기를 맡은 심부름 종류 (구독 회차는 구독 모듈이 만든다). */
const SEARCH_KINDS = ["order", "reservation", "train"] as const satisfies readonly ErrandKind[];

const ConstraintsSchema = z.object({
  area: z.string().max(40).optional().describe("예약 지역 (예: 강남역)"),
  date: z.string().regex(KST_DATE).optional().describe("한국 날짜 YYYY-MM-DD (예약, 열차)"),
  time: z.string().regex(KST_TIME).optional().describe("한국 시각 HH:mm (예약 시각, 열차 출발 이후)"),
  arriveBy: z.string().regex(KST_TIME).optional().describe("열차 도착 상한 HH:mm"),
  partySize: z.number().int().min(1).max(20).optional().describe("예약 인원"),
  seatCount: z.number().int().min(1).max(9).optional().describe("열차 장수"),
  depStation: z.string().max(20).optional(),
  arrStation: z.string().max(20).optional(),
  maxAmountWon: z.string().regex(/^[0-9]{1,9}$/).optional().describe("이 금액(원) 안에서만 찾기. 원 단위 정수를 글자로 (예: \"10000\")"),
});

/** 연결이 모르는 값(maxAmountWon)을 연결의 칸(maxAmountAokrw bigint)으로 옮긴다. 거르는 값일 뿐 결제 금액이 아니다. */
function toConstraints(c: z.infer<typeof ConstraintsSchema>): SearchConstraints {
  const { maxAmountWon, ...rest } = c;
  return { ...rest, ...(maxAmountWon === undefined ? {} : { maxAmountAokrw: wonToAokrw(BigInt(maxAmountWon)) }) };
}

/** 후보 하나를 모델에 주는 모양: 외부 글은 감싸고, 값은 서버가 글로 쓴다. */
export function candidateView(c: Candidate): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(c.fields)) fields[key] = typeof value === "object" ? wrapData(value) : value;
  return {
    serviceId: c.serviceId,
    offerRef: wrapData({ source: c.serviceId, text: c.offerRef }),
    title: wrapData(c.title),
    ...(c.sub === undefined ? {} : { sub: wrapData(c.sub) }),
    ...(c.priceAokrw === undefined ? {} : { price: formatWon(c.priceAokrw) }),
    available: c.available,
    ...(c.startAtMs === undefined ? {} : { startKst: kstText(c.startAtMs) }),
    ...(c.train === undefined
      ? {}
      : { train: { dep: wrapData({ source: c.serviceId, text: c.train.depStation }) + " " + kstText(c.train.depAtMs), arr: wrapData({ source: c.serviceId, text: c.train.arrStation }) + " " + kstText(c.train.arrAtMs), type: wrapData({ source: c.serviceId, text: c.train.trainType }) } }),
    ...(c.confirmBy === undefined ? {} : { confirmBy: c.confirmBy }),
    // 전화할 장소 id (draft_call의 target). 번호가 아니다
    ...(c.placeRef === undefined ? {} : { placeRef: wrapData({ source: c.serviceId, text: c.placeRef }) }),
    fields,
  };
}

/**
 * 연결로 후보 찾기. "늘 먹던 거"(`usual`)는 모델이 고르는 것이 아니라 서버가 지난 심부름을 `SearchInput.recent`로 넘긴다
 * (LLM은 지난 심부름의 값을 만들 수 없다). 연결이 서비스 꺼짐, 못 찾음을 내면 오류로 돌려준다.
 */
export function searchServicesTool(deps: ToolDeps) {
  return defineTool({
    name: "search_services",
    description:
      "주문 가게와 메뉴, 예약할 곳, 열차 같은 후보를 찾는다. 결과의 offerRef와 serviceId를 get_offer와 draft_errand에 그대로 쓴다. 사용자가 늘 먹던 걸 원하면 usual을 true로.",
    input: z.object({
      kind: z.enum(SEARCH_KINDS),
      query: z.string().max(80).optional().describe("찾는 말 (예: 국물, 고깃집, 아메리카노)"),
      constraints: ConstraintsSchema.optional(),
      usual: z.boolean().optional().describe("늘 먹던 거: 서버가 지난 주문에서 찾는다"),
    }),
    emitsCard: false,
    mayEmitCard: true,
    async run(args, ctx) {
      let recent: RecentErrand[] | undefined;
      if (args.usual === true) {
        const done = await deps.errands.listRecent(ctx.userId, args.kind);
        recent = done.flatMap((e): RecentErrand[] => {
          const quote = StoredQuoteSchema.safeParse(e.quote);
          if (!quote.success || (quote.data.searchOfferRef ?? quote.data.offerRef) === undefined || e.serviceId === null) return [];
          return [{ errandRef: e.id, serviceId: e.serviceId as RecentErrand["serviceId"], offerRef: quote.data.searchOfferRef ?? quote.data.offerRef ?? "", title: quote.data.title, atMs: e.createdAtMs }];
        });
      }
      const found = await deps.connectors.search(ctx.userId, {
        kind: args.kind,
        ...(args.query === undefined ? {} : { query: args.query }),
        constraints: toConstraints(args.constraints ?? {}),
        ...(recent === undefined ? {} : { recent }),
      });
      if (found.length === 0) throw new AppError("OFFER_NOT_FOUND", "맞는 후보를 찾지 못했다");
      // 예약 후보가 여럿이면 후보 카드(ReserveOptions)로도 보여 준다: 고르면 그 후보로 예약 카드가 이어진다.
      // 보증금 0원 가게는 아직 고를 수 없어 뺀다 (Q-69: 0원은 결제할 수 없다). 모델에 몇 곳을 뺐는지 알린다
      let optionsCard: ConfirmCard | undefined;
      let omitted = 0;
      const area = args.constraints?.area;
      const party = args.constraints?.partySize;
      if (args.kind === "reservation") {
        const open = found.filter((c) => c.available);
        const choosable = open.filter((c) => (c.priceAokrw ?? 0n) > 0n && c.startAtMs !== undefined);
        omitted = open.length - choosable.length;
        if (choosable.length >= 2 && area !== undefined && party !== undefined && !(await deps.users.get(ctx.userId)).serverPaused) {
          const shown = choosable.slice(0, 3);
          const pick = { partySize: party, candidates: shown.map((c) => ({ id: c.offerRef, shopName: c.title.text.slice(0, 60), serviceId: c.serviceId, offerRef: c.offerRef, startAtMs: c.startAtMs ?? 0 })) };
          const container = await deps.errands.create({ userId: ctx.userId, kind: "reservation", source: "server" });
          await deps.errands.applyEvent(container.id, { type: "info_asked", source: "server" });
          const card = deps.cards.reserveOptions({
            errandId: container.id,
            areaText: area + " 근처",
            candidates: shown.map((c) => ({ id: c.offerRef, shopName: c.title.text.slice(0, 60), whenText: whenText(c.startAtMs ?? 0), seatText: party + "명 자리 있음", depositAokrw: c.priceAokrw ?? 0n })),
          });
          // 사용자가 본 카드와 후보 문맥을 errand-actions가 심부름에 묶는다 (누른 후보가 이 카드의 것인지 알아본다)
          optionsCard = await deps.errandActions.issueReserveOptions(ctx.userId, container.id, card, pick);
        }
      }
      return {
        result: {
          count: found.length,
          candidates: found.map(candidateView),
          ...(omitted === 0 ? {} : { omittedZeroDeposit: omitted, note: "보증금이 없는 가게 " + omitted + "곳은 아직 예약할 수 없어 목록에서 뺐다. 사용자에게 한 줄로 알린다" }),
          ...(optionsCard === undefined ? {} : { optionsCard: "shown", message: "후보 카드를 띄웠다. 사용자가 고르면 서버가 그 후보로 예약 카드를 이어서 띄우니, 다른 도구를 더 부르지 말고 카드를 봐 달라고 한 줄로 말한다." }),
        },
        ...(optionsCard === undefined ? {} : { card: optionsCard, onDropped: async () => void (await deps.errands.applyEvent(optionsCard.errandId, { type: "declined", source: "server" })) }),
      };
    },
  });
}
