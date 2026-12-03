import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { AppError, kstDayStartMs, nameForms, withParticle } from "@yongi/shared";
import type { AdminNumber, CallEvent, CallPlan, ChatEvent, ConfirmCard, UserMessage } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { decryptText, encryptText, keyedHash } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { CallEventNotice, ChatPublishEvent, ChatUserMessageEvent, ErrandChangedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CardsService } from "../cards/cards.service";
import { callDoneLiveCard, callEndedBlocked, callLiveCard, callSingleButtonCard, inCallWindow, nextCallWindowStartMs } from "../cards/call-cards";
import type { CallEndInput } from "../cards/call-cards";
import type { ErrandRecord, StoredCall } from "../cards/errand-record";
import { ConsentService } from "../consent/consent.service";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { UsersService } from "../users/users.service";
import { ChainReader } from "../chain/chain-reader";
import { REFUND_QUESTIONS } from "../cards/refund-cards";
import { BridgeClient, BridgeIndeterminateError } from "./bridge-client";
import { CALL_LIMITS, CALL_LINE_RETENTION_MS, CALLS_RETENTION_CRON, JOB_CALL_START_SCHEDULED, JOB_CALLS_RETENTION, JOB_SHARE_SWEEP, SHARE_CARD_STALE_MS } from "./call-limits";
import type { CallBlockCode } from "./call-limits";
import { CallsRepository } from "./calls.repository";
import { maskShared, SHARE_FIELDS } from "./share-catalog";
import type { ShareKey } from "./share-catalog";
import { RefundCallService } from "./refund-call.service";
import type { CallRow, NumberRow } from "./calls.repository";

const KST_DAY_MS = 24 * 3600_000;
const CALL_KINDS = ["call_shop", "call_refund"];
/** 통화 중 끼어들기 글 길이 상한 (통화는 말로 전하는 것이라 짧게. 위키에 값이 없어 고른 값, 보고 대상). */
const MAX_INTERJECT_CHARS = 500;

/** 걸 곳 (번호 목록에서 장소 id로 찾은 것). 번호 원문은 서버 안에서만 쓰고 응답과 로그에 싣지 않는다 (카드에 보이는 표시 글은 가게 대표번호). */
export type CallTarget = { numberId: string; label: string; numberDisplay: string; last4: string; purpose: "shop" | "refund"; e164: string };

export type PreflightResult = { ok: true; number: NumberRow } | { ok: false; code: CallBlockCode };

/** `POST /errands/:id/confirm`의 전화 쪽 응답 (api.md `next`). */
export type CallConfirmResult =
  | { next: "call_started"; callRef: string }
  | { next: "call_scheduled"; atMs: number }
  | { next: "blocked"; code: CallBlockCode; card: ConfirmCard }
  | { next: "new_card"; card: ConfirmCard };

/** 가게 대표번호 표시 글: +8225551234 -> 02-555-1234, +821012345678 -> 010-1234-5678. 모르는 모양은 그대로. */
export function displayNumber(e164: string): string {
  const local = e164.startsWith("+82") ? "0" + e164.slice(3) : e164;
  const m = /^(02)(\d{3,4})(\d{4})$/.exec(local) ?? /^(0\d{2})(\d{3,4})(\d{4})$/.exec(local);
  return m === null ? e164 : m[1] + "-" + m[2] + "-" + m[3];
}

/**
 * 첫마디에 들어가는 이름(사용자 이름, 용이 이름)은 글자, 숫자, 공백 12자까지만 쓴다. 그 밖(문장 부호, 긴 글)이면 고정 대체 이름을 쓴다:
 * 사용자가 정한 이름이 "AI 비서" 고지를 가리거나 바꾸지 못하게 한다 (CLAUDE.md 12). 대체 이름은 위키가 정하지 않아 고른 값이다 (보고 대상).
 */
const SAFE_NAME = /^[가-힣A-Za-z0-9]+( [가-힣A-Za-z0-9]+)*$/;
const SPECIES_NAME: Record<string, string> = { forest: "숲", water: "물", flower: "꽃", star: "별" };
const safeName = (name: string | null | undefined, fallback: string): string => {
  const trimmed = (name ?? "").trim();
  return trimmed.length >= 1 && trimmed.length <= 12 && SAFE_NAME.test(trimmed) ? trimmed : fallback;
};

/**
 * calls: 전화 사전 검사, 브리지 클라이언트, 번호 목록, 통화 기록, 브리지 사건 받기 (calls.md).
 * 걸기는 전부 `confirmAndStart`(확인 토큰 검사 뒤)와 미뤄 건 전화 작업만 거친다. LLM 도구에는 전화를 거는 길이 없다 (CLAUDE.md 3).
 * 자동 재발신은 없다 (CLAUDE.md 9): 안 받음, 실패 뒤에는 새 확인 카드를 사람이 눌러야 다시 건다.
 * 발신 번호는 브리지의 회사 번호다. 이 서비스는 발신번호를 정하지 않고, 계획에는 사용자 번호가 `handoffTo`(번호 목록 handoff에 있을 때만)로만 간다.
 */
@Injectable()
export class CallsService implements OnModuleInit {
  private readonly logger = new Logger("Calls");

  constructor(
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(CallsRepository) private readonly repo: CallsRepository,
    @Inject(BridgeClient) private readonly bridge: BridgeClient,
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(ConsentService) private readonly consent: ConsentService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ChainReader) private readonly chain: ChainReader,
    @Inject(RefundCallService) private readonly refund: RefundCallService,
  ) {}

  onModuleInit(): void {
    this.jobs.register<{ errandId: string }>(JOB_CALL_START_SCHEDULED, async (p) => void (await this.startScheduled(p.errandId)));
    this.jobs.register(JOB_SHARE_SWEEP, async () => void (await this.sweepShare()), { cron: "*/10 * * * *", retryLimit: 0 });
    // 이름이 calls.로 시작해 자동 재시도는 0이다 (jobs 규칙). 지우기는 멱등이고 매일 다시 돌아 놓친 날은 다음 날 따라잡는다
    this.jobs.register(JOB_CALLS_RETENTION, async () => void (await this.purgeOldLines()), { cron: CALLS_RETENTION_CRON, retryLimit: 0 });
  }

  /** 브리지가 살아 있나 (`/health/deep`용, 전화를 걸지 않는다). */
  bridgePing(): Promise<boolean> {
    return this.bridge.ping();
  }

  /**
   * 통화 자막 보관 기간(30일)이 지난 줄을 지운다 (privacy.md). 통화 행과 요약은 남는다. 지운 줄 수를 돌려준다.
   * 멱등: 두 번 돌아도 남는 것이 같다. 줄 내용은 로그에 쓰지 않는다 (수만 적는다).
   */
  async purgeOldLines(): Promise<number> {
    const deleted = await this.repo.deleteLinesBefore(new Date(this.clock.nowMs() - CALL_LINE_RETENTION_MS));
    if (deleted > 0) this.logger.log("보관 기간이 지난 통화 자막을 지웠다 lines=" + deleted);
    return deleted;
  }

  /** 끝난 전화 심부름(그만둠, 못 감, 다녀옴)이면 동의한 정보 값을 지운다 (그만두기, 미뤄 둔 전화 거절을 포함: 그 경로를 소유한 모듈을 고치지 않고 사건으로 받는다). */
  @OnEvent(EVENTS.errandChanged)
  async onErrandChanged(event: ErrandChangedEvent): Promise<void> {
    if (event.to !== "cancelled" && event.to !== "failed" && event.to !== "done") return;
    const errand = await this.errands.find(event.errandId);
    const call = errand === null ? undefined : this.cards.callOf(errand);
    if (errand === null || call?.share === undefined) return;
    await this.clearShare(errand, call).catch(() => undefined);
  }

  /**
   * 값이 남은 전화 심부름을 훑어 지운다 (사건을 놓쳤거나 카드가 안 눌린 경우의 안전망):
   * 끝난 것, 확인 카드가 오래 안 눌린 것, 통화가 시작됐는데 끝났다는 사건이 한 시간 넘게 안 온 것(그 통화는 error로 닫고 심부름을 failed로).
   * 지우기가 실패하면 운영 알림을 남기고 다음 점검에서 다시 한다 (삼키지 않는다).
   */
  async sweepShare(): Promise<number> {
    const now = this.clock.nowMs();
    let wiped = 0;
    for (const errand of await this.errands.callErrandsWithShare()) {
      const call = this.cards.callOf(errand);
      if (call?.share === undefined) continue;
      const terminal = errand.status === "cancelled" || errand.status === "failed" || errand.status === "done" || errand.status === "blocked";
      const staleCard = errand.status === "awaiting_confirm" && now - (errand.updatedAtMs ?? errand.createdAtMs) > SHARE_CARD_STALE_MS;
      let lost = false;
      if (errand.status === "running") {
        const row = await this.repo.findCallByErrand(errand.id);
        lost = row !== undefined && row.endedAt === null && now - row.startedAt.getTime() > CALL_LIMITS.activeWindowMs;
        if (lost && row !== undefined) {
          await this.repo.updateCall(row.id, { status: "ended", endedAt: new Date(now), endReason: "error", durationSec: 0 });
          await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: "SERVICE_UNAVAILABLE" }).catch(() => undefined);
        }
      }
      if (!terminal && !staleCard && !lost) continue;
      try {
        await this.clearShare(errand, call);
        wiped += 1;
      } catch {
        // clearShare가 운영 알림을 남겼다: 다음 점검에서 다시 한다
      }
    }
    return wiped;
  }

  // ---------------------------------------------------------------- 번호 목록

  private view(row: NumberRow): AdminNumber {
    return { id: row.id, label: row.label, last4: row.last4, purpose: row.purpose as AdminNumber["purpose"], ...(row.placeRef === null ? {} : { placeRef: row.placeRef }), active: row.active };
  }

  /** 번호 목록 (끝 4자리만). */
  async listNumbers(): Promise<AdminNumber[]> {
    return (await this.repo.listNumbers()).map((r) => this.view(r));
  }

  async createNumber(input: { label: string; e164: string; purpose: AdminNumber["purpose"]; placeRef?: string }, actor: string): Promise<AdminNumber> {
    const row = await this.repo.insertNumber({
      id: uuidv7(),
      label: input.label,
      e164Enc: encryptText(this.config.phoneEncKey, input.e164),
      e164Hash: keyedHash(this.config.phoneEncKey, "phone", input.e164),
      last4: input.e164.slice(-4),
      purpose: input.purpose,
      placeRef: input.placeRef ?? null,
      addedBy: actor,
      active: true,
    });
    if (row === undefined) throw new AppError("VALIDATION", "이미 있는 번호이거나 그 장소에 이미 번호가 있다", { field: "e164" });
    return this.view(row);
  }

  async patchNumber(id: string, patch: { active?: boolean; label?: string; placeRef?: string | null }): Promise<AdminNumber> {
    let row: NumberRow | undefined;
    try {
      row = await this.repo.updateNumber(id, patch);
    } catch (e) {
      // 장소 id 유일 인덱스에 걸렸다 (DB 오류 글은 밖으로 내지 않는다)
      if ((e as { code?: string; cause?: { code?: string } }).code === "23505" || (e as { cause?: { code?: string } }).cause?.code === "23505") throw new AppError("VALIDATION", "그 장소에 이미 다른 번호가 있다", { field: "placeRef" });
      throw e;
    }
    if (row === undefined) throw new AppError("NOT_FOUND", "그 번호가 없다");
    return this.view(row);
  }

  /** 장소 id로 번호 목록에서 찾는다 (번호는 LLM이 정하지 않는다: 모델은 장소 id만 넘긴다). 켜진 shop, refund 번호만. 없으면 undefined. */
  async resolveTarget(placeRef: string): Promise<CallTarget | undefined> {
    const row = await this.repo.findNumberByPlace(placeRef);
    if (row === undefined || (row.purpose !== "shop" && row.purpose !== "refund")) return undefined;
    const e164 = decryptText(this.config.phoneEncKey, row.e164Enc);
    return { numberId: row.id, label: row.label, numberDisplay: displayNumber(e164), last4: row.last4, purpose: row.purpose, e164 };
  }

  /** 사용자 폰으로 넘기기가 되는가: 사용자가 번호를 저장했고 그 번호가 번호 목록(handoff)에 켜져 있다 (calls.md). 번호 원문은 밖으로 나가지 않는다. */
  async handoffAvailable(userId: string): Promise<boolean> {
    const phone = await this.users.getPhoneForHandoff(userId);
    if (phone === null) return false;
    const listed = await this.repo.findNumberByHash(keyedHash(this.config.phoneEncKey, "phone", phone));
    return listed !== undefined && listed.active && listed.purpose === "handoff";
  }

  /** 말해도 되는 정보를 암호화해 심부름에 둘 모양으로 만든다 (카드에는 이름만 보인다). 목록 밖 키는 받지 않는다. */
  sealShare(entries: { key: ShareKey; value: string }[]): { key: string; label: string; enc: string }[] {
    return entries.map((e) => ({ key: e.key, label: SHARE_FIELDS[e.key].label, enc: encryptText(this.config.phoneEncKey, e.value) }));
  }

  // ---------------------------------------------------------------- 걸기 전 검사

  /**
   * 걸기 전 검사 (calls.md `preflight`): 번호 목록, 시간대, 하루 상한, 같은 곳 간격. 한 곳에서만 한다.
   * `atMs`는 걸 시각 (미뤄 걸 때는 그 시각, 아니면 지금).
   */
  async preflight(userId: string, numberId: string, atMs?: number): Promise<PreflightResult> {
    const now = this.clock.nowMs();
    const number = await this.repo.findNumber(numberId);
    if (number === undefined || !number.active || (number.purpose !== "shop" && number.purpose !== "refund")) return { ok: false, code: "CALL_NUMBER_NOT_ALLOWED" };
    if (!inCallWindow(atMs ?? now)) return { ok: false, code: "CALL_OUTSIDE_HOURS" };
    // 하루 상한은 거는 날(미뤄 걸 때는 그 날)의 통화 수로 센다
    const dayStart = kstDayStartMs(atMs ?? now);
    if ((await this.repo.countBetween(userId, new Date(dayStart), new Date(dayStart + KST_DAY_MS))) >= CALL_LIMITS.dailyCap) return { ok: false, code: "CALL_DAILY_CAP" };
    // 미뤄 걸 때(먼 시각)는 지금의 진행 중 통화와 간격을 보지 않는다: 그 시각에 다시 검사한다 (startScheduled)
    if (atMs !== undefined && atMs > now) return { ok: true, number };
    // 지금 진행 중인 통화가 있으면(내 다른 통화, 같은 번호) 걸지 않는다. 결정은 시작 때 잠금 아래서 다시 한다 (insertCallGuarded)
    const activeAfter = new Date(now - CALL_LIMITS.activeWindowMs);
    if ((await this.repo.countActive({ userId }, activeAfter)) > 0 || (await this.repo.countActive({ numberId }, activeAfter)) > 0) return { ok: false, code: "CALL_COOLDOWN" };
    const last = await this.repo.lastCallToNumber(userId, numberId);
    if (last !== undefined && now - last.startedAt.getTime() < CALL_LIMITS.sameNumberGapMs) return { ok: false, code: "CALL_COOLDOWN" };
    return { ok: true, number };
  }

  // ---------------------------------------------------------------- 확인과 시작 (errand-actions confirm이 부른다)

  /**
   * 전화 확인의 서버 쪽 전부 (`POST /errands/:id/confirm`의 전화 심부름): 확인 토큰 검사 -> 걸기 전 검사 -> 바로 걸기 또는 미뤄 걸기.
   * 토큰은 한 번만 쓰인다 (같은 토큰을 다시 보내면 첫 결과를 다시 준다). 막히면 `blocked`와 함께 카드를 같이 준다.
   * 시간대 밖이면 다시 걸 시각에 묶인 새 확인 카드를 주고(`blocked`), 그 카드의 토큰으로 오면 `call_scheduled`로 미룬다.
   */
  async confirmAndStart(userId: string, errandId: string, body: { consentToken: string; shared?: string[] }): Promise<CallConfirmResult> {
    const errand = await this.errands.get(userId, errandId);
    const call = this.cards.callOf(errand);
    if (call === undefined || !CALL_KINDS.includes(errand.kind)) throw new AppError("VALIDATION", "전화 심부름이 아니다");
    // 멈춤이면 토큰도 쓰지 않고 거절한다 (서버 멈춤, 체인 멈춤을 아는 만큼)
    await this.assertNotPaused(userId);
    if (errand.status !== "awaiting_confirm") return this.replay(errand);
    const now = this.clock.nowMs();
    // 켠 항목은 카드에 보인 칸의 부분집합이어야 한다 (안 보인 정보를 말하게 할 수 없다). 토큰을 쓰기 전에 본다: 틀린 요청이 확인을 태우지 않는다.
    // 토큰이 묶는 것은 카드에 보인 칸 전체(이름과 값의 해시)이고, 사용자가 켠 부분집합은 확인 때 정해지므로 묶지 않는다. 안 보냈으면 아무것도 말하지 않는다
    const offered = new Set((call.share ?? []).map((s) => s.key));
    const chosen = [...new Set(body.shared ?? [])];
    if (chosen.some((k) => !offered.has(k))) throw new AppError("VALIDATION", "카드에 없는 항목이다", { field: "shared" });
    let startAtMs: number | undefined;
    try {
      startAtMs = await this.consumeToken(errand, body.consentToken, now);
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") return this.replay(await this.errands.get(userId, errandId));
      if (e instanceof AppError && e.code === "CONSENT_EXPIRED") return { next: "new_card", card: await this.freshCard(errand) };
      throw e;
    }

    const pre = await this.preflight(userId, call.numberId, startAtMs);
    if (!pre.ok) return this.blockedResult(errand, pre.code, now);
    await this.errands.replaceQuote(errandId, { call: { ...call, chosen } }, null);

    if (startAtMs !== undefined && startAtMs > now) {
      // 확인 기다림에서 바로 미룸으로 (토큰은 이미 썼다). 그 시각에 작업이 걸기 전 검사를 다시 하고 건다. 같은 확인이 다시 오면 첫 시각을 돌려주려고 시각을 적어 둔다
      await this.errands.replaceQuote(errandId, { call: { ...call, chosen, scheduledAtMs: startAtMs } }, null);
      await this.errands.applyEvent(errandId, { type: "call_scheduled", source: "server" });
      await this.jobs.enqueue(JOB_CALL_START_SCHEDULED, errandId + ":" + startAtMs, { errandId }, new Date(startAtMs));
      return { next: "call_scheduled", atMs: startAtMs };
    }
    await this.errands.applyEvent(errandId, { type: "consent_used", source: "user" });
    const callRef = await this.start(userId, errandId);
    return { next: "call_started", callRef };
  }

  /**
   * 이미 확인이 쓰인 전화 심부름에 같은 확인이 다시 왔을 때: 첫 결과를 다시 준다 (미뤄 둔 것은 첫 call_scheduled, 건 것은 call_started).
   * 시작에 실패했거나 결과를 모르는 통화는 call_started라고 하지 않고 오류로 답한다.
   */
  private async replay(errand: ErrandRecord): Promise<CallConfirmResult> {
    const call = this.cards.callOf(errand);
    if (errand.status === "waiting_external" && errand.substep === "call_scheduled" && call?.scheduledAtMs !== undefined) return { next: "call_scheduled", atMs: call.scheduledAtMs };
    const existing = await this.repo.findCallByErrand(errand.id);
    if (existing !== undefined && existing.status !== "unknown" && existing.endReason !== "error") return { next: "call_started", callRef: existing.id };
    throw new AppError(existing === undefined ? "CONSENT_INVALID" : "SERVICE_UNAVAILABLE", existing === undefined ? "지금은 확인할 수 없는 상태다" : "전화를 시작하지 못했다");
  }

  /** 멈춤이면 걸지 않는다: 서버 멈춤은 확실히, 체인 멈춤은 읽을 수 있을 때만 (읽지 못하면 서버 멈춤만 본다). */
  private async assertNotPaused(userId: string): Promise<void> {
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 전화를 걸지 않는다");
    const chainPaused = await (async () => this.chain.router.paused(await this.users.walletOf(userId)))().catch(() => false);
    if (chainPaused) throw new AppError("CHAIN_PAUSED", "체인 멈춤이라 전화를 걸지 않는다");
  }

  /** 시간대 밖에서 다시 걸 시각에 묶인 토큰이면 그 시각을 돌려준다. 보통 토큰이면 undefined. */
  private async consumeToken(errand: ErrandRecord, token: string, now: number): Promise<number | undefined> {
    // 보통 토큰이거나, 시간대 밖에서 다시 걸 시각(오늘 9시 또는 내일 9시)에 묶인 토큰
    const nineToday = kstDayStartMs(now) + 9 * 3600_000;
    const attempts: (number | undefined)[] = [undefined, nineToday, nineToday + KST_DAY_MS];
    let invalid: unknown;
    for (const startAtMs of attempts) {
      try {
        await this.consent.consume(token, { userId: errand.userId, errandId: errand.id, payloadHash: this.cards.callPayloadHash(errand, startAtMs), action: "call" });
        return startAtMs;
      } catch (e) {
        if (e instanceof AppError && e.code === "CONSENT_INVALID") {
          invalid = e;
          continue;
        }
        throw e;
      }
    }
    throw invalid;
  }

  private async freshCard(errand: ErrandRecord): Promise<ConfirmCard> {
    await this.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
    return this.cards.callConfirm(await this.errands.get(errand.userId, errand.id));
  }

  private async blockedResult(errand: ErrandRecord, code: CallBlockCode, now: number): Promise<CallConfirmResult> {
    if (code === "CALL_OUTSIDE_HOURS") {
      // 심부름은 확인 기다림 그대로: 다시 걸 시각에 묶인 새 확인 카드를 준다
      await this.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
      const card = await this.cards.callConfirm(await this.errands.get(errand.userId, errand.id), { startAtMs: nextCallWindowStartMs(now), nowMs: now });
      return { next: "blocked", code, card };
    }
    await this.errands.applyEvent(errand.id, { type: "blocked", source: "server", code });
    // 막힘은 이 확인에서 끝이다: 새 부탁은 새 카드로 (값을 들고 있지 않는다)
    const blockedCall = this.cards.callOf(errand);
    if (blockedCall !== undefined) await this.clearShare(errand, blockedCall).catch(() => undefined);
    return { next: "blocked", code, card: callSingleButtonCard(errand, code) };
  }

  /**
   * 미뤄 둔 시각이 됐다: 멈춤과 걸기 전 검사를 다시 하고 걸거나, 막히면 사용자에게 알린다. 상태가 미뤄 둔 것이 아니면(취소 등) 아무것도 안 한다.
   * 시간대 밖에 다시 걸리면 죽은 토큰 카드가 아니라 새 확인 카드(확인 기다림)를 보낸다.
   */
  async startScheduled(errandId: string): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "waiting_external" || errand.substep !== "call_scheduled") return;
    const call = this.cards.callOf(errand);
    if (call === undefined) return;
    try {
      await this.assertNotPaused(errand.userId);
    } catch (e) {
      await this.failScheduled(errand, e);
      return;
    }
    const pre = await this.preflight(errand.userId, call.numberId);
    if (!pre.ok) {
      await this.errands.applyEvent(errandId, { type: "blocked", source: "server", code: pre.code });
      if (pre.code === "CALL_OUTSIDE_HOURS") {
        // 막힘에서 새 확인 카드로: 심부름이 확인 기다림이 되어 새 토큰이 살아 있다
        await this.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
        const now = this.clock.nowMs();
        const card = await this.cards.callConfirm(await this.errands.get(errand.userId, errandId), { startAtMs: nextCallWindowStartMs(now), nowMs: now });
        this.publish(errand.userId, { type: "blocked", errandId, code: pre.code, card });
      } else {
        await this.clearShare(errand, call).catch(() => undefined);
        this.publish(errand.userId, { type: "blocked", errandId, code: pre.code, card: callSingleButtonCard(errand, pre.code) });
      }
      return;
    }
    await this.errands.applyEvent(errandId, { type: "call_started", source: "job" });
    try {
      await this.start(errand.userId, errandId);
    } catch (e) {
      await this.failScheduled(errand, e, true);
    }
  }

  /** 미뤄 둔 전화가 못 걸렸다: 심부름을 막힘으로 두고(이미 failed 등이면 그대로) 사용자에게 알린다 (조용히 사라지지 않게). 글은 errors.md "용이 말". */
  private async failScheduled(errand: ErrandRecord, error: unknown, alreadyMoved = false): Promise<void> {
    const code = error instanceof AppError ? error.code : "SERVICE_UNAVAILABLE";
    if (!alreadyMoved) await this.errands.applyEvent(errand.id, { type: "blocked", source: "server", code }).catch(() => undefined);
    const failedCall = this.cards.callOf(errand);
    if (failedCall !== undefined) await this.clearShare(errand, failedCall).catch(() => undefined);
    if (code === "CALL_DAILY_CAP" || code === "CALL_COOLDOWN") {
      this.publish(errand.userId, { type: "blocked", errandId: errand.id, code, card: callSingleButtonCard(errand, code) });
      return;
    }
    const user = await this.users.get(errand.userId).catch(() => undefined);
    const text = code === "CHAIN_PAUSED" && user?.yongiName ? nameForms(user.yongiName).subject + " 쉬는 중이에용" : "지금은 전화에 못 가용";
    this.publish(errand.userId, { type: "say", messageId: uuidv7(), text, errandId: errand.id });
  }

  /** 미뤄 둔 전화를 사용자가 "안 할래"로 거절한다 (결제와 달리 돈이 없다). 그 시각의 작업은 상태를 보고 아무것도 안 한다. */
  async cancelScheduled(userId: string, errandId: string): Promise<void> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.status !== "waiting_external" || errand.substep !== "call_scheduled") throw new AppError("VALIDATION", "미뤄 둔 전화가 아니다");
    await this.errands.applyEvent(errandId, { type: "cancel_requested", source: "user", payload: { refundable: false } });
  }

  // ---------------------------------------------------------------- 걸기

  /**
   * 확인이 끝난(`running`) 전화 심부름의 통화를 시작한다: 계획을 만들어 브리지 `POST /calls`에 서명해 보낸다.
   * 번호는 번호 목록(`numberId`)에서 다시 찾는다: 심부름 JSON의 표시 글이나 모델이 준 값으로 걸지 않는다.
   * 같은 심부름에 이미 시작한 통화가 있으면 그 `callRef`를 준다 (두 번 걸지 않는다).
   * 통화 행은 검사와 함께 한 번에 만든다 (진행 중 통화, 하루 상한, 같은 곳 간격: 동시에 두 요청이 와도 하나만 통과).
   * 브리지가 확실히 거절하면 통화를 "끝남(error)"으로 닫고 심부름을 failed로 한다. 받았는지 모르는 실패(연결, 시간 초과)는 같은 callRef로 한 번만 다시 묻고
   * (브리지는 같은 callRef를 한 번만 건다), 그래도 모르면 통화 행을 열어 둔다(상태 unknown): 전화가 이미 걸렸을 수 있어 끊기가 브리지에 닿아야 한다. 그 밖의 재시도는 없다 (CLAUDE.md 9).
   */
  async start(userId: string, errandId: string): Promise<string> {
    const errand = await this.errands.get(userId, errandId);
    const call = this.cards.callOf(errand);
    if (call === undefined || !CALL_KINDS.includes(errand.kind)) throw new AppError("VALIDATION", "전화 심부름이 아니다");
    const existing = await this.repo.findCallByErrand(errandId);
    if (existing !== undefined) return existing.id;
    if (errand.status !== "running") throw new AppError("VALIDATION", "확인이 끝나지 않은 심부름은 걸 수 없다");
    await this.assertNotPaused(userId);

    const number = await this.repo.findNumber(call.numberId);
    if (number === undefined || !number.active || (number.purpose !== "shop" && number.purpose !== "refund")) {
      await this.errands.applyEvent(errandId, { type: "blocked", source: "server", code: "CALL_NUMBER_NOT_ALLOWED" });
      throw new AppError("CALL_NUMBER_NOT_ALLOWED", "번호 목록 밖이다");
    }
    const to = decryptText(this.config.phoneEncKey, number.e164Enc);
    const user = await this.users.get(userId);
    const callRef = uuidv7();
    const plan = await this.buildPlan(userId, callRef, call, { displayName: user.displayName, yongiName: user.yongiName, species: user.species }, to);
    const now = this.clock.nowMs();
    const dayStart = kstDayStartMs(now);
    const blocked = await this.repo.insertCallGuarded(
      { id: callRef, userId, errandId, numberId: number.id, numberLabel: number.label, toLast4: number.last4, status: "dialing", startedAt: new Date(now) },
      { dayFrom: new Date(dayStart), dayTo: new Date(dayStart + KST_DAY_MS), dailyCap: CALL_LIMITS.dailyCap, gapMs: CALL_LIMITS.sameNumberGapMs, now: new Date(now), activeAfter: new Date(now - CALL_LIMITS.activeWindowMs) },
    );
    if (blocked !== null) {
      await this.errands.applyEvent(errandId, { type: "blocked", source: "server", code: blocked });
      throw new AppError(blocked, "지금은 걸 수 없다");
    }
    try {
      await this.postStart(to, plan);
    } catch (e) {
      if (e instanceof BridgeIndeterminateError) {
        // 모른다: 통화는 열어 둔다 (끊기가 닿게). 심부름도 running 그대로, 새 확인으로 다시 걸게 하지 않는다
        await this.repo.updateCall(callRef, { status: "unknown" });
        throw e;
      }
      await this.repo.updateCall(callRef, { status: "ended", endedAt: new Date(this.clock.nowMs()), endReason: "error", durationSec: 0 });
      const code = e instanceof AppError ? e.code : "SERVICE_UNAVAILABLE";
      await this.errands.applyEvent(errandId, { type: "failed", source: "server", code }).catch(() => undefined);
      await this.clearShare(errand, call);
      throw e;
    }
    // 거는 중 말풍선 (Call, RefundWait 보드의 용이 말): 카드 앞에 한 번
    this.publish(userId, { type: "say", messageId: uuidv7(), text: call.mode === "support" ? "걸었어용. 기다리는 동안 다른 거 하셔도 돼용." : "지금 걸고 있어용. 끝나면 정리해 드릴게용.", errandId });
    if (call.mode === "support") await this.refund.publishProgress(errand, call, { id: callRef, startedAt: new Date(now), summaryJson: null } as CallRow, "dialing");
    else await this.publishLive(errand, call, callRef, now, "dialing");
    return callRef;
  }

  /** 브리지 `POST /calls`. 결과를 모르는 실패는 같은 키(callRef가 plan 안에 있다)로 정확히 한 번만 다시 묻는다. */
  private async postStart(to: string, plan: CallPlan): Promise<void> {
    try {
      await this.bridge.post("/calls", { to, plan });
    } catch (e) {
      if (!(e instanceof BridgeIndeterminateError)) throw e;
      await this.bridge.post("/calls", { to, plan });
    }
  }

  private async buildPlan(userId: string, callRef: string, call: StoredCall, user: { displayName: string; yongiName: string | null; species: string | null }, to: string): Promise<CallPlan> {
    const name = safeName(user.displayName, "사용자");
    const yongi = safeName(user.yongiName, (user.species === null ? "" : (SPECIES_NAME[user.species] ?? "")) + "용이");
    // 넘기기 번호(사용자 폰)는 번호 목록(handoff)에 있을 때만 계획에 넣는다. 없으면 넘기기를 빼고 건다
    let handoffTo: string | undefined;
    const phone = await this.users.getPhoneForHandoff(userId);
    if (phone !== null && phone !== to) {
      const listed = await this.repo.findNumberByHash(keyedHash(this.config.phoneEncKey, "phone", phone));
      if (listed !== undefined && listed.active && listed.purpose === "handoff") handoffTo = phone;
    }
    const limits = call.mode === "support" ? CALL_LIMITS.support : CALL_LIMITS.shop;
    return {
      callRef,
      purpose: call.purpose,
      // 고객센터 전화는 접수 결과를 받아 적을 칸(접수번호, 환불 금액, 돌아오는 곳, 언제)을 늘 같이 묻는다 (RefundDone 보드)
      questions: call.mode === "support" ? [...call.questions.filter((q) => !REFUND_QUESTIONS.some((r) => r.id === q.id)), ...REFUND_QUESTIONS] : call.questions,
      // 동의한 정보만: 사용자가 카드에서 켠 항목의 값 (통화가 끝나면 지운다)
      shareable: Object.fromEntries((call.share ?? []).filter((x) => (call.chosen ?? []).includes(x.key)).map((x) => [x.key, decryptText(this.config.phoneEncKey, x.enc)])),
      userDisplayName: name,
      yongiName: yongi,
      // 고정 문장 (call-shop.md 4): 모델이 만들지 않는다. 용건 글은 넣지 않는다 (모델 글을 첫마디에 싣지 않는다)
      firstLine: "안녕하세요, " + name + "님 대신 전화드린 AI 비서 " + withParticle(yongi, "이에요/예요") + ".",
      limits: { ...limits, maxDigits: CALL_LIMITS.maxDigits },
      mode: call.mode,
      ...(handoffTo === undefined ? {} : { handoffTo }),
    };
  }

  // ---------------------------------------------------------------- 통화 중 (사용자 경로)

  private async mine(userId: string, callRef: string): Promise<CallRow> {
    const row = await this.repo.findCall(callRef);
    if (row === undefined || row.userId !== userId) throw new AppError("NOT_FOUND", "그 통화가 없다");
    return row;
  }

  /** 끼어들기: 내 말로 대화에 남기고(via interject) 브리지 `inject`로 넘긴다. 끝난 통화에는 못 보낸다. */
  async interject(userId: string, callRef: string, input: { text: string; clientMessageId: string }): Promise<void> {
    if (input.text.length > MAX_INTERJECT_CHARS) throw new AppError("VALIDATION", "끼어들기 글이 너무 길다 (" + MAX_INTERJECT_CHARS + "자까지)", { field: "text" });
    const row = await this.mine(userId, callRef);
    if (row.endedAt !== null) throw new AppError("NOT_FOUND", "통화가 이미 끝났다");
    const message: UserMessage = { type: "user", text: input.text, clientMessageId: input.clientMessageId, via: "interject" };
    await this.events.emitAsync(EVENTS.chatUserMessage, { userId, message } satisfies ChatUserMessageEvent);
    await this.bridge.post("/calls/" + encodeURIComponent(callRef) + "/inject", { kind: "interject", text: input.text });
  }

  async hangup(userId: string, callRef: string): Promise<void> {
    const row = await this.mine(userId, callRef);
    if (row.endedAt !== null) return;
    await this.hangupRow(row);
  }

  /** 브리지에 끊기를 보낸다. 브리지가 그 통화를 모르면(처음부터 안 걸렸다) 통화를 닫고 심부름을 failed로 한다. */
  private async hangupRow(row: CallRow): Promise<void> {
    // 끊기도 한 번만 보낸다 (두 번 눌러도 같은 요청이 두 번 가지 않는다). 못 보내면 풀어서 다시 보낼 수 있다
    if (!(await this.repo.claimFlag(row.id, "hangupRequested"))) return;
    try {
      await this.bridge.post("/calls/" + encodeURIComponent(row.id) + "/hangup");
    } catch (e) {
      if (!(e instanceof AppError) || e.code !== "NOT_FOUND") {
        await this.repo.releaseFlag(row.id, "hangupRequested");
        throw e;
      }
      await this.repo.updateCall(row.id, { status: "ended", endedAt: new Date(this.clock.nowMs()), endReason: "error", durationSec: 0 });
      const errand = await this.errands.find(row.errandId);
      if (errand !== null && errand.status === "running") await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: "SERVICE_UNAVAILABLE" }).catch(() => undefined);
    }
  }

  /** 사용자 폰으로 넘기기. 결과는 브리지 사건(`status: handoff`, `ended`)으로 온다. */
  async handoff(userId: string, callRef: string): Promise<{ status: "handoff" }> {
    const row = await this.mine(userId, callRef);
    if (row.endedAt !== null) throw new AppError("NOT_FOUND", "통화가 이미 끝났다");
    // 넘기기는 한 번만: 이미 진행 중이거나 끝났으면 사용자 폰을 또 울리지 않는다 (표시를 원자적으로 잡은 쪽만 보낸다)
    if (row.status === "handoff" || !(await this.repo.claimFlag(callRef, "handoffRequested"))) return { status: "handoff" };
    try {
      await this.bridge.post("/calls/" + encodeURIComponent(callRef) + "/handoff");
    } catch (e) {
      await this.repo.releaseFlag(callRef, "handoffRequested");
      throw e;
    }
    return { status: "handoff" };
  }

  /** 멈춤 때: 이 사용자의 진행 중 통화를 모두 끊는다. 하나가 실패해도 나머지는 끊는다. */
  async hangupAll(userId: string): Promise<void> {
    for (const row of await this.repo.activeCallsOf(userId)) {
      await this.hangupRow(row).catch((e: unknown) => this.logger.warn("통화 끊기 실패 " + row.id + ": " + (e instanceof AppError ? e.code : "unknown")));
    }
  }

  // ---------------------------------------------------------------- 브리지 사건 받기

  /**
   * `POST /internal/calls/events` (HMAC은 가드가 본다): 사건마다 (callRef, seq)로 멱등하게 하나씩 저장하고 심부름 상태와 진행 카드를 옮긴다.
   * 이미 받은 seq는 조용히 버린다. 모르는 callRef는 버리고 적는다 (번호 없이).
   */
  async ingest(events: CallEvent[]): Promise<void> {
    for (const event of events) {
      const row = await this.repo.findCall(event.callRef);
      if (row === undefined) {
        this.logger.warn("모르는 통화의 사건을 버린다 callRef=" + event.callRef.slice(0, 40) + " type=" + event.type);
        continue;
      }
      // 처리가 끝난 뒤에 seq를 받은 것으로 센다 (처리가 실패하면 seq는 그대로라 브리지가 다시 보내면 다시 처리한다: 끝났다는 사건이 사라지지 않는다).
      // 실패는 위로 올려 HTTP 오류로 돌려준다. 오류 글은 적지 않는다 (DB 오류에 값이 섞일 수 있다)
      let applied: boolean;
      try {
        applied = await this.repo.withSeq(event.callRef, event.seq, () => this.apply(row, event));
      } catch (e) {
        this.logger.error("통화 사건 처리 실패 callRef=" + event.callRef + " type=" + event.type + " seq=" + event.seq + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
        throw e;
      }
      if (!applied) continue;
      await this.events.emitAsync(EVENTS.callEvent, { callRef: row.id, errandId: row.errandId, userId: row.userId, event } satisfies CallEventNotice);
    }
  }

  private async apply(row: CallRow, event: CallEvent): Promise<void> {
    const errand = await this.errands.find(row.errandId);
    if (errand === null) return;
    const call = this.cards.callOf(errand);
    if (call === undefined) return;
    switch (event.type) {
      case "status":
        await this.repo.updateCall(row.id, { status: event.status, ...(event.status === "in_call" && row.answeredAt === null ? { answeredAt: new Date(event.atMs) } : {}) });
        if (errand.status === "running") await this.errands.applyEvent(errand.id, { type: "progressed", source: "bridge", substep: event.status });
        if (call.mode === "support") await this.refund.publishProgress(errand, call, { ...row, status: event.status }, event.status, { push: event.status === "with_agent" && row.status !== "with_agent" });
        else await this.publishLive(errand, call, row.id, row.startedAt.getTime(), event.status);
        return;
      case "line":
        // 동의한 정보의 값이 자막에 그대로 남지 않게 끝 4자리만 남기고 가린다 (저장 전에, 카드도 저장된 글을 쓴다)
        await this.repo.insertLine({ id: uuidv7(), callId: row.id, seq: event.seq, speaker: event.side, text: maskShared(event.text, this.secretValues(call)), at: new Date(event.atMs) });
        if (call.mode === "support") await this.refund.publishProgress(errand, call, row, row.status);
        else await this.publishLive(errand, call, row.id, row.startedAt.getTime(), row.status);
        return;
      case "answer": {
        const answer = maskShared(event.answer, this.secretValues(call));
        await this.repo.updateSummary(row.id, (s) => ({ next: { ...s, answers: { ...(((s as { answers?: Record<string, string> }).answers) ?? {}), [event.questionId]: answer } }, result: undefined }));
        return;
      }
      case "dtmf":
        // 누른 번호는 저장하지 않는다 (자동응답 안내 번호일 뿐이고 개인정보가 섞일 수 있다). 고객센터 전화는 횟수만 센다
        if (call.mode === "support") await this.refund.onDtmf(row);
        return;
      case "ask_user":
        if (call.mode === "support") await this.refund.onAsk(errand, call, row, event);
        else this.logger.log("통화 사건 받음(가게 전화는 물음 카드가 없다) callRef=" + row.id);
        return;
      case "handoff_requested":
        if (call.mode === "support") await this.refund.onHandoffRequested(errand, call, row);
        return;
      case "ended":
        await this.onEnded(row, errand, call, event);
        return;
    }
  }

  private async onEnded(row: CallRow, errand: ErrandRecord, call: StoredCall, event: Extract<CallEvent, { type: "ended" }>): Promise<void> {
    const summary = (row.summaryJson ?? {}) as { answers?: Record<string, string> };
    await this.repo.updateCall(row.id, { status: "ended", endedAt: new Date(event.atMs), durationSec: event.durationSec, endReason: event.reason });
    // 통화가 끝나면 말해도 되는 정보 값은 지운다 (privacy.md)
    await this.clearShare(errand, call);
    if (call.mode === "support") {
      const number = await this.repo.findNumber(row.numberId);
      await this.refund.onEnded(errand, call, row, event, number === undefined ? "" : decryptText(this.config.phoneEncKey, number.e164Enc));
      return;
    }
    const failed: Record<string, "CALL_NO_ANSWER" | "CALL_IVR_STUCK" | "CALL_HOLD_TIMEOUT" | "SERVICE_UNAVAILABLE"> = {
      no_answer: "CALL_NO_ANSWER",
      handoff_no_answer: "CALL_NO_ANSWER",
      ivr_stuck: "CALL_IVR_STUCK",
      hold_timeout: "CALL_HOLD_TIMEOUT",
      error: "SERVICE_UNAVAILABLE",
    };
    const code = failed[event.reason];
    try {
      if (errand.status === "running") {
        await this.errands.applyEvent(errand.id, code === undefined ? { type: "call_ended", source: "bridge" } : { type: "failed", source: "bridge", code });
      }
    } catch (e) {
      this.logger.error("통화가 끝났는데 심부름 상태를 옮기지 못했다 errand=" + errand.id + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
    }
    const input: CallEndInput = { reason: event.reason, durationSec: event.durationSec, startedAtMs: row.startedAt.getTime(), answers: summary.answers ?? {} };
    this.publish(errand.userId, { type: "live_card", live: callDoneLiveCard(errand, call, input) });
    const number = await this.repo.findNumber(row.numberId);
    const e164 = number === undefined ? "" : decryptText(this.config.phoneEncKey, number.e164Enc);
    const blocked = callEndedBlocked(errand, call, input, row.startedAt.getTime(), e164);
    if (blocked !== undefined) this.publish(errand.userId, { type: "blocked", errandId: errand.id, code: blocked.code, card: blocked.card });
    // 통화 시간 상한: 용이 말은 call-shop.md 예외 표 그대로 (요약은 모델이 쓰는 것이라 아직 없다)
    if (event.reason === "max_duration") this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: "길어져서 끊었어용. 여기까지 들었어용.", errandId: errand.id });
  }

  /** 통화 자막에서 가릴 값들: 사용자가 쓴 값(예약번호, 생년월일). 이름은 프로필 값이고 첫마디에도 나오는 이름이라 가리지 않는다. */
  private secretValues(call: StoredCall): string[] {
    return (call.share ?? []).filter((s) => (SHARE_FIELDS as Record<string, { source: string }>)[s.key]?.source === "user").map((s) => decryptText(this.config.phoneEncKey, s.enc));
  }

  /** 말해도 되는 정보 값(암호화해 둔 것)을 심부름에서 지운다. 카드에 보인 칸 이름과 켠 항목은 남는다. */
  private async clearShare(errand: ErrandRecord, call: StoredCall): Promise<void> {
    if (call.share === undefined) return;
    const { share: _gone, ...rest } = call;
    void _gone;
    try {
      await this.errands.replaceQuote(errand.id, { call: rest }, null);
    } catch (e) {
      // 값이 남았다: 조용히 넘기지 않는다 (운영 알림, 다음 점검이 다시 지운다)
      this.logger.error("운영 알림: 동의한 정보 값을 지우지 못했다 errand=" + errand.id + " " + (e instanceof AppError ? e.code : e instanceof Error ? e.name : "unknown"));
      throw e;
    }
  }

  private async publishLive(errand: ErrandRecord, call: StoredCall, callRef: string, startedAtMs: number, status: string): Promise<void> {
    const lines = await this.repo.recentLines(callRef, 4);
    this.publish(errand.userId, {
      type: "live_card",
      live: callLiveCard(errand, call, { callRef, startedAtMs, status, transcript: lines.filter((l) => l.speaker === "yongi" || l.speaker === "other").map((l) => ({ side: l.speaker as "yongi" | "other", text: l.text })) }),
    });
  }

  private publish(userId: string, event: ChatEvent): void {
    void this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent).catch((e: unknown) => this.logger.warn("대화 사건을 못 보냈다 " + (e instanceof Error ? e.name : "unknown")));
  }
}
