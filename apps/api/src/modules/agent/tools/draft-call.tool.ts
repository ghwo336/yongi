import { z } from "zod";
import { appearsInUserTexts, isShareKey, SHARE_FIELDS, SHARE_KEYS } from "../../calls/share-catalog";
import type { ShareKey } from "../../calls/share-catalog";
import { defineTool, refString } from "./tool";
import type { ToolDeps } from "./tool";

/** 한 줄 글로 (줄바꿈, 따옴표, 꺾쇠 없애고 길이 줄임). 이 글은 확인 카드와 통화 계획에 들어간다. */
const oneLine = (text: string, max: number): string => text.replace(/[\r\n\t"'`<>{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * 전화 심부름의 계획과 확인 카드 (★). 걸지는 않는다: 걸기는 사용자가 카드의 "걸어 줘"를 누른 뒤 서버가 확인 토큰을 검사하고서만 일어난다 (calls.confirmAndStart).
 * 번호는 모델이 정하지 않는다: 검색 결과의 장소 id(`placeRef`)만 받고 서버가 번호 목록에서 찾는다. 번호 목록에 없는 곳은 거절한다 (CLAUDE.md 12).
 * `shareableFields`(통화에서 말해도 되는 정보 이름)는 사용자 자료에서만 채운다 (privacy.md): `name`은 서버가 프로필에서, `reservationNumber`와 `birthDate`는 사용자가
 * 대화에서 직접 쓴 말에 글자 그대로 있는 값만 (`shareableValues`). 모델이 지어낸 값, 목록 밖 정보는 거른다. 카드에는 이름(항목 이름)만 보이고 값은 모델 결과에도 돌려주지 않는다.
 * 고객센터(환불) 전화도 같은 도구다: 번호 목록에서 그 장소의 용도가 refund이면 고객센터 모드(환불 심부름)가 된다.
 */
export function draftCallTool(deps: ToolDeps) {
  return defineTool({
    name: "draft_call",
    description:
      "가게나 고객센터에 전화하는 확인 카드를 띄운다. 걸지는 않고, 사용자가 카드를 눌러야 건다. target은 검색 결과의 placeRef 그대로(번호가 아니다), purpose는 용건 한 줄, questions는 물어볼 것(최대 5개). 상담원에게 말해도 되는 정보는 shareableFields에, 값이 필요한 것은 shareableValues에 사용자가 쓴 그대로.",
    input: z.object({
      target: refString,
      purpose: z.string().min(1).max(100),
      questions: z.array(z.string().min(1).max(100)).min(1).max(5),
      shareableFields: z.array(z.string().max(40)).max(5).optional().describe("상담원에게 말해도 되는 정보 이름: " + SHARE_KEYS.join(", ") + " (그 밖은 거른다)"),
      shareableValues: z.record(z.string().max(40), z.string().max(60)).optional().describe("reservationNumber, birthDate의 값. 사용자가 대화에서 직접 쓴 값만"),
    }),
    emitsCard: true,
    async run(args, ctx) {
      if ((await deps.users.get(ctx.userId)).serverPaused) {
        return { result: { error: "PAUSED", message: "지금 용이가 멈춰 있어서 카드를 만들 수 없다. 사용자에게 멈춤 상태를 알린다" } };
      }
      const target = await deps.calls.resolveTarget(args.target);
      if (target === undefined) {
        return { result: { error: "CALL_NUMBER_NOT_ALLOWED", message: "그 곳은 아직 전화를 걸 수 없는 곳이다. 사용자에게 그렇게 말한다" } };
      }
      // 말해도 되는 정보: 사용자 자료에서만
      const share: { key: ShareKey; value: string }[] = [];
      const ignored: string[] = [];
      for (const key of new Set(args.shareableFields ?? [])) {
        if (!isShareKey(key)) {
          ignored.push(key.slice(0, 20));
          continue;
        }
        const value = SHARE_FIELDS[key].source === "profile" ? (await deps.users.get(ctx.userId)).displayName : args.shareableValues?.[key];
        if (value === undefined || (SHARE_FIELDS[key].source === "user" && !appearsInUserTexts(value, ctx.userTexts))) ignored.push(SHARE_FIELDS[key].label);
        else share.push({ key, value });
      }
      const questions = args.questions.map((text, i) => ({ id: "q" + (i + 1), text: oneLine(text, 100) })).filter((q) => q.text !== "");
      const stored = {
        call: {
          placeRef: args.target,
          numberId: target.numberId,
          label: target.label,
          numberDisplay: target.numberDisplay,
          mode: target.purpose === "refund" ? ("support" as const) : ("shop" as const),
          purpose: oneLine(args.purpose, 100),
          questions,
          ...(share.length === 0 ? {} : { share: deps.calls.sealShare(share) }),
          handoff: await deps.calls.handoffAvailable(ctx.userId),
        },
      };
      const created = await deps.errands.create({ userId: ctx.userId, kind: target.purpose === "refund" ? "call_refund" : "call_shop", quote: stored, source: "server" });
      await deps.errands.applyEvent(created.id, { type: "card_issued", source: "server" });
      const card = await deps.cards.callConfirm(await deps.errands.get(ctx.userId, created.id));
      return {
        result: {
          ok: true,
          errandId: created.id,
          status: "awaiting_confirm",
          ...(share.length === 0 ? {} : { shareable: share.map((x) => SHARE_FIELDS[x.key].label) }),
          ...(ignored.length === 0 ? {} : { ignored: "사용자 자료에 없거나 목록 밖이라 뺐다: " + ignored.join(", ") }),
          message: "확인 카드를 띄웠다. 사용자가 카드를 누르기 전에는 전화를 걸지 않는다. 카드가 떴다고 한 줄로 알린다.",
        },
        card,
      };
    },
  });
}
