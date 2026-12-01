import { z } from "zod";
import { CallEndReason, CallStatus } from "../domain/status";

const callBase = z.object({
  callRef: z.string().min(1),
  /** 같은 통화의 seq는 1부터 하나씩 늘고, 서버는 이미 받은 seq를 버린다 (재전송 멱등). */
  seq: z.number().int().min(1),
  atMs: z.number().int().nonnegative(),
});

/** 브리지 → 서버 POST /internal/calls/events의 원소 (shared.md "통화와 심부름 사건"). */
export const CallEventSchema = z.discriminatedUnion("type", [
  callBase.extend({ type: z.literal("status"), status: CallStatus.exclude(["ended"]) }),
  callBase.extend({ type: z.literal("line"), side: z.enum(["yongi", "other"]), text: z.string() }),
  callBase.extend({ type: z.literal("dtmf"), digits: z.string().regex(/^[0-9*#]+$/) }),
  callBase.extend({ type: z.literal("answer"), questionId: z.string().min(1), answer: z.string() }),
  callBase.extend({
    type: z.literal("ask_user"),
    questionId: z.string().min(1),
    question: z.string(),
    /** 동의 안 한 정보를 물을 때 그 정보 이름 (CallPlan.shareable 키). */
    shareKey: z.string().min(1).optional(),
  }),
  callBase.extend({ type: z.literal("handoff_requested"), reason: z.string() }),
  callBase.extend({
    type: z.literal("ended"),
    reason: CallEndReason,
    durationSec: z.number().int().nonnegative(),
  }),
]);
export type CallEvent = z.infer<typeof CallEventSchema>;

/** POST /internal/calls/events 본문. */
export const CallEventsBodySchema = z.array(CallEventSchema);
