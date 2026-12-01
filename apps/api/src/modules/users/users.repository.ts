import { Inject, Injectable } from "@nestjs/common";
import { eq, sql, TransactionRollbackError } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { pouchiAccounts, users } from "../../db/schema";

export type UserRow = typeof users.$inferSelect;
export type PouchiAccountRow = typeof pouchiAccounts.$inferSelect;

@Injectable()
export class UsersRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findUser(userId: string): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(eq(users.id, userId));
    return row;
  }

  async findAccountByWallet(walletAddress: string): Promise<PouchiAccountRow | undefined> {
    const [row] = await this.db.select().from(pouchiAccounts).where(eq(pouchiAccounts.walletAddress, walletAddress));
    return row;
  }

  /** 주소의 대소문자와 상관없이 (체인 로그 인자는 소문자, 저장은 체크섬일 수 있다). */
  async findAccountByWalletAnyCase(walletAddress: string): Promise<PouchiAccountRow | undefined> {
    const [row] = await this.db.select().from(pouchiAccounts).where(sql`lower(${pouchiAccounts.walletAddress}) = ${walletAddress.toLowerCase()}`);
    return row;
  }

  async setAppId(userId: string, appId: string): Promise<void> {
    await this.db.update(pouchiAccounts).set({ appId }).where(eq(pouchiAccounts.userId, userId));
  }

  async findAccount(userId: string): Promise<PouchiAccountRow | undefined> {
    const [row] = await this.db.select().from(pouchiAccounts).where(eq(pouchiAccounts.userId, userId));
    return row;
  }

  /** 사용자와 파우치 계정을 함께 만든다. 같은 지갑 주소가 이미 있으면 (동시 가입) 아무것도 남기지 않고 false. */
  async insertWithAccount(user: typeof users.$inferInsert, account: typeof pouchiAccounts.$inferInsert): Promise<boolean> {
    try {
      return await this.db.transaction(async (tx) => {
        await tx.insert(users).values(user);
        const inserted = await tx.insert(pouchiAccounts).values({ ...account, userId: user.id }).onConflictDoNothing().returning({ userId: pouchiAccounts.userId });
        if (inserted.length === 0) tx.rollback();
        return true;
      });
    } catch (e) {
      if (e instanceof TransactionRollbackError) return false;
      throw e;
    }
  }

  async update(userId: string, patch: Partial<Omit<UserRow, "id" | "createdAt">>): Promise<UserRow | undefined> {
    if (Object.keys(patch).length === 0) return this.findUser(userId);
    const [row] = await this.db.update(users).set(patch).where(eq(users.id, userId)).returning();
    return row;
  }

  async remove(userId: string): Promise<void> {
    await this.db.delete(pouchiAccounts).where(eq(pouchiAccounts.userId, userId));
    await this.db.delete(users).where(eq(users.id, userId));
  }
}
