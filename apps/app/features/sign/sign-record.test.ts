import type { SecureStorage } from "../../lib/session";
import { memoryStorage } from "../../testing/render";
import { SIGN_RECORD_KEY, SIGN_RECORD_MAX, SIGN_RECORD_TIMEOUT_MS, loadSignRecord, markWindowOpened, resetSignRecord, useSignRecord, wasWindowOpened } from "./sign-record";

describe("서명 창을 연 기록", () => {
  it("읽기 전에는 연 적 있음으로 본다 (안전한 쪽)", () => {
    resetSignRecord(memoryStorage());
    expect(wasWindowOpened("a")).toBe(true);
  });

  it("처음 기기: 기록이 비어 있으면 연 적 없음, 남기면 있음", async () => {
    resetSignRecord(memoryStorage());
    await loadSignRecord();
    expect(wasWindowOpened("a")).toBe(false);
    await markWindowOpened("a");
    expect(wasWindowOpened("a")).toBe(true);
    expect(wasWindowOpened("b")).toBe(false);
  });

  it("앱을 다시 켜도 남는다 (저장소에서 읽는다)", async () => {
    const storage = memoryStorage();
    resetSignRecord(storage);
    await markWindowOpened("a");
    resetSignRecord(storage); // 앱 재시작: 메모리만 지운다
    await loadSignRecord();
    expect(wasWindowOpened("a")).toBe(true);
    expect(wasWindowOpened("b")).toBe(false);
  });

  it("깨진 기록, 읽기 실패는 모두 연 적 있음 (lost)", async () => {
    resetSignRecord(memoryStorage({ [SIGN_RECORD_KEY]: "{깨짐" }));
    await loadSignRecord();
    expect(useSignRecord.getState().status).toBe("lost");
    expect(wasWindowOpened("zzz")).toBe(true);
    resetSignRecord({ getItemAsync: async () => Promise.reject(new Error("x")), setItemAsync: async () => undefined, deleteItemAsync: async () => undefined });
    await loadSignRecord();
    expect(wasWindowOpened("zzz")).toBe(true);
  });

  it("남겼으면 true", async () => {
    resetSignRecord(memoryStorage());
    expect(await markWindowOpened("a")).toBe(true);
  });

  it("저장이 실패하면 false (창을 열면 안 된다). 이번 실행 동안은 메모리에 남고, 다시 켜면 기록에 없다", async () => {
    const failing: SecureStorage = { getItemAsync: async () => null, setItemAsync: async () => Promise.reject(new Error("full")), deleteItemAsync: async () => undefined };
    resetSignRecord(failing);
    expect(await markWindowOpened("a")).toBe(false);
    expect(wasWindowOpened("a")).toBe(true);
    resetSignRecord(failing); // 앱 재시작
    await loadSignRecord();
    expect(wasWindowOpened("a")).toBe(false); // 창은 열리지 않았으므로 맞다 (SignContainer가 열지 않는다)
  });

  it("저장이 시간 안에 끝나지 않으면 false", async () => {
    jest.useFakeTimers();
    try {
      resetSignRecord({ getItemAsync: async () => null, setItemAsync: () => new Promise<void>(() => undefined), deleteItemAsync: async () => undefined });
      const result = markWindowOpened("a");
      await jest.advanceTimersByTimeAsync(SIGN_RECORD_TIMEOUT_MS + 1);
      expect(await result).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("읽기가 시간 안에 끝나지 않아도 false", async () => {
    jest.useFakeTimers();
    try {
      resetSignRecord({ getItemAsync: () => new Promise<string | null>(() => undefined), setItemAsync: async () => undefined, deleteItemAsync: async () => undefined });
      const result = markWindowOpened("a");
      await jest.advanceTimersByTimeAsync(SIGN_RECORD_TIMEOUT_MS + 1);
      expect(await result).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("읽을 수 없는 기록(lost)은 덮어쓰지 않는다", async () => {
    const storage = memoryStorage({ [SIGN_RECORD_KEY]: "{깨짐" });
    resetSignRecord(storage);
    expect(await markWindowOpened("a")).toBe(true);
    expect(await storage.getItemAsync(SIGN_RECORD_KEY)).toBe("{깨짐");
    expect(wasWindowOpened("anything")).toBe(true);
  });

  it("다시 남기면 가장 최근 자리로 옮긴다", async () => {
    const storage = memoryStorage();
    resetSignRecord(storage);
    await markWindowOpened("a");
    await markWindowOpened("b");
    await markWindowOpened("a");
    expect(JSON.parse((await storage.getItemAsync(SIGN_RECORD_KEY)) ?? "[]")).toEqual(["b", "a"]);
  });

  it("가장 최근 SIGN_RECORD_MAX개만 남긴다 (크기 한도)", async () => {
    const storage = memoryStorage();
    resetSignRecord(storage);
    for (let i = 0; i < SIGN_RECORD_MAX + 5; i += 1) await markWindowOpened("e" + String(i));
    const saved = JSON.parse((await storage.getItemAsync(SIGN_RECORD_KEY)) ?? "[]") as string[];
    expect(saved).toHaveLength(SIGN_RECORD_MAX);
    expect(saved[saved.length - 1]).toBe("e" + String(SIGN_RECORD_MAX + 4));
    expect(saved).not.toContain("e0");
  });

  it("같은 심부름을 두 번 남겨도 한 개", async () => {
    const storage = memoryStorage();
    resetSignRecord(storage);
    await markWindowOpened("a");
    await markWindowOpened("a");
    expect(JSON.parse((await storage.getItemAsync(SIGN_RECORD_KEY)) ?? "[]")).toEqual(["a"]);
  });
});
