import { describe, expect, it } from "vitest";
import { CONSENT_TTL_MS } from "../consent/consent.service";
import { wonToAokrw } from "@yongi/shared";
import type { PhotoRef } from "@yongi/shared";
import { ConfirmCardSchema } from "@yongi/shared";
import type { ErrandRecord } from "./errand-record";
import { buildDealSellerCard, buildPeerTalkLive, buildSellDraftCard, buildWantDraftCard, formatMeetLabel, overlayDealBuyerCard, peerSummaryText } from "./market-cards";

const won = (n: number): bigint => wonToAokrw(BigInt(n));
const errand = (kind: "sell" | "buy"): ErrandRecord => ({ id: "e1", userId: "u1", kind, status: "awaiting_confirm", substep: null, serviceId: null, amountAokrw: null, quote: null, errorCode: null, createdAtMs: 0, signRequestId: null, signRequestIds: [] }) as unknown as ErrandRecord;
const photo: PhotoRef = { id: "p1", url: "https://photos.test/p1", w: 640, h: 480 };

describe("중고 카드 글 (시안 보드 그대로)", () => {
  it("약속 시각 글: 12월 4일 목요일 저녁 7시 (KST)", () => {
    expect(formatMeetLabel(Date.parse("2026-12-04T10:00:00Z"))).toBe("12월 4일 금요일 저녁 7시");
    expect(formatMeetLabel(Date.parse("2026-12-03T10:00:00Z"))).toBe("12월 3일 목요일 저녁 7시");
    expect(formatMeetLabel(Date.parse("2026-12-03T10:30:00Z"))).toBe("12월 3일 목요일 저녁 7시 30분");
    expect(formatMeetLabel(Date.parse("2026-12-03T03:00:00Z"))).toBe("12월 3일 목요일 오후 12시");
    expect(formatMeetLabel(Date.parse("2026-12-03T15:30:00Z"))).toBe("12월 4일 금요일 새벽 12시 30분");
  });

  it("상대 소개 글: 거래 3번, 별점 4.7 / 첫 거래", () => {
    expect(peerSummaryText({ yongiName: "별용이", deals: 3, stars: 4.7, verified: true })).toBe("별용이, 거래 3번, 별점 4.7");
    expect(peerSummaryText({ yongiName: "별용이", deals: 0, stars: null, verified: true })).toBe("별용이, 첫 거래");
    expect(peerSummaryText({ yongiName: "별용이", deals: 2, stars: null, verified: true })).toBe("별용이, 거래 2번");
  });

  it("판매자 성사 카드: 돈 없는 확인(peer), 줄 순서, 방패 글, 버튼. 상대 한계 가격 줄이 없다", () => {
    const card = buildDealSellerCard(errand("sell"), { thumb: photo, title: "에어팟 프로 2세대", priceAokrw: won(85_000), place: "합정역 3번 출구", meetAtMs: Date.parse("2026-12-03T10:00:00Z"), peer: { yongiName: "별용이", deals: 3, stars: 4.7, verified: true } }, "tok", 99);
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card.action).toBe("peer");
    expect(card.say).toBe("살 사람 찾았어용! 이대로 팔까용?");
    expect(card.offer).toEqual({ title: "에어팟 프로 2세대", sub: "별용이와 이야기 끝", icon: "tag" });
    expect(card.lines.map((l) => [l.label, l.value])).toEqual([
      ["파는 가격", "85,000원"],
      ["만나는 곳", "합정역 3번 출구"],
      ["언제", "12월 3일 목요일 저녁 7시"],
      ["사는 사람", "별용이, 거래 3번, 별점 4.7"],
    ]);
    expect(card.lines[0]?.tone).toBe("strong");
    expect(card.notes).toEqual([{ icon: "shield", text: "돈은 건네고 3일이 지나면 들어와요", chain: true }]);
    expect(card.primary).toEqual({ label: "이대로 팔래", action: { do: "confirm" } });
    expect(card.secondary).toEqual({ label: "안 팔래", action: { do: "decline" } });
    expect(card.market).toEqual({ thumb: photo, peerVerified: true });
    expect(card.consentToken).toBe("tok");
    expect(card.expiresAtMs).toBe(99);
  });

  it("구매자 결제 카드: 바탕 결제 카드의 토큰과 확인 동작을 그대로 쓰고 글만 바꾼다", () => {
    const base = ConfirmCardSchema.parse({
      errandId: "e1", action: "pay", variant: "pay", say: "x", lines: [], notes: [],
      primary: { label: "다녀와", action: { do: "confirm" } }, secondary: { label: "바꿀래", action: { do: "focus" } },
      consentToken: "tok-pay", expiresAtMs: 5,
    });
    const card = overlayDealBuyerCard(base, { photos: [photo], title: "에어팟 프로 2세대", priceAokrw: won(85_000), place: "합정역 3번 출구", meetAtMs: Date.parse("2026-12-03T10:00:00Z"), peer: { yongiName: "꽃용이", deals: 12, stars: 4.9, verified: true } });
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card.action).toBe("pay");
    expect(card.consentToken).toBe("tok-pay");
    expect(card.say).toBe("찾았어용! 판매자 용이랑 이야기 끝냈어용. 이걸로 살까용?");
    expect(card.title).toBe("에어팟 프로 2세대");
    expect(card.lines.map((l) => l.label)).toEqual(["사는 가격", "만나는 곳", "언제", "파는 사람"]);
    expect(card.lines[3]?.value).toBe("꽃용이, 거래 12번, 별점 4.9");
    expect(card.notes).toEqual([{ icon: "shield", text: "돈은 받고 3일 동안 마루 체인에 묶여 있어요", chain: true }]);
    expect(card.primary).toEqual({ label: "이걸로 살래", action: { do: "confirm" } });
    expect(card.secondary).toEqual({ label: "안 살래", action: { do: "decline" } });
    expect(card.market).toEqual({ photos: [photo], title: "에어팟 프로 2세대", peerVerified: true });
  });

  it("매물 초안 카드: 최저가는 본인 줄에만, 자물쇠 글, 사진이 10장이면 더하기 칸이 없다", () => {
    const data = { photos: [photo], title: "에어팟 프로 2세대", body: "정품", priceShownAokrw: won(95_000), floorAokrw: won(80_000), area: "합정 근처", slotsLabel: "평일 저녁 7~9시" };
    const card = buildSellDraftCard(errand("sell"), data, "tok", 1);
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card.lines.map((l) => [l.label, l.value])).toEqual([["보여 줄 가격", "95,000원"], ["최저가", "80,000원"], ["만나는 곳", "합정 근처"], ["시간", "평일 저녁 7~9시"]]);
    expect(card.notes).toEqual([{ icon: "lock", text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }]);
    expect(card.market?.canAddPhoto).toBe(true);
    expect(buildSellDraftCard(errand("sell"), { ...data, photos: Array.from({ length: 10 }, (_, i) => ({ ...photo, id: "p" + String(i) })) }, "tok", 1).market?.canAddPhoto).toBe(false);
    expect(card.primary?.label).toBe("올려 줘");
    expect(card.secondary?.label).toBe("고칠래");
  });

  it("구하기 카드: 최고가는 본인 줄에만, 판 밖 안내(info)와 자물쇠 글", () => {
    const card = buildWantDraftCard(errand("buy"), { summary: "에어팟 프로 2세대", conditions: ["정품", "케이스 포함"], ceilingAokrw: won(90_000), area: "합정, 망원" }, "tok", 1);
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card.lines.map((l) => [l.label, l.value])).toEqual([["찾는 것", "에어팟 프로 2세대"], ["최고가", "90,000원"], ["만나는 곳", "합정, 망원"]]);
    expect(card.notes.map((n) => n.icon)).toEqual(["info", "lock"]);
    expect(card.market).toEqual({ title: "에어팟 프로 2세대", conditions: ["정품", "케이스 포함"] });
    expect(card.primary?.label).toBe("걸어 둬");
  });

  it("이야기 진행 카드: waiting, 같은 errandId, 상태 글과 걸러진 줄", () => {
    const live = buildPeerTalkLive(errand("sell"), { dealId: "d1", peerName: "별용이", listingTitle: "에어팟 프로 2세대", lines: [{ from: "theirs", text: "정품 맞나요?", at: 1 }] });
    expect(live).toMatchObject({ errandId: "e1", state: "waiting", icon: "tag", title: "별용이와 이야기 중", sub: "에어팟 프로 2세대" });
    expect(live.market).toEqual({ dealId: "d1", statusLabel: "진행 중", peerName: "별용이", lines: [{ from: "theirs", text: "정품 맞나요?", at: 1 }] });
  });

  it("돈 없는 확인 토큰(peer)은 2시간 유효하다 (판매자 확인 기한과 같다), 다른 동작의 만료는 그대로", () => {
    expect(CONSENT_TTL_MS.peer).toBe(2 * 60 * 60_000);
    expect(CONSENT_TTL_MS.pay).toBe(5 * 60_000);
    expect(CONSENT_TTL_MS.limit).toBe(10 * 60_000);
  });
});
