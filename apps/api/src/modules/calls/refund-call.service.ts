import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { AppError, kstDayStartMs, kstParts } from "@yongi/shared";
import type { CallEvent, ChatEvent } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { decryptText } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { callEndedBlocked } from "../cards/call-cards";
import type { CallEndInput } from "../cards/call-cards";
import { CardsService } from "../cards/cards.service";
import type { ErrandRecord, StoredCall } from "../cards/errand-record";
import { refundAskCard, refundCheckCard, refundDoneCard, refundDoneLiveCard, refundLiveCard, refundTimeoutCard } from "../cards/refund-cards";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { NotificationKind } from "../notifications/notification-kinds";
import { BridgeClient } from "./bridge-client";
import { CALL_LIMITS } from "./call-limits";
import { CallsRepository } from "./calls.repository";
import type { CallRow } from "./calls.repository";
import { SHARE_FIELDS, isShareKey } from "./share-catalog";

/** "환불 들어왔어용?" 확인 작업 (jobs.md의 `refund.check`와 같은 일. errand-actions의 이름과 겹치지 않게 calls 모듈이 따로 등록한다). */
export const JOB_REFUND_CHECK = "calls.refund_check";
/** 통화 중 물음에 답할 수 있는 시간 (RefundAsk: 질문 시각 + 60초). */
export const ASK_ANSWER_WINDOW_MS = 60_000;
/** "아직이야" 뒤 다시 묻는 간격과 최대 횟수 (위키에 없는 값, 고른 값: 하루 간격, 세 번). */
const CHECK_AGAIN_MS = 24 * 3600_000;
const CHECK_MAX = 3;
/** 약속한 날을 통화에서 못 받았을 때 처음 묻는 시각: 통화가 끝나고 이만큼 뒤 (위키에 없는 값, Q-16 열림). */
const CHECK_DEFAULT_MS = 7 * 24 * 3600_000;

type Summary = {
  answers?: Record<string, string>;
  dtmfCount?: number;
  /** 지금 답을 기다리는 물음들 (물음 id별). 두 번째 물음이 첫째를 덮어쓰지 않는다. */
  pendingAsks?: Record<string, { shareKey: string; expiresAtMs: number }>;
  refund?: { promisedAtMs?: number; checks: number };
};

/**
 * 약속한 날 글에서 날짜를 뽑는다: `YYYY-MM-DD` 또는 `M월 D일`. 없는 날짜(2월 30일, 13월)는 버린다 (지어내지 않는다).
 * `M월 D일`은 연도가 없어 통화 끝난 날 이후 가장 가까운 그 날이다 (12월 말에 "1월 3일"이면 다음 해).
 */
export function parsePromisedDate(text: string, nowMs: number): number | undefined {
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const kor = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(text);
  const toMs = (y: number, m: number, d: number): number | undefined => {
    const ms = Date.UTC(y, m - 1, d, 0, 0, 0) - 9 * 3600_000;
    const back = kstParts(ms);
    return back.year === y && back.month === m && back.day === d ? ms : undefined;
  };
  if (iso !== null) return toMs(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  if (kor === null) return undefined;
  const now = kstParts(nowMs);
  const thisYear = toMs(now.year, Number(kor[1]), Number(kor[2]));
  if (thisYear === undefined) return undefined;
  return thisYear >= kstDayStartMs(nowMs) ? thisYear : toMs(now.year + 1, Number(kor[1]), Number(kor[2]));
}

/**
 * 고객센터 환불 전화(`call_refund`, 모드 support)의 통화 중과 통화 뒤 일 (call-refund.md, 환불 보드들).
 * 사건에서 온 사실만 말한다: 요약 카드의 줄은 통화에서 받아 적은 답이고 모델 글이 아니다 (돈은 이 통화가 옮기지 않는다).
 */
@Injectable()
export class RefundCallService implements OnModuleInit {
  private readonly logger = new Logger("RefundCall");

  constructor(
    @Inject(CallsRepository) private readonly repo: CallsRepository,
    @Inject(BridgeClient) private readonly bridge: BridgeClient,
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.jobs.register<{ errandId: string }>(JOB_REFUND_CHECK, async (p) => void (await this.refundCheck(p.errandId)));
  }

  // ---------------------------------------------------------------- 통화 중

  /** 진행 카드 (기다리는 중, 상담원과 통화 중, 넘기는 중). 상담원 연결(처음 with_agent)은 푸시로도 알린다. */
  async publishProgress(errand: ErrandRecord, call: StoredCall, row: CallRow, status: string, options: { push?: boolean } = {}): Promise<void> {
    const lines = await this.repo.recentLines(row.id, 4);
    const summary = (row.summaryJson ?? {}) as Summary;
    const live = refundLiveCard(errand, call, {
      callRef: row.id,
      startedAtMs: row.startedAt.getTime(),
      status,
      transcript: lines.filter((l) => l.speaker === "yongi" || l.speaker === "other").map((l) => ({ side: l.speaker as "yongi" | "other", text: l.text })),
      dtmfCount: summary.dtmfCount ?? 0,
    });
    this.publish(errand.userId, { type: "live_card", live });
    if (options.push === true) await this.push(errand, status === "handoff" ? "call_handoff" : "call_connected", row.id + ":" + status, live.title);
  }

  /** 누른 번호는 저장하지 않고 횟수만 센다 (메뉴를 골랐는지 보이려고). 요약 칸은 잠금 아래서 고친다. */
  async onDtmf(row: CallRow): Promise<void> {
    await this.repo.updateSummary(row.id, (s) => ({ next: { ...s, dtmfCount: (((s as Summary).dtmfCount ?? 0) as number) + 1 }, result: undefined }));
  }

  /**
   * 상담원이 동의 안 한 정보를 물었다 (`ask_user`): 사용자가 가진 값이 있는 정보(`shareKey`)일 때만 RefundAsk 카드를 낸다.
   * 값이 없거나 목록 밖 정보면 카드를 만들 수 없다 (사용자가 줄 수 있는 값이 없다): 브리지가 60초 뒤 "나중에 다시 연락드릴게요"로 넘긴다.
   */
  async onAsk(errand: ErrandRecord, call: StoredCall, row: CallRow, event: Extract<CallEvent, { type: "ask_user" }>): Promise<void> {
    const key = event.shareKey;
    const have = key !== undefined && isShareKey(key) && (call.share ?? []).some((s) => s.key === key);
    if (!have || key === undefined) {
      this.logger.log("통화 중 물음에 줄 수 있는 값이 없어 카드를 내지 않는다 callRef=" + row.id);
      return;
    }
    const expiresAtMs = event.atMs + ASK_ANSWER_WINDOW_MS;
    await this.repo.updateSummary(row.id, (s) => ({ next: { ...s, pendingAsks: { ...((s as Summary).pendingAsks ?? {}), [event.questionId]: { shareKey: key, expiresAtMs } } }, result: undefined }));
    const card = refundAskCard(errand, SHARE_FIELDS[key].label, event.questionId);
    this.publish(errand.userId, { type: "confirm_card", card });
    await this.push(errand, "call_ask", row.id + ":ask:" + event.questionId, card.say);
  }

  /** 상담원이 본인 통화를 찾는다: 넘기기 띠가 있는 진행 카드를 다시 보내고 푸시한다 (넘기기 번호가 있을 때만 띠가 있다). */
  async onHandoffRequested(errand: ErrandRecord, call: StoredCall, row: CallRow): Promise<void> {
    if (call.handoff !== true) return;
    await this.publishProgress(errand, call, row, "with_agent");
    await this.push(errand, "call_handoff", row.id + ":handoff", "상담원과 통화 중");
  }

  /**
   * 통화 중 물음에 사용자가 답했다 (`POST /errands/:id/answer { optionId }`, errand-actions가 부른다, 확인 토큰 없음).
   * `questionId`는 카드 버튼이 싣고 온 물음 id: 사용자가 본 그 물음의 답만 받는다 (이미 지났거나 다른 물음이면 거절). 없으면 기다리는 물음이 하나일 때만 받는다.
   * 물어본 그 정보(`shareKey`) 하나만 브리지에 넘긴다 (CallInject answer의 share는 그 키 하나). 지난 물음, 이미 답한 물음은 거절한다.
   */
  async answerAsk(userId: string, errandId: string, optionId: string, questionId?: string): Promise<void> {
    if (optionId !== "allow" && optionId !== "deny") throw new AppError("VALIDATION", "알 수 없는 답이다", { field: "optionId" });
    const allow = optionId === "allow";
    const askedId = questionId;
    const errand = await this.errands.get(userId, errandId);
    const call = this.cards.callOf(errand);
    const row = await this.repo.findCallByErrand(errandId);
    if (call === undefined || row === undefined || row.endedAt !== null) throw new AppError("VALIDATION", "물을 통화가 없다");
    const now = this.clock.nowMs();
    // 물음 하나를 원자적으로 꺼낸다 (같은 답이 두 번 와도 한 번만, 다른 사건이 요약 칸을 덮어쓰지 않게 잠금 아래서)
    const taken = await this.repo.updateSummary(row.id, (s) => {
      const asks = { ...((s as Summary).pendingAsks ?? {}) };
      const id = askedId ?? (Object.keys(asks).length === 1 ? Object.keys(asks)[0] : undefined);
      const slot = id === undefined ? undefined : asks[id];
      if (id === undefined || slot === undefined) return { next: s, result: undefined };
      delete asks[id];
      return { next: { ...s, pendingAsks: asks }, result: { questionId: id, ...slot } };
    });
    if (taken === undefined || now > taken.expiresAtMs) throw new AppError("VALIDATION", "그 물음은 지났다");
    const sealed = (call.share ?? []).find((s) => s.key === taken.shareKey)?.enc;
    const restore = (): Promise<unknown> => this.repo.updateSummary(row.id, (s) => ({ next: { ...s, pendingAsks: { ...((s as Summary).pendingAsks ?? {}), [taken.questionId]: { shareKey: taken.shareKey, expiresAtMs: taken.expiresAtMs } } }, result: undefined }));
    if (allow && sealed === undefined) {
      await restore();
      throw new AppError("VALIDATION", "말할 값이 없다");
    }
    try {
      await this.bridge.post("/calls/" + encodeURIComponent(row.id) + "/inject", {
        kind: "answer",
        questionId: taken.questionId,
        allow,
        ...(allow && sealed !== undefined ? { share: { [taken.shareKey]: decryptText(this.config.phoneEncKey, sealed) } } : {}),
      });
    } catch (e) {
      await restore();
      throw e;
    }
  }

  // ---------------------------------------------------------------- 통화 끝

  /**
   * 고객센터 통화가 끝났다: 심부름 상태, 진행 카드, 끝 카드(요약, 대기 상한, 안내), 푸시, 환불 확인 작업.
   * 접수번호를 받았으면 `waiting_external`(`refund_pending`)으로 환불을 기다리고, 못 받았으면 `done`이다 (call-refund.md 예외 표).
   */
  async onEnded(errand: ErrandRecord, call: StoredCall, row: CallRow, event: Extract<CallEvent, { type: "ended" }>, e164: string): Promise<void> {
    const summary = (row.summaryJson ?? {}) as Summary;
    const answers = summary.answers ?? {};
    const failedCode: Record<string, "CALL_NO_ANSWER" | "CALL_IVR_STUCK" | "CALL_HOLD_TIMEOUT" | "SERVICE_UNAVAILABLE"> = {
      no_answer: "CALL_NO_ANSWER",
      handoff_no_answer: "CALL_NO_ANSWER",
      ivr_stuck: "CALL_IVR_STUCK",
      hold_timeout: "CALL_HOLD_TIMEOUT",
      error: "SERVICE_UNAVAILABLE",
    };
    const code = failedCode[event.reason];
    const refundPending = event.reason === "completed" && answers["ticket"] !== undefined;
    try {
      if (errand.status === "running") {
        await this.errands.applyEvent(
          errand.id,
          code !== undefined ? { type: "failed", source: "bridge", code } : { type: "call_ended", source: "bridge", ...(refundPending ? { substep: "refund_pending" } : {}) },
        );
      }
    } catch (e) {
      this.logger.error("통화가 끝났는데 심부름 상태를 옮기지 못했다 errand=" + errand.id + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
    }
    const live = refundDoneLiveCard(errand, event.reason, event.durationSec);
    this.publish(errand.userId, { type: "live_card", live });
    const input: CallEndInput = { reason: event.reason, durationSec: event.durationSec, startedAtMs: row.startedAt.getTime(), answers };

    if (event.reason === "completed") {
      this.publish(errand.userId, { type: "confirm_card", card: refundDoneCard(errand, answers) });
      if (refundPending) await this.scheduleCheck(errand, row, answers["when"], event.atMs);
    } else if (event.reason === "hold_timeout") {
      const card = refundTimeoutCard(errand, Math.round(CALL_LIMITS.support.maxHoldSec / 60), (summary.dtmfCount ?? 0) > 0);
      this.publish(errand.userId, { type: "blocked", errandId: errand.id, code: "CALL_HOLD_TIMEOUT", card });
    } else if (event.reason === "handed_off") {
      this.say(errand, "통화 끝나면 알려 주세용. 접수번호 받아 둘게용.");
    } else if (event.reason === "handoff_no_answer") {
      this.say(errand, "전화를 안 받으셔서 끊었어용");
    } else if (event.reason === "max_duration") {
      this.say(errand, "길어져서 끊었어용. 여기까지 들었어용.");
    } else {
      const blocked = callEndedBlocked(errand, call, input, row.startedAt.getTime(), e164);
      if (blocked !== undefined) this.publish(errand.userId, { type: "blocked", errandId: errand.id, code: blocked.code, card: blocked.card });
    }
    await this.push(errand, "call_ended", row.id + ":ended", live.title);
  }

  // ---------------------------------------------------------------- 환불 들어왔는지

  /** 약속한 날 + 1일에 확인한다 (날짜를 못 받았으면 통화 끝 + 7일, Q-16 열림). */
  private async scheduleCheck(errand: ErrandRecord, row: CallRow, whenAnswer: string | undefined, endedAtMs: number): Promise<void> {
    const promisedAtMs = whenAnswer === undefined ? undefined : parsePromisedDate(whenAnswer, endedAtMs);
    const checkAtMs = promisedAtMs === undefined ? endedAtMs + CHECK_DEFAULT_MS : kstDayStartMs(promisedAtMs) + 24 * 3600_000 + 9 * 3600_000;
    await this.repo.updateSummary(row.id, (s) => ({ next: { ...s, refund: { ...(promisedAtMs === undefined ? {} : { promisedAtMs }), checks: 0 } }, result: undefined }));
    await this.jobs.enqueue(JOB_REFUND_CHECK, errand.id + ":0", { errandId: errand.id }, new Date(Math.max(checkAtMs, this.clock.nowMs())));
  }

  /** `calls.refund_check` 작업: 아직 환불을 기다리는 심부름이면 "환불 들어왔어용?" 카드와 푸시 (RefundCheck). 그 밖의 상태면 아무것도 안 한다. */
  async refundCheck(errandId: string): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "waiting_external" || errand.substep !== "refund_pending") return;
    const call = this.cards.callOf(errand);
    const row = await this.repo.findCallByErrand(errandId);
    if (call === undefined || row === undefined) return;
    const summary = (row.summaryJson ?? {}) as Summary;
    const card = refundCheckCard(errand, call.label, summary.answers?.["amount"], summary.refund?.promisedAtMs);
    this.publish(errand.userId, { type: "confirm_card", card });
    await this.push(errand, "refund_check", errand.id + ":check:" + (summary.refund?.checks ?? 0), card.say);
  }

  /** `POST /errands/:id/answer { optionId: received | not_yet }` (errand-actions가 부른다). 들어왔어면 끝, 아직이야면 하루 뒤 다시 묻는다 (최대 세 번). */
  async answerRefundCheck(userId: string, errandId: string, optionId: string): Promise<void> {
    if (optionId !== "received" && optionId !== "not_yet") throw new AppError("VALIDATION", "알 수 없는 답이다", { field: "optionId" });
    const errand = await this.errands.get(userId, errandId);
    if (errand.status !== "waiting_external" || errand.substep !== "refund_pending") throw new AppError("VALIDATION", "환불을 기다리는 심부름이 아니다");
    if (optionId === "received") {
      await this.errands.applyEvent(errandId, { type: "external_done", source: "user" });
      return;
    }
    const row = await this.repo.findCallByErrand(errandId);
    if (row === undefined) return;
    const checks =
      (await this.repo.updateSummary(row.id, (s) => {
        const refund = ((s as Summary).refund ?? { checks: 0 }) as NonNullable<Summary["refund"]>;
        return { next: { ...s, refund: { ...refund, checks: refund.checks + 1 } }, result: refund.checks + 1 };
      })) ?? CHECK_MAX;
    // 세 번 물어도 "아직이야"면 더 묻지 않는다 (심부름은 환불 기다림에 그대로 두고 사용자가 대화로 끝낸다: 위키에 이 뒤가 없다, 보고 대상)
    if (checks < CHECK_MAX) await this.jobs.enqueue(JOB_REFUND_CHECK, errandId + ":" + checks, { errandId }, new Date(this.clock.nowMs() + CHECK_AGAIN_MS));
  }

  // ---------------------------------------------------------------- 공통

  private say(errand: ErrandRecord, text: string): void {
    this.publish(errand.userId, { type: "say", messageId: uuidv7(), text, errandId: errand.id });
  }

  private publish(userId: string, event: ChatEvent): void {
    void this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent).catch((e: unknown) => this.logger.warn("대화 사건을 못 보냈다 " + (e instanceof Error ? e.name : "unknown")));
  }

  /** 푸시 본문은 여는 카드의 서버 글 그대로다 (push.md: 새 문구를 만들지 않는다, 통화 내용과 요약은 넣지 않는다). 못 보내도 통화 처리는 계속한다. */
  private async push(errand: ErrandRecord, kind: NotificationKind, key: string, body: string): Promise<void> {
    try {
      await this.notifications.send(errand.userId, kind, key, { title: "용이", body, deepLink: "yongi://errands/" + errand.id });
    } catch (e) {
      this.logger.warn("푸시를 못 보냈다 kind=" + kind + " " + (e instanceof Error ? e.name : "unknown"));
    }
  }
}
