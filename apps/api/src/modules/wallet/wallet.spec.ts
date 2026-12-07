import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import type { ChainReader } from "../chain/chain-reader";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import type { UsersService } from "../users/users.service";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const WON = 10n ** 18n;
const NOW = Date.UTC(2026, 11, 1, 8, 24, 0); // KST 12월 1일 오후 5:24
const quote = (title: string, won: bigint) => ({ title, serviceName: "주문 서비스", amountAokrw: (won * WON).toString(), quoteHash: "0x" + "ab".repeat(32), lines: [] });
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");

describe("WalletService (실제 Postgres, 잔액은 가짜 체인)", () => {
  let t: TestDb;
  let userId: string;
  let balance = 54_000n * WON;
  let errands: ErrandsService;
  const events = new EventEmitter2();
  const funded: unknown[] = [];
  events.on(EVENTS.walletFunded, (e) => funded.push(e));
  const chain = { balance: async () => balance } as unknown as ChainReader;
  const users = { walletOf: async () => WALLET } as unknown as UsersService;
  const clock = { nowMs: () => NOW };
  let svc: WalletService;

  beforeAll(async () => {
    t = await createTestDb();
    userId = await insertUser(t.db);
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    svc = new WalletService(chain, errands, users, {} as JobsService, events, clock);
  });
  afterAll(async () => {
    await t.drop();
  });

  async function moneyEvent(id: string, type: "paid" | "refunded", n: number, createdAt: Date): Promise<void> {
    await t.pool.query("insert into errand_events (id, errand_id, type, source, tx_hash, log_index, created_at) values ($1, $2, $3, 'chain', $4, 0, $5)", [uuidv7(), id, type, hash(n), createdAt]);
  }

  it("잔액, 주소, 최근 돈 흐름(결제는 나감, 환불은 들어옴, 최신부터, 서버 글)", async () => {
    const lunch = await insertErrand(t.db, userId, { status: "done", amount: 9_500n * WON, quoteJson: quote("점심, 김밥 외 1개", 9_500n) });
    const old = await insertErrand(t.db, userId, { status: "cancelled", amount: 4_500n * WON, quoteJson: quote("아침 커피 구독", 4_500n) });
    await moneyEvent(old, "paid", 1, new Date(Date.UTC(2026, 10, 28, 1, 0)));
    await moneyEvent(old, "refunded", 2, new Date(Date.UTC(2026, 10, 28, 2, 0)));
    await moneyEvent(lunch, "paid", 3, new Date(Date.UTC(2026, 11, 1, 3, 10)));
    const view = await svc.view(userId);
    expect(view).toMatchObject({ balance: (54_000n * WON).toString(), balanceText: "54,000원", address: WALLET, addressShort: "0x0000…00b2" });
    expect(view.recent).toEqual([
      { title: "점심, 김밥 외 1개", at: "오늘 오후 12:10", amount: "-9,500원", direction: "out", txHash: hash(3) },
      { title: "아침 커피 구독", at: "11월 28일", amount: "+4,500원", direction: "in", txHash: hash(2) },
      { title: "아침 커피 구독", at: "11월 28일", amount: "-4,500원", direction: "out", txHash: hash(1) },
    ]);
    expect(view.faucet).toBeUndefined();
  });

  it("예약 보증금은 '가게 보증금', 구독 회차는 '구독 이름 구독' 제목 (Wallet, PushMore 보드)", async () => {
    const u = await insertUser(t.db);
    const reserve = await insertErrand(t.db, u, { kind: "reservation", status: "running", amount: 20_000n * WON, quoteJson: { ...quote("강남 화로", 20_000n), serviceName: "예약 서비스", payeeLabel: "강남 화로 (예약 서비스)" } });
    const round = await insertErrand(t.db, u, { kind: "subscription_charge", status: "done", amount: 4_500n * WON, quoteJson: { ...quote("아메리카노 1회차", 4_500n), serviceName: "구독 서비스", subscription: { subscriptionId: "s", round: 1, atMs: NOW, nextAtMs: null, label: "아침 커피", productName: "아메리카노" } } });
    await moneyEvent(reserve, "paid", 11, new Date(Date.UTC(2026, 11, 1, 8, 24)));
    await moneyEvent(round, "paid", 12, new Date(Date.UTC(2026, 11, 1, 3, 10)));
    const view = await svc.view(u);
    expect(view.recent.map((r) => r.title).sort()).toEqual(["강남 화로 보증금", "아침 커피 구독"].sort());
  });

  it("남의 돈 흐름은 섞이지 않는다", async () => {
    const other = await insertUser(t.db);
    const view = await new WalletService(chain, errands, { walletOf: async () => WALLET } as unknown as UsersService, {} as JobsService, events, clock).view(other);
    expect(view.recent).toEqual([]);
  });

  it("잔액 부족으로 막힌 심부름이 낼 수 있을 만큼 찼으면 wallet.funded (모자라면 없음)", async () => {
    const u = await insertUser(t.db);
    await insertErrand(t.db, u, { status: "blocked", errorCode: "CHAIN_INSUFFICIENT_FUNDS", amount: 20_000n * WON, quoteJson: quote("보증금", 20_000n) });
    funded.length = 0;
    balance = 12_000n * WON;
    await svc.view(u);
    expect(funded).toEqual([]);
    balance = 62_000n * WON;
    await svc.view(u);
    expect(funded).toEqual([{ userId: u, balance: 62_000n * WON }]);
    balance = 54_000n * WON;
  });

  it("faucet은 호출 방식이 정해지기 전에는 열리지 않는다 (409 SERVICE_UNAVAILABLE), 세션 없으면 401, 읽기는 경로 스키마를 통과", async () => {
    const app = await startApp({ controllers: [WalletController], providers: [{ provide: WalletService, useValue: svc }], imports: [fakeSessionModule({ tok: authUser(userId, WALLET) })] });
    try {
      expect((await app.call("GET", "/wallet")).status).toBe(401);
      expect((await callRoute(app, API_ROUTES.walletGet, { token: "tok" })).data.balanceText).toBe("54,000원");
      const res = await app.call("POST", "/wallet/faucet", { token: "tok" });
      expect(res.status).toBe(409);
      expect(res.json).toMatchObject({ error: { code: "SERVICE_UNAVAILABLE" } });
    } finally {
      await app.close();
    }
  });
});
