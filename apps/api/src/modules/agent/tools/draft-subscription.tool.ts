import { AppError, ServiceId, kstDateToMs } from "@yongi/shared";
import { z } from "zod";
import type { SubscriptionPlan } from "../../cards/errand-record";
import { serviceNameOf } from "./service-names";
import { defineTool, refString } from "./tool";
import type { ToolDeps } from "./tool";

const WEEK_SEC = 7 * 24 * 3600;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * 정기 결제(구독) 시작 카드 (★, Recurring). 돈은 카드를 누르고 한도 서명을 한 뒤에야 나간다. 금액은 연결의 상품 가격이다 (모델이 정하지 않는다).
 * 지금은 매주만 걸 수 있다 (errand-actions: periodSec은 한 주). 첫 회차 날짜와 시각은 사용자가 정한 것을 받는다 (위키에 기본 시각이 없다).
 */
export function draftSubscriptionTool(deps: ToolDeps) {
  return defineTool({
    name: "draft_subscription",
    description:
      "정기 결제(매주) 시작 카드를 띄운다. 금액은 서버가 상품 가격으로 정한다. serviceId와 offerRef는 검색 결과 그대로. params: label(구독 이름, 예: 커피), firstDate(첫 회차 한국 날짜 YYYY-MM-DD), firstTime(HH:mm), rounds(회차 수, 없으면 계속).",
    input: z.object({
      serviceId: ServiceId,
      offerRef: refString,
      params: z.object({
        label: z.string().min(1).max(12),
        firstDate: z.string().regex(DATE).optional(),
        firstTime: z.string().regex(TIME).optional(),
        rounds: z.number().int().min(1).max(100).optional(),
      }),
    }),
    emitsCard: true,
    async run(args, ctx) {
      const { label, firstDate, firstTime, rounds } = args.params;
      const missing = [firstDate === undefined ? "firstDate" : "", firstTime === undefined ? "firstTime" : ""].filter((x) => x !== "");
      if (firstDate === undefined || firstTime === undefined) return { result: { error: "MISSING_PARAMS", missing, message: "첫 회차 날짜와 시각이 빠졌다. 사용자에게 묻는다" } };
      const payable = deps.connectors.payableFor("subscription_charge", args.serviceId);
      const offer = await deps.connectors.getOffer(ctx.userId, args.serviceId, args.offerRef);
      if (offer.priceAokrw === undefined || offer.priceAokrw <= 0n) throw new AppError("OFFER_NOT_FOUND", "가격이 없는 상품이라 구독을 만들 수 없다");
      const d = DATE.exec(firstDate);
      const t = TIME.exec(firstTime);
      const dayMs = d === null ? Number.NaN : kstDateToMs(Number(d[1]), Number(d[2]), Number(d[3]));
      if (d === null || t === null || !Number.isFinite(dayMs)) return { result: { error: "BAD_ARGUMENTS", fields: ["firstDate", "firstTime"], message: "날짜나 시각이 맞지 않는다" } };
      const firstAtMs = dayMs + (Number(t[1]) * 60 + Number(t[2])) * 60_000;
      if (firstAtMs <= ctx.nowMs) return { result: { error: "PAST_DATE", message: "첫 회차가 이미 지난 시각이다. 앞으로의 날짜와 시각을 사용자에게 묻는다" } };
      const plan: SubscriptionPlan = {
        productId: args.offerRef,
        label,
        productName: offer.title.text.slice(0, 60),
        amountAokrw: offer.priceAokrw.toString(10),
        periodSec: WEEK_SEC,
        firstAtMs,
        ...(rounds === undefined ? {} : { rounds }),
      };
      const { errand, card } = await deps.errandActions.draftSubscriptionStart({ userId: ctx.userId, serviceId: payable.id, serviceName: serviceNameOf(payable.id), plan });
      return { result: { ok: true, errandId: errand.id, status: "awaiting_confirm", message: "정기 결제 시작 카드를 띄웠다. 사용자가 누르고 한도 서명을 해야 시작한다. 금액은 카드에 있는 그대로만 말한다. 카드가 떴다고 한 줄로 알린다." }, card };
    },
  });
}
