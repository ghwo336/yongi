import { z } from "zod";
import { ErrandEventType } from "../domain/status";
import { AppErrorCode } from "../errors/codes";
import { Hex32Schema } from "../hex";

/**
 * errands.applyEvent(errandId, event)의 event. 한 번 = errand_events 한 행.
 * 이동표는 위키 product/errands/_index.md 한 곳이고 여기에 다시 적지 않는다.
 */
export const ErrandEventSchema = z
  .object({
    type: ErrandEventType,
    source: z.enum(["server", "chain", "bridge", "job", "user"]),
    /** 바뀐 세부 단계 (전화 심부름은 CallStatus 값). */
    substep: z.string().optional(),
    /** blocked, failed로 갈 때. */
    code: AppErrorCode.optional(),
    /** source가 chain일 때. (txHash, logIndex) 유니크로 두 번 적용을 막는다. */
    txHash: Hex32Schema.optional(),
    logIndex: z.number().int().nonnegative().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((e) => e.source !== "chain" || (e.txHash !== undefined && e.logIndex !== undefined), {
    message: "체인 사건은 txHash와 logIndex를 가져야 한다 (같은 (txHash, logIndex)는 한 번만 적용)",
    path: ["txHash"],
  })
  .refine((e) => (e.type !== "blocked" && e.type !== "failed") || e.code !== undefined, {
    message: "blocked, failed 사건은 code(AppErrorCode)를 가져야 한다",
    path: ["code"],
  });
export type ErrandEvent = z.infer<typeof ErrandEventSchema>;
