import { ServiceId, formatWon } from "@yongi/shared";
import { z } from "zod";
import { candidateView } from "./search-services.tool";
import { kstText } from "./format";
import { defineTool, refString, wrapData } from "./tool";
import type { ToolDeps } from "./tool";

/** 후보 하나의 자세한 내용 (메뉴 옵션, 빈 시간, 시간표, 취소 규칙). 읽기만 한다. */
export function getOfferTool(deps: ToolDeps) {
  return defineTool({
    name: "get_offer",
    description: "search_services로 찾은 후보 하나의 자세한 내용(옵션, 가능한 시간, 취소 규칙)을 본다. serviceId와 offerRef는 검색 결과 그대로.",
    input: z.object({ serviceId: ServiceId, offerRef: refString }),
    emitsCard: false,
    async run(args, ctx) {
      const offer = await deps.connectors.getOffer(ctx.userId, args.serviceId, args.offerRef);
      return {
        result: {
          ...candidateView(offer),
          ...(offer.options === undefined
            ? {}
            : {
                options: offer.options.map((o) => ({
                  id: wrapData({ source: offer.serviceId, text: o.id }),
                  label: wrapData(o.label),
                  ...(o.priceAokrw === undefined ? {} : { price: formatWon(o.priceAokrw) }),
                  available: o.available,
                  ...(o.startAtMs === undefined ? {} : { startKst: kstText(o.startAtMs) }),
                })),
              }),
          // 열차: 좌석 등급(options[].id)이 draft_errand의 params.seatClass다. price는 한 장 값이다
          ...(offer.train === undefined || offer.options === undefined
            ? {}
            : { note: "좌석 등급은 options의 id를 draft_errand의 params.seatClass에 그대로 쓴다. price는 한 장 값이고 available이 false인 등급은 매진이다. 사용자가 가장 싼 걸 원하면 available인 것 중 price가 가장 낮은 등급으로 바로 카드를 띄운다. 가격이 없다고 말하지 않는다." }),
          ...(offer.cancelPolicy === undefined
            ? {}
            : {
                cancelPolicy: {
                  cancellableUntil: offer.cancelPolicy.cancellableUntilMs === null ? "기한 없음" : kstText(offer.cancelPolicy.cancellableUntilMs),
                  refundableUntil: offer.cancelPolicy.refundableUntilMs === null ? "기한 없음" : kstText(offer.cancelPolicy.refundableUntilMs),
                  text: wrapData(offer.cancelPolicy.text),
                },
              }),
        },
      };
    },
  });
}
