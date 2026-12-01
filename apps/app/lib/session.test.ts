import { createSessionStore, SESSION_KEY } from "./session";
import type { SecureStorage } from "./session";

function memoryStorage(initial: Record<string, string> = {}): SecureStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItemAsync: async (key) => data[key] ?? null,
    setItemAsync: async (key, value) => {
      data[key] = value;
    },
    deleteItemAsync: async (key) => {
      delete data[key];
    },
  };
}

describe("세션 보관", () => {
  it("load는 저장된 토큰을 메모리로 올린다", async () => {
    const store = createSessionStore(memoryStorage({ [SESSION_KEY]: "abc" }));
    expect(store.get()).toBeNull();
    await expect(store.load()).resolves.toBe("abc");
    expect(store.get()).toBe("abc");
  });

  it("set과 clear는 저장소와 메모리를 같이 바꾸고 구독자에게 알린다", async () => {
    const storage = memoryStorage();
    const store = createSessionStore(storage);
    const seen: (string | null)[] = [];
    const off = store.subscribe((t) => seen.push(t));
    await store.set("t1");
    expect(storage.data[SESSION_KEY]).toBe("t1");
    await store.clear();
    expect(storage.data[SESSION_KEY]).toBeUndefined();
    expect(store.get()).toBeNull();
    off();
    await store.set("t2");
    expect(seen).toEqual(["t1", null]);
  });
});
