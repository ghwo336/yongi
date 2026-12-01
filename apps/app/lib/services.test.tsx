import { ApiNetworkError } from "./api";
import { createQueryClient } from "./services";

describe("QueryClient 기본값", () => {
  it("읽기는 네트워크 오류에서만 세 번, 서버가 답한 오류는 다시 묻지 않는다", () => {
    const retry = createQueryClient().getDefaultOptions().queries?.retry as (count: number, error: Error) => boolean;
    const network = new ApiNetworkError(new Error("x"));
    expect([retry(0, network), retry(1, network), retry(2, network), retry(3, network)]).toEqual([true, true, true, false]);
    expect(retry(0, new Error("서버가 답함"))).toBe(false);
  });

  it("쓰기는 자동으로 다시 하지 않는다", () => {
    expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});
