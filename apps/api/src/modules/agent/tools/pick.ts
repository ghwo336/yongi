import { z } from "zod";

/**
 * 예약 후보 고르기(ReserveOptions)의 심부름 `quote_json` (`needs_info` 상태의 심부름이 들고 있다). 후보 줄을 누르면(`pick`) 이 중 하나로 예약을 이어간다.
 * 후보는 연결이 준 값만이다 (모델이 만든 값이 아니다). 심부름이 이 모양이 아니면 다른 길의 심부름이다.
 */
export const StoredPickSchema = z.object({
  pick: z.object({
    partySize: z.number().int().positive(),
    candidates: z.array(z.object({ id: z.string().min(1), shopName: z.string(), serviceId: z.string().min(1), offerRef: z.string().min(1), startAtMs: z.number().int().positive() })).min(1),
  }),
});
export type StoredPick = z.infer<typeof StoredPickSchema>["pick"];
