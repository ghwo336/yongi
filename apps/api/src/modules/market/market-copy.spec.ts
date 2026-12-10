import { wonToAokrw } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { PEER_SYSTEM_LINES, PUSH } from "./market-copy";
import { PEER_COPY, kindLabelOf, peerStatusOf } from "./market-peer-facts";

const won = (n: number): bigint => wonToAokrw(BigInt(n));

describe("중고 푸시 글 (DR-44, DR-46)", () => {
  it("제목과 본문이 표와 같다", () => {
    expect(PUSH.match("자전거")).toEqual({ title: "짝을 찾았어요", body: "자전거 거래를 맞춰 보고 있어요." });
    expect(PUSH.question("자전거", "아직 있나요?")).toEqual({ title: "용이가 물어봐요", body: '자전거, 구매자가 "아직 있나요?"라고 물어요. 알려 주면 이어 갈게요.' });
    expect(PUSH.failedPrice()).toEqual({ title: "이번엔 안 맞았어요", body: "가격이 맞지 않아 이번 거래는 접었어요." });
    expect(PUSH.confirmSeller("자전거", won(50_000))).toEqual({ title: "팔래요?", body: "자전거 50,000원에 거래가 맞았어요. 2시간 안에 정해 주세요." });
    expect(PUSH.confirmBuyer()).toEqual({ title: "살래요?", body: "판매자가 확인했어요. 2시간 안에 결제해 주세요." });
    expect(PUSH.failedExpired()).toEqual({ title: "시간이 지났어요", body: "정한 시간이 지나 이번 거래는 접었어요." });
    expect(PUSH.funded(Date.UTC(2026, 11, 7, 3), "합정")).toEqual({ title: "거래가 됐어요", body: "12월 7일 합정에서 만나요." });
    expect(PUSH.funded(Date.UTC(2026, 11, 7, 3), "")).toEqual({ title: "거래가 됐어요", body: "12월 7일 만나요." });
    expect(PUSH.meetSoon("자전거", "합정")).toEqual({ title: "곧 만나요", body: "30분 뒤 합정에서 자전거 거래가 있어요." });
    expect(PUSH.meetNow()).toEqual({ title: "만날 시간이에요", body: '건네면 "건넸어", 받으면 "받았어"를 눌러 주세요.' });
    expect(PUSH.refundedNoShow(won(20_000))).toEqual({ title: "돌려받았어요", body: "판매자가 건네지 않아 20,000원을 돌려받았어요." });
    expect(PUSH.released(won(20_000))).toEqual({ title: "정산됐어요", body: "거래가 끝나 20,000원이 지갑에 들어왔어요." });
    expect(PUSH.disputed()).toEqual({ title: "이의가 들어왔어요", body: "구매자가 이의를 걸었어요. 운영자가 확인할 거예요." });
    expect(PUSH.refundedUnopened(won(20_000))).toEqual({ title: "돌려받았어요", body: "열리지 않은 거래의 20,000원을 돌려받았어요." });
    expect(PUSH.refundedStuck(won(20_000))).toEqual({ title: "돌려받을 거예요", body: "거래가 늦게 열려서, 건넬 기한이 지나면 20,000원을 자동으로 돌려드려요." });
  });

  it("이야기 시스템 줄과 대시가 없다", () => {
    expect(PEER_SYSTEM_LINES.timeMismatch).toBe("만날 시간을 못 맞췄어요");
    expect(PEER_SYSTEM_LINES.agreed).toBe("값과 약속을 맞췄어요");
    expect(PEER_SYSTEM_LINES.expired).toBe("기한이 지났어요");
  });
});

describe("용이끼리 종류 줄 (DR-101)", () => {
  it("환불로 끝난 이야기는 어느 쪽이든 \"중고 · 환불됨\"", () => {
    expect(kindLabelOf("seller", peerStatusOf("seller", "refunded"))).toBe("중고 · 환불됨");
    expect(kindLabelOf("buyer", peerStatusOf("buyer", "refunded"))).toBe("중고 · 환불됨");
    expect(kindLabelOf("buyer", "talking")).toBe("중고 · 사는 중");
  });

  it("종류 줄 상태 글: 안 맞음, 이야기 끝, 환불됨 (DR-104), 요약 역할 꼬리는 그대로", () => {
    expect(kindLabelOf("seller", "mismatch")).toBe("중고 · 안 맞음");
    expect(kindLabelOf("buyer", "closed")).toBe("중고 · 이야기 끝");
    expect(kindLabelOf("seller", "refunded")).toBe("중고 · 환불됨");
    expect(PEER_COPY.tag.seller.deal).toBe("중고 · 내가 팔았음");
  });

  it("기한이 지나 접힌 이야기는 closed (이야기가 끝났어요)", () => {
    expect(peerStatusOf("seller", "failed", "expired")).toBe("closed");
  });
});
