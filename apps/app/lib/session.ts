import * as SecureStore from "expo-secure-store";

/** 우리 세션 토큰 보관 (structure.md "세션"). 파우치 세션 비밀은 여기에 두지 않는다 (SDK가 관리). */
export type SecureStorage = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export const SESSION_KEY = "yongi.session";

export type SessionStore = {
  /** 앱을 켤 때 한 번. 저장된 토큰을 메모리로 올린다. */
  load(): Promise<string | null>;
  /** 메모리에 있는 토큰 (load 전에는 null). */
  get(): string | null;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
  subscribe(listener: (token: string | null) => void): () => void;
};

export function createSessionStore(storage: SecureStorage): SessionStore {
  let token: string | null = null;
  const listeners = new Set<(token: string | null) => void>();
  const publish = (): void => {
    for (const listener of listeners) listener(token);
  };
  return {
    async load() {
      token = await storage.getItemAsync(SESSION_KEY);
      publish();
      return token;
    },
    get: () => token,
    async set(next) {
      await storage.setItemAsync(SESSION_KEY, next);
      token = next;
      publish();
    },
    async clear() {
      token = null;
      publish();
      await storage.deleteItemAsync(SESSION_KEY);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const session: SessionStore = createSessionStore(SecureStore);
