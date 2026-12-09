import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { AppError } from "@yongi/shared";
import type { ConnectCard, WriteCard, WriteConfirmResponse, WriteResult } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ChatPublishEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { CalendarService } from "../connectors/calendar.service";
import { ConsentService } from "../consent/consent.service";
import { draftOf, normalizeCreateEvent, payloadFromStored, payloadHashOf, whenText } from "./calendar-event";
import type { CalendarPayload } from "./calendar-event";
import { WritesRepository } from "./writes.repository";
import type { WriteRow } from "./writes.repository";

const SERVICE_ID = "google-calendar";
const ACTION = "create_event";
/** 실행 중으로 남은 지 이만큼 지나면 멈춘 것으로 보고 결과 모름으로 돌린다 (서버가 도중에 죽은 경우). 구글 응답 시간 제한보다 훨씬 길다. */
const EXECUTING_STALE_MS = 2 * 60_000;

/**
 * 서버 글 (카드, 결과, 연결 카드). 모델은 이 글을 정하지 않는다.
 * 보드와 화면 문서에 있는 글(머리 "구글 캘린더에 만들기", 아래 줄, 버튼 "만들기", "고칠래", "어떻게 고칠까용?", 지남 "만들지 않았어요")은 그대로,
 * 일정 쪽 글이 보드에 없는 곳은 메일 보드 글에서 낱말만 바꾼 임시 글이다 (DR 후보로 보고, 시안이 오면 이 한 곳만 고친다).
 */
export const WRITE_COPY = {
  service: { id: SERVICE_ID, icon: "calendar", label: "구글 캘린더에 만들기" } as const,
  say: "이 일정 만들까용?",
  foot: "내 구글 캘린더에 들어가요",
  primaryLabel: "만들기",
  fieldTitle: "제목",
  fieldWhen: "언제",
  fieldWhere: "어디서",
  failed: "못 만들었어요. 구글 캘린더가 받지 않았어요.",
  editSay: "어떻게 고칠까용?",
  connect: {
    need: { say: "일정을 만들려면 구글 캘린더 연결이 필요해용.", primary: "연결하기" },
    expired: { say: "구글 캘린더 연결이 만료됐어용. 다시 연결하면 이어서 할게용.", primary: "다시 연결" },
    scope: { say: "일정을 만들려면 구글 캘린더에 권한이 더 필요해용.", primary: "권한 더 주기" },
    secondary: "다음에",
    moreLabel: "더 받는 권한",
    moreValue: "일정 만들기 (쓸 때마다 물어봐요)",
  },
} as const;

export type ProposeInput = { serviceId: string; action: string; params: unknown; /** 사진에서 읽은 값으로 만든 카드 (출처 줄, Y-35). 서버가 정한다. 보낼 내용과 해시에는 들어가지 않는다. */ source?: "photo" };
export type ProposeOutcome = { kind: "card"; writeId: string; card: WriteCard } | { kind: "connect"; card: ConnectCard };

/**
 * writes: 쓰기 확인 카드 만들기, 확인과 거절, 서비스에 쓰기 (일정 만들기 하나). tool-grades.md, Y-31, Y-33, Y-34.
 * - 카드는 모델의 `propose_write`가 만들고, 모델은 카드만 띄운다. 서비스에 쓰는 길은 `confirm` 하나뿐이다.
 * - `confirm`은 보낼 내용을 받지 않는다: 저장된 payload에서 해시를 서버가 다시 계산해 확인 토큰을 검사하고 그 payload로만 쓴다.
 * - 같은 `writeId`로 쓰기는 한 번만 일어난다 (조건부 갱신). 자동 재시도는 없다. 다시 하려면 사람이 새 토큰의 카드를 누른다 (같은 `writeId`).
 * - 일정 id는 `writeId`에서 만든다: 응답을 못 받은 쓰기를 같은 `writeId`로 다시 해도 일정이 둘이 되지 않는다.
 */
@Injectable()
export class WritesService {
  private readonly log = new Logger(WritesService.name);

  constructor(
    @Inject(WritesRepository) private readonly repo: WritesRepository,
    @Inject(ConsentService) private readonly consent: ConsentService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * 쓰기 카드 만들기 (모델의 `propose_write`가 부른다). 입력을 검사하고 정규화해 저장한 뒤 카드와 확인 토큰을 만든다.
   * 구글 연결이 없거나 만료, 쓰기 권한이 없으면 쓰기 카드 대신 연결 카드를 돌려준다. 서비스에는 아무것도 쓰지 않는다.
   */
  async propose(userId: string, input: ProposeInput, cooldownMs: number): Promise<ProposeOutcome> {
    if (input.serviceId !== SERVICE_ID || input.action !== ACTION) throw new AppError("VALIDATION", "이 서비스와 행동은 쓸 수 없다");
    const payload = normalizeCreateEvent(input.params);
    const access = await this.calendar.access(userId);
    if (access !== "read_write") return { kind: "connect", card: this.connectCard(access === "not_connected" ? "need" : access === "expired" ? "expired" : "scope") };
    const now = this.clock.nowMs();
    if (await this.repo.hasRecentProposed(userId, SERVICE_ID, new Date(now - cooldownMs))) {
      throw new AppError("VALIDATION", "쓰기 카드가 이미 떠 있다. 사용자가 그 카드를 누르거나 고치기를 기다린다");
    }
    const writeId = uuidv7(now);
    const payloadHash = payloadHashOf(ACTION, payload);
    await this.repo.insert({ id: writeId, userId, serviceId: SERVICE_ID, action: ACTION, payload, payloadHash, state: "proposed", createdAt: new Date(now) });
    const { token, expiresAtMs } = await this.consent.issue({ userId, writeId, action: "write", payloadHash });
    return { kind: "card", writeId, card: this.cardOf(writeId, payload, token, expiresAtMs, input.source) };
  }

  /**
   * 사용자가 카드의 "만들기"를 눌렀다. 순서: 내 쓰기인지, 저장된 내용 해시를 다시 계산해 확인 토큰 검사, 실행 중으로 (한 번만), 구글에 한 번, 결과 기록과 사건.
   * 같은 토큰이 다시 오면 첫 결과를 돌려주고 새 실행을 만들지 않는다. 실행 중에 오면 `executing`.
   */
  async confirm(userId: string, writeId: string, consentToken: string): Promise<WriteConfirmResponse> {
    const row = await this.mine(userId, writeId);
    const payload = payloadFromStored(row.payload);
    const payloadHash = payloadHashOf(row.action, payload);
    // 저장된 해시와 다시 계산한 해시가 다르면 저장된 내용이 바뀐 것이다: 아무것도 쓰지 않는다
    if (payloadHash !== row.payloadHash) throw new AppError("CONSENT_INVALID", "확인이 맞지 않는다");
    // 토큰 사용과 "실행 중으로"를 한 트랜잭션에서 한다 (사이에 낀 같은 토큰의 누름이 아직 proposed인 행을 보지 못한다)
    let started: boolean;
    try {
      const done = await this.consent.consumeThen(consentToken, { userId, writeId, payloadHash, action: "write" }, (tx) =>
        this.repo.markExecuting(writeId, new Date(this.clock.nowMs()), tx),
      );
      started = done.value;
    } catch (error) {
      if (error instanceof AppError && error.code === "CONSENT_USED") return this.replay(userId, writeId, consentToken);
      throw error;
    }
    if (!started) {
      // 앞선 누름이 이미 끝냈거나 실행 중이다 (새 토큰으로 다른 누름이 먼저 갔다): 첫 결과를 돌려준다
      return this.currentResult(row.id);
    }
    return this.execute(userId, writeId, payload, row.payloadHash);
  }

  /** 서비스를 한 번 부르고 결과를 기록한다. 다시 부르지 않는다. */
  private async execute(userId: string, writeId: string, payload: CalendarPayload, payloadHash: string): Promise<WriteConfirmResponse> {
    let state: "sent" | "failed" | "unknown";
    let needsConnect: "need" | "expired" | "scope" | undefined;
    try {
      const outcome = await this.calendar.createEvent(userId, draftOf(writeId, payload));
      switch (outcome.status) {
        case "created":
        case "exists":
          state = "sent";
          break;
        case "unknown":
          state = "unknown";
          break;
        case "not_connected":
          state = "failed";
          needsConnect = "need";
          break;
        case "expired":
          state = "failed";
          needsConnect = "expired";
          break;
        case "scope_missing":
          state = "failed";
          needsConnect = "scope";
          break;
        default:
          state = "failed";
      }
    } catch (error) {
      // 구글에 보내기 전에 막힌 오류(설정 없음, 토큰 갱신 실패)는 만들지 않았다. 그 밖의 알 수 없는 오류는 보냈는지 모른다
      state = error instanceof AppError ? "failed" : "unknown";
      this.log.warn("일정 만들기 중 오류 " + (error instanceof AppError ? error.code : error instanceof Error ? error.name : "unknown"));
    }
    const atMs = this.clock.nowMs();
    const errorText = state === "failed" ? WRITE_COPY.failed : undefined;
    if (!(await this.repo.finish(writeId, state, new Date(atMs), errorText))) {
      // 그 사이 행이 옮겨졌다 (오래 실행 중이라 결과 모름으로 돌려졌다 등): 새 결과도 새 토큰도 만들지 않고 지금 상태를 돌려준다
      return this.currentResult(writeId);
    }
    // 실패나 결과 모름이면 같은 `writeId`로 사람이 다시 누를 수 있게 새 토큰 (일정 id가 같아 두 번 들어가지 않는다)
    const retry = state === "sent" ? undefined : await this.consent.issue({ userId, writeId, action: "write", payloadHash });
    const result: WriteResult = {
      writeId,
      state,
      atMs,
      ...(errorText === undefined ? {} : { errorText }),
      ...(retry === undefined ? {} : { consentToken: retry.token, expiresAtMs: retry.expiresAtMs }),
    };
    await this.publish(userId, { type: "write_result", result });
    if (needsConnect !== undefined) await this.publish(userId, { type: "connect_card", card: this.connectCard(needsConnect) });
    return result;
  }

  /** 이미 쓴 토큰이 또 왔다: 끝났으면 첫 결과(새 토큰은 사건에 있다), 실행 중이면 executing. 그 밖에는 이미 쓴 확인이다. */
  private async replay(userId: string, writeId: string, _token: string): Promise<WriteConfirmResponse> {
    const row = await this.mine(userId, writeId);
    if (row.state === "proposed" || row.state === "declined") throw new AppError("CONSENT_USED", "이미 쓴 확인이다");
    return this.currentResult(writeId);
  }

  private async currentResult(writeId: string): Promise<WriteConfirmResponse> {
    const row = await this.repo.find(writeId);
    if (row === undefined) throw new AppError("NOT_FOUND", "쓰기가 없다");
    if (row.state === "sent" || row.state === "failed" || row.state === "unknown") {
      return { writeId, state: row.state, atMs: (row.resultAt ?? row.createdAt).getTime(), ...(row.errorText === null ? {} : { errorText: row.errorText }) };
    }
    if (row.state === "executing") {
      // 서버가 도중에 멈춰 오래 실행 중으로 남았으면 결과 모름으로 돌리고 사람이 다시 할 수 있는 새 토큰을 준다
      const started = (row.resultAt ?? row.createdAt).getTime();
      if (this.clock.nowMs() - started > EXECUTING_STALE_MS) {
        const atMs = this.clock.nowMs();
        if (await this.repo.finish(writeId, "unknown", new Date(atMs))) {
          const retry = await this.consent.issue({ userId: row.userId, writeId, action: "write", payloadHash: row.payloadHash });
          const result: WriteResult = { writeId, state: "unknown", atMs, consentToken: retry.token, expiresAtMs: retry.expiresAtMs };
          await this.publish(row.userId, { type: "write_result", result });
          return result;
        }
      }
      return { writeId, state: "executing" };
    }
    throw new AppError("CONSENT_USED", "이미 쓴 확인이다");
  }

  /**
   * 카드를 거절했다 ("고칠래", "그만"). 아직 안 끝난 쓰기는 거절됨으로 두고 살아 있는 토큰을 만료시킨다 (거절한 카드로는 쓰지 못한다).
   * 이유가 `edit`이면 서버가 "어떻게 고칠까용?"을 대화에 올린다 (고친 내용은 사용자가 말하고 모델이 새 카드를 띄운다, 새 `writeId`).
   * 이미 끝났거나 실행 중인 쓰기는 건드리지 않는다. 같은 거절이 또 와도 말은 한 번만 올라간다.
   */
  async decline(userId: string, writeId: string, reason?: "edit"): Promise<void> {
    await this.mine(userId, writeId);
    const changed = await this.repo.decline(writeId, userId);
    if (!changed) return;
    await this.consent.expireWrite(writeId);
    if (reason === "edit") {
      const messageId = uuidv7(this.clock.nowMs());
      await this.publish(userId, { type: "say", messageId, text: WRITE_COPY.editSay });
    }
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.deleteAllOf(event.userId);
  }

  /** 내 쓰기인가. 없거나 남의 것은 NOT_FOUND (있는지 알리지 않는다). */
  private async mine(userId: string, writeId: string): Promise<WriteRow> {
    const row = /^[0-9a-f-]{36}$/i.test(writeId) ? await this.repo.find(writeId) : undefined;
    if (row === undefined || row.userId !== userId) throw new AppError("NOT_FOUND", "쓰기가 없다");
    return row;
  }

  private cardOf(writeId: string, payload: CalendarPayload, token: string, expiresAtMs: number, source?: "photo"): WriteCard {
    return {
      writeId,
      consentToken: token,
      expiresAtMs,
      service: { ...WRITE_COPY.service },
      action: ACTION,
      say: WRITE_COPY.say,
      fields: [
        { label: WRITE_COPY.fieldTitle, value: payload.title },
        { label: WRITE_COPY.fieldWhen, value: whenText(payload) },
        ...(payload.location === undefined ? [] : [{ label: WRITE_COPY.fieldWhere, value: payload.location }]),
      ],
      foot: WRITE_COPY.foot,
      primaryLabel: WRITE_COPY.primaryLabel,
      ...(source === undefined ? {} : { source }),
    };
  }

  private connectCard(reason: "need" | "expired" | "scope"): ConnectCard {
    const c = WRITE_COPY.connect;
    return {
      cardId: uuidv7(this.clock.nowMs()),
      reason,
      serviceId: SERVICE_ID,
      say: c[reason].say,
      lines: reason === "scope" ? [{ label: c.moreLabel, value: c.moreValue }] : [],
      primaryLabel: c[reason].primary,
      secondaryLabel: c.secondary,
      level: "read_write" as const,
    };
  }

  private async publish(userId: string, event: ChatPublishEvent["event"]): Promise<void> {
    try {
      await this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent);
    } catch (error) {
      // 사건을 못 올려도 쓰기 결과는 이미 기록됐다 (응답으로 앱이 알고, 기록은 다시 읽을 수 있다)
      this.log.warn("쓰기 사건을 올리지 못했다 " + (error instanceof Error ? error.name : "unknown"));
    }
  }
}
