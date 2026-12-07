import { describe, expect, it } from "vitest";
import { ConnectorError } from "../core/errors";
import { kstStartMs } from "../core/kst";
import { makeCtx } from "../core/testing";
import type { SearchInput } from "../core/types";
import { createTransportTimetable, fixtureTimetableSource, transportTimetable, unconfiguredTimetableSource } from "./index";
import type { TimetableSource } from "./index";

const ctx = makeCtx();
const input = (c: SearchInput["constraints"], extra: Partial<SearchInput> = {}): SearchInput => ({
  kind: "train",
  constraints: { depStation: "서울", arrStation: "부산", date: "2026-12-12", ...c },
  ...extra,
});

describe("transport-timetable 검색 (녹화한 목 시간표)", () => {
  it("서울 부산 토요일: 시안의 열차 셋(08:00, 08:30, 09:00)이 출발 순으로 들어 있다", async () => {
    const all = await transportTimetable.search(input({}, { limit: 50 }), ctx);
    expect(all.length).toBeGreaterThan(3);
    expect(all.map((c) => c.train?.depAtMs)).toEqual(all.map((c) => c.train?.depAtMs ?? 0).sort((a, b) => a - b));
    const found = (await transportTimetable.search(input({ time: "08:00" }, { limit: 50 }), ctx)).filter((c) => (c.train?.depAtMs ?? 0) <= (kstStartMs("2026-12-12", "09:00") ?? 0));
    expect(found.map((c) => c.train && [c.train.depAtMs, c.train.arrAtMs])).toEqual([
      [kstStartMs("2026-12-12", "08:00"), kstStartMs("2026-12-12", "10:40")],
      [kstStartMs("2026-12-12", "08:30"), kstStartMs("2026-12-12", "11:05")],
      [kstStartMs("2026-12-12", "09:00"), kstStartMs("2026-12-12", "11:38")],
    ]);
    expect(found[0]?.train?.trainType).toBe("KTX");
    expect(found[0]?.priceAokrw).toBeUndefined();
    expect(found[0]?.fields["depTime"]).toEqual({ source: "transport-timetable", text: "08:00" });
    expect(Object.keys(found[0]?.fields ?? {}).sort()).toEqual(["arrStation", "arrTime", "depStation", "depTime", "trainType"]);
  });
  it("출발 이후 시각, 도착 상한, limit", async () => {
    const after = await transportTimetable.search(input({ time: "21:00" }, { limit: 50 }), ctx);
    expect(after.map((c) => c.train?.depAtMs)).toEqual([kstStartMs("2026-12-12", "21:00")]);
    const early = await transportTimetable.search(input({ arriveBy: "08:42" }, { limit: 50 }), ctx);
    expect(early.every((c) => (c.train?.arrAtMs ?? 0) <= (kstStartMs("2026-12-12", "08:42") ?? 0))).toBe(true);
    expect(early).toHaveLength(2);
    expect(await transportTimetable.search(input({}, { limit: 2 }), ctx)).toHaveLength(2);
  });
  it("반대 방향 부산 서울도 하루 종일 있다 (목)", async () => {
    const back = await transportTimetable.search({ kind: "train", constraints: { depStation: "부산", arrStation: "서울", date: "2026-12-12" }, limit: 50 }, ctx);
    expect(back.length).toBeGreaterThan(10);
    expect(back.every((c) => c.train?.depStation === "부산" && c.train.arrStation === "서울")).toBe(true);
  });
  it("없는 구간, 빠진 칸, 다른 심부름 종류는 빈 목록", async () => {
    expect(await transportTimetable.search(input({ arrStation: "대전" }), ctx)).toEqual([]);
    expect(await transportTimetable.search({ kind: "train", constraints: { depStation: "서울" } }, ctx)).toEqual([]);
    expect(await transportTimetable.search({ ...input({}), kind: "order" }, ctx)).toEqual([]);
  });
  it("getOffer는 search의 offerRef를 풀고, 잘못된 ref는 NOT_FOUND", async () => {
    const [first] = await transportTimetable.search(input({}), ctx);
    const offer = await transportTimetable.getOffer(first?.offerRef ?? "", ctx);
    expect(offer.train).toEqual(first?.train);
    await expect(transportTimetable.getOffer("x", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transportTimetable.getOffer("t:서울:부산:2026-12-12:0701", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("같은 입력이면 같은 결과 (결정적)", async () => {
    expect(await transportTimetable.search(input({}), ctx)).toEqual(await transportTimetable.search(input({}), ctx));
  });
});

describe("transport-timetable 소스 실패", () => {
  it("소스가 없으면(키 없음) UNAVAILABLE", async () => {
    const t = createTransportTimetable(unconfiguredTimetableSource);
    await expect(t.search(input({}), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("소스가 던지거나 모양을 어기면 UNAVAILABLE, RATE_LIMITED는 그대로", async () => {
    const boom: TimetableSource = { list: () => Promise.reject(new Error("net")) };
    await expect(createTransportTimetable(boom).search(input({}), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const bad: TimetableSource = { list: () => Promise.resolve([{ depStation: "서울" }]) };
    await expect(createTransportTimetable(bad).search(input({}), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const limited: TimetableSource = { list: () => Promise.reject(new ConnectorError("RATE_LIMITED", "한도", 1000)) };
    await expect(createTransportTimetable(limited).search(input({}), ctx)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterMs: 1000 });
  });
  it("중단 신호가 서면 UNAVAILABLE", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(transportTimetable.search(input({}), { ...ctx, signal: controller.signal })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("소스는 시간 제한 신호를 받는다", async () => {
    let received: AbortSignal | undefined;
    const spy: TimetableSource = { list: (q, signal) => { received = signal; return fixtureTimetableSource.list(q, signal); } };
    await createTransportTimetable(spy).search(input({}), ctx);
    expect(received).toBeDefined();
  });
});
