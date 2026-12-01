import type { Candidate, RecentErrand, SearchConstraints } from "@yongi/connectors";
import { AppError, formatWon, wonToAokrw } from "@yongi/shared";
import type { ErrandKind } from "@yongi/shared";
import { z } from "zod";
import { StoredQuoteSchema } from "../../cards/errand-record";
import { kstText } from "./format";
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
      return { result: { count: found.length, candidates: found.map(candidateView) } };
    },
  });
}
