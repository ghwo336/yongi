import { z } from "zod";
import { AddressSchema, HexDataSchema } from "../hex";
import { AokrwStringSchema } from "../money";

/**
 * 서명 지시. 앱은 내용을 해석하지 않고 pouchi-native에 넘긴다.
 * 위임 공개 뒤에는 mode: 'delegated'(앱은 서명 없음)를 더한다 (api.md 확장 지점).
 */
export const SignInstructionSchema = z.discriminatedUnion("mode", [
  // 길 NA: 파우치 서명 요청
  z.object({
    mode: z.literal("request"),
    requestId: z.string().min(1),
    title: z.string(),
    expiresAtMs: z.number().int().nonnegative(),
  }),
  // 길 NB: 호출 묶음. value는 aokrw 10진 문자열
  z.object({
    mode: z.literal("calls"),
    calls: z
      .array(z.object({ to: AddressSchema, value: AokrwStringSchema, data: HexDataSchema }))
      .min(1),
    chainId: z.number().int().positive(),
    expiresAtMs: z.number().int().nonnegative(),
  }),
]);
export type SignInstruction = z.infer<typeof SignInstructionSchema>;
