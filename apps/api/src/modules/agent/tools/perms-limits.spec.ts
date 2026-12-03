import { PermsViewSchema, wonToAokrw } from "@yongi/shared";
import type { PermsView } from "@yongi/shared";
import { describe, expect, it, vi } from "vitest";
import { getLimitsTool } from "./get-limits.tool";
import { permsLimitsSource } from "./perms-limits";

const perm = (over: object = {}) => ({
  serviceId: "order-mock",
  name: "주문 서비스",
  icon: "order" as const,
  enabled: true,
  perTxCap: wonToAokrw(30_000n).toString(),
  periodLimit: wonToAokrw(100_000n).toString(),
  windowSec: 604800,
  expiresAtMs: 0,
  used: wonToAokrw(12_000n).toString(),
  resetAtMs: 0,
  text: { until: "", used: "12,000원 씀", limit: "100,000원", perTx: "30,000원" },
  ratio: 0.12,
  ...over,
});
const view = (over: Partial<PermsView> = {}): PermsView =>
  PermsViewSchema.parse({ global: { perTxLimit: wonToAokrw(50_000n).toString() }, services: [perm()], ended: [], paused: { chain: false, server: false }, ...over });

describe("get_limits: perms의 체인 읽기로 채운다", () => {
  it("체인 값 그대로 사실 줄을 만든다 (한 번에, 서비스별 켜짐과 쓴 돈과 한도)", async () => {
    const read = vi.fn(async () => view());
    const reading = await permsLimitsSource({ read }).read("u1");
    expect(read).toHaveBeenCalledWith("u1");
    expect(reading).toEqual({
      known: true,
      facts: [
        { label: "한 번에 쓸 수 있는 돈", value: "50,000원" },
        { label: "주문 서비스", value: "켜짐, 12,000원 씀, 한도 100,000원, 한 번에 30,000원" },
      ],
    });
  });

  it("한 번에 한도가 0이면 정하지 않았다고만 한다 (0원이라고 지어내지 않는다). 한도를 정한 서비스가 없으면 그렇게 말한다", async () => {
    const reading = await permsLimitsSource({ read: async () => view({ global: { perTxLimit: "0" }, services: [] }) }).read("u1");
    expect(reading).toEqual({
      known: true,
      facts: [
        { label: "한 번에 쓸 수 있는 돈", value: "아직 정하지 않았다" },
        { label: "서비스", value: "한도를 정한 서비스가 아직 없다" },
      ],
    });
  });

  it("멈춤 두 겹과 끝난 서비스, 꺼진 서비스를 말한다", async () => {
    const reading = await permsLimitsSource({
      read: async () => view({ paused: { chain: true, server: true }, services: [perm({ enabled: false })], ended: [perm({ name: "예약 서비스" })] }),
    }).read("u1");
    expect(reading).toMatchObject({ known: true });
    const facts = reading.known ? reading.facts.map((f) => f.label + ":" + f.value) : [];
    expect(facts).toContain("멈춤:지갑이 멈춰 있다");
    expect(facts).toContain("멈춤:서버 쪽 멈춤이 켜져 있다");
    expect(facts.find((f) => f.startsWith("주문 서비스"))).toContain("꺼짐");
    expect(facts).toContain("예약 서비스:끝남");
  });

  it("읽기가 실패하면 known:false (숫자 없음, 오류 내용도 안 새는 고정 이유)", async () => {
    const reading = await permsLimitsSource({ read: async () => { throw new Error("rpc down 0xsecret"); } }).read("u1");
    expect(reading).toEqual({ known: false, reason: "체인에서 한도를 읽지 못했다" });
  });

  it("도구는 읽은 값을 그대로 돌려주고, 길이 던져도 known:false로 막힌다", async () => {
    const ok = getLimitsTool({ limits: permsLimitsSource({ read: async () => view() }) } as never);
    const out = await ok.run({}, { userId: "u1" } as never);
    expect(out.result).toMatchObject({ known: true });
    const broken = getLimitsTool({ limits: { read: async () => { throw new Error("x"); } } } as never);
    expect((await broken.run({}, { userId: "u1" } as never)).result).toEqual({ known: false, reason: "한도를 읽다가 막혔다" });
  });
});
