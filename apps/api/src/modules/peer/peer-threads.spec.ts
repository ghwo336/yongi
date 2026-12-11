import { EventEmitter2 } from "@nestjs/event-emitter";
import { Module } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { Address, PeerEvent, PeerTemplateId, PeerThreadStatus } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { waitFor } from "../../../test/wait";
import { APP_CONFIG } from "../../config/config";
import { DB } from "../../db/db.module";
import { UsersService } from "../users/users.service";
import { PAGE_SIZE, pageOf, sortThreads, tabOf, threadTitle } from "./peer-views";
import type { PeerTemplate, PeerThreadFacts } from "./peer-template";
import { PeerController } from "./peer.controller";
import { PeerFeed } from "./peer-feed";
import { PeerRepository } from "./peer.repository";
import { PeerService } from "./peer.service";

describe("peer-views (순수)", () => {
  it("탭: 진행 중은 talking, needs_you, trading, checking / 끝남은 sold, bought, mismatch, closed, refunded (DR-93, DR-97)", () => {
    expect((["talking", "haggling", "needs_you", "trading", "checking", "sold", "bought", "mismatch", "closed", "refunded"] as PeerThreadStatus[]).map(tabOf)).toEqual(["live", "live", "live", "live", "live", "done", "done", "done", "done", "done"]);
  });
  it("제목 줄은 만날 곳이 있으면 ' · {만날 곳}', 없으면 이름만", () => {
    expect(threadTitle("에어팟", "합정역")).toBe("에어팟 · 합정역");
    expect(threadTitle("에어팟", undefined)).toBe("에어팟");
    expect(threadTitle("에어팟", "  ")).toBe("에어팟");
  });
  it("정렬: 내 확인 필요 먼저, 그다음 최근 순", () => {
    const base = { errandId: "e", kind: "market", kindLabel: "", role: "x", theirs: { name: "n", species: "star" }, title: "", dateLabel: "" } as const;
    const v = (id: string, status: PeerThreadStatus, updatedAtMs: number) => ({ ...base, id, status, updatedAtMs });
    expect(sortThreads([v("a", "talking", 3), v("b", "needs_you", 1), v("c", "talking", 5), v("d", "needs_you", 2)]).map((x) => x.id)).toEqual(["d", "b", "c", "a"]);
  });
  it("쪽 나누기: 20개씩, 커서는 건너뛸 개수, 잘못된 커서는 처음부터", () => {
    const items = Array.from({ length: 45 }, (_v, i) => i);
    const first = pageOf(items, undefined);
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(first.nextCursor).toBe("20");
    const second = pageOf(items, first.nextCursor);
    expect(second.items[0]).toBe(20);
    expect(pageOf(items, second.nextCursor)).toEqual({ items: items.slice(40) });
    expect(pageOf(items, "abc").items[0]).toBe(0);
    expect(pageOf(items, "-5").items[0]).toBe(0);
  });
});

/** 응답 스키마가 템플릿 id를 market만 받아서 이름은 market (이 시험에서는 가짜 템플릿이 그 자리에 선다) */
const FAKE = "market" as PeerTemplateId;
const W = (n: number): Address => ("0x00000000000000000000000000000000000000" + String(30 + n)) as Address; // verify-allow: R10 시험용 가짜 주소

describe("용이끼리 탭 경로와 스트림 (실제 Postgres, 가짜 템플릿)", () => {
  let t: TestDb;
  let app: TestApp;
  let svc: PeerService;
  let repo: PeerRepository;
  let a: string;
  let b: string;
  let stranger: string;
  /** 이야기마다 새 심부름 (한 심부름이 여러 이야기에 있으면 상태 사건이 다 간다). 이야기 id -> [a의 심부름, b의 심부름] */
  const errands = new Map<string, readonly [string, string]>();
  let errandA = "";
  let errandB = "";
  const refsByUser = new Map<string, string[]>();
  const factsByKey = new Map<string, PeerThreadFacts>();
  const fakeUsers = {
    get: async (id: string) => ({ id }),
    getMe: async (id: string) => ({ user: { yongiName: "용이" + id.slice(0, 4), species: "star" }, identity: { verified: true } }),
    peerProfile: async (id: string) => ({ yongiName: "용이" + id.slice(0, 4), species: "star", verified: true }),
  };
  const members = new Map<string, readonly [string, string]>();
  const template: PeerTemplate = {
    id: FAKE,
    kinds: ["sell", "buy"],
    counterpart: "match",
    consent: "시험",
    shareable: [],
    secrets: [],
    agreement: "시험",
    money: "none",
    afterwards: "시험",
    reputationOf: async () => ({ deals: 0, stars: null, noShows: 0, verified: false }),
    participantsOf: async (refId) => members.get(refId),
    threadRefsOf: async (userId) => refsByUser.get(userId) ?? [],
    factsOf: async (refId, userId) => factsByKey.get(refId + ":" + userId),
  };

  function facts(viewerErrandId: string, status: PeerThreadStatus, title: string, place?: string): PeerThreadFacts {
    return {
      viewerErrandId,
      role: "seller",
      theirs: { name: "별용이", species: "star" },
      status,
      kindLabel: "시험 · 파는 중",
      itemTitle: title,
      ...(place === undefined ? {} : { place }),
      summary: { title, tag: "시험 · 내가 파는 중", lines: [{ label: "공개 가격", value: "1,000원" }], privateNote: "내 최저가는 상대 용이에게 보이지 않아요" },
    };
  }

  /** a와 b 사이 이야기를 열고, 두 사람의 재료를 정한다. */
  async function open(refId: string, status: PeerThreadStatus, title: string, place?: string): Promise<string> {
    errandA = await insertErrand(t.db, a, { kind: "sell" });
    errandB = await insertErrand(t.db, b, { kind: "buy" });
    const th = await svc.openThread({ template: FAKE, refId, errandIds: [errandA, errandB] });
    members.set(refId, [a, b]);
    refsByUser.set(a, [...(refsByUser.get(a) ?? []), refId]);
    refsByUser.set(b, [...(refsByUser.get(b) ?? []), refId]);
    factsByKey.set(refId + ":" + a, facts(errandA, status, title, place));
    factsByKey.set(refId + ":" + b, { ...facts(errandB, status, title, place), role: "buyer" });
    errands.set(th.id, [errandA, errandB]);
    return th.id;
  }

  beforeAll(async () => {
    t = await createTestDb();
    [a, b, stranger] = [await insertUser(t.db), await insertUser(t.db), await insertUser(t.db)] as [string, string, string];
    repo = new PeerRepository(t.db);
    svc = new PeerService(repo, fakeUsers as unknown as UsersService, new EventEmitter2(), testConfig());
    svc.register(template);
    @Module({
      controllers: [PeerController],
      providers: [
        { provide: DB, useValue: t.db },
        { provide: APP_CONFIG, useValue: testConfig() },
        { provide: PeerService, useValue: svc },
        { provide: PeerFeed, useValue: new PeerFeed(svc, repo, testConfig()) },
        { provide: UsersService, useValue: fakeUsers },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
      ],
    })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ ta: authUser(a, W(0)), tb: authUser(b, W(1)), ts: authUser(stranger, W(2)) })] });
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    expect((await app.call("GET", "/peer/threads")).status).toBe(401);
    expect((await app.call("GET", "/peer/threads/x")).status).toBe(401);
    expect((await app.call("GET", "/peer/stream")).status).toBe(401);
  });

  it("목록: 진행 중은 내 확인 필요 먼저, 그다음 최근 순. 끝난 것은 끝남 탭. 내 눈으로 본 마지막 말, 제목 줄에 만날 곳", async () => {
    const talking = await open("r-talk", "talking", "에어팟", "합정역");
    const needs = await open("r-needs", "needs_you", "아이패드");
    const done = await open("r-done", "sold", "스위치", "연남동");
    const of = (id: string): readonly [string, string] => errands.get(id) as readonly [string, string];
    await svc.say(needs, { errandId: of(needs)[1], role: "yongi" }, "42만 원에 할게요.");
    await svc.say(talking, { errandId: of(talking)[1], role: "yongi" }, "합정역 괜찮을까요?");
    await svc.say(talking, { errandId: of(talking)[0], role: "yongi" }, "네 좋아요.");
    await svc.say(done, { errandId: of(done)[0], role: "yongi" }, "감사합니다.");
    const live = (await callRoute(app, API_ROUTES.peerThreadsList, { token: "ta" })).data;
    expect(live.threads.map((x) => x.id)).toEqual([needs, talking]);
    expect(live.needsYou).toBe(true);
    expect(live.threads[1]).toMatchObject({ title: "에어팟 · 합정역", lastMessage: { from: "mine", text: "네 좋아요." }, status: "talking", errandId: of(talking)[0], dateLabel: "오늘" });
    expect(live.threads[0]?.title).toBe("아이패드");
    expect(live.threads[0]?.lastMessage?.from).toBe("theirs"); // 보는 사람(a) 눈으로 b 쪽 말은 theirs
    const done_ = (await callRoute(app, API_ROUTES.peerThreadsList, { token: "ta", query: { status: "done" } })).data;
    expect(done_.threads.map((x) => x.id)).toEqual([done]);
    expect(done_.needsYou).toBe(true); // 점은 탭과 상관없이 진행 중에 확인할 것이 있나
    const mine = (await callRoute(app, API_ROUTES.peerThreadsList, { token: "tb" })).data;
    expect(mine.threads.find((x) => x.id === needs)?.lastMessage?.from).toBe("mine");
    expect(mine.threads[0]?.role).toBe("buyer");
  });

  it("내가 참여하지 않은 사람의 목록은 비어 있고, 잘못된 탭은 400", async () => {
    expect((await callRoute(app, API_ROUTES.peerThreadsList, { token: "ts" })).data).toEqual({ threads: [], needsYou: false });
    expect((await app.call("GET", "/peer/threads?status=all", { token: "ta" })).status).toBe(400);
  });

  it("이야기: 요약 칸과 오래된 것부터의 말. 남의 이야기와 없는 이야기는 같은 404", async () => {
    const id = await open("r-detail", "talking", "에어팟", "합정역");
    await svc.say(id, { errandId: errandB, role: "yongi" }, "첫째");
    await svc.say(id, { errandId: errandA, role: "yongi" }, "둘째");
    await svc.say(id, { errandId: null, role: "system" }, "가격이 맞았어요");
    const detail = (await callRoute(app, API_ROUTES.peerThreadGet, { token: "ta", params: { id } })).data;
    expect(detail.messages.map((m) => [m.from, m.text])).toEqual([["theirs", "첫째"], ["mine", "둘째"], ["system", "가격이 맞았어요"]]);
    expect(detail.summary.lines).toEqual([{ label: "공개 가격", value: "1,000원" }]);
    expect(detail.thread.id).toBe(id);
    const asB = (await callRoute(app, API_ROUTES.peerThreadGet, { token: "tb", params: { id } })).data;
    expect(asB.messages.map((m) => m.from)).toEqual(["mine", "theirs", "system"]);
    const foreign = await app.call("GET", "/peer/threads/" + id, { token: "ts" });
    const unknown = await app.call("GET", "/peer/threads/00000000-0000-7000-8000-000000000000", { token: "ts" });
    expect(foreign.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(foreign.json).toEqual(unknown.json);
  });

  it("막기가 걸리면 양쪽 목록과 상세에서 사라진다 (어느 쪽도 막혔다고 알리지 않는다)", async () => {
    const id = await open("r-block", "talking", "막힘", "합정역");
    await svc.block(a, b);
    expect((await callRoute(app, API_ROUTES.peerThreadsList, { token: "ta" })).data.threads.some((x) => x.id === id)).toBe(false);
    expect((await callRoute(app, API_ROUTES.peerThreadsList, { token: "tb" })).data.threads.some((x) => x.id === id)).toBe(false);
    expect((await app.call("GET", "/peer/threads/" + id, { token: "tb" })).status).toBe(404);
    await svc.unblock(a, b);
  });

  it("실시간: 줄이 적히면 연결한 참여자에게 그 사람의 눈으로 본 말과 상태가 간다. 남은 받지 않는다", async () => {
    const id = await open("r-live", "needs_you", "에어팟", "합정역");
    const feed = new PeerFeed(svc, repo, testConfig());
    const got: Record<string, PeerEvent[]> = { a: [], b: [], s: [] };
    const off = [a, b, stranger].map((u, i) => feed.subscribe(u, { send: (e) => (got[["a", "b", "s"][i] as string] as PeerEvent[]).push(e), close: () => undefined }));
    await svc.say(id, { errandId: errandB, role: "yongi" }, "그럼 42만 원에 할게요.");
    const line = (await repo.lines(id)).at(-1) as { id: string };
    await feed.handleLine({ threadId: id, lineId: line.id });
    expect(got["a"]).toEqual([{ threadId: id, message: expect.objectContaining({ id: line.id, from: "theirs", text: "그럼 42만 원에 할게요." }), status: "needs_you" }]);
    expect(got["b"]?.[0]?.message?.from).toBe("mine");
    expect(got["s"]).toEqual([]);
    off.forEach((fn) => fn());
    expect(feed.connections(a)).toBe(0);
  });

  it("실시간: 심부름 상태가 바뀌면 그 이야기의 참여자에게 지금 상태만 간다. 이야기와 상관없는 심부름은 아무것도 안 보낸다", async () => {
    const id = await open("r-status", "talking", "에어팟");
    const feed = new PeerFeed(svc, repo, testConfig());
    const got: PeerEvent[] = [];
    feed.subscribe(a, { send: (e) => got.push(e), close: () => undefined });
    factsByKey.set("r-status:" + a, facts(errandA, "needs_you", "에어팟"));
    await feed.handleErrand(errandA);
    expect(got).toEqual([{ threadId: id, status: "needs_you" }]);
    got.length = 0;
    await feed.handleErrand(await insertErrand(t.db, stranger, { kind: "sell" }));
    expect(got).toEqual([]);
  });

  it("다른 프로세스에서 적힌 줄도 알림으로 받아 보낸다 (LISTEN/NOTIFY)", async () => {
    const id = await open("r-cross", "talking", "에어팟");
    const worker = new PeerFeed(svc, repo, testConfig({ databaseUrl: t.url })); // 줄을 적은 프로세스
    const server = new PeerFeed(svc, repo, testConfig({ databaseUrl: t.url })); // 앱이 붙어 있는 프로세스
    await server.onModuleInit();
    try {
      const got: PeerEvent[] = [];
      server.subscribe(a, { send: (e) => got.push(e), close: () => undefined });
      await svc.say(id, { errandId: errandB, role: "yongi" }, "다른 프로세스 말");
      const line = (await repo.lines(id)).at(-1) as { id: string };
      await worker.handleLine({ threadId: id, lineId: line.id });
      await waitFor(() => got.length === 1);
      expect(got[0]?.message).toMatchObject({ from: "theirs", text: "다른 프로세스 말" });
    } finally {
      await server.onModuleDestroy();
    }
  });
});
