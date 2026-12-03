import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { AppError, ConfirmCardSchema, ErrandKind } from "@yongi/shared";
import type { ConfirmCard, ErrandView, SuggestionView } from "@yongi/shared";
import { z } from "zod";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { ConnectorsService } from "../connectors/connectors.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";
import { SuggestionsRepository } from "./suggestions.repository";
import type { SuggestionRow } from "./suggestions.repository";

/** 제안 행의 `payload_json`: 보이는 카드(variant suggest)와, 수락하면 시작할 심부름. */
const PayloadSchema = z.object({
  card: ConfirmCardSchema.refine((c) => c.variant === "suggest"),
  errand: z.object({ kind: ErrandKind, serviceId: z.string().min(1).optional() }),
});
type Payload = z.infer<typeof PayloadSchema>;

/**
 * suggestions: 먼저 제안 저장과 수락
 * 있는 것: 목록(`new`만), 수락(심부름이 planning에서 시작), 거절(상태만), 같은 일정에 제안 한 번(`add`), 계정 삭제.
 * 아직 없는 것: 캘린더를 읽어 규칙으로 제안을 만드는 `calendar.scan` 작업과 `suggestion.created` 사건 (구글 연결과 읽기가 먼저).
 * 그래서 지금은 `add`를 부르는 쪽이 없고 목록은 보통 비어 있다.
 */
@Injectable()
export class SuggestionsService {
  private readonly log = new Logger(SuggestionsService.name);

  constructor(
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(SuggestionsRepository) private readonly repo: SuggestionsRepository,
  ) {}

  /** 제안 하나를 저장한다. 같은 일정(`sourceKey`)이면 만들지 않고 undefined. 일정 원문은 받지 않는다 (카드 글과 심부름 종류만). */
  async add(userId: string, input: { sourceKey: string; kind: string; card: ConfirmCard; errand: Payload["errand"] }): Promise<string | undefined> {
    const payload = PayloadSchema.parse({ card: input.card, errand: input.errand });
    const row = await this.repo.insert({ id: uuidv7(), userId, source: "calendar", sourceKey: input.sourceKey, kind: input.kind, payloadJson: payload, status: "new" });
    return row?.id;
  }

  async list(userId: string): Promise<SuggestionView[]> {
    const views: SuggestionView[] = [];
    for (const row of await this.repo.listNew(userId)) {
      const payload = PayloadSchema.safeParse(row.payloadJson);
      // 모양이 안 맞는 행은 건너뛴다 (보이지 않게 두고 운영 로그만)
      if (!payload.success) {
        this.log.warn("모양이 맞지 않는 제안 행을 건너뛴다: " + row.id);
        continue;
      }
      views.push({ id: row.id, card: payload.data.card });
    }
    return views;
  }

  /**
   * 수락: 먼저 누른 쪽만 `accepted`로 옮기고 심부름을 만든다. 이미 수락된 제안을 또 수락하면 그때 만든 심부름을 돌려준다 (멱등).
   * 거절했거나 없는 제안은 NOT_FOUND (남의 제안과 구분하지 않는다).
   */
  async accept(userId: string, id: string): Promise<{ errand: ErrandView }> {
    const row = await this.mustOwn(userId, id);
    if (row.status === "accepted") return this.existing(userId, row);
    if (row.status !== "new") throw new AppError("NOT_FOUND", "제안이 없다");
    const payload = PayloadSchema.safeParse(row.payloadJson);
    if (!payload.success) throw new AppError("INTERNAL", "제안 내용이 맞지 않는다");
    const claimed = await this.repo.claim(userId, id, "accepted");
    if (claimed === undefined) return this.existing(userId, (await this.mustOwn(userId, id)));
    try {
      const result = await this.errandActions.startFromSuggestion(userId, payload.data.errand);
      await this.repo.setErrand(id, result.errand.id);
      return result;
    } catch (error) {
      await this.repo.release(id);
      throw error;
    }
  }

  /** 거절: 상태만 바꾼다 (그 일정은 다시 제안하지 않는다: 행이 남아 같은 `sourceKey`가 막는다). 이미 거절했으면 그대로 성공. */
  async dismiss(userId: string, id: string): Promise<void> {
    const row = await this.mustOwn(userId, id);
    if (row.status === "dismissed") return;
    if (row.status !== "new") throw new AppError("VALIDATION", "이미 수락한 제안이다");
    await this.repo.claim(userId, id, "dismissed");
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.deleteAllOf(event.userId);
  }

  private async existing(userId: string, row: SuggestionRow): Promise<{ errand: ErrandView }> {
    if (row.errandId === null) throw new AppError("VALIDATION", "수락을 처리하는 중이다. 잠시 뒤 다시 눌러 주세요");
    return this.errandActions.viewOf(userId, row.errandId);
  }

  private async mustOwn(userId: string, id: string): Promise<SuggestionRow> {
    const row = /^[0-9a-f-]{36}$/i.test(id) ? await this.repo.findOfUser(userId, id) : undefined;
    if (row === undefined) throw new AppError("NOT_FOUND", "제안이 없다");
    return row;
  }
}
