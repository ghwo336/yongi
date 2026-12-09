import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { AppError, aokrwToWon, wonToAokrw } from "@yongi/shared";
import Jimp from "jimp-compact";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { ErrandChangedEvent } from "../../common/events";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { ceilingWonFor, DEMO_BUYERS, DEMO_SELLERS, DEMO_USER_IDS, isDemoUserId } from "../../demo-peers/roster";
import type { DemoSeller } from "../../demo-peers/roster";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { UsersService } from "../users/users.service";
import { MarketRepository } from "./market.repository";
import { parseSlot } from "./market-slots";
import { MarketService, normalizeTitle } from "./market.service";
import type { ListingRow } from "./market.repository";

export const DEMO_PEERS_JOB = "demo-peers.tick";
const HOUR = 3_600_000;
const describe = (error: unknown): string => (error instanceof AppError ? error.code + " " + error.message : error instanceof Error ? error.name : "unknown");
const KST_OFFSET_MS = 9 * HOUR;
const pad = (n: number): string => String(n).padStart(2, "0");

/** 한국 시간 글자 (2026-12-10T19:00:00+09:00). 내일 저녁과 모레 낮: 거래 제안이 요구하는 5시간 여유를 늘 넘긴다. */
export function demoSlots(nowMs: number): string[] {
  const at = (days: number, hour: number): string => {
    const d = new Date(nowMs + KST_OFFSET_MS + days * 24 * HOUR);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + "T" + pad(hour) + ":00:00+09:00";
  };
  return [at(1, 19), at(2, 14)];
}

/** 자리 표시 사진 (단색 그림). 진짜 사진이 아니다. */
async function placeholderPhoto(color: number): Promise<Uint8Array> {
  const image = new Jimp(480, 480, ((color << 8) | 0xff) >>> 0);
  return await image.quality(80).getBufferAsync(Jimp.MIME_JPEG);
}

/** 구매자 데모가 따라가는 진짜 매물의 수 (가장 최근 것부터). 구매자 셋이 매물마다 하나씩 걸므로 이야기 수와 모델 호출이 매물 수에 비례한다. */
const MAX_REAL_TARGETS = 3;
/** 데모 판매자 매물의 가장 늦은 만날 시각이 이만큼 안에 지나면 시각을 새로 준다 (거래 제안은 5시간 뒤 이후의 시각만 쓴다). */
const SLOT_REFRESH_MARGIN_MS = 12 * HOUR;

export type DemoTickResult = { listings: number; wants: number; refreshed: number };

/**
 * 데모 상대 구동기 (개발 전용, `DEMO_PEERS=1`이고 운영이 아닐 때만 켜진다: config.demoPeers). 가짜 사용자들의 "사람" 몫을 맡는다:
 * - 판매자 데모: 첫 요청 (매물을 올린다). 사진 하나, 공개 가격, 최저가, 진짜 사용자 근처 동네.
 * - 구매자 데모: 첫 요청 (진짜 사용자가 연 매물을 구한다). 서로 다른 최고가와 조건.
 * 이 일은 사람이 카드에서 올려 줘, 걸어 둬를 누른 것과 같은 서비스 길(심부름 만들기, 초안, 열기)로 한다. 그 뒤 짝 찾기, 용이끼리 이야기, 성사가는
 * 진짜 서버 코드가 그대로 돌고, 데모 용이의 말도 같은 agent 길(peer.turn)로 나온다 (줄을 가짜로 적지 않는다).
 *
 * 안 하는 것: 결제와 에스크로 넣기 (체인 거래). 판매자 데모의 "이대로 팔래"도 누르지 않는다: 합의 카드를 내려면 판매자 지갑 주소가 필요한데 데모 사용자는 지갑이 없고,
 * 지갑을 지어내면 진짜 사용자가 결제를 누를 때 없는 주소로 돈이 묶인다. 구매자 데모는 사는 사람의 결제 카드(진짜 사용자가 "이대로 팔래"를 누른 뒤)를 받고 결제하지 않는다.
 * 켜지지 않으면 아무것도 등록하지 않고 아무것도 하지 않는다.
 */
@Injectable()
export class DemoPeersDriver implements OnModuleInit {
  private readonly logger = new Logger("DemoPeers");

  constructor(
    @Inject(MarketService) private readonly market: MarketService,
    @Inject(MarketRepository) private readonly repo: MarketRepository,
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  get enabled(): boolean {
    return this.config.demoPeers;
  }

  onModuleInit(): void {
    if (!this.enabled) return;
    this.jobs.register(DEMO_PEERS_JOB, async () => void (await this.tick()), { cron: "* * * * *", retryLimit: 0 });
    this.logger.warn("데모 상대 구동기가 켜져 있다 (개발 전용, DEMO_PEERS=1)");
  }

  /** 진짜 사용자가 매물을 열었거나 초안 카드를 받으면 바로 한 번 돌게 한다 (같은 키가 대기 중이면 하나로 합쳐진다). */
  @OnEvent(EVENTS.errandChanged)
  async onErrandChanged(event: ErrandChangedEvent): Promise<void> {
    if (!this.enabled || isDemoUserId(event.userId)) return;
    if (event.eventType !== "market_opened" && event.eventType !== "card_issued") return;
    try {
      await this.jobs.enqueue(DEMO_PEERS_JOB, "event", {});
    } catch (error) {
      this.logger.warn("데모 구동 작업을 못 넣었다: " + (error instanceof Error ? error.name : "unknown"));
    }
  }

  /** 한 번 돌기 (멱등: 이미 한 데모 행은 다시 만들지 않는다). 꺼져 있으면 아무것도 안 한다. */
  async tick(): Promise<DemoTickResult> {
    const out: DemoTickResult = { listings: 0, wants: 0, refreshed: 0 };
    if (!this.enabled) return out;
    const area = await this.repo.latestAreaOutside(DEMO_USER_IDS);
    // 진짜 사용자가 아직 아무것도 안 했으면 기다린다 (어느 동네인지, 무엇을 파는지 모른다)
    if (area === undefined) return out;
    for (const seller of DEMO_SELLERS) {
      try {
        if (!(await this.hasUser(seller.id))) continue;
        const own = await this.repo.listingsOfUser(seller.id);
        if (own.length === 0) {
          await this.makeListing(seller, area);
          out.listings += 1;
        } else {
          out.refreshed += await this.refreshSlots(seller.id, own);
        }
      } catch (error) {
        this.logger.warn("데모 판매자 매물을 못 올리거나 시각을 못 고쳤다 " + seller.yongiName + ": " + describe(error));
      }
    }
    // 구매자 데모: 진짜 사용자의 열린 매물마다 사람 하나가 구하기 하나 (같은 제목으로 그 매물이 생긴 뒤에 건 것이 있으면 다시 걸지 않는다)
    const targets = (await this.repo.listedListings()).filter((l) => !isDemoUserId(l.userId)).slice(-MAX_REAL_TARGETS);
    for (const [i, buyer] of DEMO_BUYERS.entries()) {
      if (targets.length === 0) break;
      try {
        if (!(await this.hasUser(buyer.id))) continue;
        const wants = await this.repo.wantsOfUser(buyer.id);
        for (const target of targets) {
          const key = normalizeTitle(target.title);
          if (wants.some((w) => normalizeTitle(w.summary) === key && w.createdAt.getTime() >= target.createdAt.getTime())) continue;
          // 매물마다 따로 시도한다: 한 매물에서 실패해도 나머지 매물의 구하기는 건다
          try {
            await this.makeWant(buyer.id, i, target);
            out.wants += 1;
            wants.push({ summary: target.title, createdAt: new Date(this.clock.nowMs()) } as (typeof wants)[number]);
          } catch (error) {
            this.logger.warn("데모 구매자 구하기를 못 걸었다 " + buyer.yongiName + " (" + target.title + "): " + describe(error));
          }
        }
      } catch (error) {
        this.logger.warn("데모 구매자 구하기를 못 걸었다 " + buyer.yongiName + ": " + describe(error));
      }
    }
    return out;
  }

  /** 열려 있는 데모 매물의 만날 시각이 다 지났거나 곧 지나면 새로 준다 (거래 제안이 시각이 없어 접히지 않게). 고친 매물 수. */
  private async refreshSlots(sellerId: string, own: readonly ListingRow[]): Promise<number> {
    let refreshed = 0;
    const now = this.clock.nowMs();
    for (const l of own) {
      if (l.status !== "listed") continue;
      const times = (l.slotsJson as string[]).map((x) => parseSlot(x)).filter((n): n is number => n !== null);
      if (times.length > 0 && Math.max(...times) >= now + SLOT_REFRESH_MARGIN_MS) continue;
      await this.market.patchListing(sellerId, l.id, { slots: demoSlots(now) });
      refreshed += 1;
    }
    return refreshed;
  }

  private async hasUser(userId: string): Promise<boolean> {
    try {
      await this.users.get(userId);
      return true;
    } catch (error) {
      if (error instanceof AppError && error.code === "NOT_FOUND") return false; // `pnpm demo:peers -- --seed`를 아직 안 했다
      throw error;
    }
  }

  /** 판매자 데모의 첫 요청: 매물 초안을 만들고 올려 줘를 누른 것과 같이 연다. */
  private async makeListing(seller: DemoSeller, area: string): Promise<void> {
    const photo = await this.market.uploadPhoto(seller.id, await placeholderPhoto(seller.photoColor));
    const errand = await this.errands.create({ userId: seller.id, kind: "sell", source: "server" });
    try {
      await this.market.createListingDraft(seller.id, errand.id, {
        title: seller.title,
        body: seller.body,
        photoIds: [photo.id],
        priceShownAokrw: wonToAokrw(seller.priceShownWon),
        floorAokrw: wonToAokrw(seller.floorWon),
        area,
        slots: demoSlots(this.clock.nowMs()),
        category: "",
      });
      await this.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
      await this.market.open(errand.id);
    } catch (error) {
      await this.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
      throw error;
    }
  }

  /** 구매자 데모의 첫 요청: 진짜 사용자의 매물을 구하는 글을 만들고 걸어 둬를 누른 것과 같이 연다. */
  private async makeWant(buyerId: string, index: number, target: { title: string; area: string; priceShown: bigint }): Promise<void> {
    const buyer = DEMO_BUYERS[index];
    if (buyer === undefined) return;
    const errand = await this.errands.create({ userId: buyerId, kind: "buy", source: "server" });
    try {
      await this.market.createWantDraft(buyerId, errand.id, {
        summary: target.title,
        conditions: buyer.conditions,
        ceilingAokrw: wonToAokrw(ceilingWonFor(aokrwToWon(target.priceShown), buyer.ceilingPercent)),
        area: target.area,
        category: "",
      });
      await this.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
      await this.market.open(errand.id);
    } catch (error) {
      await this.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
      throw error;
    }
  }
}
