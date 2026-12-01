import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { mockOrders, mockSwitches } from "../../db/schema";

/** 쿼리만 (structure.md). 목 스위치와 목 진행 상태. */
@Injectable()
export class MocksRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findSwitches(serviceId: string): Promise<unknown> {
    const [row] = await this.db.select().from(mockSwitches).where(eq(mockSwitches.serviceId, serviceId));
    return row?.switchesJson ?? null;
  }

  async saveSwitches(serviceId: string, value: unknown): Promise<void> {
    await this.db
      .insert(mockSwitches)
      .values({ serviceId, switchesJson: value })
      .onConflictDoUpdate({ target: mockSwitches.serviceId, set: { switchesJson: value, updatedAt: sql`now()` } });
  }

  async findState(serviceId: string, errandRef: string): Promise<unknown> {
    const [row] = await this.db.select().from(mockOrders).where(and(eq(mockOrders.serviceId, serviceId), eq(mockOrders.errandRef, errandRef)));
    return row?.payloadJson ?? null;
  }

  async saveState(serviceId: string, errandRef: string, value: unknown): Promise<void> {
    await this.db
      .insert(mockOrders)
      .values({ serviceId, errandRef, payloadJson: value })
      .onConflictDoUpdate({ target: [mockOrders.serviceId, mockOrders.errandRef], set: { payloadJson: value, updatedAt: sql`now()` } });
  }
}
