import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { agents, pouchiAccounts } from "../../db/schema";

export type AgentRow = typeof agents.$inferSelect;

@Injectable()
export class AgentsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(userId: string): Promise<AgentRow | undefined> {
    const [row] = await this.db.select().from(agents).where(eq(agents.userId, userId));
    return row;
  }

  /** 파우치 지갑 id (서명 요청을 받을 지갑). 없으면 undefined. */
  async pouchiWalletId(userId: string): Promise<string | undefined> {
    return (await this.pouchiTarget(userId))?.walletId;
  }

  /** 서명 요청을 받을 지갑 id와 로그인한 앱 ID. */
  async pouchiTarget(userId: string): Promise<{ walletId: string; appId?: string } | undefined> {
    const [row] = await this.db.select({ walletId: pouchiAccounts.walletId, appId: pouchiAccounts.appId }).from(pouchiAccounts).where(eq(pouchiAccounts.userId, userId));
    return row === undefined ? undefined : { walletId: row.walletId, ...(row.appId === null ? {} : { appId: row.appId }) };
  }

  /** 행이 없을 때만 만든다 (처음 로그인). */
  async insertIfMissing(userId: string, walletAddress: string): Promise<void> {
    await this.db.insert(agents).values({ userId, walletAddress }).onConflictDoNothing();
  }

  async update(userId: string, patch: Partial<Pick<AgentRow, "agentIds" | "boundRouter" | "limitSet" | "paused">>): Promise<void> {
    await this.db.update(agents).set(patch).where(eq(agents.userId, userId));
  }

  async remove(userId: string): Promise<void> {
    await this.db.delete(agents).where(eq(agents.userId, userId));
  }
}
