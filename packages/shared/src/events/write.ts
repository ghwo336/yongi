import { z } from "zod";
import { IconNameSchema } from "../api/card";

/**
 * 쓰기 확인 카드와 결과 (tool-grades.md, Y-31, Y-33, Y-34). 모델은 `propose_write`로 카드만 띄운다.
 * 카드의 글은 모두 서버가 저장한 payload에서 만든다 (모델이 정하지 않는다). 돈 칸이 없다 (CLAUDE.md 3, 4).
 * 쓰기 카드는 돈 확인 카드(ConfirmCard)와 일부러 다르다: 사건 이름(`write_card`)도, 확인 토큰의 action(`write`)도 따로다.
 */

/** 받는 사람 한 줄 (메일). said는 사용자가 이 대화에서 이름이나 주소로 말한 사람인지 (서버가 사용자 말로 판정, DR-81). */
export const WriteRecipientSchema = z.object({ name: z.string(), address: z.string(), said: z.boolean() });
export type WriteRecipient = z.infer<typeof WriteRecipientSchema>;

/** 받는 사람은 10명까지 (넘으면 propose_write를 거절한다, TOO_MANY_RECIPIENTS). */
export const WRITE_MAX_RECIPIENTS = 10;

/** 서버가 만들 수 있는 쓰기 행동. 지금은 캘린더 일정 만들기 하나다 (Y-31, Q-87). */
export const WriteActionSchema = z.enum(["create_event"]);
export type WriteAction = z.infer<typeof WriteActionSchema>;

export const WriteCardSchema = z.object({
  writeId: z.string().min(1),
  /** 원문 확인 토큰 (action `write`). 모델은 보지 못하고 카드에만 있다. */
  consentToken: z.string().min(1),
  expiresAtMs: z.number().int().nonnegative(),
  /** 머리: 아이콘과 글 ("구글 캘린더에 만들기") */
  service: z.object({ id: z.string().min(1), icon: IconNameSchema, label: z.string() }),
  action: WriteActionSchema,
  /** 용이 말 */
  say: z.string(),
  fields: z.array(z.object({ label: z.string(), value: z.string() })),
  body: z.string().optional(),
  /** 아래 한 줄 ("내 구글 캘린더에 들어가요") */
  foot: z.string(),
  recipients: z.array(WriteRecipientSchema).max(WRITE_MAX_RECIPIENTS).optional(),
  warning: z.literal("unsaid_recipient").optional(),
  /** 앱이 보일 글: 일정이면 "만들기"처럼 서버가 쓴 버튼 이름. 없으면 앱 글 */
  primaryLabel: z.string().optional(),
  /** `photo`: 사진에서 읽은 값으로 만든 카드 (앱이 출처 줄 "사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요."를 그린다, Y-35). 서버가 정한다. */
  source: z.literal("photo").optional(),
});
export type WriteCard = z.infer<typeof WriteCardSchema>;

/** 쓰기 한 번의 끝. executing은 응답에만 있다 (실행 중에 같은 요청이 또 온 경우). 저장 사건은 sent, failed, unknown. */
export const WriteStateSchema = z.enum(["sent", "failed", "unknown"]);
export type WriteState = z.infer<typeof WriteStateSchema>;

const resultFields = {
  writeId: z.string().min(1),
  state: WriteStateSchema,
  atMs: z.number().int().nonnegative(),
  /** failed일 때 카드에 보일 서버 글 ("못 만들었어요. 구글 캘린더가 받지 않았어요.") */
  errorText: z.string().optional(),
  /** failed, 그리고 같은 `writeId`로 다시 해도 안전한 unknown(캘린더)일 때만: 같은 쓰기를 다시 하는 새 토큰 (사람이 누를 때만). */
  consentToken: z.string().min(1).optional(),
  expiresAtMs: z.number().int().nonnegative().optional(),
};

/** 대화 사건 `write_result`: 카드가 "보냈어요 · 시각", 실패 줄, 결과 모름으로 바뀐다. */
export const WriteResultSchema = z.object(resultFields);
export type WriteResult = z.infer<typeof WriteResultSchema>;

/** `POST /writes/:writeId/confirm` 응답. 실행 중이면 `executing`만 (새 실행을 만들지 않는다). */
export const WriteConfirmResponseSchema = z.union([
  WriteResultSchema,
  z.object({ writeId: z.string().min(1), state: z.literal("executing") }),
]);
export type WriteConfirmResponse = z.infer<typeof WriteConfirmResponseSchema>;

/**
 * 연결 카드 (ConnectNeeded, ConnectCardStates 보드). 하려는 일에 연결이나 권한이 모자랄 때 서버가 띄운다. 모델은 글을 정하지 않는다.
 * reason: need (연결 없음) | expired (만료) | scope (권한 더 필요: 읽기만 받았는데 쓰기가 필요) | down (장애).
 * `level`이 read_write이면 "권한 더 주기": 구글 동의 창에 `calendar.events`만 더 요청한다 (증분 동의). 돈 칸이 없다.
 */
export const ConnectCardSchema = z.object({
  cardId: z.string().min(1),
  reason: z.enum(["need", "expired", "scope", "down"]),
  serviceId: z.string().min(1),
  say: z.string(),
  /** 흰 판 줄 (예: 더 받는 권한 / 일정 만들기 (쓸 때마다 물어봐요)) */
  lines: z.array(z.object({ label: z.string(), value: z.string() })),
  primaryLabel: z.string(),
  secondaryLabel: z.string(),
  level: z.enum(["read", "read_write"]).optional(),
});
export type ConnectCard = z.infer<typeof ConnectCardSchema>;
