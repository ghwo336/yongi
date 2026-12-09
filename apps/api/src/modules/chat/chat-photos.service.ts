import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { AppError, CHAT_PHOTO_URL_TTL_SEC } from "@yongi/shared";
import type { ChatPhotoUpload, ChatPhotoView } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import type { LlmImage } from "../agent/llm/llm-provider";
import { JobsService } from "../jobs/jobs.service";
import type { PhotoStore } from "../market/photo-store";
import { reencodeChatPhoto } from "./chat-photo-image";
import { ChatPhotosRepository } from "./chat-photos.repository";
import type { ChatPhotoRow } from "./chat-photos.repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CHAT_PHOTO_STORE = "CHAT_PHOTO_STORE";
export const JOB_CHAT_PHOTO_CLEANUP = "chat.photoCleanup";

/**
 * 값은 모두 제안이다 (Q-96, Q-97 확인 전, 호재 님이 바꾸면 이 상수만 고친다).
 * 중고 사진(`market.service`)과 따로 센다.
 */
export const CHAT_PHOTOS_PER_HOUR = 30;
export const CHAT_PHOTOS_PER_DAY = 100;
/** 올리기만 하고 안 보낸 사진은 올린 뒤 이 시간 안에 지운다. */
export const CHAT_PHOTO_UNATTACHED_TTL_MS = 24 * 3_600_000;
/** 보낸 사진은 보낸 뒤 이 시간 안에 지운다 (30일). */
export const CHAT_PHOTO_SENT_TTL_MS = 30 * 24 * 3_600_000;
/** 매물 사진으로 복사할 수 있는 기간: 사진을 보낸 말이 이 시간 안이어야 한다 (24시간). */
export const CHAT_PHOTO_MARKET_WINDOW_MS = 24 * 3_600_000;
/** 지우기 작업 한 번에 다루는 최대 장수 (남으면 다음 시간 작업이 이어서). */
const CLEANUP_BATCH = 500;
/** 사진 저장소 안 대화 사진 자리 (`chat/{userId}/{photoId}.jpg`). 중고 사진(`market/`)과 접두사가 다르다. */
export const chatPhotoKey = (userId: string, photoId: string): string => "chat/" + userId + "/" + photoId + ".jpg";

/**
 * 대화 사진: 올리기(서버가 다시 인코딩해 메타데이터를 모두 지운다), 서명 주소, 모델 입력용 그림, 보관 기간 지우기, 계정 삭제 (Y-35, product/photos.md).
 * 사진 저장소는 중고 사진과 같은 저장소(S3PhotoStore)이고 새 설정은 없다. 설정이 없으면 분명히 거절한다. 사진 내용은 로그에 남기지 않는다 (id만).
 */
@Injectable()
export class ChatPhotosService {
  private readonly logger = new Logger("ChatPhotos");

  constructor(
    @Inject(ChatPhotosRepository) private readonly repo: ChatPhotosRepository,
    @Inject(CHAT_PHOTO_STORE) private readonly store: PhotoStore | null,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(JobsService) jobs: JobsService,
  ) {
    jobs.register(JOB_CHAT_PHOTO_CLEANUP, async () => void (await this.cleanExpired()), { cron: "23 * * * *" });
  }

  private mustStore(): PhotoStore {
    if (this.store === null) {
      this.logger.error("사진 저장소 설정 없음: PHOTO_STORE_ENDPOINT, PHOTO_STORE_BUCKET, PHOTO_STORE_ACCESS_KEY, PHOTO_STORE_SECRET_KEY");
      throw new AppError("INTERNAL", "사진 저장소 설정이 없다 (PHOTO_STORE_*)");
    }
    return this.store;
  }

  /** `POST /chat/photos`: 검사, 속도 제한, 다시 인코딩, 저장. 올린 원본은 어디에도 남지 않는다. */
  async upload(userId: string, file: Uint8Array): Promise<ChatPhotoUpload> {
    const store = this.mustStore();
    const now = this.clock.nowMs();
    const counts = await this.repo.uploadCounts(userId, now);
    if (counts.hour >= CHAT_PHOTOS_PER_HOUR) throw new AppError("CHAT_PHOTO_LIMIT", "한 시간에 올릴 수 있는 사진 수를 넘었다");
    if (counts.day >= CHAT_PHOTOS_PER_DAY) throw new AppError("CHAT_PHOTO_LIMIT", "하루에 올릴 수 있는 사진 수를 넘었다");
    const image = await reencodeChatPhoto(file);
    const id = uuidv7(now);
    const objectKey = chatPhotoKey(userId, id);
    await store.put(objectKey, image.bytes, image.contentType);
    let inserted: boolean;
    try {
      inserted = await this.repo.insertWithinLimit({ id, userId, objectKey, w: image.w, h: image.h, messageId: null, createdAt: new Date(now), expiresAt: new Date(now + CHAT_PHOTO_UNATTACHED_TTL_MS) }, now, CHAT_PHOTOS_PER_HOUR, CHAT_PHOTOS_PER_DAY);
    } catch (error) {
      // 행을 못 넣었다: 저장소에 올린 사본이 주인 없이 남지 않게 지운다 (지우기도 실패하면 id만 남긴다)
      await store.delete(objectKey).catch(() => this.logger.warn("올린 사진을 되돌려 지우지 못했다 photoId=" + id));
      throw error;
    }
    if (!inserted) {
      await store.delete(objectKey);
      throw new AppError("CHAT_PHOTO_LIMIT", "올릴 수 있는 사진 수를 넘었다");
    }
    return { photoId: id, w: image.w, h: image.h, url: store.signedUrl(objectKey, CHAT_PHOTO_URL_TTL_SEC, now) };
  }

  /** `GET /chat/photos/:id`: 새 서명 주소. 내 사진이 아니거나 보관 기간이 지났으면 NOT_FOUND (있는지 알리지 않는다). */
  async urlOf(userId: string, photoId: string): Promise<{ url: string }> {
    const store = this.mustStore();
    const row = UUID.test(photoId) ? await this.repo.find(photoId) : undefined;
    const now = this.clock.nowMs();
    if (row === undefined || row.userId !== userId || row.expiresAt.getTime() <= now) throw new AppError("NOT_FOUND", "사진이 없다");
    return { url: store.signedUrl(row.objectKey, CHAT_PHOTO_URL_TTL_SEC, now) };
  }

  /** 기록의 사용자 말에 붙일 사진 목록: 행이 있고 기간 안이면 서명 주소, 아니면 `url: null` (지남). */
  async viewsOf(userId: string, snapshot: readonly { id: string; w: number; h: number }[]): Promise<ChatPhotoView[]> {
    if (snapshot.length === 0) return [];
    const now = this.clock.nowMs();
    const rows = new Map((await this.repo.byIds(snapshot.map((p) => p.id))).map((r) => [r.id, r]));
    return snapshot.map((p) => {
      const row = rows.get(p.id);
      const alive = this.store !== null && row !== undefined && row.userId === userId && row.expiresAt.getTime() > now;
      return { id: p.id, w: p.w, h: p.h, url: alive && this.store !== null && row !== undefined ? this.store.signedUrl(row.objectKey, CHAT_PHOTO_URL_TTL_SEC, now) : null };
    });
  }

  /**
   * 모델 입력용 그림: 내 사진 중 기간 안인 것만, 서버 사본 바이트를 base64로 (순서는 ids 그대로). 못 읽은 것은 빠진다.
   * 사진 저장소 설정이 없거나 읽기가 실패해도 대화는 계속된다 (사진 없이 글만 간다, id만 로그).
   */
  async imagesFor(userId: string, ids: readonly string[]): Promise<LlmImage[]> {
    if (this.store === null || ids.length === 0) return [];
    const now = this.clock.nowMs();
    const rows = new Map((await this.repo.byIds(ids)).map((r) => [r.id, r]));
    const out: LlmImage[] = [];
    for (const id of ids) {
      const row = rows.get(id);
      if (row === undefined || row.userId !== userId || row.expiresAt.getTime() <= now) continue;
      try {
        const bytes = await this.store.get(row.objectKey);
        if (bytes !== null) out.push({ photoId: id, mime: "image/jpeg", base64: bytes.toString("base64") });
      } catch {
        this.logger.warn("사진을 읽지 못했다 photoId=" + id);
      }
    }
    return out;
  }

  /**
   * 중고 매물 사진으로 쓸 수 있는 대화 사진 id (draft_listing이 부른다): 내 것, 사용자 말에 붙어 있고, 보낸 지 24시간 안이고, 아직 복사하지 않은 것. 가장 최근에 보낸 말의 사진이 앞이다.
   * 사진 저장소 설정이 없으면 복사할 수 없으니 빈 목록이다.
   */
  async eligibleForMarket(userId: string): Promise<string[]> {
    if (this.store === null) return [];
    return (await this.repo.eligibleForMarket(userId, this.clock.nowMs(), CHAT_PHOTO_MARKET_WINDOW_MS)).map((r) => r.id);
  }

  /**
   * 고른 대화 사진을 중고 사진으로 복사한다 (서버 안에서, 저장소 바이트를 `importPhoto`(중고 사진 올리기 길)에 그대로 넘긴다). 새 중고 사진 id를 ids 순서대로 돌려준다.
   * 이미 복사했거나 내 것이 아니거나 24시간이 지난 사진은 건너뛴다. `importPhoto`가 AppError로 거절하면(중고 한도, 사진 검사) 거기서 멈추고 지금까지 복사한 것만 돌려준다.
   * 복사한 사진은 중고 규칙을 따른다: 이 대화 사진이 지워져도 사본은 남는다.
   */
  async copyToMarket(userId: string, ids: readonly string[], importPhoto: (bytes: Uint8Array) => Promise<{ id: string }>): Promise<string[]> {
    if (this.store === null || ids.length === 0) return [];
    const allowed = new Map((await this.repo.eligibleForMarket(userId, this.clock.nowMs(), CHAT_PHOTO_MARKET_WINDOW_MS)).map((r) => [r.id, r]));
    const copied: string[] = [];
    for (const id of ids) {
      const row = allowed.get(id);
      if (row === undefined) continue;
      try {
        const bytes = await this.store.get(row.objectKey);
        if (bytes === null) continue;
        const market = await importPhoto(bytes);
        // 같은 사진을 두 요청이 동시에 복사했으면 표시가 하나만 남는다 (남는 사본은 중고 고아 사진 지우기가 치운다)
        if (await this.repo.markCopied(id, market.id)) copied.push(market.id);
      } catch (error) {
        if (error instanceof AppError) {
          this.logger.warn("대화 사진을 매물 사진으로 복사하다 멈췄다 photoId=" + id + " code=" + error.code);
          break;
        }
        this.logger.warn("대화 사진을 읽지 못했다 photoId=" + id);
      }
    }
    return copied;
  }

  /** 보관 기간이 지난 사진을 저장소와 DB에서 지운다 (보낸 것 30일, 안 보낸 것 24시간). 지운 수를 돌려준다. 저장소 삭제가 실패한 행은 남겨 다음 작업이 다시 지운다. */
  async cleanExpired(): Promise<number> {
    const rows = await this.repo.expired(this.clock.nowMs(), CLEANUP_BATCH);
    let deleted = 0;
    for (const row of rows) {
      if (await this.deleteOne(row)) deleted += 1;
    }
    return deleted;
  }

  private async deleteOne(row: ChatPhotoRow): Promise<boolean> {
    try {
      if (this.store !== null) await this.store.delete(row.objectKey);
      await this.repo.delete(row.id);
      return true;
    } catch {
      this.logger.warn("사진을 지우지 못했다 photoId=" + row.id);
      return false;
    }
  }

  /**
   * 계정을 지우면 이 사람의 대화 사진을 모두 지운다. 저장소에서 못 지운 사진은 행을 남기되 기간을 지금으로 당겨 두어 시간 작업이 곧 다시 지운다
   * (행까지 지우면 저장소에 사진만 남아 찾을 길이 없다).
   */
  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    const failed: string[] = [];
    for (const row of await this.repo.ofUser(event.userId)) {
      if (!(await this.deleteOne(row))) failed.push(row.id);
    }
    if (failed.length > 0) await this.repo.expireNow(failed, this.clock.nowMs());
  }
}
