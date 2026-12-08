import { z } from "zod";
import { WriteConfirmResponseSchema } from "../events/write";
import { json, noContent } from "./route";
import type { RouteDef } from "./route";

/** 쓰기 확인 경로 (tool-grades.md "확인과 실행"). 돈 확인(`/errands/:id/confirm`)과 다른 길이고 돈 칸이 없다. */
export const WriteIdParamsSchema = z.object({ writeId: z.string().min(1) });

/** 보낼 내용은 받지 않는다: 서버가 저장한 payload로만 쓴다. */
export const WriteConfirmBodySchema = z.object({ consentToken: z.string().min(1) });
/** reason `edit`이면 서버가 "어떻게 고칠까용?" 말을 대화에 올린다. */
export const WriteDeclineBodySchema = z.object({ reason: z.literal("edit").optional() });

export const WRITE_ROUTES = {
  writesConfirm: {
    server: "api", method: "POST", path: "/writes/:writeId/confirm", auth: "session", params: WriteIdParamsSchema,
    body: WriteConfirmBodySchema, response: json(WriteConfirmResponseSchema),
  },
  writesDecline: {
    server: "api", method: "POST", path: "/writes/:writeId/decline", auth: "session", params: WriteIdParamsSchema,
    body: WriteDeclineBodySchema, response: noContent,
  },
} as const satisfies Record<string, RouteDef>;
