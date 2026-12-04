import { z } from "zod";
import { Species, WakeStepId } from "../domain/status";
import { Hex32Schema } from "../hex";
import { SignResultBodySchema, SignStepSchema } from "./card";
import { E164Schema } from "./internal";
import { IdParamsSchema, json, noContent } from "./route";
import type { RouteDef } from "./route";
import {
  AgentViewSchema,
  ConnectionViewSchema,
  IdentityCompleteResponseSchema,
  IdentityRequestBodySchema,
  IdentityRequestResponseSchema,
  IdentitySigninBodySchema,
  IdentityStartResponseSchema,
  IdentityViewSchema,
  MeUserSchema,
  NotifySettingsSchema,
  ServiceViewSchema,
  WalletViewSchema,
} from "./views";

/** 사용자 API: 로그인, 내 정보, 본인 인증, 용이 깨우기, 지갑, 서비스 연결, 푸시, 알림 설정 (api.md 사용자 API 표 위쪽). */
export const PouchiSessionBodySchema = z.object({
  kind: z.enum(["session_handle", "access_token"]),
  value: z.string().min(1),
});

export const PatchMeBodySchema = z.object({
  yongiName: z.string().min(1).optional(),
  species: Species.optional(),
  /** 넘기기용 (통화 시작 때 calls가 번호 목록과 맞춰 본다). */
  phone: E164Schema.optional(),
  /** 본인 인증 "나중에". */
  verifyDeferred: z.boolean().optional(),
  wakeDeferred: z.boolean().optional(),
});

export const GoogleExchangeBodySchema = z.object({
  code: z.string().min(1),
  codeVerifier: z.string().min(1),
  redirectUri: z.string().min(1),
});

export const PushTokenBodySchema = z.object({
  token: z.string().min(1),
  platform: z.enum(["ios", "android"]),
});

const AgentCompleteBody = SignResultBodySchema;

export const ACCOUNT_ROUTES = {
  authPouchiSession: {
    server: "api", method: "POST", path: "/auth/pouchi/session", auth: "none",
    body: PouchiSessionBodySchema,
    response: json(z.object({ sessionToken: z.string().min(1), user: MeUserSchema })),
  },
  authLogout: { server: "api", method: "POST", path: "/auth/logout", auth: "session", response: noContent },
  meDeletePrepare: { server: "api", method: "POST", path: "/me/delete/prepare", auth: "session", response: json(SignStepSchema) },
  meDelete: { server: "api", method: "DELETE", path: "/me", auth: "session", body: SignResultBodySchema, response: noContent },
  meGet: {
    server: "api", method: "GET", path: "/me", auth: "session",
    response: json(z.object({ user: MeUserSchema, agent: AgentViewSchema, identity: IdentityViewSchema })),
  },
  mePatch: {
    server: "api", method: "PATCH", path: "/me", auth: "session",
    body: PatchMeBodySchema, response: json(z.object({ user: MeUserSchema })),
  },
  /** 마루 KYC 로그인용 문장(SIWE)을 받는다. 앱이 파우치로 서명해 identitySignin으로 돌려준다. */
  identityStart: { server: "api", method: "POST", path: "/identity/start", auth: "session", response: json(IdentityStartResponseSchema) },
  identitySignin: {
    server: "api", method: "POST", path: "/identity/signin", auth: "session",
    body: IdentitySigninBodySchema, response: noContent,
  },
  identityRequest: {
    server: "api", method: "POST", path: "/identity/request", auth: "session",
    body: IdentityRequestBodySchema, response: json(IdentityRequestResponseSchema),
  },
  identityComplete: { server: "api", method: "POST", path: "/identity/complete", auth: "session", response: json(IdentityCompleteResponseSchema) },
  agentWakePrepare: {
    server: "api", method: "POST", path: "/agent/wake/prepare", auth: "session",
    /** step이 없으면 남은 단계 묶음, 있으면 그 단계만. */
    body: z.object({ step: WakeStepId.optional() }), response: json(SignStepSchema),
  },
  agentWakeComplete: {
    server: "api", method: "POST", path: "/agent/wake/complete", auth: "session",
    body: AgentCompleteBody, response: json(z.object({ agent: AgentViewSchema })),
  },
  walletGet: { server: "api", method: "GET", path: "/wallet", auth: "session", response: json(WalletViewSchema) },
  /** 테스트넷만. 금액은 서버 설정. 마루 faucet이 사용자 주소로 바로 보낸다 (서버는 돈을 거치지 않는다). */
  walletFaucet: { server: "api", method: "POST", path: "/wallet/faucet", auth: "session", response: json(z.object({ txHash: Hex32Schema })) },
  servicesList: { server: "api", method: "GET", path: "/services", auth: "session", response: json(z.object({ services: z.array(ServiceViewSchema) })) },
  connectionsList: { server: "api", method: "GET", path: "/connections", auth: "session", response: json(z.object({ connections: z.array(ConnectionViewSchema) })) },
  connectionsGoogleExchange: {
    server: "api", method: "POST", path: "/connections/google/exchange", auth: "session",
    body: GoogleExchangeBodySchema, response: json(z.object({ connection: ConnectionViewSchema })),
  },
  connectionsDelete: { server: "api", method: "DELETE", path: "/connections/:id", auth: "session", params: IdParamsSchema, response: noContent },
  pushToken: { server: "api", method: "POST", path: "/push/token", auth: "session", body: PushTokenBodySchema, response: noContent },
  notificationsGet: { server: "api", method: "GET", path: "/notifications/settings", auth: "session", response: json(NotifySettingsSchema) },
  notificationsPatch: {
    server: "api", method: "PATCH", path: "/notifications/settings", auth: "session",
    body: NotifySettingsSchema.partial(), response: json(NotifySettingsSchema),
  },
} as const satisfies Record<string, RouteDef>;
