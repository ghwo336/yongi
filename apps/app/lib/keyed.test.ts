import { ApiNetworkError } from "./api";
import { hasPendingIdempotencyKey, resetIdempotencyKeys } from "./idempotency";
import { runKeyed } from "./keyed";

beforeEach(resetIdempotencyKeys);

const network = () => new ApiNetworkError(new Error("offline"));

describe("runKeyed: 한 번 누른 일은 같은 키, 네트워크 오류에서만 한 번 다시 묻는다", () => {
  it("성공하면 한 번만 부르고 키를 지운다", async () => {
    const run = jest.fn(async (_key: string) => "ok");
    expect(await runKeyed("op", run)).toBe("ok");
    expect(run).toHaveBeenCalledTimes(1);
    expect(hasPendingIdempotencyKey("op")).toBe(false);
  });

  it("응답을 네트워크 오류로 못 받으면 같은 키로 딱 한 번 더 묻고, 그 결과를 돌려준다", async () => {
    const keys: string[] = [];
    const run = jest.fn(async (key: string) => {
      keys.push(key);
      if (keys.length === 1) throw network();
      return "첫 결과";
    });
    expect(await runKeyed("op", run)).toBe("첫 결과");
    expect(run).toHaveBeenCalledTimes(2);
    expect(keys[1]).toBe(keys[0]);
    expect(hasPendingIdempotencyKey("op")).toBe(false);
  });

  it("두 번 다 못 받으면 던지고 키를 남긴다: 세 번째 자동 재시도는 없고, 사람이 다시 누르면 같은 키", async () => {
    const keys: string[] = [];
    const run = jest.fn(async (key: string): Promise<string> => {
      keys.push(key);
      throw network();
    });
    await expect(runKeyed("op", run)).rejects.toBeInstanceOf(ApiNetworkError);
    expect(run).toHaveBeenCalledTimes(2);
    expect(hasPendingIdempotencyKey("op")).toBe(true);
    await expect(runKeyed("op", run)).rejects.toBeInstanceOf(ApiNetworkError);
    expect(new Set(keys).size).toBe(1);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("서버가 오류로 답했으면 다시 보내지 않고 키를 지운다 (다음 누름은 새 키)", async () => {
    const keys: string[] = [];
    const run = jest.fn(async (key: string): Promise<string> => {
      keys.push(key);
      throw new Error("서버가 거절");
    });
    await expect(runKeyed("op", run)).rejects.toThrow("서버가 거절");
    expect(run).toHaveBeenCalledTimes(1);
    expect(hasPendingIdempotencyKey("op")).toBe(false);
    await expect(runKeyed("op", run)).rejects.toThrow();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("다른 일(내용)은 다른 키", async () => {
    const keys: string[] = [];
    const run = async (key: string): Promise<void> => {
      keys.push(key);
      throw network();
    };
    await runKeyed("a", run).catch(() => undefined);
    await runKeyed("b", run).catch(() => undefined);
    expect(new Set(keys).size).toBe(2);
  });
});
