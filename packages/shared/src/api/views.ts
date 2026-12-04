import { z } from "zod";
import { FactLineSchema } from "../domain/fact-line";
import { ErrandKind, ErrandStatus, Species, WakeStepId } from "../domain/status";
import { AddressSchema, Hex32Schema } from "../hex";
import { AokrwStringSchema } from "../money";
import { CardButtonSchema, ConfirmCardSchema, IconNameSchema, SignStepSchema, TrainSchema } from "./card";
import { PeerLineSchema } from "./market";

/**
 * 화면이 그대로 그리는 모양 (docs/wiki/tech/shared.md). 금액, 날짜, 기간, 짧은 주소처럼 화면에 찍히는 글은
 * 서버가 만들어 보낸다. 앱은 받은 글을 그린다. aokrw 값 칸(AokrwStringSchema)은 10진 정수 문자열이다.
 */
export const TranscriptLineSchema = z.object({ side: z.enum(["yongi", "other"]), text: z.string() });
export type TranscriptLine = z.infer<typeof TranscriptLineSchema>;

export const LiveCardViewSchema = z.object({
  errandId: z.string().min(1),
  state: z.enum(["paying", "calling", "waiting", "paused", "done", "handoff"]),
  icon: IconNameSchema,
  title: z.string(),
  sub: z.string().optional(),
  startedAtMs: z.number().int().nonnegative().optional(),
  /** 끝난 통화 요약 줄. */
  lines: z.array(FactLineSchema).optional(),
  /** 통화 진행 카드일 때. hangup, handoff가 이 값으로 부른다. */
  callRef: z.string().min(1).optional(),
  /** 사람과 통화 중일 때만: 입력창이 끼어들기로 바뀐다. */
  interject: z.object({ callRef: z.string().min(1) }).optional(),
  /** 끝난 진행 카드 오른쪽 글 ("다녀옴"). */
  doneText: z.string().optional(),
  checks: z.array(z.object({ state: z.enum(["pass", "wait", "todo"]), text: z.string() })).optional(),
  transcript: z.array(TranscriptLineSchema).optional(),
  /** button.action = { do: 'handoff' }. */
  handoff: z.object({ label: z.string(), button: CardButtonSchema }).optional(),
  /** 예: "그만 기다릴래" { do: 'hangup' }. */
  actions: z.array(CardButtonSchema).optional(),
  /** 중고 이야기, 건네기 카드: 시간 대신 statusLabel. */
  market: z
    .object({
      dealId: z.string().min(1),
      statusLabel: z.string(),
      peerName: z.string().optional(),
      /** 상대를 막을 때 쓰는 불투명한 값 (Y-25). */
      peerRef: z.string().min(1).optional(),
      lines: z.array(PeerLineSchema).optional(),
    })
    .optional(),
});
export type LiveCardView = z.infer<typeof LiveCardViewSchema>;

/** 구독 한 건 (그만두기 응답). 서버가 갖는 구독 행의 모양이고 금액이 없다. */
export const SubscriptionViewSchema = z.object({
  id: z.string().min(1),
  serviceId: z.string().min(1),
  status: z.enum(["active", "paused", "ended"]),
  nextAtMs: z.number().int().nonnegative().nullable(),
  remaining: z.number().int().nonnegative().nullable(),
  label: z.string(),
});
export type SubscriptionView = z.infer<typeof SubscriptionViewSchema>;

export const ErrandViewSchema = z.object({
  id: z.string().min(1),
  kind: ErrandKind,
  status: ErrandStatus,
  icon: IconNameSchema,
  title: z.string(),
  sub: z.string(),
  /** 표시 글 ("9,000원"). */
  amount: z.string().optional(),
  statusTag: z.object({ label: z.string(), tone: z.enum(["muted", "danger", "accent"]) }),
  struck: z.boolean(),
  /** 날짜 묶음 글. */
  dayLabel: z.string(),
  /** 하는 중 행. */
  live: z.object({ startedAtMs: z.number().int().nonnegative(), note: z.string() }).optional(),
  detail: z
    .object({
      headerIcon: IconNameSchema,
      subtitle: z.string(),
      steps: z.array(
        z.object({ label: z.string(), at: z.string().optional(), state: z.enum(["done", "now", "todo"]) }),
      ),
      lines: z.array(FactLineSchema),
      condition: z.string().optional(),
      mockNote: z.string().optional(),
      train: TrainSchema.optional(),
    })
    .optional(),
});
export type ErrandView = z.infer<typeof ErrandViewSchema>;

/** variant 'suggest'. */
export const SuggestionViewSchema = z.object({
  id: z.string().min(1),
  card: ConfirmCardSchema.refine((c) => c.variant === "suggest", {
    message: "제안 카드의 variant는 suggest",
    path: ["variant"],
  }),
});
export type SuggestionView = z.infer<typeof SuggestionViewSchema>;

export const IdentityViewSchema = z.object({ verified: z.boolean(), methodLabel: z.string().optional() });
export type IdentityView = z.infer<typeof IdentityViewSchema>;

/** 용이 깨우기 단계 (Wake, Waking). id는 단계 하나만 서명할 때 POST /agent/wake/prepare { step }에 넣는 값. */
export const AgentViewSchema = z.object({
  awake: z.boolean(),
  wakeSteps: z.array(
    z.object({ id: WakeStepId, label: z.string(), state: z.enum(["done", "now", "todo"]) }),
  ),
});
export type AgentView = z.infer<typeof AgentViewSchema>;

export const ServicePermSchema = z.object({
  serviceId: z.string().min(1),
  name: z.string(),
  icon: IconNameSchema,
  enabled: z.boolean(),
  perTxCap: AokrwStringSchema,
  periodLimit: AokrwStringSchema,
  windowSec: z.number().int().nonnegative(),
  expiresAtMs: z.number().int().nonnegative(),
  used: AokrwStringSchema,
  resetAtMs: z.number().int().nonnegative(),
  /** 구독만, subscriptions에서. */
  nextChargeAtMs: z.number().int().nonnegative().optional(),
  /** 화면 글은 서버가 만든다. until은 멈춤이면 ", 멈춤"까지 서버가 붙인다. */
  text: z.object({
    until: z.string(),
    used: z.string(),
    limit: z.string(),
    perTx: z.string(),
    memo: z.string().optional(),
    usedHelp: z.string().optional(),
    ended: z.string().optional(),
  }),
  /** 0~1, 표시용. */
  ratio: z.number().min(0).max(1),
});
export type ServicePerm = z.infer<typeof ServicePermSchema>;

export const PermsViewSchema = z.object({
  global: z.object({ perTxLimit: AokrwStringSchema }),
  services: z.array(ServicePermSchema),
  ended: z.array(ServicePermSchema),
  paused: z.object({ chain: z.boolean(), server: z.boolean() }),
});
export type PermsView = z.infer<typeof PermsViewSchema>;

/** 켜려는데 한도가 없으면 grant (판단은 서버). */
export const PermsPrepareResultSchema = z.discriminatedUnion("next", [
  z.object({ next: z.literal("sign"), step: SignStepSchema }),
  z.object({ next: z.literal("grant") }),
]);
export type PermsPrepareResult = z.infer<typeof PermsPrepareResultSchema>;

/** amount는 화면에 찍히는 글 (방향은 direction). */
export const WalletTxSchema = z.object({
  title: z.string(),
  at: z.string(),
  amount: z.string(),
  direction: z.enum(["in", "out"]),
  txHash: Hex32Schema.optional(),
});
export type WalletTx = z.infer<typeof WalletTxSchema>;

export const WalletViewSchema = z.object({
  balance: AokrwStringSchema,
  balanceText: z.string(),
  address: AddressSchema,
  addressShort: z.string(),
  recent: z.array(WalletTxSchema),
  /** 테스트넷만: 테스트 돈 받기 미리 보기 (TopUp). */
  faucet: z.object({ amountText: z.string(), afterText: z.string() }).optional(),
});
export type WalletView = z.infer<typeof WalletViewSchema>;

export const NotifySettingsSchema = z.object({
  storeAccepted: z.boolean(),
  done: z.boolean(),
  failed: z.boolean(),
  subscriptionReminder: z.boolean(),
  quietHours: z.object({
    startMin: z.number().int().min(0).max(1439),
    endMin: z.number().int().min(0).max(1439),
  }),
});
export type NotifySettings = z.infer<typeof NotifySettingsSchema>;

export const ServiceViewSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  desc: z.string(),
  icon: IconNameSchema,
  group: z.enum(["schedule", "transport", "errand", "call"]),
  groupLabel: z.string(),
  connectable: z.boolean(),
  connected: z.boolean(),
  connectionId: z.string().optional(),
  /** 끊기 시트 글은 서버가. */
  disconnect: z.object({ title: z.string(), lines: z.array(FactLineSchema) }).optional(),
});
export type ServiceView = z.infer<typeof ServiceViewSchema>;

/** GET /me, PATCH /me, POST /auth/pouchi/session의 user. Pick 전에는 yongiName, species가 없다. */
export const MeUserSchema = z.object({
  displayName: z.string(),
  yongiName: z.string().optional(),
  species: Species.optional(),
  /** yongiName이 있을 때만. 조사 붙인 이름 ("꽃용이가", "꽃용이는", "꽃용이를"). */
  yongiNameForms: z.object({ subject: z.string(), topic: z.string(), object: z.string() }).optional(),
  phoneLast4: z.string().regex(/^[0-9]{4}$/).optional(),
  verifyDeferred: z.boolean(),
  wakeDeferred: z.boolean(),
});
export type MeUser = z.infer<typeof MeUserSchema>;

/**
 * 본인 인증 (마루 KYC 서버를 서버가 대신 부른다, verify.md "데이터". KYC 서버 흐름은 공개 웹 번들에서 읽은 것으로 공식 문서가 아니다).
 * 이름, 전화번호, 생년월일은 이 요청 본문에만 있고 저장, 로그, 오류 글, LLM 어디에도 넣지 않는다.
 * 모양 검사 오류 글에는 입력값을 넣지 않는다 (field 이름만 오른다).
 */
export const IdentityStartResponseSchema = z.object({ message: z.string().min(1) });
export type IdentityStartResponse = z.infer<typeof IdentityStartResponseSchema>;

export const IdentitySigninBodySchema = z.object({
  message: z.string().min(1).max(4000),
  signature: z.string().min(1).max(1000),
});
export type IdentitySigninBody = z.infer<typeof IdentitySigninBodySchema>;

/** 이름: 앞뒤 공백을 뺀 2자 이상 40자 이하 (실명). */
export const IdentityNameSchema = z.string().trim().min(2).max(40);
/** 전화번호: 010 휴대전화, 숫자 11자리 (하이픈은 있어도 없어도 된다). 서버가 010-0000-0000 모양으로 맞춰 보낸다. */
export const IdentityPhoneSchema = z.string().regex(/^010-?\d{4}-?\d{4}$/);
/** 생년월일: YYYY.MM.DD, 실제 있는 날짜, 1900년 이후, 오늘 이전은 서버가 시계로 한 번 더 본다. */
export const IdentityBirthSchema = z
  .string()
  .regex(/^\d{4}\.\d{2}\.\d{2}$/)
  .refine((v) => {
    const [y = 0, m = 0, d = 0] = v.split(".").map(Number);
    if (y < 1900) return false;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  });
export const IdentityRequestBodySchema = z.object({ name: IdentityNameSchema, phone: IdentityPhoneSchema, birth: IdentityBirthSchema });
export type IdentityRequestBody = z.infer<typeof IdentityRequestBodySchema>;

/**
 * 요청을 보냈다(sent), 이미 다른 지갑으로 인증했다(taken), KYC 로그인을 잃었다(signin: 서버 재시작이나 시간 지남, 앱이 서명부터 다시 한다).
 * resendCooldownSec: 다시 보내기까지 기다리는 초.
 */
export const IdentityRequestResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("sent"), resendCooldownSec: z.number().int().min(1).max(600) }),
  z.object({ status: z.literal("taken"), address: z.string().min(1) }),
  z.object({ status: z.literal("signin") }),
]);
export type IdentityRequestResponse = z.infer<typeof IdentityRequestResponseSchema>;

/** 완료 확인: verified(기록됨), taken(이미 다른 지갑), expired(요청 없음, 시간 지남, KYC 로그인 잃음), pending(아직 승인 안 함). */
export const IdentityCompleteResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("verified"), identity: IdentityViewSchema }),
  z.object({ status: z.literal("taken"), address: z.string().min(1) }),
  z.object({ status: z.literal("expired") }),
  z.object({ status: z.literal("pending") }),
]);
export type IdentityCompleteResponse = z.infer<typeof IdentityCompleteResponseSchema>;

export const ConnectionViewSchema = z.object({
  id: z.string().min(1),
  serviceId: z.literal("google-calendar"),
  status: z.enum(["connected", "expired"]),
});
export type ConnectionView = z.infer<typeof ConnectionViewSchema>;
