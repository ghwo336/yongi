import { describe, expect, it } from "vitest";
import { ConnectorError } from "../core/errors";
import { makeCtx, TEST_NOW_MS } from "../core/testing";
import type { CalendarItem, ConnectionHandle } from "../core/types";
import { createGoogleCalendar, googleCalendar } from "./index";

const range = { fromMs: TEST_NOW_MS, toMs: TEST_NOW_MS + 7 * 24 * 60 * 60 * 1000 };
const conn = (over: Partial<ConnectionHandle> = {}): ConnectionHandle => ({
  connectionId: "c1",
  serviceId: "google-calendar",
  accessToken: "test-token",
  expiresAtMs: TEST_NOW_MS + 60_000,
  scopes: ["calendar.readonly"],
  ...over,
});
const item: CalendarItem = {
  idHash: "h1",
  title: { source: "google-calendar", text: "회의" },
  startMs: TEST_NOW_MS,
  endMs: TEST_NOW_MS + 1,
  attendeeCount: 2,
};

describe("google-calendar 뼈대 (OAuth 없음)", () => {
  it("dataSource, 심부름 종류 없음", () => {
    expect(googleCalendar).toMatchObject({ id: "google-calendar", kinds: [], capabilities: ["dataSource"] });
  });
  it("설정이 없으면 읽기를 거절한다 (UNAVAILABLE)", async () => {
    await expect(googleCalendar.read(range, makeCtx({ connection: conn() }))).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("설정이 있어도 연결이 없거나 만료면 AUTH_EXPIRED", async () => {
    const gc = createGoogleCalendar({ fetchItems: () => Promise.resolve([item]) });
    await expect(gc.read(range, makeCtx())).rejects.toMatchObject({ code: "AUTH_EXPIRED" });
    await expect(gc.read(range, makeCtx({ connection: conn({ expiresAtMs: TEST_NOW_MS }) }))).rejects.toMatchObject({ code: "AUTH_EXPIRED" });
  });
  it("읽기 기간이 거꾸로면 거절, 정상이면 설정의 읽기 함수를 토큰과 함께 부른다", async () => {
    let seen: string | undefined;
    const gc = createGoogleCalendar({ fetchItems: (a) => { seen = a.accessToken; return Promise.resolve([item]); } });
    await expect(gc.read({ fromMs: 2, toMs: 1 }, makeCtx({ connection: conn() }))).rejects.toBeInstanceOf(ConnectorError);
    expect(await gc.read(range, makeCtx({ connection: conn() }))).toEqual([item]);
    expect(seen).toBe("test-token");
  });
  it("읽기 함수의 응답이 계약과 다르면 UNAVAILABLE, 던져도 UNAVAILABLE, 신호는 시간 제한을 포함", async () => {
    const bad = createGoogleCalendar({ fetchItems: () => Promise.resolve([{ idHash: "h", title: "문자열" }]) });
    await expect(bad.read(range, makeCtx({ connection: conn() }))).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const boom = createGoogleCalendar({ fetchItems: () => Promise.reject(new Error("net")) });
    await expect(boom.read(range, makeCtx({ connection: conn() }))).rejects.toMatchObject({ code: "UNAVAILABLE" });
    let sig: AbortSignal | undefined;
    const spy = createGoogleCalendar({ fetchItems: (a) => { sig = a.signal; return Promise.resolve([]); } });
    await spy.read(range, makeCtx({ connection: conn() }));
    expect(sig).toBeDefined();
    expect(sig).not.toBe(makeCtx().signal);
  });
});
