import { z } from "zod";

/** 화면이 그대로 그리는 한 줄 (서버가 문장과 금액을 다 써서 보낸다). */
export const FactLineSchema = z.object({
  label: z.string(),
  value: z.string(),
  tone: z.enum(["default", "strong", "danger", "accent"]).optional(),
  divider: z.boolean().optional(),
});
export type FactLine = z.infer<typeof FactLineSchema>;
