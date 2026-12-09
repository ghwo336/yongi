import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { peerBlocks, peerLines, peerRefs, peerThreads } from "../../db/schema";
import type { FilteredText } from "./filter-line";

export type ThreadRow = typeof peerThreads.$inferSelect;
export type LineRow = typeof peerLines.$inferSelect;

/** 쿼리만 (structure.md). 줄은 `FilteredText`로만 적는다. */
@Injectable()
export class PeerRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** (템플릿, 참조 id)가 같으면 이미 있는 이야기를 돌려준다 (작업이 두 번 돌아도 같은 결과). */
  async openThread(row: { id: string; template: string; refId: string; errandIds: string[] }): Promise<ThreadRow> {
    await this.db.insert(peerThreads).values(row).onConflictDoNothing({ target: [peerThreads.template, peerThreads.refId] });
    const [found] = await this.db.select().from(peerThreads).where(and(eq(peerThreads.template, row.template), eq(peerThreads.refId, row.refId)));
    if (found === undefined) throw new Error("이야기를 열지 못했다");
    return found;
  }

  async findThread(threadId: string): Promise<ThreadRow | undefined> {
    const [row] = await this.db.select().from(peerThreads).where(eq(peerThreads.id, threadId));
    return row;
  }

  async findThreadByRef(template: string, refId: string): Promise<ThreadRow | undefined> {
    const [row] = await this.db.select().from(peerThreads).where(and(eq(peerThreads.template, template), eq(peerThreads.refId, refId)));
    return row;
  }

  /** 한 템플릿의 참조 id들에 해당하는 이야기들 (용이끼리 탭 목록). */
  async threadsByRefs(template: string, refIds: readonly string[]): Promise<ThreadRow[]> {
    if (refIds.length === 0) return [];
    return await this.db.select().from(peerThreads).where(and(eq(peerThreads.template, template), inArray(peerThreads.refId, [...refIds])));
  }

  /** 이 심부름이 참여한 이야기들 (상태가 바뀌었을 때 어느 이야기인지 찾는다). */
  async threadsOfErrand(errandId: string): Promise<ThreadRow[]> {
    return await this.db.select().from(peerThreads).where(sql`${peerThreads.errandIds} @> ${JSON.stringify([errandId])}::jsonb`);
  }

  /** 이야기마다 가장 나중 줄 하나. */
  async lastLines(threadIds: readonly string[]): Promise<LineRow[]> {
    if (threadIds.length === 0) return [];
    return await this.db
      .selectDistinctOn([peerLines.threadId])
      .from(peerLines)
      .where(inArray(peerLines.threadId, [...threadIds]))
      .orderBy(peerLines.threadId, desc(peerLines.at), desc(peerLines.id));
  }

  async lineById(id: string): Promise<LineRow | undefined> {
    const [row] = await this.db.select().from(peerLines).where(eq(peerLines.id, id));
    return row;
  }

  async notify(channel: string, payload: string): Promise<void> {
    await this.db.execute(sql`select pg_notify(${channel}, ${payload})`);
  }

  async insertLine(row: { id: string; threadId: string; fromErrandId: string | null; role: string; text: FilteredText; filtered: boolean }): Promise<LineRow> {
    const [saved] = await this.db.insert(peerLines).values(row).returning();
    if (saved === undefined) throw new Error("이야기 줄을 저장하지 못했다");
    return saved;
  }

  async lines(threadId: string): Promise<LineRow[]> {
    return await this.db.select().from(peerLines).where(eq(peerLines.threadId, threadId)).orderBy(asc(peerLines.at), asc(peerLines.id));
  }

  async addBlock(userId: string, blockedUserId: string): Promise<void> {
    await this.db.insert(peerBlocks).values({ userId, blockedUserId }).onConflictDoNothing();
  }

  async removeBlock(userId: string, blockedUserId: string): Promise<void> {
    await this.db.delete(peerBlocks).where(and(eq(peerBlocks.userId, userId), eq(peerBlocks.blockedUserId, blockedUserId)));
  }

  async blockedBy(userId: string): Promise<string[]> {
    const rows = await this.db.select({ id: peerBlocks.blockedUserId }).from(peerBlocks).where(eq(peerBlocks.userId, userId));
    return rows.map((r) => r.id);
  }

  /** 두 사람 사이에 어느 쪽이든 막기가 있는가. */
  async blockedEitherWay(a: string, b: string): Promise<boolean> {
    const rows = await this.db
      .select({ u: peerBlocks.userId })
      .from(peerBlocks)
      .where(or(and(eq(peerBlocks.userId, a), eq(peerBlocks.blockedUserId, b)), and(eq(peerBlocks.userId, b), eq(peerBlocks.blockedUserId, a))))
      .limit(1);
    return rows.length > 0;
  }

  async deleteBlocksOf(userId: string): Promise<void> {
    await this.db.delete(peerBlocks).where(or(eq(peerBlocks.userId, userId), eq(peerBlocks.blockedUserId, userId)));
    await this.db.delete(peerRefs).where(or(eq(peerRefs.viewerUserId, userId), eq(peerRefs.peerUserId, userId)));
  }

  async insertRef(ref: string, viewerUserId: string, peerUserId: string): Promise<void> {
    await this.db.insert(peerRefs).values({ ref, viewerUserId, peerUserId }).onConflictDoNothing();
  }

  /** 보는 사람이 가진 ref가 가리키는 상대. 남의 ref나 없는 ref는 같은 undefined (있는지 알 수 없다). */
  async peerOfRef(ref: string, viewerUserId: string): Promise<string | undefined> {
    const rows = await this.db.select({ p: peerRefs.peerUserId }).from(peerRefs).where(and(eq(peerRefs.ref, ref), eq(peerRefs.viewerUserId, viewerUserId))).limit(1);
    return rows[0]?.p;
  }
}
