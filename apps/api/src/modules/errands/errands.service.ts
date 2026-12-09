import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { ErrandEvent, ErrandKind, ErrandStatus, Receipt } from "@yongi/shared";
import { AppError, ErrandEventSchema, ReceiptSchema } from "@yongi/shared";
import { z } from "zod";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ErrandChangedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import type { ErrandRecord } from "../cards/errand-record";
import { CHAIN_EVENT_TYPES, resolveTransition } from "./errand-transitions";
import { ErrandsRepository } from "./errands.repository";
import type { ErrandRow } from "./errands.repository";

/** 내역 탭 ↔ 상태 (api.md): running은 planning, awaiting_confirm, running, waiting_external, needs_info. cancelled는 전체에만. */
export const RUNNING_STATUSES: readonly ErrandStatus[] = ["planning", "awaiting_confirm", "running", "waiting_external", "needs_info"];
const TAB_STATUSES: Record<"all" | "running" | "done" | "failed", readonly ErrandStatus[] | null> = {
  all: null,
  running: RUNNING_STATUSES,
  done: ["done"],
  failed: ["failed", "blocked"],
};
export const DEFAULT_PAGE_SIZE = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CreateErrandInput = {
  userId: string;
  kind: ErrandKind;
  serviceId?: string;
  parentId?: string;
  amountAokrw?: bigint;
  /** 견적 (`StoredQuote` 모양). 금액은 십진 문자열. */
  quote?: unknown;
  source?: "server" | "job" | "user";
};

export type ErrandDetail = {
  errand: ErrandRecord;
  receipt?: Receipt;
  refundReceipt?: Receipt;
  cancellable: boolean;
  /** 사건 기록 (상세 화면 단계 글의 재료), 오래된 것부터. */
  events: Array<{ type: string; substep: string | null; atMs: number }>;
};

const ReceiptsSchema = z.object({ pay: ReceiptSchema.optional(), refund: ReceiptSchema.optional() });

/** 트랜잭션 안에서 던져 되돌리는 표지 (눌린 카드는 바꾸지 않는다). */
class PressedSignal extends Error {}

export function toRecord(row: ErrandRow): ErrandRecord {
  return {
    id: row.id,
    userId: row.userId,
    kind: row.kind as ErrandKind,
    status: row.status as ErrandStatus,
    substep: row.substep,
    serviceId: row.serviceId,
    amountAokrw: row.amount,
    quote: row.quoteJson,
    errorCode: row.errorCode,
    createdAtMs: row.createdAt.getTime(),
    parentId: row.parentId,
    signRequestId: row.signRequestId,
    signRequestIds: Array.isArray(row.signRequestIds) ? (row.signRequestIds as string[]) : [],
    lastCard: row.lastCardJson,
    updatedAtMs: row.updatedAt.getTime(),
    ...(hasRefundReceipt(row.receiptJson) ? { refunded: true } : {}),
  };
}

function hasRefundReceipt(receiptJson: unknown): boolean {
  return typeof receiptJson === "object" && receiptJson !== null && (receiptJson as { refund?: unknown }).refund !== undefined;
}

/**
 * 심부름 상태 기계와 사건 기록, 읽기. 상태 이동은 `applyEvent` 하나로만, 이동표(errand-transitions)대로만 (errands.md).
 * 바뀔 때마다 `errand.changed` 사건을 낸다. 읽기 응답의 화면 글(ErrandView)은 cards가 만든다.
 */
@Injectable()
export class ErrandsService {
  private readonly logger = new Logger("Errands");

  constructor(
    @Inject(ErrandsRepository) private readonly repo: ErrandsRepository,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /** 심부름 행을 만든다 (`created` 사건, 상태 draft). */
  async create(input: CreateErrandInput): Promise<ErrandRecord> {
    const id = uuidv7();
    const row = await this.repo.insertWithEvent(
      {
        id,
        userId: input.userId,
        kind: input.kind,
        status: "draft",
        serviceId: input.serviceId ?? null,
        parentId: input.parentId ?? null,
        amount: input.amountAokrw ?? null,
        quoteJson: input.quote ?? null,
      },
      { id: uuidv7(), errandId: id, type: "created", fromStatus: null, toStatus: "draft", source: input.source ?? "server" },
    );
    await this.emitChanged({ errandId: id, userId: input.userId, from: null, to: "draft", eventType: "created", substep: null });
    return toRecord(row);
  }

  /**
   * 사건 하나를 적용한다. 이동표에 없는 (사건, 지금 상태) 짝은 예외와 로그다. 예외 하나: 표에 없는 상태에 온 체인 사건(`paid`, `refunded`)은
   * 상태를 그대로 두고 기록하고 운영 알림(로그)을 남긴다. 같은 체인 로그(txHash, logIndex)는 한 번만 적용된다.
   */
  async applyEvent(errandId: string, rawEvent: ErrandEvent, guard?: { quoteHash: string }): Promise<{ errand: ErrandRecord; applied: boolean }> {
    const event = ErrandEventSchema.parse(rawEvent);
    const outcome = await this.repo.withLockedErrand(errandId, async (row, tx) => {
      if (row === undefined) throw new AppError("NOT_FOUND", "심부름이 없다");
      // 견적 해시 조건: 호출자가 본 견적이 그새 바뀌었으면 이동하지 않는다 (옛 견적으로 서명 지시로 넘어가지 않게)
      if (guard !== undefined && (row.quoteJson as { quoteHash?: unknown } | null)?.quoteHash !== guard.quoteHash) return { row, changed: null as ErrandChangedEvent | null, applied: false };
      const from = row.status as ErrandStatus;
      const prior = event.txHash !== undefined && event.logIndex !== undefined ? await this.repo.findChainEvent(tx, event.txHash, event.logIndex) : undefined;
      if (prior !== undefined) {
        // 같은 로그는 한 번만 적용된다. 예외: 표 밖 상태라 기록만 해 둔 사건은 심부름이 받을 수 있는 상태가 되면 그때 이동을 적용한다
        // (아니면 돈이 나간 심부름이 그 뒤로 영영 결제된 줄 모르고 서명 중에 남는다)
        const recordedOnly = prior.errandId === errandId && prior.type === event.type && (prior.payloadJson as { recordedOnly?: boolean } | null)?.recordedOnly === true;
        const later = recordedOnly ? resolveTransition(from, { kind: row.kind as ErrandKind, substep: row.substep, event }) : null;
        if (later === null) return { row, changed: null as ErrandChangedEvent | null, applied: false };
        const leaves = later.to !== "blocked" && later.to !== "failed";
        const updated = await this.repo.promoteRecorded(tx, errandId, prior.id, {
          status: later.to,
          substep: later.substep,
          errorCode: leaves ? null : (event.code ?? null),
          ...(event.type === "paid" && event.txHash !== undefined ? { txHash: event.txHash } : {}),
          from,
          payload: { ...(event.payload ?? {}), ...(event.substep === undefined ? {} : { substep: event.substep }) },
        });
        return { row: updated, applied: true, changed: { errandId, userId: row.userId, from, to: later.to, eventType: event.type, substep: later.substep } as ErrandChangedEvent | null };
      }
      const resolved = resolveTransition(from, { kind: row.kind as ErrandKind, substep: row.substep, event });
      const eventRow = {
        id: uuidv7(),
        errandId,
        type: event.type,
        fromStatus: from,
        source: event.source,
        txHash: event.txHash ?? null,
        logIndex: event.logIndex ?? null,
        payloadJson: { ...(event.payload ?? {}), ...(event.substep === undefined ? {} : { substep: event.substep }), ...(event.code === undefined ? {} : { code: event.code }) },
      };
      if (resolved === null) {
        if (!CHAIN_EVENT_TYPES.includes(event.type)) {
          this.logger.error("허용되지 않은 이동: " + event.type + " (상태 " + from + ", 심부름 " + errandId + ")");
          throw new AppError("INTERNAL", "허용되지 않은 심부름 이동: " + event.type + " 사건은 " + from + " 상태에서 올 수 없다");
        }
        // 체인이 원본이다: 상태는 두고 기록하고 운영 알림
        this.logger.error("운영 알림: 표 밖 상태에 온 체인 사건 " + event.type + " (상태 " + from + ", 심부름 " + errandId + ")");
        await this.repo.recordOnly(tx, { ...eventRow, payloadJson: { ...eventRow.payloadJson, recordedOnly: true }, toStatus: from });
        return { row, changed: null as ErrandChangedEvent | null, applied: true };
      }
      const leavesTrouble = resolved.to !== "blocked" && resolved.to !== "failed";
      const updated = await this.repo.applyMove(tx, errandId, {
        status: resolved.to,
        substep: resolved.substep,
        errorCode: leavesTrouble ? null : (event.code ?? null),
        ...(event.type === "paid" && event.txHash !== undefined ? { txHash: event.txHash } : {}),
        eventRow: { ...eventRow, toStatus: resolved.to },
      });
      return {
        row: updated,
        applied: true,
        changed: { errandId, userId: row.userId, from, to: resolved.to, eventType: event.type, substep: resolved.substep } as ErrandChangedEvent | null,
      };
    });
    if (outcome.changed !== null) await this.emitChanged(outcome.changed);
    return { errand: toRecord(outcome.row), applied: outcome.applied };
  }

  /** 내 심부름 하나. 없거나 남의 것이면 NOT_FOUND (남의 자원이 있는지 알려 주지 않는다). */
  async get(userId: string, errandId: string): Promise<ErrandRecord> {
    return toRecord(await this.mustOwn(userId, errandId));
  }

  /**
   * 다녀온 뒤 얼굴 평가 (1 별로, 2 그저 그래, 3 좋아). 평가를 받는 심부름(주문)이 끝났을 때만, 심부름 하나에 한 번.
   * 같은 심부름에 또 오면 먼저 한 평가를 그대로 두고 성공으로 답한다 (멱등, 누른 얼굴이 달라도 처음 것이 남는다).
   */
  async rate(userId: string, errandId: string, face: 1 | 2 | 3): Promise<void> {
    const errand = toRecord(await this.mustOwn(userId, errandId));
    if (errand.kind !== "order" || errand.status !== "done") throw new AppError("VALIDATION", "끝난 주문만 평가할 수 있다");
    await this.repo.insertRating({ errandId, userId, face });
  }

  /** 사용자 없이 찾는다 (작업과 인덱서용. 사용자 요청은 `get`을 쓴다). 없으면 null. */
  async find(errandId: string): Promise<ErrandRecord | null> {
    if (!UUID.test(errandId)) return null;
    const row = await this.repo.find(errandId);
    return row === undefined ? null : toRecord(row);
  }

  /** 결제, 환불 영수증 글을 심부름에 남긴다 (판정이 확인한 것에서 만든 글). 같은 종류는 덮어쓴다. */
  async saveReceipt(errandId: string, kind: "pay" | "refund", receipt: Receipt): Promise<void> {
    await this.repo.mergeReceipt(errandId, kind, receipt);
  }

  /** 서명 요청 id를 남긴다 (confirm). */
  async setSignRequest(errandId: string, requestId: string): Promise<void> {
    await this.repo.setSignRequest(errandId, requestId);
  }

  /** 마지막으로 낸 확인 카드를 남긴다 (같은 토큰 다시 누름이 첫 결과를 같은 카드로 돌려준다). */
  async setLastCard(errandId: string, card: unknown): Promise<void> {
    await this.repo.setLastCard(errandId, card);
  }

  /** 멈춘 접수(placing)를 이어받을 자리를 잡는다: `staleBefore`보다 오래 안 바뀐 것만, 한 쪽만. */
  async reclaimPlacement(errandId: string, staleBefore: Date): Promise<boolean> {
    return this.repo.reclaimPlacing(errandId, staleBefore);
  }

  /** 견적을 새로 적는다 (가격이 바뀌었을 때). 금액 칸도 같이. */
  /** 말해도 되는 정보 값이 남은 전화 심부름 (calls의 지우기 점검이 쓴다). */
  async callErrandsWithShare(): Promise<ErrandRecord[]> {
    return (await this.repo.callErrandsWithShare()).map(toRecord);
  }

  /**
   * 확인 대기 심부름의 견적을 한 트랜잭션에서 바꾼다 (옵션 바꾸기). 심부름 행을 잠근 채로 확인 대기와 견적 해시(호출자가 본 것)를 보고 아니면 `stale`,
   * `pressedIn`(같은 트랜잭션에서 토큰을 만료시키고 눌렸는지 본다)이 true면 아무것도 바꾸지 않고(롤백) `pressed`, 아니면 견적과 금액을 바꾼다.
   */
  async reviseQuote(args: {
    errandId: string;
    expectedQuoteHash: string;
    quote: unknown;
    amountAokrw: bigint;
    pressedIn: (row: ErrandRecord, tx: Parameters<ErrandsRepository["replaceQuoteIn"]>[0]) => Promise<boolean>;
  }): Promise<"ok" | "stale" | "pressed"> {
    try {
      return await this.repo.withLockedErrand(args.errandId, async (row, tx) => {
        const hash = (row?.quoteJson as { quoteHash?: unknown } | null | undefined)?.quoteHash;
        if (row === undefined || row.status !== "awaiting_confirm" || hash !== args.expectedQuoteHash) return "stale" as const;
        if (await args.pressedIn(toRecord(row), tx)) throw new PressedSignal();
        await this.repo.replaceQuoteIn(tx, args.errandId, args.quote, args.amountAokrw);
        return "ok" as const;
      });
    } catch (e) {
      if (e instanceof PressedSignal) return "pressed";
      throw e;
    }
  }

  async replaceQuote(errandId: string, quote: unknown, amountAokrw: bigint | null): Promise<ErrandRecord> {
    const row = await this.repo.replaceQuote(errandId, quote, amountAokrw);
    if (row === undefined) throw new AppError("NOT_FOUND", "심부름이 없다");
    return toRecord(row);
  }

  /**
   * 결제 뒤 "가게에 접수"를 한 번만 하려고 세부 단계 자리를 잡는다 (waiting_external에 세부 단계가 아직 없을 때만, 한 번에 한 쪽이 이긴다).
   * 이긴 쪽만 true. 지고 나면 다른 쪽이 이미 접수 중이거나 끝냈다.
   */
  async claimPlacement(errandId: string): Promise<boolean> {
    return this.repo.claimSubstep(errandId, "placing");
  }

  /** 서비스 하나에 걸려 있는 심부름 (한도를 올린 뒤 새 확인 카드를 낼 대상). */
  async listWaitingOnService(userId: string, serviceId: string): Promise<ErrandRecord[]> {
    return (await this.repo.waitingOnService(userId, serviceId)).map(toRecord);
  }

  /** 그 종류의 가장 최근 사건에 적힌 값 (예: 취소 요청의 이유). 없으면 null. */
  async lastPayload(errandId: string, type: string): Promise<Record<string, unknown> | null> {
    const rows = (await this.repo.eventsOf(errandId)).filter((r) => r.type === type);
    const last = rows.at(-1);
    return last === undefined ? null : ((last.payloadJson ?? {}) as Record<string, unknown>);
  }

  /** 이 심부름에서 갈라져 나온 심부름 (예약을 확인하는 전화 등), 오래된 것부터. */
  async childrenOf(parentId: string): Promise<ErrandRecord[]> {
    return (await this.repo.childrenOf(parentId)).map(toRecord);
  }

  /** 사용자가 카드에서 한 답을 적은 진행 사건(`progressed`, payload `{[key]: 값, atMs}`) 중 가장 최근 것. 같은 답을 다시 눌렀는지 알아보는 데 쓴다. */
  async lastAnswerRecord(errandId: string, key: string): Promise<{ value: string; atMs: number } | null> {
    const rows = (await this.repo.eventsOf(errandId)).filter((r) => r.type === "progressed");
    for (let i = rows.length - 1; i >= 0; i--) {
      const p = (rows[i]?.payloadJson ?? {}) as Record<string, unknown>;
      if (typeof p[key] === "string" && typeof p["atMs"] === "number") return { value: p[key], atMs: p["atMs"] };
    }
    return null;
  }

  /** 사건 기록 (상세 화면의 단계 글 재료), 오래된 것부터. */
  async eventsOf(errandId: string): Promise<Array<{ type: string; substep: string | null; atMs: number; toStatus: string | null }>> {
    const rows = await this.repo.eventsOf(errandId);
    return rows.map((r) => ({ type: r.type, substep: ((r.payloadJson as { substep?: string } | null)?.substep) ?? null, atMs: r.createdAt.getTime(), toStatus: r.toStatus }));
  }

  /** 상세: 영수증(결제, 환불)과 취소 가능 여부. 취소는 결제된 뒤 환불 기다리기 전, 접수 중이 아닌 `waiting_external`에서만. */
  async getDetail(userId: string, errandId: string): Promise<ErrandDetail> {
    const row = await this.mustOwn(userId, errandId);
    const receipts = ReceiptsSchema.safeParse(row.receiptJson ?? {});
    const parsed = receipts.success ? receipts.data : {};
    return {
      errand: toRecord(row),
      events: await this.eventsOf(errandId),
      ...(parsed.pay === undefined ? {} : { receipt: parsed.pay }),
      ...(parsed.refund === undefined ? {} : { refundReceipt: parsed.refund }),
      // 접수 중(placing)에는 취소하지 않는다: 접수와 취소가 엇갈려 가게에는 주문이 있는데 취소만 된 상태가 생기지 않게 한다
      // 세부 단계가 비어 있으면(결제 확인 직후, 접수 자리를 잡기 전) 접수 중으로 본다: 접수 결과가 나온 뒤에만 취소한다
      cancellable: row.status === "waiting_external" && row.substep !== null && row.substep !== "cancel_requested" && row.substep !== "placing" && parsed.pay !== undefined,
    };
  }

  /** 목록 (탭, 최신부터, 무한 스크롤). cursor는 앞 쪽의 마지막 id. */
  async list(userId: string, options: { tab?: "all" | "running" | "done" | "failed"; cursor?: string; limit?: number } = {}): Promise<{ errands: ErrandRecord[]; nextCursor?: string }> {
    const limit = options.limit ?? DEFAULT_PAGE_SIZE;
    if (options.cursor !== undefined && !UUID.test(options.cursor)) throw new AppError("VALIDATION", "cursor가 올바르지 않다", { field: "cursor" });
    const rows = await this.repo.listByStatuses(userId, TAB_STATUSES[options.tab ?? "all"], options.cursor, limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return { errands: page.map(toRecord), ...(rows.length > limit && last !== undefined ? { nextCursor: last.id } : {}) };
  }

  /** 나 화면: 다녀온(`done`) 심부름 수. */
  async stats(userId: string): Promise<{ doneCount: number }> {
    return { doneCount: await this.repo.countByStatus(userId, "done") };
  }

  /** 같은 종류로 최근에 다녀온 것 ("늘 먹던 거"). */
  async listRecent(userId: string, kind: ErrandKind, limit = 5): Promise<ErrandRecord[]> {
    return (await this.repo.recent(userId, kind, "done", limit)).map(toRecord);
  }

  /** 지갑 최근 돈 흐름의 재료: 결제, 환불 사건과 그 심부름 (최신부터). */
  async listMoneyEvents(userId: string, limit = 20): Promise<Array<{ type: "paid" | "refunded"; atMs: number; txHash: string | null; errand: ErrandRecord }>> {
    const rows = await this.repo.moneyEvents(userId, limit);
    return rows.map(({ event, errand }) => ({ type: event.type as "paid" | "refunded", atMs: event.createdAt.getTime(), txHash: event.txHash, errand: toRecord(errand) }));
  }

  /** 계정 지우기 전 확인: 진행 중(내역의 running 탭과 같은 상태) 심부름이 있나. */
  async hasRunning(userId: string): Promise<boolean> {
    return this.repo.anyInStatuses(userId, RUNNING_STATUSES);
  }

  /** 잔액 부족 등 그 코드로 막힌 심부름 (wallet이 잔액과 맞춰 본다). */
  async listBlocked(userId: string, code: string): Promise<ErrandRecord[]> {
    return (await this.repo.blocked(userId, code)).map(toRecord);
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeAllOf(event.userId);
  }

  private async mustOwn(userId: string, errandId: string): Promise<ErrandRow> {
    if (!UUID.test(errandId)) throw new AppError("NOT_FOUND", "심부름이 없다");
    const row = await this.repo.findOfUser(userId, errandId);
    if (row === undefined) throw new AppError("NOT_FOUND", "심부름이 없다");
    return row;
  }

  private async emitChanged(event: ErrandChangedEvent): Promise<void> {
    await this.events.emitAsync(EVENTS.errandChanged, event);
  }
}
