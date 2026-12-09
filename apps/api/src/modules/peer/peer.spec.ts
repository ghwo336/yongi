import { EventEmitter2 } from "@nestjs/event-emitter";
import { Module } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { Address, PeerTemplateId } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { APP_CONFIG } from "../../config/config";
import { DB } from "../../db/db.module";
import { EVENTS } from "../../common/events";
import type { PeerTurnEvent } from "../../common/events";
import { UsersService } from "../users/users.service";
import { MASKED, containsRealName, filterLine } from "./filter-line";
import type { FilteredText } from "./filter-line";
import type { PeerTemplate } from "./peer-template";
import { PeerController } from "./peer.controller";
import { PeerFeed } from "./peer-feed";
import { PeerRepository } from "./peer.repository";
import { PeerService } from "./peer.service";

const FAKE = "fake" as PeerTemplateId; // 가짜 템플릿: peer가 템플릿 이름과 상관없이 도는지 본다
const fakeTemplate: PeerTemplate = {
  id: FAKE,
  kinds: ["sell", "buy"],
  counterpart: "match",
  consent: "시험",
  shareable: ["title"],
  secrets: ["floor"],
  agreement: "시험",
  money: "none",
  afterwards: "시험",
  reputationOf: async () => ({ deals: 2, stars: 4.5, noShows: 0, verified: false }),
  participantsOf: async (refId) => participants.get(refId),
};
/** 가짜 템플릿의 이야기(refId) -> 두 사용자. 시험이 채운 것만 막기를 본다. */
const participants = new Map<string, readonly [string, string]>();

describe("filterLine: 걸러야 하는 말", () => {
  const blocked = [
    "010-1234-5678로 연락 주세요",
    "01012345678",
    "010 1234 5678 입니다",
    "010.1234.5678",
    "공일공 일이삼사 오육칠팔",
    "공 일 공 - 일 이 삼 사 - 오 육 칠 팔",
    "+82 10 1234 5678",
    "https://open.kakao.com/o/abc",
    "www.example.com 보세요",
    "사진은 example.co.kr 에 있어요",
    "me@example.com 으로 보내 주세요",
    "메일 me (at) example.com",
    "카톡 아이디 yongi123",
    "카카오톡으로 얘기해요",
    "텔레그램 yongi_trade",
    "인스타 아이디는 yongi",
    "따로 연락해요",
    "밖에서 직접 연락 주세요",
    "계좌번호 110-123-456789",
    "국민은행 123456 입금해 주세요",
    "입금은 제 계좌로",
    "토스 아이디 yongi",
    "번호 알려 주세요",
    "전화번호 좀",
    // 검토자가 던진 우회 꼴
    "공1공 1234 5678",
    "영1영-일이삼사-오육칠팔",
    "０１０ １２３４ ５６７８",
    "010 - 1 2 3 4 - 5 6 7 8",
    "010ㅡ1234ㅡ5678",
    "010\u200b1234\u200b5678",
    "zero일zero 1234 5678",
    "카카오 yongi123",
    "ㅋㅌ 아이디 yongi",
    "오카 열게요",
    "텔레 아이디 yongi",
    "텔레로 얘기해요",
    "인스타 @yongi_trade",
    "@yongi123 으로 오세요",
    "yongi 골뱅이 naver 닷컴",
    "yongi at naver dot com",
    "yongi(at)gmail.com",
    "내 가게 yongi.shop 에 있어요",
    "yongi.xyz/abc",
    "store.vip 보세요",
    "kko.to/abc",
    "전번 드릴게요",
    "폰번 남겨 주세요",
    "번호 드릴게요",
    "연락처 교환해요",
    "사적으로 연락해요",
    "o1o-1234-5678", "olo-1234-5678", "OLO 1234 5678", "o l o 1 2 3 4 5 6 7 8",
    "O1O 1234 5678", "공일공 1234 5678", "0l0.1234.5678", "0IO-l234-5678", "o1o 일이삼사 오육칠팔", "10-1234-5678", "010 12345678원", "공일공 12345678원", "olo 12345678원", "oiO 12345678원", "3333 01 2345678원", "110 123 456789원",
    "0\ufe0f\u20e31\ufe0f\u20e30\ufe0f\u20e3 1\ufe0f\u20e32\ufe0f\u20e33\ufe0f\u20e34\ufe0f\u20e3 5\ufe0f\u20e36\ufe0f\u20e37\ufe0f\u20e38\ufe0f\u20e3",
    "010\u30021234\u30025678",
    "앞자리 010 뒷자리 1234 5678",
    "k a k a o",
    "ㄱr톡 주세요",
    "ㅋr톡 해요",
    "t e l e g r a m",
  ];
  for (const text of blocked) {
    it("가린다: " + text, () => {
      const r = filterLine(text);
      expect(r.filtered).toBe(true);
      expect(r.text).toBe(MASKED);
    });
  }

  const ok = ["hello 45,000원에 팔아요", "oil 45,000원", "lol 15,000원 깎아주세요", "i 100,000원 ok", "mail 10,000원", "solo 1 30,000원", "10,000,000원", "가격은 45,000원", "olive 3 개 12,000원", "iPhone 15 150,000원", "텔레비전 리모컨도 있어요", "라인업이 좋은 제품이에요", "오카리나 케이스예요", "3.5mm 단자가 있어요", "ver.2 모델이에요", "85,000원에 드릴게요", "1,200,000원짜리예요", "2026년 12월 4일 7시", "케이스 흠집은 어느 정도예요?", "배터리는 3개월 전에 교체했어요", "12월 4일 목요일 저녁 7시에 합정역에서 봐요", "4만 5천원에 팔게요", "구성품은 본체 하나, 케이블 둘이에요", "85% 정도 남았고 2번 떨어뜨렸어요", "사진 3장 올렸어요", "010 모델이고 85000원이에요", "olive 색상 1개 1월 3일", "oil 교체 1 line 2", "이거 a b 포함 3개", "k 와 a 는 다른 모델이에요 o l i"];
  for (const text of ok) {
    it("그대로 둔다: " + text, () => {
      const r = filterLine(text);
      expect(r.filtered).toBe(false);
      expect(r.text).toBe(text);
    });
  }

  it("빈 글은 빈 글이다", () => {
    expect(filterLine("   ")).toEqual({ text: "", filtered: false });
  });
});

describe("PeerService (실제 Postgres)", () => {
  let t: TestDb;
  let svc: PeerService;
  let events: EventEmitter2;
  let repo: PeerRepository;
  const turns: PeerTurnEvent[] = [];
  const fakeUsers = {
    get: async (id: string) => ({ id }),
    getMe: async (id: string) => ({ user: { yongiName: "별용이 " + id.slice(0, 4), species: "star" }, identity: { verified: true } }),
    peerProfile: async (id: string) => ({ yongiName: "별용이 " + id.slice(0, 4), species: "star", verified: true }),
  };

  beforeAll(async () => {
    t = await createTestDb();
    repo = new PeerRepository(t.db);
    events = new EventEmitter2();
    events.on(EVENTS.peerTurn, (e: PeerTurnEvent) => turns.push(e));
    svc = new PeerService(repo, fakeUsers as unknown as UsersService, events, testConfig());
    svc.register(fakeTemplate);
  });
  afterAll(async () => {
    await t.drop();
  });

  async function pair(): Promise<{ u1: string; u2: string; e1: string; e2: string }> {
    const u1 = await insertUser(t.db);
    const u2 = await insertUser(t.db);
    return { u1, u2, e1: await insertErrand(t.db, u1, { kind: "sell" }), e2: await insertErrand(t.db, u2, { kind: "buy" }) };
  }

  it("템플릿은 같은 이름을 두 번 등록할 수 없고, 등록 안 된 템플릿으로 이야기를 열 수 없다", async () => {
    expect(() => svc.register(fakeTemplate)).toThrow(/이미 등록/);
    const { e1, e2 } = await pair();
    await expect(svc.openThread({ template: "market", refId: "x", errandIds: [e1, e2] })).rejects.toThrow(/등록되지 않은/);
  });

  it("openThread는 (템플릿, 참조 id)가 같으면 같은 이야기를 준다", async () => {
    const { e1, e2 } = await pair();
    const a = await svc.openThread({ template: FAKE, refId: "deal-1", errandIds: [e1, e2] });
    const b = await svc.openThread({ template: FAKE, refId: "deal-1", errandIds: [e1, e2] });
    expect(b.id).toBe(a.id);
    expect((await svc.threadByRef(FAKE, "deal-1"))?.id).toBe(a.id);
  });

  it("say: 걸러서 적고(원문 없음), 용이 말이면 상대 차례 사건을 낸다", async () => {
    const { e1, e2 } = await pair();
    const th = await svc.openThread({ template: FAKE, refId: "deal-2", errandIds: [e1, e2] });
    turns.length = 0;
    expect(await svc.say(th.id, { errandId: e1, role: "yongi" }, "케이스 흠집은 어느 정도예요?")).toEqual({ text: "케이스 흠집은 어느 정도예요?", filtered: false });
    expect(turns).toEqual([{ threadId: th.id, template: FAKE, refId: "deal-2", toErrandId: e2 }]);
    const masked = await svc.say(th.id, { errandId: e2, role: "yongi" }, "010-1234-5678 로 전화 주세요");
    expect(masked).toEqual({ text: MASKED, filtered: true });
    expect(turns).toHaveLength(2);
    expect(turns[1]?.toErrandId).toBe(e1);
    // 원문은 DB 어디에도 없다
    const all = await t.pool.query("select text, filtered from peer_lines where thread_id = $1 order by at, id", [th.id]);
    expect(all.rows).toEqual([
      { text: "케이스 흠집은 어느 정도예요?", filtered: false },
      { text: MASKED, filtered: true },
    ]);
    expect(JSON.stringify(all.rows)).not.toContain("1234");
  });

  it("system 줄과 turn:false는 사건을 내지 않는다. 참여하지 않은 심부름은 못 적는다", async () => {
    const { e1, e2 } = await pair();
    const th = await svc.openThread({ template: FAKE, refId: "deal-3", errandIds: [e1, e2] });
    turns.length = 0;
    await svc.say(th.id, { errandId: null, role: "system" }, "가격이 안 맞았어요");
    await svc.say(th.id, { errandId: e1, role: "yongi" }, "안녕하세요", { turn: false });
    expect(turns).toHaveLength(0);
    const { e1: stranger } = await pair();
    await expect(svc.say(th.id, { errandId: stranger, role: "yongi" }, "끼어들기")).rejects.toThrow(/참여한 심부름/);
  });

  it("이미 열린 이야기도 한쪽이 상대를 막으면 말이 끊긴다 (어느 쪽이 막아도, 알리지 않고, 차례도 안 연다)", async () => {
    const { u1, u2, e1, e2 } = await pair();
    participants.set("deal-blk", [u1, u2]);
    const th = await svc.openThread({ template: FAKE, refId: "deal-blk", errandIds: [e1, e2] });
    turns.length = 0;
    await svc.say(th.id, { errandId: e1, role: "yongi" }, "열린 이야기 첫 줄");
    expect(turns).toHaveLength(1);
    await svc.block(u1, u2);
    expect(await svc.isThreadBlocked(th)).toBe(true);
    // 막은 쪽의 용이, 막힌 쪽의 용이, 시스템 줄 모두 적히지 않는다. 결과는 같은 빈 글 (막혔다는 신호가 없다)
    for (const from of [{ errandId: e1, role: "yongi" as const }, { errandId: e2, role: "yongi" as const }, { errandId: null, role: "system" as const }]) {
      expect(await svc.say(th.id, from, "막힌 뒤의 말")).toEqual({ text: "", filtered: false });
    }
    expect(turns).toHaveLength(1);
    expect((await svc.lines(th.id, e2)).map((l) => l.text)).toEqual(["열린 이야기 첫 줄"]);
    // 반대로 막은 경우도 같다, 풀면 다시 이어진다
    await svc.unblock(u1, u2);
    await svc.block(u2, u1);
    expect(await svc.say(th.id, { errandId: e2, role: "yongi" }, "또 막힌 말")).toEqual({ text: "", filtered: false });
    await svc.unblock(u2, u1);
    expect(await svc.say(th.id, { errandId: e2, role: "yongi" }, "풀린 뒤의 말")).toEqual({ text: "풀린 뒤의 말", filtered: false });
  });

  it("참여자를 알려 주지 않는 템플릿은 막기를 보지 않는다 (이름으로 분기하지 않고 템플릿이 준 값만)", async () => {
    const { u1, u2, e1, e2 } = await pair();
    const th = await svc.openThread({ template: FAKE, refId: "deal-unknown", errandIds: [e1, e2] });
    await svc.block(u1, u2);
    expect(await svc.isThreadBlocked(th)).toBe(false);
    expect((await svc.say(th.id, { errandId: e1, role: "yongi" }, "그대로 간다")).text).toBe("그대로 간다");
  });

  it("lines: 보는 심부름 기준으로 mine, theirs, system", async () => {
    const { e1, e2 } = await pair();
    const th = await svc.openThread({ template: FAKE, refId: "deal-4", errandIds: [e1, e2] });
    await svc.say(th.id, { errandId: e1, role: "yongi" }, "하나");
    await svc.say(th.id, { errandId: e2, role: "yongi" }, "둘");
    await svc.say(th.id, { errandId: null, role: "system" }, "셋");
    expect((await svc.lines(th.id, e1)).map((l) => [l.from, l.text])).toEqual([["mine", "하나"], ["theirs", "둘"], ["system", "셋"]]);
    expect((await svc.lines(th.id, e2)).map((l) => l.from)).toEqual(["theirs", "mine", "system"]);
  });

  it("저장소는 걸러진 글 타입만 받는다 (컴파일 시점)", async () => {
    const { e1, e2 } = await pair();
    const th = await svc.openThread({ template: FAKE, refId: "deal-5", errandIds: [e1, e2] });
    // @ts-expect-error 걸러지지 않은 string은 FilteredText가 아니다
    const plain: FilteredText = "그냥 글";
    expect(plain).toBe("그냥 글"); // 위 줄이 타입 오류여야 이 시험 파일이 컴파일된다
    await repo.insertLine({ id: crypto.randomUUID(), threadId: th.id, fromErrandId: e1, role: "yongi", text: filterLine("걸러서 넣기").text, filtered: false });
  });

  it("막기: 어느 쪽이 막아도 서로 막힌 것으로 본다. 자기 자신은 못 막고, 풀 수 있다", async () => {
    const a = await insertUser(t.db);
    const b = await insertUser(t.db);
    expect(await svc.isBlocked(a, b)).toBe(false);
    await svc.block(a, b);
    expect(await svc.isBlocked(a, b)).toBe(true);
    expect(await svc.isBlocked(b, a)).toBe(true);
    await svc.block(a, b); // 두 번 눌러도 같다
    await expect(svc.block(a, a)).rejects.toThrow(/자기 자신/);
    await svc.unblock(a, b);
    expect(await svc.isBlocked(b, a)).toBe(false);
  });

  it("peerView: 용이 이름, 종, 인증, 템플릿 평판만 (실명, 번호, 지갑이 없다)", async () => {
    const u = await insertUser(t.db);
    const view = await svc.peerView(u, FAKE);
    expect(Object.keys(view).sort()).toEqual(["reputation", "species", "yongiName"]);
    expect(view.reputation).toEqual({ deals: 2, stars: 4.5, noShows: 0, verified: true });
  });

  it("account.deleted: 그 사용자의 막기를 지운다 (양쪽 방향)", async () => {
    const a = await insertUser(t.db);
    const b = await insertUser(t.db);
    const c = await insertUser(t.db);
    await svc.block(a, b);
    await svc.block(c, a);
    await svc.onAccountDeleted({ userId: a });
    expect((await t.pool.query("select 1 from peer_blocks where user_id = $1 or blocked_user_id = $1", [a])).rowCount).toBe(0);
  });
});

describe("막기 경로 (GET, POST, DELETE /peer/blocks)", () => {
  let t: TestDb;
  let app: TestApp;
  let users: string[];
  let peerRefs: PeerService;
  const W = (n: number): Address => ("0x00000000000000000000000000000000000000" + String(10 + n)) as Address; // verify-allow: R10 시험용 가짜 주소

  beforeAll(async () => {
    t = await createTestDb();
    users = [await insertUser(t.db), await insertUser(t.db)];
    const fakeUsers = {
      get: async (id: string) => ({ id }),
      getMe: async (id: string) => ({ user: { yongiName: "용이" + id.slice(0, 4), species: "water" }, identity: { verified: true } }),
      peerProfile: async (id: string) => ({ yongiName: "용이" + id.slice(0, 4), species: "water", verified: true }),
    };
    peerRefs = new PeerService(new PeerRepository(t.db), fakeUsers as unknown as UsersService, new EventEmitter2(), testConfig()); // 같은 설정이면 같은 값을 만든다
    @Module({
      controllers: [PeerController],
      providers: [
        { provide: DB, useValue: t.db },
        { provide: APP_CONFIG, useValue: testConfig() },
        PeerRepository,
        PeerService,
        PeerFeed,
        { provide: UsersService, useValue: fakeUsers },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
      ],
    })
    class TestPeerModule {}
    app = await startApp({
      imports: [TestPeerModule, fakeSessionModule({ t0: authUser(users[0] as string, W(0)), t1: authUser(users[1] as string, W(1)) })],
    });
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("추가, 목록, 해제: peerRef로만. 목록에는 PeerView와 peerRef뿐이고 user id가 없다", async () => {
    const me = users[0] as string;
    const other = users[1] as string;
    const ref = await peerRefs.peerRefFor(me, other, "deal-1");
    await callRoute(app, API_ROUTES.peerBlocksAdd, { token: "t0", body: { peerRef: ref } });
    const list = await callRoute(app, API_ROUTES.peerBlocksList, { token: "t0" });
    const blocked = list.data.blocked;
    expect(blocked).toHaveLength(1);
    expect(Object.keys(blocked[0] as object).sort()).toEqual(["peerRef", "reputation", "species", "yongiName"]);
    expect(JSON.stringify(list.data)).not.toContain(other);
    // 목록의 peerRef(맥락이 다른 값)로도 풀린다
    await callRoute(app, API_ROUTES.peerBlocksRemove, { token: "t0", params: { peerRef: (blocked[0] as { peerRef: string }).peerRef } });
    expect((await callRoute(app, API_ROUTES.peerBlocksList, { token: "t0" })).data.blocked).toHaveLength(0);
  });

  it("peerRef는 거래마다 다르고, 같은 거래에서는 같고, 보는 사람 밖에서는 쓸 수 없다", async () => {
    const [a, b] = users as [string, string];
    const r1 = await peerRefs.peerRefFor(a, b, "deal-1");
    const r2 = await peerRefs.peerRefFor(a, b, "deal-2");
    expect(r1).not.toBe(r2);
    expect(await peerRefs.peerRefFor(a, b, "deal-1")).toBe(r1);
    expect(r1).not.toContain(b);
    // 다른 사람(b)이 a의 ref로 막아도 아무 일도 없다 (성공처럼 끝난다)
    const res = await callRoute(app, API_ROUTES.peerBlocksAdd, { token: "t1", body: { peerRef: r1 } });
    expect(res.status).toBe(204);
    expect((await callRoute(app, API_ROUTES.peerBlocksList, { token: "t1" })).data.blocked).toHaveLength(0);
    expect(await peerRefs.isBlocked(a, b)).toBe(false);
  });

  it("없는 peerRef와 남의 peerRef는 같게 끝난다 (사용자가 있는지 알아낼 길이 없다)", async () => {
    const unknown = await app.call("POST", "/peer/blocks", { token: "t0", body: { peerRef: "pr_does_not_exist" } });
    const foreign = await app.call("POST", "/peer/blocks", { token: "t0", body: { peerRef: await peerRefs.peerRefFor(users[1] as string, users[0] as string, "x") } });
    expect(unknown.status).toBe(foreign.status);
    expect(unknown.status).toBe(204);
    expect((await app.call("DELETE", "/peer/blocks/pr_nothing", { token: "t0" })).status).toBe(204);
  });

  it("세션이 없으면 401, user id로는 막을 수 없다 (본문 검사 400)", async () => {
    expect((await app.call("GET", "/peer/blocks")).status).toBe(401);
    const byUser = await app.call("POST", "/peer/blocks", { token: "t0", body: { userId: users[1] as string } });
    expect(byUser.status).toBe(400);
  });
});

describe("containsRealName: 실명을 알리는 말 (best effort)", () => {
  const names = [
    "제 이름은 김철수입니다",
    "제 이름은 김철수",
    "이름은 박민준이에요",
    "내 이름은 이영희야",
    "이름: 최수진",
    "이름이 홍길동이라고 합니다",
    "성함 홍길동",
    "성함은 정다은 입니다",
    "성명 강하늘",
    "본명은 윤서연이에요",
    "실명 임지후",
    "예금주 한지민",
    "받는 분 오세훈 님",
    "보내는 분: 서지안",
    "입금자 신유나입니다",
    "저는 김철수입니다",
    "전 김철수예요",
    "저 홍길동이라고 해요",
    "제가 박민준이라고 합니다",
    "나는 이영희이다",
    "안녕하세요 저는 김철수입니다",
    "반갑습니다 전 홍길동이에요",
    "안녕하세요 제가 박민준이라고 합니다",
    "안녕하세요, 저는 이영희예요",
    "안녕하세요 저는 남궁민수입니다",
    "저 황보지훈이에요",
    "제 이름은　김철수입니다", // 전각 공백
    "제 이름은 김철수님",
    "제 이름은 김철수씨",
    "제 이름은 김철수.",
  ];
  for (const text of names) {
    it("가린다: " + text, () => {
      expect(containsRealName(text), text).toBe(true);
      expect(filterLine(text)).toEqual({ text: MASKED, filtered: true });
    });
  }

  const ordinary = [
    // 평범한 글
    "안녕하세요 에어팟 아직 있나요?",
    "정말 좋아요",
    "최고예요",
    "이름이 이쁘네요",
    "이름이 이쁘다",
    "안녕하세요 노트북입니다",
    "반갑습니다 한정판이에요",
    "안녕하세요 고무줄입니다",
    "안녕하세요 김철수입니다", // 한계: 자기소개 말 없이 이름만 오면 노트북입니다와 구분할 수 없어 잡지 않는다
    "노트북이에요",
    "장난감입니다",
    "한정판입니다",
    "장식품입니다",
    "조립식입니다",
    "고무줄입니다",
    "남은거입니다",
    "수령인 정보는 만나서 드릴게요",
    "받는 분 성함은 나중에",
    "김철수입니다",
    "홍길동이에요",
    "이름은 김치야",
    "이름은 뭐예요?",
    "이름 좀 알려 주세요",
    "성함이 어떻게 되세요?",
    "제 이름은 비밀이에요",
    "받는 분 있나요?",
    "예금주 확인해도 되나요",
    "저는 내일 저녁에 가능합니다",
    "전 괜찮아요",
    "저는 학생입니다",
    "김씨 아저씨가 샀어요",
    // 낱말, 가게, 음식
    "김치",
    "김치입니다",
    "김치찌개 먹었어요",
    "이마트",
    "이마트입니다",
    "이마트에서 샀어요",
    "저는 이마트에서 샀어요",
    "박스",
    "박스 포함 9만원이에요",
    "박스입니다",
    "고구마입니다",
    "이어폰이에요",
    "신라면입니다",
    "상품 이름은 에어팟 프로예요",
    "제품 이름은 아이폰 13입니다",
    "모델명 갤럭시 버즈예요",
    // 장소
    "강남역에서 만나요",
    "정자동입니다",
    "정자동이에요",
    "서울역이에요",
    "여기는 합정역 2번 출구예요",
    "한강공원 앞이에요",
    "서초구입니다",
    // 가격, 숫자, 시간
    "이천원입니다",
    "이만원이에요",
    "삼만원이에요",
    "95,000원이에요",
    "이번주입니다",
    "이번주 토요일이에요",
    "오늘 저녁 7시예요",
    "배송비 3,000원이에요",
    "정가 12만원입니다",
    "최저가입니다",
    "최고가입니다",
    "정품이에요",
    "정말이에요",
    "직거래입니다",
    "택배 거래입니다",
    "상태 좋음입니다",
    "새 상품입니다",
  ];
  for (const text of ordinary) {
    it("그대로 둔다: " + text, () => {
      expect(containsRealName(text), text).toBe(false);
      expect(filterLine(text).filtered, text).toBe(false);
    });
  }

  it("연락처 거르기는 그대로 (실명 거르기가 더해져도 같은 말은 같은 결과)", () => {
    expect(filterLine("010-1234-5678로 연락 주세요").filtered).toBe(true);
    expect(filterLine("케이스 흠집은 어느 정도예요?").filtered).toBe(false);
  });
});
