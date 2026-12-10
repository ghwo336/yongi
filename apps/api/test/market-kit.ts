import { AppError } from "@yongi/shared";
import type { ConfirmCard } from "@yongi/shared";
import type { Hex } from "viem";
import type { ErrandRecord } from "../src/modules/cards/errand-record";
import { buildDealDayLive, buildDealDoneCard, buildMarketFoldLive, buildPeerEndedLive, buildPeerTalkLive, buildDealSellerCard, buildSellDraftCard, buildWantDraftCard, overlayDealBuyerCard } from "../src/modules/cards/market-cards";
import type { CardsService } from "../src/modules/cards/cards.service";
import { EscrowUnknownError } from "../src/modules/market/escrow-port";
import type { EscrowCall, EscrowPort } from "../src/modules/market/escrow-port";
import type { ChainReader } from "../src/modules/chain/chain-reader";
import type { NotificationsService } from "../src/modules/notifications/notifications.service";
import type { JobsService } from "../src/modules/jobs/jobs.service";
import type { PhotoStore } from "../src/modules/market/photo-store";

/** 시험용 JPEG: 위치 정보(EXIF GPS)가 든 APP1 조각이 있다. */
export function jpegWithGps(width = 640, height = 480): Buffer {
  const seg = (marker: number, payload: Buffer): Buffer => {
    const header = Buffer.alloc(4);
    header[0] = 0xff;
    header[1] = marker;
    header.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([header, payload]);
  };
  const sof = Buffer.alloc(15);
  sof[0] = 8;
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(0xe1, Buffer.from("Exif\0\0GPSLatitude=37.5665")),
    seg(0xc0, sof),
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9]),
  ]);
}

export type EnqueuedJob = { name: string; key: string; payload: unknown; runAt?: Date };

/** 작업 큐 가짜: 등록한 처리기와 옵션을 모으고, 넣은 작업을 기록한다. 같은 이름과 키는 한 번만 (singleton). */
export function fakeJobs(): { jobs: JobsService; enqueued: EnqueuedJob[]; handlers: Map<string, (payload: never) => Promise<void>>; options: Map<string, { retryLimit?: number; cron?: string }>; run(name: string, payload: unknown): Promise<void> } {
  const enqueued: EnqueuedJob[] = [];
  const handlers = new Map<string, (payload: never) => Promise<void>>();
  const options = new Map<string, { retryLimit?: number; cron?: string }>();
  const jobs = {
    register: (name: string, handler: (payload: never) => Promise<void>, opt: { retryLimit?: number; cron?: string } = {}) => {
      handlers.set(name, handler);
      options.set(name, opt);
    },
    enqueue: async (name: string, key: string, payload: unknown, runAt?: Date) => {
      if (enqueued.some((j) => j.name === name && j.key === key)) return false;
      enqueued.push({ name, key, payload, ...(runAt === undefined ? {} : { runAt }) });
      return true;
    },
  } as unknown as JobsService;
  return {
    jobs,
    enqueued,
    handlers,
    options,
    async run(name, payload) {
      const h = handlers.get(name);
      if (h === undefined) throw new Error("처리기 없음: " + name);
      await h(payload as never);
    },
  };
}

export type SentPush = { userId: string; kind: string; key: string; title: string; body: string; deepLink: string };
export function fakeNotifications(): { notifications: NotificationsService; sent: SentPush[] } {
  const sent: SentPush[] = [];
  const notifications = {
    send: async (userId: string, kind: string, key: string, p: { title: string; body: string; deepLink: string }) => {
      sent.push({ userId, kind, key, title: p.title, body: p.body, deepLink: p.deepLink });
      return "sent";
    },
  } as unknown as NotificationsService;
  return { notifications, sent };
}

/**
 * 에스크로 가짜: 컨트랙트 상태 기계를 흉내 내 호출을 기록한다 (상태 0 없음, 1 Funded, 2 Shipped, 3 Received, 4 Disputed, 5 Released, 6 Refunded).
 * `failNext`가 있으면 그 호출은 던진다. `unknownNext`가 있으면 EscrowUnknownError를 던지는데 `applied`면 체인에는 이미 올라간 것이다.
 */
export class FakeEscrow implements EscrowPort {
  readonly calls: EscrowCall[] = [];
  readonly state = new Map<string, number>();
  readonly unopenedRefunded = new Set<string>();
  /** reschedule로 바뀐 건넬 기한(초)과 횟수 (거래마다) */
  readonly shipBy = new Map<string, number>();
  /** cancelBySeller가 체인에 올라간 거래 (결과를 몰라도 올라갔으면 들어 있다) */
  readonly cancelled = new Set<string>();
  readonly rescheduleCount = new Map<string, number>();
  /** false면 옛 컨트랙트 (MAX_RESCHEDULES를 읽지 못한다) */
  supportsNotMet = true;
  failNext: Error | null = null;
  unknownNext: { applied: boolean } | null = null;
  /** 보낸 호출 수(실패와 알 수 없음 포함). */
  attempts = 0;

  private apply(call: EscrowCall): void {
    const ref = call.fn === "open" ? call.terms.errandRef : call.ref;
    const s = this.state.get(ref) ?? 0;
    const bad = (): never => {
      throw new AppError("INTERNAL", "에스크로 WrongState");
    };
    switch (call.fn) {
      case "open":
        if (s !== 0) bad();
        this.state.set(ref, 1);
        break;
      case "markShipped":
        if (s !== 1) bad();
        this.state.set(ref, 2);
        break;
      case "markReceived":
        if (s !== 2) bad();
        this.state.set(ref, 3);
        break;
      case "dispute":
        if (s !== 2 && s !== 3) bad();
        this.state.set(ref, 4);
        break;
      case "release":
        if (s !== 3) bad();
        this.state.set(ref, 5);
        break;
      case "refundUnshipped":
        if (s !== 1) bad();
        this.state.set(ref, 6);
        break;
      case "refundUnopened":
        if (s !== 0) bad();
        this.unopenedRefunded.add(ref);
        break;
      case "cancelBySeller":
        if (s !== 1) bad();
        this.state.set(ref, 6);
        this.cancelled.add(ref);
        break;
      case "reschedule": {
        if (s !== 1) bad();
        const count = this.rescheduleCount.get(ref) ?? 0;
        if (count >= 2 || call.newShipBy <= (this.shipBy.get(ref) ?? 0)) throw new AppError("INTERNAL", "에스크로 BadTerms");
        this.rescheduleCount.set(ref, count + 1);
        this.shipBy.set(ref, call.newShipBy);
        break;
      }
      case "resolve":
        if (s !== 4) bad();
        this.state.set(ref, call.toSeller ? 5 : 6);
        break;
    }
  }

  async send(call: EscrowCall): Promise<Hex> {
    this.attempts += 1;
    if (this.failNext !== null) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    if (this.unknownNext !== null) {
      const u = this.unknownNext;
      this.unknownNext = null;
      if (u.applied) this.apply(call);
      throw new EscrowUnknownError(call.fn);
    }
    this.apply(call);
    this.calls.push(call);
    return ("0x" + this.calls.length.toString(16).padStart(64, "0")) as Hex;
  }
}

export type FakePayment = { status: "none" | "paid" | "refunded"; paidAtMs: number; quoteHash: Hex };

/** 체인 읽기 가짜 (ChainReader의 escrow.deal, router.payment만). */
export function fakeChain(escrow: FakeEscrow): { chain: ChainReader; payments: Map<string, FakePayment> } {
  const payments = new Map<string, FakePayment>();
  const chain = {
    escrow: { supportsNotMet: async () => escrow.supportsNotMet, cancelledBySeller: async (ref: Hex) => escrow.cancelled.has(ref), deal: async (ref: Hex) => ({ status: escrow.state.get(ref) ?? 0, seller: "0x" as Hex, amount: 0n, shipByMs: (escrow.shipBy.get(ref) ?? 0) * 1000 }) },
    router: {
      payment: async (ref: Hex) => {
        const p = payments.get(ref);
        if (p === undefined) return { payer: "0x", serviceId: "0x", payee: "0x", amount: 0n, paidAtMs: 0, status: "none", quoteHash: "0x" };
        return { payer: "0x", serviceId: "0x", payee: "0x", amount: 0n, paidAtMs: p.paidAtMs, status: p.status, quoteHash: p.quoteHash };
      },
    },
  } as unknown as ChainReader;
  return { chain, payments };
}

export class FakePhotoStore implements PhotoStore {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();
  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(key, { bytes: Buffer.from(bytes), contentType });
  }
  signedUrl(key: string, ttlSec: number): string {
    return "https://photos.test/" + key + "?ttl=" + String(ttlSec);
  }
  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
  async get(key: string): Promise<Buffer | null> {
    return this.objects.get(key)?.bytes ?? null;
  }
}

const basePayCard = (errand: ErrandRecord): ConfirmCard => ({
  errandId: errand.id,
  action: "pay",
  variant: "pay",
  say: "x",
  lines: [],
  notes: [],
  primary: { label: "다녀와", action: { do: "confirm" } },
  secondary: { label: "바꿀래", action: { do: "focus" } },
  consentToken: "tok-pay",
  expiresAtMs: 1,
});

/** 카드 가짜: 진짜 카드 글 만들기(market-cards)를 그대로 쓰고 확인 토큰만 가짜다. 카드가 받은 자료를 `seen`에 모은다. */
export function fakeCards(): { cards: CardsService; seen: Array<{ card: string; data: unknown }> } {
  const seen: Array<{ card: string; data: unknown }> = [];
  const cards = {
    sellDraftCard: async (e: ErrandRecord, ref: string, data: never) => (seen.push({ card: "sellDraft", data }), buildSellDraftCard(e, ref, data, "tok-peer", 1)),
    wantDraftCard: async (e: ErrandRecord, ref: string, data: never) => (seen.push({ card: "wantDraft", data }), buildWantDraftCard(e, ref, data, "tok-peer", 1)),
    dealSellerCard: async (e: ErrandRecord, _ref: string, data: never) => (seen.push({ card: "dealSeller", data }), buildDealSellerCard(e, data, "tok-peer", 1)),
    marketFoldLive: (e: ErrandRecord, data: never) => buildMarketFoldLive(e, data),
    dealDayLive: (e: ErrandRecord, data: never) => buildDealDayLive(e, data),
    expirePeerTokens: async () => undefined,
    dealDoneCard: (e: ErrandRecord, data: never) => (seen.push({ card: "dealDone", data }), buildDealDoneCard(e, data)),
    peerTalkLive: (e: ErrandRecord, data: never) => (seen.push({ card: "peerTalk", data }), buildPeerTalkLive(e, data)),
    peerEndedLive: (e: ErrandRecord, data: never) => (seen.push({ card: "peerEnded", data }), buildPeerEndedLive(e, data)),
    dealBuyerCard: async (e: ErrandRecord, data: never) => (seen.push({ card: "dealBuyer", data }), overlayDealBuyerCard(basePayCard(e), data)),
  } as unknown as CardsService;
  return { cards, seen };
}

/** 값 안의 bigint를 글로 바꿔 JSON으로 (새는 값 찾기용). */
export function dump(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}
