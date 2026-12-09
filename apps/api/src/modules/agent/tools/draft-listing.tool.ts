import { AppError, ConfirmCardSchema, wonToAokrw } from "@yongi/shared";
import { z } from "zod";
import { limitFromUserTexts, recentLimitTexts } from "./limit-price";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

const oneLine = (text: string, max: number): string => text.replace(/[\r\n\t<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const SLOT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/;
const MAX_LISTING_PHOTOS = 10;
const WON = z.string().regex(/^[0-9]{1,9}$/);

/**
 * 중고 매물 초안 카드 (★, SellDraft). 걸지도 돈을 옮기지도 않는다: 사용자가 카드에서 "올려 줘"를 눌러야 매물이 열린다.
 * 한계 가격(최저가)은 이 도구 입력에 없다: 서버가 사용자가 직접 쓴 말에서 읽는다 (limit-price.ts). 읽지 못하면 카드를 만들지 않고 모델이 사용자에게 묻게 한다.
 * 최저가 값은 모델 결과에 돌려주지 않는다 (카드의 본인 줄에만 있다, privacy.md).
 */
export function draftListingTool(deps: ToolDeps) {
  return defineTool({
    name: "draft_listing",
    description:
      "중고 매물 초안 카드를 띄운다. 사용자가 카드에서 올려 줘를 눌러야 매물이 열린다. 보여 줄 공개 가격(원, 숫자 글자)만 넘기고, 최저가는 넘기지 않는다(사용자가 쓴 말에서 서버가 읽는다). 사진은 사용자가 올리거나 대화로 보낸 것만 서버가 쓴다.",
    input: z.object({
      title: z.string().min(1).max(60),
      body: z.string().max(500).optional(),
      priceShownWon: WON.describe("공개 가격(원), 숫자만 글자로"),
      area: z.string().min(1).max(40),
      slots: z.array(z.string().regex(SLOT)).min(1).max(5).describe("만날 수 있는 시각들. 한국 시간 YYYY-MM-DDTHH:mm 글자로 (예: 2026-12-10T19:00). 자연어 시간(\"평일 저녁\")은 받지 않는다: 사용자에게 날짜와 시각을 묻는다"),
      photoIds: z.array(z.string().min(1).max(80)).max(10).optional().describe("쓸 사진 id (사용자가 올리거나 대화로 보낸 사진 중에서만, 없으면 그 사진을 다 쓴다)"),
    }),
    emitsCard: true,
    async run(args, ctx) {
      if ((await deps.users.get(ctx.userId)).serverPaused) return { result: { error: "PAUSED", message: "지금 용이가 멈춰 있어서 카드를 만들 수 없다. 사용자에게 멈춤 상태를 알린다" } };
      // 같은 제목의 매물이 이미 열려 있으면 또 만들지 않는다 (올려줘라고 글로 말해도 올리는 길은 카드의 버튼이다)
      const title = oneLine(args.title, 60);
      const same = await deps.market.findSameTitleListing(ctx.userId, title);
      if (same?.state === "open") return { result: { error: "ALREADY_LISTED", message: "같은 제목의 매물이 이미 열려 있다. 새로 만들지 않았다. 이미 올라가 있고 사는 사람을 찾는 중이라고 사용자에게 알린다 (내 중고 거래에서 볼 수 있다)" } };
      const floorWon = limitFromUserTexts(recentLimitTexts(ctx.userTexts), "floor");
      if (floorWon === undefined) return { result: { error: "NEEDS_LIMIT", message: "최저가를 사용자가 아직 말하지 않았다. 그 밑으로는 안 파는 가격을 사용자에게 묻는다 (네가 정하지 않는다)" } };
      // 같은 제목의 초안이 아직 확인을 기다린다면 새 심부름을 만들지 않고 그 초안을 새 값으로 고쳐 같은 심부름에 새 카드를 낸다
      // (고칠래 뒤 고친 초안, 확인 시간이 지난 초안). 같은 심부름의 새 카드라 옛 카드는 앱에서 지남이 되고 옛 확인 토큰은 새 토큰 발급으로 만료된다 (consent.insertSupersedingOlder).
      const revising = same?.state === "draft" ? same : undefined;
      // 사진은 사용자가 직접 올렸거나 대화로 보낸 것에서만 고른다 (모델이 준 id는 그 안에 있을 때만 받는다). 고치는 초안은 가진 사진을 그대로 쓴다
      const photoIds: string[] = [];
      let fromChat = 0;
      if (revising === undefined) {
        const unused = await deps.market.unusedPhotoIds(ctx.userId);
        const wanted = args.photoIds === undefined ? undefined : new Set(args.photoIds);
        photoIds.push(...(wanted === undefined ? unused : unused.filter((id) => wanted.has(id))).slice(0, MAX_LISTING_PHOTOS));
        // 대화 사진(보낸 지 24시간 안, 아직 복사 안 한 것)은 남는 자리만큼 매물 사진으로 복사해 쓴다 (중고 사진 올리기 길을 그대로 지난다: 한도도 같다)
        const room = MAX_LISTING_PHOTOS - photoIds.length;
        if (room > 0) {
          const eligible = await deps.chatPhotos.eligibleForMarket(ctx.userId);
          const chosen = (wanted === undefined ? eligible : eligible.filter((id) => wanted.has(id))).slice(0, room);
          const copied = await deps.chatPhotos.copyToMarket(ctx.userId, chosen, (bytes) => deps.market.uploadPhoto(ctx.userId, bytes));
          photoIds.push(...copied);
          fromChat = copied.length;
        }
        // 사진이 없어도 카드는 낸다 (DR-89): 사용자가 카드에서 사진을 넣으면 "올려 줘"가 켜진다
      }
      const slots = args.slots.map((s) => s.replace(" ", "T") + ":00+09:00");
      if (slots.some((s) => !Number.isFinite(Date.parse(s)))) return { result: { error: "BAD_ARGUMENTS", fields: ["slots"], message: "시각이 맞지 않는다. 한국 시간 YYYY-MM-DDTHH:mm로" } };
      if (slots.every((s) => Date.parse(s) <= ctx.nowMs)) return { result: { error: "PAST_DATE", message: "만날 시각이 이미 지났다. 앞으로의 날짜와 시각을 사용자에게 묻는다" } };
      const priceWon = BigInt(args.priceShownWon);
      if (floorWon > priceWon) return { result: { error: "LIMIT_ABOVE_PRICE", message: "최저가가 공개 가격보다 높다. 공개 가격을 확인해 달라고 사용자에게 묻는다" } };
      if (revising !== undefined) {
        try {
          await deps.market.patchListing(ctx.userId, revising.listingId, { title, body: oneLine(args.body ?? "", 500), priceShown: wonToAokrw(priceWon), floor: wonToAokrw(floorWon), area: oneLine(args.area, 40), slots });
        } catch (e) {
          if (e instanceof AppError) return { result: { error: e.code, message: e.message } };
          throw e;
        }
        await deps.errands.applyEvent(revising.errandId, { type: "card_issued", source: "server" });
        // 대화 사진에서 온 사진이 남아 있으면 그 줄도 (DR-101): 처음 카드가 알던 장수를 심부름의 마지막 카드에서 이어받는다 (사진은 고치는 동안 그대로다)
        const before = ConfirmCardSchema.safeParse((await deps.errands.find(revising.errandId))?.lastCard);
        const fromChatBefore = before.success ? (before.data.market?.fromChatPhotos ?? 0) : 0;
        const card = await deps.market.draftCard(revising.errandId, { revised: true, ...(fromChatBefore > 0 ? { fromChatPhotos: fromChatBefore } : {}) });
        if (fromChatBefore > 0) await deps.errands.setLastCard(revising.errandId, card);
        return { result: { ok: true, errandId: revising.errandId, status: "awaiting_confirm", revised: true, ...(args.photoIds === undefined ? {} : { notChanged: ["photoIds"] }), message: "같은 제목의 초안이 있어서 새 심부름 대신 그 초안을 고쳐 새 카드를 띄웠다 (옛 카드는 지난다)." + (args.photoIds === undefined ? "" : " 사진은 바꾸지 않았다(카드의 사진은 그대로다). 사진을 바꾸려면 카드의 사진 칸을 쓰라고 알린다.") + " 사용자가 올려 줘를 눌러야 매물이 열린다. 최저가는 말하지 않는다. 카드가 떴다고 한 줄로 알린다." }, card, keepOnStop: true };
      }
      const errand = await deps.errands.create({ userId: ctx.userId, kind: "sell", source: "server" });
      try {
        await deps.market.createListingDraft(ctx.userId, errand.id, {
          title,
          body: oneLine(args.body ?? "", 500),
          photoIds,
          priceShownAokrw: wonToAokrw(priceWon),
          floorAokrw: wonToAokrw(floorWon),
          area: oneLine(args.area, 40),
          // 한국 시간 글자를 시각이 분명한 ISO로 (market이 이 글을 Date로 읽어 만날 시각을 고른다)
          slots,
          category: "",
        });
      } catch (e) {
        await deps.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
        if (e instanceof AppError) return { result: { error: e.code, message: e.message } };
        throw e;
      }
      await deps.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
      const card = await deps.market.draftCard(errand.id, { fromChatPhotos: fromChat });
      // 고쳐 다시 쓸 때 대화 사진 줄을 이어받도록 마지막 카드를 적어 둔다 (DR-101)
      if (fromChat > 0) await deps.errands.setLastCard(errand.id, card);
      return { result: { ok: true, errandId: errand.id, status: "awaiting_confirm", ...(photoIds.length === 0 ? { noPhotos: true } : {}), message: "매물 초안 카드를 띄웠다." + (photoIds.length === 0 ? " 사진이 아직 없어서 사용자가 카드에서 사진을 넣어야 올려 줘가 켜진다고 알린다." : "") + " 사용자가 올려 줘를 눌러야 매물이 열린다. 최저가는 말하지 않는다. 카드가 떴다고 한 줄로 알린다." }, card };
    },
  });
}
