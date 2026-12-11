import { z } from "zod";
import { FactLineSchema } from "../domain/fact-line";
import { ErrandKind, ErrandStatus, Species, WakeStepId } from "../domain/status";
import { AddressSchema, Hex32Schema } from "../hex";
import { AokrwStringSchema } from "../money";
import { CardButtonSchema, ConfirmCardSchema, IconNameSchema, SignStepSchema, TrainSchema } from "./card";
import { MarketFoldSchema, MarketItemKeySchema, PeerLineSchema, PhotoRefSchema } from "./market";

/**
 * 화면이 그대로 그리는 모양 (docs/wiki/tech/shared.md). 금액, 날짜, 기간, 짧은 주소처럼 화면에 찍히는 글은
 * 서버가 만들어 보낸다. 앱은 받은 글을 그린다. aokrw 값 칸(AokrwStringSchema)은 10진 정수 문자열이다.
 */
export const TranscriptLineSchema = z.object({ side: z.enum(["yongi", "other"]), text: z.string() });
export type TranscriptLine = z.infer<typeof TranscriptLineSchema>;

export const LiveCardViewSchema = z.object({
  errandId: z.string().min(1),
  /** checking: 승인은 됐는데 체인이 아직 확인하지 않음 (DR-43). confirmed: 가게가 확인함 (DR-41). 둘은 `tag`와 `note` 또는 `lines`로 그린다. */
  state: z.enum(["paying", "calling", "waiting", "paused", "done", "handoff", "checking", "confirmed"]),
  icon: IconNameSchema,
  title: z.string(),
  sub: z.string().optional(),
  startedAtMs: z.number().int().nonnegative().optional(),
  /** 끝난 통화 요약 줄. confirmed 카드는 보증금, 취소 기한 줄. */
  lines: z.array(FactLineSchema).optional(),
  /** checking, confirmed 카드의 꼬리표 ("확인하는 중" muted, "예약 됨" good). */
  tag: z.object({ label: z.string(), tone: z.enum(["muted", "good"]) }).optional(),
  /** checking 카드 안 한 줄 ("결제 결과를 기다리고 있어요", 점 세 개와 함께). */
  note: z.string().optional(),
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
      /** 이 거래의 용이끼리 이야기 (대화 안 짧은 카드의 "이야기 보기"가 peer/[threadId]로 간다, DR-88) */
      threadId: z.string().min(1).optional(),
      statusLabel: z.string(),
      peerName: z.string().optional(),
      /** 상대 용이의 종 (앱이 거래를 따로 읽지 않고 말 그림을 그린다, DR-88) */
      peerSpecies: Species.optional(),
      /** 상대를 막을 때 쓰는 불투명한 값 (Y-25). */
      peerRef: z.string().min(1).optional(),
      lines: z.array(PeerLineSchema).optional(),
      /**
       * 끝난 이야기 접힌 카드 (DR-95): 있으면 앱이 점과 마지막 말을 지우고 오른쪽에 "끝남", 한 줄 이유, "이야기 보기"만 그린다.
       * reason agreed(가격이 맞아 거래 카드로 넘어감, 체크 good), mismatch(안 맞음), closed(기한이나 그만). text는 서버 글.
       */
      ended: z.object({ reason: z.enum(["agreed", "mismatch", "closed"]), text: z.string().min(1) }).optional(),
    })
    .optional(),
  /**
   * 중고 카드 접기 (DR-98): 물건 키와 접힌 줄 글. 있으면 이 사건은 대화에서 크게 그리지 않고 한 줄(CardFold)로만 그린다.
   * 줄 제목은 `sub ?? title`, 줄을 누르면 `market.threadId`가 있으면 용이끼리 이야기, 없으면 이 심부름의 상세. 상태 앞 점은 `state === "waiting"`일 때.
   * 같은 물건의 새 사건이 오면 옛 줄은 빠지고 이 줄이 맨 아래에 온다 (앱은 같은 errandId라도 제자리에서 바꾸지 않는다).
   */
  itemKey: MarketItemKeySchema.optional(),
  fold: MarketFoldSchema.optional(),
  /** 같은 물건은 같은 그림 (DR-103): 접힌 줄과 큰 카드의 사진은 그 매물의 한 장. 없으면(구함 등) tag 아이콘 상자. 서명된 주소라 시간이 지나면 못 쓴다. */
  thumb: PhotoRefSchema.optional(),
  /**
   * 거래 날 큰 카드 (DR-103): 있으면 이 사건은 그 물건의 지금 눌러야 할 카드라 줄로 접지 않고 크게 그린다 (`fold`는 눌린 뒤, 시간이 지난 뒤의 줄 글).
   * 같은 물건의 새 사건(건넸어, 받았어, 환불 ...)이 오면 앱이 줄로 접는다.
   */
  big: z.literal(true).optional(),
  /** 큰 카드 맨 아래 방패 줄 ("건네고 3일이 지나면 돈이 들어와요", 서버 글). */
  foot: z.string().optional(),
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
  /**
   * shape (DR-110, 2026-12-11b): dot이면 글 앞에 점 6 ("찾는 중", "흥정 중"), pill이면 꽃색 글에 연한 바탕 모서리 8 ("내 확인 필요").
   * 없으면 지금처럼 글만. 옛 앱은 이 칸을 모르고 글만 그린다.
   */
  statusTag: z.object({ label: z.string(), tone: z.enum(["muted", "danger", "accent"]), shape: z.enum(["dot", "pill"]).optional() }),
  /** 제목 앞 종류 꼬리표 글 ("중고 팔기", "주문", "예약", DR-110). 서버가 준다. 없으면(옛 서버) 꼬리표를 그리지 않는다. */
  kindLabel: z.string().min(1).optional(),
  /** 왼쪽 사진 (중고 매물 사진 한 장, DR-110). 없으면 `icon` 상자. 서명된 주소라 시간이 지나면 못 쓴다. */
  thumb: PhotoRefSchema.optional(),
  /**
   * 중고 줄 (DR-110, DR-112): 판매, 구매 심부름에만. 하는 중 탭의 "중고" 묶음과 순서(내 확인 필요 먼저, 그다음 최근 바뀐 순), 누르면 갈 곳, 상세의 내리기를 정한다.
   * 진행 카드(`live`)는 중고 줄에 없다 (타이머 없음).
   */
  market: z
    .object({
      side: z.enum(["seller", "buyer"]),
      /** 지금 단계: searching 상대 찾는 중, haggling 흥정 중, agreed 맞춤(확인 기다림), funded 돈 맡김, dealday 거래 날, handed 건넴, checking 판정 중, done 끝, withdrawn 내림, closed 그 밖에 닫힘 */
      stage: z.enum(["draft", "searching", "haggling", "agreed", "funded", "dealday", "handed", "checking", "done", "withdrawn", "closed"]),
      /** 내가 눌러야 할 것이 있다 (꽃색 꼬리표, 하는 중 맨 위) */
      needsYou: z.boolean(),
      /** 최근 바뀐 때 (하는 중 순서) */
      changedAtMs: z.number().int().nonnegative(),
      /** 흥정 중이면 그 용이끼리 이야기 (누르면 이야기 화면) */
      threadId: z.string().min(1).optional(),
      /** 상세 "매물 내리기", "구하기 그만두기" (DR-112). 시트 제목과 본문은 서버 글 (조사, 상대 이름). 없으면 버튼이 없다 */
      withdraw: z
        .object({ listingId: z.string().min(1).optional(), wantId: z.string().min(1).optional(), title: z.string().min(1), body: z.string().min(1) })
        .refine((w) => (w.listingId === undefined) !== (w.wantId === undefined), { message: "매물이나 구하기 하나" })
        .optional(),
      /** 성사 제안 뒤라 내릴 수 없다 (상세 버튼 자리에 자물쇠 줄, DR-112) */
      withdrawLocked: z.literal(true).optional(),
    })
    .optional(),
  /** 환불된 심부름의 보조 꼬리표 ("환불됨"). 앱은 good 글에 goodTint 바탕으로 그리고 금액은 muted 취소선 (2026-12-09d DECISIONS 12절, DR-33을 바꿈). tone 값은 옛 앱 호환으로 muted 그대로. */
  amountTag: z.object({ label: z.string(), tone: z.literal("muted") }).optional(),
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
      /** 환불된 돈 ("돌려받음 20,000원"). 값은 good 색으로 그린다 (DetailRefund, DR-49). */
      refund: z.object({ label: z.string(), value: z.string() }).optional(),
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
  /** 끊기 시트 글은 서버가. `say` = 용이 한마디 (DR-45, 없으면 앱이 보드 글). */
  disconnect: z.object({ title: z.string(), lines: z.array(FactLineSchema), say: z.string().optional() }).optional(),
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

/** POST /identity/complete의 result. Q-11 전까지 자리: 인증 창이 돌려준 값 그대로. 판정은 서버가 체인 attestation으로. */
export const IdentityResultSchema = z.record(z.string(), z.string());
export type IdentityResult = z.infer<typeof IdentityResultSchema>;

export const ConnectionViewSchema = z.object({
  id: z.string().min(1),
  serviceId: z.literal("google-calendar"),
  status: z.enum(["connected", "expired"]),
  /** 받은 범위의 수준 (Y-31): read = 일정 읽기만, read_write = 일정 만들기도 (calendar.events). 서버가 받은 범위로 정한다. */
  level: z.enum(["read", "read_write"]),
});
export type ConnectionView = z.infer<typeof ConnectionViewSchema>;
