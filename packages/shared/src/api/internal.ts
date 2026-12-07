import { z } from "zod";
import { MockServiceId } from "../domain/status";

/** E.164 전화번호 (+국가번호 + 숫자, 최대 15자리). */
export const E164Schema = z.string().regex(/^\+[1-9][0-9]{6,14}$/, "E.164 형식이어야 한다");

/** GET, POST, PATCH /admin/numbers. allowed_numbers 한 행. 번호 원문은 돌려주지 않는다 (끝 4자리만). */
export const AdminNumberSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  last4: z.string().regex(/^[0-9]{4}$/),
  purpose: z.enum(["shop", "refund", "handoff"]),
  placeRef: z.string().optional(),
  active: z.boolean(),
});
export type AdminNumber = z.infer<typeof AdminNumberSchema>;

/**
 * POST /admin/mocks/:serviceId. mock_switches.switches_json. 서비스에 없는 칸은 무시한다.
 * 칸 뜻은 contracts/mock-services.md와 connectors/services/의 목 연결 문서 스위치.
 */
export const MockSwitchesSchema = z.object({
  enabled: z.boolean(),
  /** 가게 거절 확률 0~1. */
  rejectRate: z.number().min(0).max(1),
  /** 자리 없음, 매진 비율 0~1. */
  soldOutRate: z.number().min(0).max(1),
  /** 다음 견적 가격 바뀜 (QUOTE_CHANGED). */
  priceChanged: z.boolean(),
  /** 목 진행 단계 시간. */
  stepSec: z.number().int().nonnegative().optional(),
  /** 가게 확인 지연. */
  confirmDelaySec: z.number().int().nonnegative().optional(),
});
export type MockSwitches = z.infer<typeof MockSwitchesSchema>;
export const MockServiceIdParamsSchema = z.object({ serviceId: MockServiceId });

/**
 * 서버 → 브리지 POST /calls의 본문 `{ to: string (E.164), plan: CallPlan }`.
 * 첫마디, 상한, 넘기기 번호는 plan 안에만 있다 (본문에 따로 두지 않는다). 쓰는 법은 calls/call-agent.md.
 */
export const CallPlanSchema = z.object({
  callRef: z.string().min(1),
  /** "콜키지 가능 여부와 비용 묻기". */
  purpose: z.string(),
  questions: z.array(z.object({ id: z.string().min(1), text: z.string() })),
  /** 사용자가 확인 카드에서 체크한 정보만. 통화가 끝나면 지운다. */
  shareable: z.record(z.string(), z.string()),
  userDisplayName: z.string(),
  yongiName: z.string(),
  /** 서버 템플릿 하나: "안녕하세요, {사용자 이름}님 대신 전화드린 AI 비서 {용이 이름}예요." (TTS 그대로, 용건 글은 넣지 않는다: 모델 글을 첫마디에 싣지 않는다). */
  firstLine: z.string().min(1),
  /** "환불은 2번" 같은 힌트. */
  ivrHints: z.array(z.string()).optional(),
  limits: z.object({
    maxDurationSec: z.number().int().positive(),
    maxHoldSec: z.number().int().nonnegative(),
    maxDigits: z.number().int().nonnegative(),
  }),
  mode: z.enum(["shop", "support"]),
  /** 넘기기 번호(E.164, 사용자 폰). 번호 목록(handoff)에 있을 때만 서버가 넣는다. 없으면 request_handoff를 쓰지 않는다. */
  handoffTo: E164Schema.optional(),
});
export type CallPlan = z.infer<typeof CallPlanSchema>;

/** 서버 → 브리지 POST /calls 본문. */
export const CallStartBodySchema = z.object({ to: E164Schema, plan: CallPlanSchema });
export type CallStartBody = z.infer<typeof CallStartBodySchema>;

/** 서버 → 브리지 POST /calls/:callRef/inject 본문. */
export const CallInjectSchema = z.discriminatedUnion("kind", [
  /** 사용자 끼어들기 글. */
  z.object({ kind: z.literal("interject"), text: z.string().min(1) }),
  /** ask_user 답 (RefundAsk). 허락이면 서버가 그 값 하나를 share로, 브리지가 이번 통화의 shareable에 더한다. */
  z.object({
    kind: z.literal("answer"),
    questionId: z.string().min(1),
    allow: z.boolean(),
    share: z.record(z.string(), z.string()).optional(),
  }),
]);
export type CallInject = z.infer<typeof CallInjectSchema>;
