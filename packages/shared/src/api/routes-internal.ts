import { z } from "zod";
import { CallEventsBodySchema } from "../events/call";
import { CallInjectSchema, CallStartBodySchema } from "./internal";
import { noContent } from "./route";
import type { RouteDef } from "./route";

const CallRefParamsSchema = z.object({ callRef: z.string().min(1) });

/** 내부 API (서버 → 브리지, 브리지 → 서버). 두 방향 모두 HMAC 서명 헤더(`X-Signature`, 타임스탬프 ±300초)와 사설망. */
export const INTERNAL_ROUTES = {
  bridgeStartCall: { server: "bridge", method: "POST", path: "/calls", auth: "hmac", body: CallStartBodySchema, response: noContent },
  bridgeInject: { server: "bridge", method: "POST", path: "/calls/:callRef/inject", auth: "hmac", params: CallRefParamsSchema, body: CallInjectSchema, response: noContent },
  bridgeHangup: { server: "bridge", method: "POST", path: "/calls/:callRef/hangup", auth: "hmac", params: CallRefParamsSchema, response: noContent },
  bridgeHandoff: { server: "bridge", method: "POST", path: "/calls/:callRef/handoff", auth: "hmac", params: CallRefParamsSchema, response: noContent },
  apiCallEvents: { server: "api", method: "POST", path: "/internal/calls/events", auth: "hmac", body: CallEventsBodySchema, response: noContent },
} as const satisfies Record<string, RouteDef>;
