import type { EventEmitter2 } from "@nestjs/event-emitter";
import { BRIDGE_SIGNATURE_HEADER, BRIDGE_TIMESTAMP_HEADER } from "@yongi/shared";
import type { ChainReader } from "../src/modules/chain/chain-reader";
import type { Clock } from "../src/common/clock";
import { signInternal } from "../src/common/crypto";
import { BridgeClient } from "../src/modules/calls/bridge-client";
import { CallsRepository } from "../src/modules/calls/calls.repository";
import { CallsService } from "../src/modules/calls/calls.service";
import { RefundCallService } from "../src/modules/calls/refund-call.service";
import type { NotificationsService } from "../src/modules/notifications/notifications.service";
import type { CardsService } from "../src/modules/cards/cards.service";
import type { ConsentService } from "../src/modules/consent/consent.service";
import type { ErrandsService } from "../src/modules/errands/errands.service";
import type { JobsService } from "../src/modules/jobs/jobs.service";
import type { UsersService } from "../src/modules/users/users.service";
import type { TestDb } from "./db";
import { testConfig } from "./config";

export const BRIDGE_URL = "http://bridge.test:9000";
export const BRIDGE_SECRET = "test-bridge-secret";

/** 가짜 브리지 (네트워크 없음): 받은 요청을 적고, 서명을 실제 규칙으로 검사하고, 정해 둔 상태로 답한다. */
export class FakeBridge {
  requests: { method: string; path: string; body: string; signatureOk: boolean }[] = [];
  status = 204;
  code: string | undefined;
  constructor(private readonly nowMs: () => number) {}
  fetch: typeof fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = init?.headers as Record<string, string>;
    const body = typeof init?.body === "string" ? init.body : "";
    const ts = Number(headers[BRIDGE_TIMESTAMP_HEADER]);
    const expected = signInternal(BRIDGE_SECRET, ts, String(init?.method), url.pathname, body);
    this.requests.push({ method: String(init?.method), path: url.pathname, body, signatureOk: headers[BRIDGE_SIGNATURE_HEADER] === expected && Math.abs(ts - this.nowMs() / 1000) < 300 });
    return new Response(this.status === 204 ? null : JSON.stringify({ code: this.code }), { status: this.status });
  }) as typeof fetch;
}

export type KitParams = {
  t: TestDb;
  clock: Clock;
  errands: ErrandsService;
  cards: CardsService;
  consent: ConsentService;
  users: unknown;
  jobs: unknown;
  events: EventEmitter2;
  bridge: FakeBridge;
  /** 체인 멈춤 읽기 (기본: 멈춤 아님). */
  chainPaused?: () => Promise<boolean>;
  /** 푸시 (기본: 보낸 것을 `pushes`에 적는 가짜). */
  notifications?: unknown;
};

/** 푸시를 받아 적는 가짜 (종류, 키, 본문). */
export const pushes: { kind: string; key: string; body: string; deepLink: string }[] = [];
export const fakeNotifications = {
  send: async (_userId: string, kind: string, key: string, payload: { body: string; deepLink: string }) => {
    pushes.push({ kind, key, body: payload.body, deepLink: payload.deepLink });
    return "sent";
  },
};

export function makeCallsKit(p: KitParams): { calls: CallsService; refund: RefundCallService } {
  const config = testConfig({ databaseUrl: p.t.url, bridge: { sharedSecret: BRIDGE_SECRET, url: BRIDGE_URL } });
  const bridge = new BridgeClient(config, p.clock, p.bridge.fetch);
  const repo = new CallsRepository(p.t.db);
  const refund = new RefundCallService(repo, bridge, p.errands, p.cards, p.jobs as JobsService, p.events, (p.notifications ?? fakeNotifications) as NotificationsService, config, p.clock);
  const calls = new CallsService(p.users as UsersService, p.jobs as JobsService, repo, bridge, p.errands, p.cards, p.consent, p.events, config, p.clock, { router: { paused: p.chainPaused ?? (async () => false) } } as unknown as ChainReader, refund);
  return { calls, refund };
}

export function makeCalls(p: KitParams): CallsService {
  return makeCallsKit(p).calls;
}
