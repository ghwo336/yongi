import { Module } from "@nestjs/common";
import { API_ROUTES, AppError } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { jpegWithGps } from "../../../test/market-kit";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { MarketController } from "./market.controller";
import { MarketService } from "./market.service";

const W = ("0x" + "00".repeat(19) + "b7") as Address;
const deal = { id: "d1", role: "buyer", status: "proposed", listing: { id: "l1", errandId: "e1", title: "에어팟", body: "", photos: [], priceShown: "95000000000000000000000", area: "합정", slots: [], status: "matched" }, peer: { yongiName: "꽃용이", species: "flower", reputation: { deals: 0, stars: null, noShows: 0, verified: true } }, peerRef: "pr_x", errandId: "eb1", lines: [] };

describe("market 경로 (가짜 서비스)", () => {
  let app: TestApp;
  const seen: Array<[string, unknown[]]> = [];
  const record = (name: string, result: unknown) => async (...args: unknown[]) => {
    seen.push([name, args]);
    if (result instanceof Error) throw result;
    return result;
  };

  beforeAll(async () => {
    const fake = {
      uploadPhoto: async (userId: string, bytes: Buffer) => {
        seen.push(["uploadPhoto", [userId, bytes.length]]);
        if (bytes.length < 10) throw new AppError("MARKET_PHOTO_INVALID", "작다");
        return { id: "p1", url: "https://photos.test/p1", w: 640, h: 480 };
      },
      getListing: record("getListing", deal.listing),
      patchListing: record("patchListing", deal.listing),
      withdrawListing: record("withdrawListing", undefined),
      withdrawWant: record("withdrawWant", undefined),
      mine: record("mine", { listings: [], wants: [], deals: [] }),
      getDeal: record("getDeal", deal),
      handed: record("handed", deal),
      received: record("received", deal),
      notReceived: record("notReceived", deal),
      notMet: record("notMet", deal),
      dispute: record("dispute", new AppError("MARKET_DISPUTE_CLOSED", "3일 지남")),
      rate: record("rate", undefined),
      myReputation: record("myReputation", { deals: 1, stars: 4.5, noShows: 0, verified: true }),
    };
    @Module({ controllers: [MarketController], providers: [{ provide: MarketService, useValue: fake }] })
    class TestMarketModule {}
    app = await startApp({ imports: [TestMarketModule, fakeSessionModule({ tok: authUser("u1", W) })] });
  });
  afterAll(async () => {
    await app.close();
  });

  it("세션이 없으면 모든 경로가 401", async () => {
    for (const [method, path] of [["GET", "/market/mine"], ["GET", "/market/listings/x"], ["POST", "/market/deals/x/handed"], ["GET", "/market/me/reputation"], ["POST", "/market/photos"]] as const) {
      expect((await app.call(method, path)).status, method + " " + path).toBe(401);
    }
  });

  it("사진: multipart file 하나를 받아 PhotoRef를 돌려준다. 파일이 없으면 MARKET_PHOTO_INVALID", async () => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(jpegWithGps())], { type: "image/jpeg" }), "a.jpg");
    const res = await fetch(app.url + "/api/market/photos", { method: "POST", headers: { authorization: "Bearer tok" }, body: form });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "p1", url: "https://photos.test/p1", w: 640, h: 480 });
    expect(seen.find(([n]) => n === "uploadPhoto")?.[1][0]).toBe("u1");
    const empty = await fetch(app.url + "/api/market/photos", { method: "POST", headers: { authorization: "Bearer tok" }, body: new FormData() });
    expect(empty.status).toBeGreaterThanOrEqual(400);
    expect(((await empty.json()) as { error: { code: string } }).error.code).toBe("MARKET_PHOTO_INVALID");
  });

  it("목록, 상세, 평판은 서비스 값을 그대로 (응답은 shared 스키마로 검사된다)", async () => {
    await callRoute(app, API_ROUTES.marketMine, { token: "tok" });
    await callRoute(app, API_ROUTES.marketListingGet, { token: "tok", params: { id: "l1" } });
    await callRoute(app, API_ROUTES.marketDealGet, { token: "tok", params: { id: "d1" } });
    const rep = await callRoute(app, API_ROUTES.marketReputation, { token: "tok" });
    expect(rep.data).toEqual({ deals: 1, stars: 4.5, noShows: 0, verified: true });
  });

  it("매물 고치기: 금액 문자열을 bigint로 바꿔 서비스에 넘긴다", async () => {
    await callRoute(app, API_ROUTES.marketListingPatch, { token: "tok", params: { id: "l1" }, body: { priceShown: "95000000000000000000000", floor: "80000000000000000000000", title: "새 제목" } });
    const call = seen.filter(([n]) => n === "patchListing").at(-1);
    expect(call?.[1]).toEqual(["u1", "l1", { title: "새 제목", priceShown: 95_000n * 10n ** 18n, floor: 80_000n * 10n ** 18n }]);
    const bad = await app.call("PATCH", "/market/listings/l1", { token: "tok", body: { priceShown: "95.5" } });
    expect(bad.status).toBe(400);
  });

  it("건넸어, 받았어, 못 받았어, 별점, 내리기는 사용자를 함께 넘긴다. 이의는 서비스 오류 코드를 그대로 낸다", async () => {
    await callRoute(app, API_ROUTES.marketDealHanded, { token: "tok", params: { id: "d1" } });
    await callRoute(app, API_ROUTES.marketDealReceived, { token: "tok", params: { id: "d1" } });
    await callRoute(app, API_ROUTES.marketDealNotReceived, { token: "tok", params: { id: "d1" } });
    await callRoute(app, API_ROUTES.marketDealRate, { token: "tok", params: { id: "d1" }, body: { stars: 5 } });
    await callRoute(app, API_ROUTES.marketListingWithdraw, { token: "tok", params: { id: "l1" } });
    await callRoute(app, API_ROUTES.marketWantWithdraw, { token: "tok", params: { id: "w1" } });
    expect(seen.filter(([n]) => ["handed", "received", "notReceived", "rate", "withdrawListing", "withdrawWant"].includes(n)).map(([n, a]) => [n, a[0]])).toEqual([
      ["handed", "u1"], ["received", "u1"], ["notReceived", "u1"], ["rate", "u1"], ["withdrawListing", "u1"], ["withdrawWant", "u1"],
    ]);
    // 판매자 못 만났어 (Y-40): 사용자, 거래, 선택을 서비스에 넘기고 모르는 선택은 400
    await callRoute(app, API_ROUTES.marketDealNotMet, { token: "tok", params: { id: "d1" }, body: { choice: "cancel", round: 1 } });
    expect(seen.filter(([n]) => n === "notMet").map(([, a]) => a)).toEqual([["u1", "d1", "cancel", 1]]);
    expect((await app.call("POST", "/market/deals/d1/not-met", { token: "tok", body: { choice: "dispute", round: 0 } })).status).toBe(400);
    expect((await app.call("POST", "/market/deals/d1/not-met", { token: "tok", body: {} })).status).toBe(400);
    const closed = await app.call("POST", "/market/deals/d1/dispute", { token: "tok", body: { reason: "broken" } });
    expect(closed.status).toBeGreaterThanOrEqual(400);
    expect((closed.json as { error: { code: string } }).error.code).toBe("MARKET_DISPUTE_CLOSED");
    expect((await app.call("POST", "/market/deals/d1/rate", { token: "tok", body: { stars: 6 } })).status).toBe(400);
    expect((await app.call("POST", "/market/deals/d1/dispute", { token: "tok", body: { reason: "nope" } })).status).toBe(400);
  });
});
