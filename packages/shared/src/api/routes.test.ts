import { describe, expect, it } from "vitest";
import { API_ROUTES } from "./routes";
import { routeKey } from "./route";
import type { RouteDef } from "./route";

describe("api.md 표의 경로마다 스키마가 있다", () => {
  const defs: RouteDef[] = Object.values(API_ROUTES);

  it("사용자 77(로그인 한 개는 인증 없음, 쓰기 확인 2, 대화 사진 2, 멈추기 1 포함) + 운영과 헬스 8 + 내부 5 = 90", () => {
    expect(defs).toHaveLength(90);
    expect(defs.filter((d) => d.server === "api" && d.auth === "session")).toHaveLength(76);
  });

  it("(서버, 메서드, 경로)가 겹치지 않는다", () => {
    expect(new Set(defs.map(routeKey)).size).toBe(defs.length);
  });

  it("쓰기 경로의 요청 본문: POST, PATCH 중 본문이 없는 것은 의도한 것만", () => {
    const noBody = defs
      .filter((d) => (d.method === "POST" || d.method === "PATCH") && d.body === undefined && d.multipart !== true)
      .map(routeKey)
      .sort();
    // 본문 없는 쓰기: 경로 자체가 동작을 말하는 것 (api.md 요청 칸이 빈 것)
    expect(noBody).toEqual(
      [
        "api POST /auth/logout", "api POST /me/delete/prepare", "api POST /identity/start", "api POST /wallet/faucet",
        "api POST /errands/:id/decline", "api POST /errands/:id/cancel/prepare", "api POST /subscriptions/:id/cancel/prepare", "api POST /errands/:id/resume",
        "api POST /perms/pause/cancel", "api POST /calls/:callRef/hangup", "api POST /calls/:callRef/handoff", "api POST /chat/messages/:clientMessageId/stop",
        "api POST /suggestions/:id/accept", "api POST /suggestions/:id/dismiss",
        "api POST /market/listings/:id/withdraw", "api POST /market/wants/:id/withdraw",
        "api POST /market/deals/:id/handed", "api POST /market/deals/:id/received", "api POST /market/deals/:id/not-received",
        "bridge POST /calls/:callRef/hangup", "bridge POST /calls/:callRef/handoff",
      ].sort(),
    );
  });

  it("GET에는 본문이 없고, 성공 응답이 정의돼 있다", () => {
    for (const d of defs) {
      if (d.method === "GET") expect(d.body).toBeUndefined();
      expect("status" in d.response).toBe(true);
    }
  });
});
