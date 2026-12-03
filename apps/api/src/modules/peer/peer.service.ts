import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { AppError } from "@yongi/shared";
import type { PeerLine, PeerTemplateId, PeerView, Species } from "@yongi/shared";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { keyedHash } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, PeerTurnEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { UsersService } from "../users/users.service";
import { filterLine } from "./filter-line";
import type { FilterResult } from "./filter-line";
import type { PeerTemplate } from "./peer-template";
import { PeerRepository } from "./peer.repository";

export type ThreadView = { id: string; template: PeerTemplateId; refId: string; errandIds: string[] };
export type SayFrom = { errandId: string | null; role: "yongi" | "person" | "system" };

const NO_REPUTATION = { deals: 0, stars: null, noShows: 0, verified: false } as const;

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
   */
  async say(threadId: string, from: SayFrom, text: string, options: { turn?: boolean } = {}): Promise<{ text: string; filtered: boolean }> {
    const thread = await this.thread(threadId);
    if (from.errandId !== null && !thread.errandIds.includes(from.errandId)) throw new AppError("FORBIDDEN", "이 이야기에 참여한 심부름이 아니다");
    if (await this.isThreadBlocked(thread)) return { text: "", filtered: false };
    const result = this.filterLine(text);
    if (result.text === "") return { text: "", filtered: false };
    await this.repo.insertLine({ id: uuidv7(), threadId, fromErrandId: from.errandId, role: from.role, text: result.text, filtered: result.filtered });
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

  /** 한 심부름의 눈으로 본 줄들: mine, theirs, system. */
  async lines(threadId: string, viewerErrandId: string): Promise<PeerLine[]> {
    const rows = await this.repo.lines(threadId);
    return rows.map((r) => ({
      from: r.role === "system" ? "system" : r.fromErrandId === viewerErrandId ? "mine" : "theirs",
      text: r.text,
      at: r.at.getTime(),
    }));
  }

  /** 상대에게 보이는 모습: 용이 이름, 종, 평판, 본인 인증됨. 실명, 번호, 지갑 주소는 없다. */
  async peerView(userId: string, template: PeerTemplateId): Promise<PeerView> {
    const me = await this.users.getMe(userId);
    const reputation = await this.template(template).reputationOf(userId);
    return {
      yongiName: me.user.yongiName ?? "용이",
      species: (me.user.species ?? "forest") as Species,
      reputation: { ...reputation, verified: me.identity.verified },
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
    const me = await this.users.getMe(userId);
    return { yongiName: me.user.yongiName ?? "용이", species: (me.user.species ?? "forest") as Species, reputation: { ...NO_REPUTATION, verified: me.identity.verified } };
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
