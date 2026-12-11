import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { SQL } from "drizzle-orm";
import { AppError, formatDayLabel, formatWon } from "@yongi/shared";
import type { PeerLine, PeerListTab, PeerMessageView, PeerTemplateId, PeerThreadDetail, PeerThreadView, PeerThreadsResponse, PeerView, PeerWaitingView, Species } from "@yongi/shared";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { keyedHash } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, PeerLineEvent, PeerTurnEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { UsersService } from "../users/users.service";
import { filterLine } from "./filter-line";
import type { FilterResult } from "./filter-line";
import type { PeerTemplate, PeerThreadFacts } from "./peer-template";
import { pageOf, sortThreads, tabOf, threadTitle } from "./peer-views";
import { PeerRepository } from "./peer.repository";
import type { LineMeta, LineRow } from "./peer.repository";
import { CLOCK, systemClock } from "../../common/clock";
import type { Clock } from "../../common/clock";

export type ThreadView = { id: string; template: PeerTemplateId; refId: string; errandIds: string[] };
export type SayFrom = { errandId: string | null; role: "yongi" | "person" | "system" };

const NO_REPUTATION = { deals: 0, stars: null, noShows: 0, verified: false } as const;

/** 줄의 덧붙임 (옛 줄이나 모양이 다르면 빈 값). */
function metaOf(row: LineRow): LineMeta {
  const m = row.meta;
  if (m === null || typeof m !== "object") return {};
  const o = m as Record<string, unknown>;
  return {
    ...(typeof o["offer"] === "string" && /^[0-9]+$/.test(o["offer"]) ? { offer: o["offer"] } : {}),
    ...(o["mark"] === "accept" || o["mark"] === "walk" || o["mark"] === "expired" || o["mark"] === "ended" ? { mark: o["mark"] } : {}),
  };
}

/** 흥정 제시가 글 ("80,000원"). 금액은 aokrw 10진 문자열에서 bigint로만 바꾼다. 용이 줄에만 */
function offerPrice(row: LineRow): string | undefined {
  const offer = metaOf(row).offer;
  return offer === undefined || row.role === "system" ? undefined : formatWon(BigInt(offer));
}

/**
 * 흐리게 그릴 제시가 칩 (DR-109): 같은 쪽의 새 제시가 뒤에 왔거나, 받아들임 줄 뒤로 맞춘 값과 다른 제시가 (PeerHaggle 보드: 맞춘 뒤 내 쪽 앞 제시도 흐리다).
 * 맞춘 값은 받아들임 줄의 값이다 (받아들인 쪽 말에는 칩이 없다).
 */
export function pastOffers(rows: readonly LineRow[]): Set<string> {
  const out = new Set<string>();
  const offers = rows.filter((r) => r.role !== "system" && metaOf(r).offer !== undefined);
  const accepted = rows.find((r) => r.role === "system" && metaOf(r).mark === "accept");
  const acceptedPrice = accepted === undefined ? undefined : metaOf(accepted).offer;
  offers.forEach((r, i) => {
    const later = offers.slice(i + 1).some((o) => o.fromErrandId === r.fromErrandId);
    const off = acceptedPrice !== undefined && metaOf(r).offer !== acceptedPrice;
    if (later || off) out.add(r.id);
  });
  return out;
}

/**
 * peer: 용이끼리 공통 틀. 템플릿 등록, 이야기 저장과 거르기, 상대에게 보이는 모습, 막기.
 * 템플릿 이름으로 분기하지 않는다 (차이는 등록된 PeerTemplate만).
 */
@Injectable()
export class PeerService {
  private readonly logger = new Logger("Peer");
  private readonly templates = new Map<PeerTemplateId, PeerTemplate>();

  constructor(
    @Inject(PeerRepository) private readonly repo: PeerRepository,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  /** 템플릿 하나를 등록한다. 같은 이름을 두 번 등록하면 던진다. */
  register(template: PeerTemplate): void {
    if (this.templates.has(template.id)) throw new Error("이미 등록된 용이끼리 템플릿: " + template.id);
    this.templates.set(template.id, template);
  }

  template(id: PeerTemplateId): PeerTemplate {
    const found = this.templates.get(id);
    if (found === undefined) throw new AppError("INTERNAL", "등록되지 않은 용이끼리 템플릿: " + id);
    return found;
  }

  registered(): PeerTemplate[] {
    return [...this.templates.values()];
  }

  /** 이야기를 연다. (템플릿, 참조 id)가 같으면 있는 것을 돌려준다. 참여 심부름은 둘. */
  async openThread(input: { template: PeerTemplateId; refId: string; errandIds: readonly string[] }): Promise<ThreadView> {
    this.template(input.template);
    const row = await this.repo.openThread({ id: uuidv7(), template: input.template, refId: input.refId, errandIds: [...input.errandIds] });
    return { id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] };
  }

  async thread(threadId: string): Promise<ThreadView> {
    const row = await this.repo.findThread(threadId);
    if (row === undefined) throw new AppError("NOT_FOUND", "이야기가 없다");
    return { id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] };
  }

  async threadByRef(template: PeerTemplateId, refId: string): Promise<ThreadView | undefined> {
    const row = await this.repo.findThreadByRef(template, refId);
    return row === undefined ? undefined : { id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] };
  }

  filterLine(text: string): FilterResult {
    return filterLine(text);
  }

  /** 이 이야기의 두 사용자 사이에 막기가 걸려 있나 (어느 쪽이 막았든). 참여자를 모르는 템플릿이면 false. */
  async isThreadBlocked(thread: ThreadView): Promise<boolean> {
    const participants = await this.template(thread.template).participantsOf?.(thread.refId);
    return participants !== undefined && (await this.repo.blockedEitherWay(participants[0], participants[1]));
  }

  /**
   * 한 줄을 적는다. 반드시 filterLine을 거친다 (원문은 저장하지 않는다).
   * 용이의 말이면 상대 쪽 차례를 `peer.turn` 사건으로 연다 (`turn: false`로 끌 수 있다).
   * 두 사용자 사이에 막기가 걸려 있으면 말은 어디에도 적지 않고 차례도 열지 않는다. 어느 쪽에도 막혔다고 알리지 않고 빈 글로 조용히 끝난다.
   * `onlyIf`: 템플릿 모듈이 준 조건 (예: 거래가 아직 이야기 중). 적는 문장 안에서 함께 보고, 거짓이면 적지도 차례를 열지도 않고 빈 글로 끝난다 (닫힌 이야기에 늦은 줄이 붙지 않게).
   */
  async say(threadId: string, from: SayFrom, text: string, options: { turn?: boolean; onlyIf?: SQL; meta?: LineMeta } = {}): Promise<{ text: string; filtered: boolean }> {
    const thread = await this.thread(threadId);
    if (from.errandId !== null && !thread.errandIds.includes(from.errandId)) throw new AppError("FORBIDDEN", "이 이야기에 참여한 심부름이 아니다");
    if (await this.isThreadBlocked(thread)) return { text: "", filtered: false };
    const result = this.filterLine(text);
    if (result.text === "") return { text: "", filtered: false };
    const lineId = uuidv7();
    const row = { id: lineId, threadId, fromErrandId: from.errandId, role: from.role, text: result.text, filtered: result.filtered, ...(options.meta === undefined ? {} : { meta: options.meta }) };
    if (options.onlyIf === undefined) await this.repo.insertLine(row);
    else if (!(await this.repo.insertLineIf(row, options.onlyIf))) return { text: "", filtered: false };
    this.events.emit(EVENTS.peerLine, { threadId, lineId } satisfies PeerLineEvent);
    const turn = options.turn ?? from.role === "yongi";
    if (turn && from.errandId !== null) {
      const to = thread.errandIds.find((id) => id !== from.errandId);
      if (to !== undefined) {
        const event: PeerTurnEvent = { threadId, template: thread.template, refId: thread.refId, toErrandId: to };
        this.events.emit(EVENTS.peerTurn, event);
      }
    }
    return { text: result.text, filtered: result.filtered };
  }

  /** 줄의 id와 누가 적었나만 (글 없이, 오래된 것부터). 템플릿 모듈이 차례를 가를 때 쓴다. */
  async lineRefs(threadId: string): Promise<{ id: string; fromErrandId: string | null; role: string }[]> {
    return (await this.repo.lines(threadId)).map((r) => ({ id: r.id, fromErrandId: r.fromErrandId, role: r.role }));
  }

  /** 한 심부름의 눈으로 본 줄들: mine, theirs, system. */
  async lines(threadId: string, viewerErrandId: string): Promise<PeerLine[]> {
    const rows = await this.repo.lines(threadId);
    return rows.map((r) => {
      const price = offerPrice(r);
      return {
        from: r.role === "system" ? "system" : r.fromErrandId === viewerErrandId ? "mine" : "theirs",
        text: r.text,
        at: r.at.getTime(),
        ...(price === undefined ? {} : { offer: { price } }),
      };
    });
  }

  // ============================================================ 용이끼리 탭 (Y-36)
  /** 보는 사람의 눈으로 본 이야기 하나의 재료. 템플릿이 모르거나 참여자가 아니면 undefined. 막기가 걸린 이야기도 undefined (있는지 알 수 없다). */
  async factsOf(thread: ThreadView, viewerUserId: string): Promise<PeerThreadFacts | undefined> {
    const template = this.templates.get(thread.template);
    if (template?.factsOf === undefined) return undefined;
    const facts = await template.factsOf(thread.refId, viewerUserId);
    if (facts === undefined || (await this.isThreadBlocked(thread))) return undefined;
    return facts;
  }

  private messageView(row: LineRow, viewerErrandId: string, nowMs: number, past = false): PeerMessageView {
    const price = offerPrice(row);
    const mark = metaOf(row).mark;
    return {
      id: row.id,
      from: row.role === "system" ? "system" : row.fromErrandId === viewerErrandId ? "mine" : "theirs",
      text: row.text,
      atMs: row.at.getTime(),
      dayLabel: formatDayLabel(row.at.getTime(), nowMs),
      ...(price === undefined ? {} : { offer: { price, ...(past ? { past: true as const } : {}) } }),
      // 시스템 줄 모양 (DR-109, DR-111): 받아들임 check good, 기한 지남 clock (끝 줄), 내림은 끝 줄 (아이콘 없음)
      ...(row.role === "system" && mark === "accept" ? { icon: "check" as const, tone: "good" as const } : {}),
      ...(row.role === "system" && mark === "expired" ? { icon: "clock" as const, ends: true as const } : {}),
      ...(row.role === "system" && mark === "ended" ? { ends: true as const } : {}),
    };
  }

  private threadView(row: { id: string; template: string; createdAt: Date }, facts: PeerThreadFacts, last: LineRow | undefined, nowMs: number): PeerThreadView {
    const lastMessage = last === undefined ? undefined : this.messageView(last, facts.viewerErrandId, nowMs);
    const lastPrice = last === undefined ? undefined : offerPrice(last);
    const updatedAtMs = last?.at.getTime() ?? row.createdAt.getTime();
    return {
      id: row.id,
      errandId: facts.viewerErrandId,
      kind: row.template as PeerTemplateId,
      kindLabel: facts.kindLabel,
      role: facts.role,
      theirs: facts.theirs,
      title: threadTitle(facts.itemTitle, facts.place),
      ...(lastMessage === undefined ? {} : { lastMessage: { from: lastMessage.from, text: lastMessage.text, atMs: lastMessage.atMs, ...(lastPrice === undefined ? {} : { offer: { price: lastPrice } }) } }),
      ...(facts.endReason === undefined ? {} : { endReason: facts.endReason }),
      status: facts.status,
      updatedAtMs,
      dateLabel: formatDayLabel(updatedAtMs, nowMs),
    };
  }

  /**
   * 용이끼리 탭 목록 (GET /peer/threads). 내가 참여한 이야기만, 템플릿이 준 재료로 그린다. 읽기만 한다.
   * 진행 중은 내 확인 필요 먼저, 그다음 최근 순. `needsYou`는 탭과 상관없이 진행 중에 확인할 것이 있나 (메뉴바 점).
   */
  async listThreads(userId: string, tab: PeerListTab, cursor: string | undefined): Promise<PeerThreadsResponse> {
    const nowMs = this.clock.nowMs();
    const views: PeerThreadView[] = [];
    for (const template of this.templates.values()) {
      if (template.threadRefsOf === undefined) continue;
      const rows = await this.repo.threadsByRefs(template.id, await template.threadRefsOf(userId));
      const lasts = new Map((await this.repo.lastLines(rows.map((r) => r.id))).map((l) => [l.threadId, l]));
      for (const row of rows) {
        const facts = await this.factsOf({ id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] }, userId);
        if (facts !== undefined) views.push(this.threadView(row, facts, lasts.get(row.id), nowMs));
      }
    }
    const needsYou = views.some((v) => v.status === "needs_you");
    const page = pageOf(sortThreads(views.filter((v) => tabOf(v.status) === tab)), cursor);
    // 상대 찾는 중 (DR-111): 진행 중 탭 첫 쪽에만 싣는다 (묶음은 맨 아래, 쪽 나누기 밖)
    const waiting: PeerWaitingView[] = [];
    if (tab === "live" && cursor === undefined) {
      for (const template of this.templates.values()) if (template.waitingOf !== undefined) waiting.push(...(await template.waitingOf(userId)));
      waiting.sort((a, b) => b.updatedAtMs - a.updatedAtMs || (a.errandId < b.errandId ? -1 : 1));
    }
    return { threads: page.items, needsYou, ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }), ...(waiting.length === 0 ? {} : { waiting }) };
  }

  /** 이야기 하나 (GET /peer/threads/:id). 내가 참여한 이야기가 아니면 없는 것과 같다. */
  async threadDetail(userId: string, threadId: string): Promise<PeerThreadDetail> {
    const row = await this.repo.findThread(threadId);
    if (row === undefined) throw new AppError("NOT_FOUND", "이야기가 없다");
    const thread: ThreadView = { id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] };
    const facts = await this.factsOf(thread, userId);
    if (facts === undefined) throw new AppError("NOT_FOUND", "이야기가 없다");
    const nowMs = this.clock.nowMs();
    const lines = await this.repo.lines(threadId);
    const last = lines[lines.length - 1];
    const past = pastOffers(lines);
    return {
      thread: this.threadView(row, facts, last, nowMs),
      summary: facts.summary,
      messages: lines.map((l) => this.messageView(l, facts.viewerErrandId, nowMs, past.has(l.id))),
    };
  }

  /** 스트림이 쓴다: 줄 하나를 보는 사람의 눈으로 본 모양과 지금 상태. 참여자가 아니면 undefined. */
  async streamViewOf(threadId: string, viewerUserId: string, lineId?: string): Promise<{ message?: PeerMessageView; status: PeerThreadView["status"] } | undefined> {
    const row = await this.repo.findThread(threadId);
    if (row === undefined) return undefined;
    const facts = await this.factsOf({ id: row.id, template: row.template as PeerTemplateId, refId: row.refId, errandIds: row.errandIds as string[] }, viewerUserId);
    if (facts === undefined) return undefined;
    const line = lineId === undefined ? undefined : await this.repo.lineById(lineId);
    return { status: facts.status, ...(line === undefined || line.threadId !== threadId ? {} : { message: this.messageView(line, facts.viewerErrandId, this.clock.nowMs()) }) };
  }

  /** 이 이야기에 참여한 두 사용자 (스트림이 누구에게 보낼지). 템플릿이 모르면 빈 목록. */
  async participantsOfThread(threadId: string): Promise<readonly string[]> {
    const row = await this.repo.findThread(threadId);
    if (row === undefined) return [];
    return (await this.templates.get(row.template as PeerTemplateId)?.participantsOf?.(row.refId)) ?? [];
  }

  /** 이 심부름이 참여한 이야기들 (상태가 바뀌었을 때). */
  async threadIdsOfErrand(errandId: string): Promise<string[]> {
    return (await this.repo.threadsOfErrand(errandId)).map((r) => r.id);
  }

  /** 상대에게 보이는 모습: 용이 이름, 종, 평판, 본인 인증됨. 실명, 번호, 지갑 주소는 없다. */
  async peerView(userId: string, template: PeerTemplateId): Promise<PeerView> {
    const me = await this.users.peerProfile(userId);
    const reputation = await this.template(template).reputationOf(userId);
    return {
      yongiName: me.yongiName ?? "용이",
      species: (me.species ?? "forest") as Species,
      reputation: { ...reputation, verified: me.verified },
    };
  }

  async isBlocked(a: string, b: string): Promise<boolean> {
    return await this.repo.blockedEitherWay(a, b);
  }

  async blockedBy(userId: string): Promise<string[]> {
    return await this.repo.blockedBy(userId);
  }

  /**
   * 상대를 가리키는 불투명한 값 (Y-25). 보는 사람, 상대, 맥락(거래 id 등)마다 다르고 서버 키 없이는 만들 수도 거꾸로 풀 수도 없다.
   * 만든 값은 저장해 두어 나중에 `blockByRef`가 되돌려 찾는다.
   */
  async peerRefFor(viewerUserId: string, peerUserId: string, context: string): Promise<string> {
    const ref = "pr_" + keyedHash(this.config.phoneEncKey, "peer-ref", [viewerUserId, peerUserId, context].join(":")).slice(0, 40);
    await this.repo.insertRef(ref, viewerUserId, peerUserId);
    return ref;
  }

  /**
   * peerRef로 막기 (앱 경로). 없는 값이든 남의 값이든 같게 조용히 끝난다: 이 사용자가 있는지 없는지 알아낼 길이 없다.
   */
  async blockByRef(viewerUserId: string, peerRef: string): Promise<void> {
    const target = await this.repo.peerOfRef(peerRef, viewerUserId);
    if (target === undefined || target === viewerUserId) return;
    await this.repo.addBlock(viewerUserId, target);
  }

  async unblockByRef(viewerUserId: string, peerRef: string): Promise<void> {
    const target = await this.repo.peerOfRef(peerRef, viewerUserId);
    if (target === undefined) return;
    await this.repo.removeBlock(viewerUserId, target);
  }

  /** 사용자 id로 막기 (서버 안에서만, 앱에는 길이 없다). */
  async block(userId: string, targetUserId: string): Promise<void> {
    if (userId === targetUserId) throw new AppError("VALIDATION", "자기 자신은 막을 수 없다");
    await this.users.get(targetUserId); // 없는 사용자면 NOT_FOUND
    await this.repo.addBlock(userId, targetUserId);
  }

  async unblock(userId: string, targetUserId: string): Promise<void> {
    await this.repo.removeBlock(userId, targetUserId);
  }

  /** 막은 사람 목록 (GET /peer/blocks): peerRef와 공개 모습만. 템플릿이 있으면 첫 템플릿의 평판을 쓴다. */
  async blockedViews(userId: string): Promise<Array<PeerView & { peerRef: string }>> {
    const first = this.registered()[0];
    const out: Array<PeerView & { peerRef: string }> = [];
    for (const id of await this.repo.blockedBy(userId)) {
      out.push({ peerRef: await this.peerRefFor(userId, id, "blocks"), ...(first === undefined ? await this.bareView(id) : await this.peerView(id, first.id)) });
    }
    return out;
  }

  private async bareView(userId: string): Promise<PeerView> {
    const me = await this.users.peerProfile(userId);
    return { yongiName: me.yongiName ?? "용이", species: (me.species ?? "forest") as Species, reputation: { ...NO_REPUTATION, verified: me.verified } };
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    try {
      await this.repo.deleteBlocksOf(event.userId);
    } catch (error) {
      this.logger.error("막기 정리 실패: " + (error instanceof Error ? error.message : String(error)));
    }
  }
}
