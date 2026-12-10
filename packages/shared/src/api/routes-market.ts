import { z } from "zod";
import { AokrwStringSchema } from "../money";
import { AdminNumberSchema, E164Schema, MockServiceIdParamsSchema, MockSwitchesSchema } from "./internal";
import {
  DealViewSchema,
  DisputeReasonSchema,
  ListingViewSchema,
  PeerCandidateSchema,
  PhotoRefSchema,
  ReputationSchema,
  WantViewSchema,
} from "./market";
import { PeerThreadDetailSchema, PeerThreadsQuerySchema, PeerThreadsResponseSchema, PeerEventSchema } from "./peer";
import { IdParamsSchema, json, noContent, sse } from "./route";
import type { RouteDef } from "./route";

/** 중고(Y-17), 용이끼리 틀(Y-18), 운영과 헬스 경로 (api.md 사용자 API 표 아래쪽, 운영과 헬스). */
export const PatchListingBodySchema = z.object({
  title: z.string().optional(),
  body: z.string().optional(),
  /** 공개 가격. 거래 가격의 상한이라 금액 입력이다 (aokrw 10진 문자열). */
  priceShown: AokrwStringSchema.optional(),
  /** 최저가. 본인만 쓰고 응답에 값이 없다 (aokrw 10진 문자열). */
  floor: AokrwStringSchema.optional(),
  area: z.string().optional(),
  slots: z.array(z.string()).optional(),
  photoIds: z.array(z.string().min(1)).optional(),
});

export const DisputeBodySchema = z.object({
  reason: DisputeReasonSchema,
  note: z.string().optional(),
  photoIds: z.array(z.string().min(1)).optional(),
});

/** 판매자 "못 만났어"의 두 갈래 (Y-40): reschedule = 다시 잡기(돈은 맡겨 둔 채 용이끼리 새 날), cancel = 거래 접기(구매자에게 전액 환불). */
export const NotMetBodySchema = z.object({
  choice: z.enum(["reschedule", "cancel"]),
  /** 누른 사람이 본 거래의 `rescheduleCount`. 서버의 값과 다르면(그 사이 새 날이 잡혔다, 같은 누름이 다시 왔다) 아무것도 하지 않고 지금 거래를 그대로 돌려준다. */
  round: z.number().int().nonnegative(),
});
export type NotMetChoice = z.infer<typeof NotMetBodySchema>["choice"];

export const RateBodySchema = z.object({
  stars: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
});

const dealOut = json(DealViewSchema);
const PeerRefParamsSchema = z.object({ peerRef: z.string().min(1) });

export const MARKET_ROUTES = {
  /** multipart `file` (jpeg, heic, png, 10MB 이하). 서버가 긴 변 1600px로 줄이고 위치 정보를 지운다. MARKET_PHOTO_INVALID. */
  marketPhotos: { server: "api", method: "POST", path: "/market/photos", auth: "session", multipart: true, response: json(PhotoRefSchema) },
  marketListingGet: { server: "api", method: "GET", path: "/market/listings/:id", auth: "session", params: IdParamsSchema, response: json(ListingViewSchema) },
  /** draft, listed일 때만. */
  marketListingPatch: {
    server: "api", method: "PATCH", path: "/market/listings/:id", auth: "session", params: IdParamsSchema,
    body: PatchListingBodySchema, response: json(ListingViewSchema),
  },
  marketListingWithdraw: { server: "api", method: "POST", path: "/market/listings/:id/withdraw", auth: "session", params: IdParamsSchema, response: noContent },
  marketWantWithdraw: { server: "api", method: "POST", path: "/market/wants/:id/withdraw", auth: "session", params: IdParamsSchema, response: noContent },
  marketMine: {
    server: "api", method: "GET", path: "/market/mine", auth: "session",
    response: json(z.object({ listings: z.array(ListingViewSchema), wants: z.array(WantViewSchema), deals: z.array(DealViewSchema) })),
  },
  marketDealGet: { server: "api", method: "GET", path: "/market/deals/:id", auth: "session", params: IdParamsSchema, response: dealOut },
  /** 판매자 "건넸어". 서버가 운영자 키로 markShipped. */
  marketDealHanded: { server: "api", method: "POST", path: "/market/deals/:id/handed", auth: "session", params: IdParamsSchema, response: dealOut },
  /** 구매자 "받았어". markReceived, 3일 시작. */
  marketDealReceived: { server: "api", method: "POST", path: "/market/deals/:id/received", auth: "session", params: IdParamsSchema, response: dealOut },
  marketDealNotReceived: { server: "api", method: "POST", path: "/market/deals/:id/not-received", auth: "session", params: IdParamsSchema, response: dealOut },
  /**
   * 판매자 "못 만났어" (Y-40), 판매자만, funded일 때만 (아니면 MARKET_DEAL_EXPIRED). 같은 선택을 다시 보내면 지금 거래를 그대로 돌려준다 (멱등).
   * reschedule: 용이끼리 새 날을 맞춘다 (돈은 에스크로에 그대로, 48시간 안에 안 잡히면 서버가 접고 환불). 두 번 다시 잡았으면 MARKET_RESCHEDULE_LIMIT.
   * cancel: 서버가 운영자 키로 cancelBySeller를 보내고 구매자에게 전액 환불 (돈은 구매자 쪽으로만 움직인다). 체인이 거절하면 거래는 그대로이고 오류, 자동으로 다시 보내지 않는다.
   */
  marketDealNotMet: { server: "api", method: "POST", path: "/market/deals/:id/not-met", auth: "session", params: IdParamsSchema, body: NotMetBodySchema, response: dealOut },
  /** 받은 뒤 3일 안, 구매자만. MARKET_DISPUTE_CLOSED. */
  marketDealDispute: {
    server: "api", method: "POST", path: "/market/deals/:id/dispute", auth: "session", params: IdParamsSchema,
    body: DisputeBodySchema, response: dealOut,
  },
  marketDealRate: { server: "api", method: "POST", path: "/market/deals/:id/rate", auth: "session", params: IdParamsSchema, body: RateBodySchema, response: noContent },
  marketReputation: { server: "api", method: "GET", path: "/market/me/reputation", auth: "session", response: json(ReputationSchema) },
  /** 용이끼리 탭 목록 (Y-36). 진행 중은 내 확인 필요 먼저, 각 최근 순. 읽기만 한다. */
  peerThreadsList: { server: "api", method: "GET", path: "/peer/threads", auth: "session", query: PeerThreadsQuerySchema, response: json(PeerThreadsResponseSchema) },
  /** 이야기 하나. 내가 참여한 이야기만 (아니면 없는 것과 같은 NOT_FOUND). */
  peerThreadGet: { server: "api", method: "GET", path: "/peer/threads/:id", auth: "session", params: IdParamsSchema, response: json(PeerThreadDetailSchema) },
  /** 말이 쌓이고 상태가 바뀔 때 오는 한 줄 (앱이 용이끼리 화면을 보여 줄 때 붙든다). */
  peerStream: { server: "api", method: "GET", path: "/peer/stream", auth: "session", response: sse(PeerEventSchema) },
  peerBlocksList: { server: "api", method: "GET", path: "/peer/blocks", auth: "session", response: json(z.object({ blocked: z.array(PeerCandidateSchema) })) },
  peerBlocksAdd: { server: "api", method: "POST", path: "/peer/blocks", auth: "session", body: z.object({ peerRef: z.string().min(1) }), response: noContent },
  peerBlocksRemove: { server: "api", method: "DELETE", path: "/peer/blocks/:peerRef", auth: "session", params: PeerRefParamsSchema, response: noContent },
} as const satisfies Record<string, RouteDef>;

export const AdminNumberCreateBodySchema = z.object({
  label: z.string().min(1),
  e164: E164Schema,
  purpose: z.enum(["shop", "refund", "handoff"]),
  placeRef: z.string().optional(),
});
export const AdminNumberPatchBodySchema = z.object({
  active: z.boolean().optional(),
  label: z.string().min(1).optional(),
  placeRef: z.string().nullable().optional(),
});

export const HealthDeepSchema = z.object({
  ok: z.boolean(),
  db: z.boolean(),
  rpcLastBlockAtMs: z.number().int().nonnegative().optional(),
  bridge: z.boolean(),
  queueBacklog: z.number().int().nonnegative(),
});

/** 운영자 가드: `Authorization: Bearer <ADMIN_API_KEY>` (사용자 세션과 다른 키) + 사설망. 모든 변경은 audit_log. */
export const ADMIN_ROUTES = {
  /** 중고 분쟁 판정. 운영자 키로 MarketEscrow.resolve. audit_log에 남긴다. */
  adminMarketResolve: {
    server: "api", method: "POST", path: "/admin/market/deals/:id/resolve", auth: "admin", params: IdParamsSchema,
    body: z.object({ toSeller: z.boolean(), note: z.string().min(1) }), response: noContent,
  },
  /** 열기 결과를 알 수 없어(openUnknown) 멈춘 거래를, 체인에 아직 없음을 확인한 사람이 다시 열게 한다. audit_log에 남긴다. */
  adminMarketForceOpen: {
    server: "api", method: "POST", path: "/admin/market/deals/:id/force-open", auth: "admin", params: IdParamsSchema,
    body: z.object({ note: z.string().min(1) }), response: noContent,
  },
  /** 인증 없음. 버전, 주소, 키 이름을 내보내지 않는다. */
  health: { server: "api", method: "GET", path: "/health", auth: "none", response: json(z.object({ ok: z.boolean() })) },
  healthDeep: { server: "api", method: "GET", path: "/health/deep", auth: "admin", response: json(HealthDeepSchema) },
  adminNumbersList: { server: "api", method: "GET", path: "/admin/numbers", auth: "admin", response: json(z.object({ numbers: z.array(AdminNumberSchema) })) },
  adminNumbersCreate: {
    server: "api", method: "POST", path: "/admin/numbers", auth: "admin",
    body: AdminNumberCreateBodySchema, response: json(z.object({ number: AdminNumberSchema })),
  },
  adminNumbersPatch: {
    server: "api", method: "PATCH", path: "/admin/numbers/:id", auth: "admin", params: IdParamsSchema,
    body: AdminNumberPatchBodySchema, response: json(z.object({ number: AdminNumberSchema })),
  },
  /** 목 서비스 스위치, 다음 요청부터 적용. serviceId는 -mock 넷 중 하나. */
  adminMocks: {
    server: "api", method: "POST", path: "/admin/mocks/:serviceId", auth: "admin", params: MockServiceIdParamsSchema,
    body: MockSwitchesSchema.partial(), response: json(z.object({ switches: MockSwitchesSchema })),
  },
} as const satisfies Record<string, RouteDef>;
