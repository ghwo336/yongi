import type { SecureStorage } from "../../lib/session";
import { memoryStorage } from "../../testing/render";
import { SIGN_RECORD_KEY, SIGN_RECORD_LOST, SIGN_RECORD_MAX, SIGN_RECORD_TIMEOUT_MS, loadSignRecord, markWindowOpened, resetSignRecord, useSignRecord, wasWindowOpened } from "./sign-record";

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

  it("일시적 읽기 실패(lost)로 남기면 잃음 표시가 남고, 다음 실행에서 읽혀도 그 심부름은 연 적 있음", async () => {
    const data: Record<string, string> = { [SIGN_RECORD_KEY]: JSON.stringify(["old"]) };
    let failRead = true;
    const storage: SecureStorage = {
      getItemAsync: async (key) => (failRead ? Promise.reject(new Error("keychain busy")) : (data[key] ?? null)),
      setItemAsync: async (key, value) => void (data[key] = value),
      deleteItemAsync: async () => undefined,
    };
    resetSignRecord(storage);
    expect(await markWindowOpened("a")).toBe(true);
    expect(data[SIGN_RECORD_KEY]).toBe(SIGN_RECORD_LOST);
    failRead = false;
    resetSignRecord(storage); // 새 실행: 이번에는 읽힌다
    await loadSignRecord();
    expect(useSignRecord.getState().status).toBe("lost");
    expect(wasWindowOpened("a")).toBe(true);
    expect(wasWindowOpened("anything")).toBe(true);
  });

  it("깨진 기록도 잃음 표시로 바뀌어 계속 안전하다", async () => {
    const storage = memoryStorage({ [SIGN_RECORD_KEY]: "{깨짐" });
    resetSignRecord(storage);
    expect(await markWindowOpened("a")).toBe(true);
    expect(await storage.getItemAsync(SIGN_RECORD_KEY)).toBe(SIGN_RECORD_LOST);
  });

  it("잃음 표시도 못 남기면 false", async () => {
    resetSignRecord({ getItemAsync: async () => Promise.reject(new Error("x")), setItemAsync: async () => Promise.reject(new Error("full")), deleteItemAsync: async () => undefined });
    expect(await markWindowOpened("a")).toBe(false);
  });

  it("앞의 쓰기가 멈춰 있어도 이번은 false로 끝나고 다음 시도는 막히지 않는다", async () => {
    jest.useFakeTimers();
    try {
      const data: Record<string, string> = {};
      let hang = true;
      resetSignRecord({ getItemAsync: async () => null, setItemAsync: (key, value) => (hang ? new Promise<void>(() => undefined) : Promise.resolve(void (data[key] = value))), deleteItemAsync: async () => undefined });
      const first = markWindowOpened("a");
      await jest.advanceTimersByTimeAsync(SIGN_RECORD_TIMEOUT_MS + 1);
      expect(await first).toBe(false);
      const second = markWindowOpened("b"); // 앞의 멈춘 쓰기 뒤에 서 있으면 영영 못 쓴다
      await jest.advanceTimersByTimeAsync(SIGN_RECORD_TIMEOUT_MS + 1);
      expect(await second).toBe(false);
      hang = false;
      const third = markWindowOpened("c");
      await jest.advanceTimersByTimeAsync(10);
      expect(await third).toBe(true);
      expect(JSON.parse(data[SIGN_RECORD_KEY] ?? "[]")).toContain("c");
    } finally {
      jest.useRealTimers();
    }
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
