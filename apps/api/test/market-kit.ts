import type { ConfirmCard } from "@yongi/shared";
import type { Hex } from "viem";
import type { ErrandRecord } from "../src/modules/cards/errand-record";
import { buildDealSellerCard, buildSellDraftCard, buildWantDraftCard, overlayDealBuyerCard } from "../src/modules/cards/market-cards";
import type { CardsService } from "../src/modules/cards/cards.service";
import type { EscrowCall, EscrowPort } from "../src/modules/market/escrow-port";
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

/** 에스크로 가짜: 호출을 기록하고 거래 해시를 돌려준다. `failNext`가 있으면 그 호출은 던진다. */
export class FakeEscrow implements EscrowPort {
  readonly calls: EscrowCall[] = [];
  failNext: Error | null = null;
  async send(call: EscrowCall): Promise<Hex> {
    if (this.failNext !== null) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    this.calls.push(call);
    return ("0x" + this.calls.length.toString(16).padStart(64, "0")) as Hex;
  }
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
    sellDraftCard: async (e: ErrandRecord, _ref: string, data: never) => (seen.push({ card: "sellDraft", data }), buildSellDraftCard(e, data, "tok-peer", 1)),
    wantDraftCard: async (e: ErrandRecord, _ref: string, data: never) => (seen.push({ card: "wantDraft", data }), buildWantDraftCard(e, data, "tok-peer", 1)),
    dealSellerCard: async (e: ErrandRecord, _ref: string, data: never) => (seen.push({ card: "dealSeller", data }), buildDealSellerCard(e, data, "tok-peer", 1)),
    dealBuyerCard: async (e: ErrandRecord, data: never) => (seen.push({ card: "dealBuyer", data }), overlayDealBuyerCard(basePayCard(e), data)),
  } as unknown as CardsService;
  return { cards, seen };
}

/** 값 안의 bigint를 글로 바꿔 JSON으로 (새는 값 찾기용). */
export function dump(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}
