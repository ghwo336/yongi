import { idleMarket } from "../../../test/agent-market";
import { Logger } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { ConfirmCardSchema, errandRefToBytes32, onchainServiceId } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import type { ChainReader, RouterLog, RouterPayment } from "../chain/chain-reader";
import { CardsService } from "../cards/cards.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "../mocks/mocks.repository";
import { MocksService } from "../mocks/mocks.service";
import { PaymentService } from "../payment/payment.service";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { AgentService } from "./agent.service";
import type { AgentTurnEvent } from "./agent.service";
import type { LlmProvider } from "./llm/llm-provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";
import { buildAgentTools } from "./tools/index";
import { unknownLimits } from "./tools/get-limits.tool";
import { AgentToolRegistry } from "./tools/registry";

const WON = 10n ** 18n;
// 연결 견적의 만료 시각이 해시에 들어가서 시계를 얼린다 (결제 직전 견적 다시 확인이 같은 해시를 받도록)
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ENTRY_POINT = "0x00000000000000000000000000000000000000e7" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const PAYEE = "0x00000000000000000000000000000000000000d4" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
const ENTRY_POINT_ABI = parseAbi(["event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)"]);

/** 점심 시켜 줘 -> 후보 찾기 -> 자세히 -> 초안 카드 -> 확인 -> 서명(목 승인) -> 판정(체인은 가짜 영수증) -> 접수 -> 진행 카드. 체인과 파우치 말고는 실제 모듈이다. */
describe("점심 시켜 줘 끝까지 (실제 Postgres, 녹화 모델, 목 파우치, 가짜 체인 영수증)", () => {
  let t: TestDb;
  const published: ChatEvent[] = [];

  beforeAll(() => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    Logger.overrideLogger(false);
  });
  afterAll(async () => {
    await t.drop();
  });

  it("카드를 누르고 서명이 끝나면 목 가게가 접수하고(목 상태는 Postgres) 진행 카드가 대화에 나간다", async () => {
    t = await createTestDb();
    const userId = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    const clock = { nowMs: (): number => NOW };
    const events = new EventEmitter2();
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    const jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) } as unknown as JobsService;
    const users = { get: async () => ({ yongiName: "꽃순이", species: "flower", serverPaused: false }), walletOf: async () => WALLET, pouchiWalletIdOf: async () => "wallet-1", isServerPaused: async () => false };

    // 체인: 결제는 사용자가 서명한 뒤 체인에 있다 (시험이 그 기록과 영수증을 만든다)
    const payments = new Map<Hex, RouterPayment>();
    const logs: RouterLog[] = [];
    const none: RouterPayment = { payer: WALLET, serviceId: ("0x" + "00".repeat(32)) as Hex, payee: PAYEE, amount: 0n, paidAtMs: 0, status: "none", quoteHash: ("0x" + "00".repeat(32)) as Hex };
    const chain = {
      routerAddress: () => ROUTER,
      routerFromBlock: () => 10n,
      entryPointAddress: () => ENTRY_POINT,
      balance: async () => 100_000n * WON,
      simulate: async () => ({ ok: true }),
      latestBlock: async () => ({ number: 99n, timestampMs: 0 }),
      blockTimestampMs: async () => NOW,
      receipt: async () => ({
        status: "success",
        logs: [
          {
            address: ENTRY_POINT,
            topics: encodeEventTopics({ abi: ENTRY_POINT_ABI, eventName: "UserOperationEvent", args: { userOpHash: keccak256(toBytes("op")), sender: WALLET, paymaster: PAYEE } }),
            data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, true, 1n, 1n]),
          },
        ],
      }),
      router: {
        serviceStatus: async () => ({ active: true, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604800, expiresAtMs: 0, used: 0n, resetAtMs: 0 }),
        payment: async (ref: Hex) => payments.get(ref) ?? none,
        txLogs: async (tx: Hex) => logs.filter((l) => l.txHash === tx),
        logs: async (range: { errandRef?: Hex; names?: readonly string[] }) => logs.filter((l) => l.args["errandRef"] === range.errandRef && (range.names === undefined || range.names.includes(l.name))),
      },
    } as unknown as ChainReader;

    const mocks = new MocksService(chain, jobs, new MocksRepository(t.db), testConfig(), { addressOf: () => PAYEE, refund: async () => ("0x" + "00".repeat(32)) as Hex }, events);
    const connectors = new ConnectorsService(mocks, {} as never, jobs, clock);
    const errands = new ErrandsService(new ErrandsRepository(t.db), events);
    const consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    const cards = new CardsService(consent, users as never, clock);
    const pouchi = new MockPouchiAdapter(clock);
    const actions = new ErrandActionsService(errands, cards, consent, new PaymentService(chain, pouchi), {} as never, connectors, users as never, {} as never, jobs, {} as never, events, clock);

    const registry = new AgentToolRegistry();
    for (const tool of buildAgentTools({ connectors, calendar: {} as never, errands, errandActions: actions, calls: {} as never, market: {} as never, chatPhotos: {} as never, subscriptions: {} as never, writes: {} as never, cards, users: users as never, clock, limits: unknownLimits, cardCooldownMs: 30_000 })) registry.register(tool);
    const llm = new RecordedLlmProvider([
      {
        when: "점심 시켜 줘",
        steps: [
          [{ type: "text", text: "찾아볼게용" }, { type: "tool_call", id: "1", name: "search_services", input: { kind: "order", query: "김밥" } }, { type: "done" }],
          [{ type: "tool_call", id: "2", name: "get_offer", input: { serviceId: "order-mock", offerRef: "gimbap" } }, { type: "done" }],
          [{ type: "tool_call", id: "3", name: "draft_errand", input: { kind: "order", serviceId: "order-mock", offerRef: "gimbap", params: { qty: 2 } } }, { type: "done" }],
          [{ type: "text", text: "카드를 띄웠어용" }, { type: "done" }],
        ],
      },
    ]);
    const agent = new AgentService(connectors, errands, {} as never, {} as never, users as never, {} as never, idleMarket(), {} as never, cards, clock, testConfig(), registry, llm as unknown as LlmProvider, new EventEmitter2());

    // 1. 대화: 카드가 나온다
    const turn: AgentTurnEvent[] = [];
    for await (const e of agent.runTurn(userId, { kind: "user_message", text: "점심 시켜 줘" }, [])) turn.push(e);
    const card = turn.flatMap((e) => (e.type === "card" ? [e.card] : []))[0];
    if (card === undefined || card.consentToken === undefined) throw new Error("확인 카드가 없다");
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card.say).toContain("7,000원");
    const errandId = card.errandId;
    expect(await errands.get(userId, errandId)).toMatchObject({ status: "awaiting_confirm", serviceId: "order-mock", amountAokrw: 7_000n * WON });

    // 2. 카드를 눌렀다: 서명 지시 (견적은 연결에서 다시 받아 맞춰 본다)
    const confirmed = await actions.confirm(userId, errandId, { consentToken: card.consentToken });
    if (confirmed.next !== "sign" || confirmed.step.sign.mode !== "request") throw new Error("서명 지시가 아니다: " + confirmed.next);
    expect(await errands.get(userId, errandId)).toMatchObject({ status: "running", substep: "signing" });

    // 3. 사용자가 지갑에서 승인했고(목 파우치), 체인에 결제가 남았다
    const stored = (await errands.get(userId, errandId)).quote as { quoteHash: Hex };
    const ref = errandRefToBytes32(errandId);
    const tx = keccak256(toBytes("tx-" + errandId));
    const serviceId = onchainServiceId("order-mock");
    payments.set(ref, { payer: WALLET, serviceId, payee: PAYEE, amount: 7_000n * WON, paidAtMs: NOW, status: "paid", quoteHash: stored.quoteHash });
    logs.push({ name: "ErrandPaid", args: { errandRef: ref, payer: WALLET, serviceId, payee: PAYEE, amount: 7_000n * WON, quoteHash: stored.quoteHash }, txHash: tx, logIndex: 1, blockNumber: 42n });
    pouchi.approve(confirmed.step.sign.requestId, tx);

    // 4. 판정 -> 접수(place) -> 진행 카드
    const done = await actions.complete(userId, errandId, { result: { txHash: tx } });
    expect(done.errand).toMatchObject({ status: "waiting_external" });
    const live = published.filter((e) => e.type === "live_card").at(-1);
    expect(live).toMatchObject({ type: "live_card", live: { state: "waiting" } });
    // 목 가게 상태는 Postgres에 있고, 연결이 그 상태에서 진행을 읽는다
    const row = await t.pool.query("select service_id from mock_orders where errand_ref = $1", [errandId]);
    expect(row.rows).toEqual([{ service_id: "order-mock" }]);
    expect(await connectors.status(userId, "order-mock", errandId)).toMatchObject({ substep: "accepted" });
    expect((await errands.getDetail(userId, errandId)).errand).toMatchObject({ status: "waiting_external", substep: "accepted" });
    // 같은 접수를 다시 불러도 목 주문은 하나다
    expect((await t.pool.query("select 1 from mock_orders where errand_ref = $1", [errandId])).rowCount).toBe(1);
  });
});
