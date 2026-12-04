import { describe, expect, it } from "vitest";
import { ACCOUNT_ROUTES, PatchMeBodySchema, PouchiSessionBodySchema, PushTokenBodySchema } from "./routes-account";
import { pathParamNames, routeKey } from "./route";
import type { RouteDef } from "./route";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const user = { displayName: "호재", verifyDeferred: false, wakeDeferred: false };

describe("계정 경로 요청과 응답", () => {
  it("로그인: 요청 두 종류, 응답은 세션 토큰과 user", () => {
    const r = ACCOUNT_ROUTES.authPouchiSession;
    for (const kind of ["session_handle", "access_token"] as const) {
      const body = { kind, value: "abc" };
      expect(roundTrip(PouchiSessionBodySchema, body)).toEqual(body);
    }
    expect(PouchiSessionBodySchema.safeParse({ kind: "password", value: "x" }).success).toBe(false);
    expect(PouchiSessionBodySchema.safeParse({ kind: "access_token", value: "" }).success).toBe(false);
    const res = { sessionToken: "s", user };
    expect(roundTrip(r.response.schema, res)).toEqual(res);
    expect(r.auth).toBe("none");
  });

  it("PATCH /me: 전화번호는 E.164, 일부 칸만", () => {
    expect(roundTrip(PatchMeBodySchema, { species: "forest", verifyDeferred: true })).toEqual({ species: "forest", verifyDeferred: true });
    expect(roundTrip(PatchMeBodySchema, { phone: "+821012345678" })).toEqual({ phone: "+821012345678" });
    expect(PatchMeBodySchema.safeParse({ phone: "010-1234-5678" }).success).toBe(false);
    expect(PatchMeBodySchema.safeParse({ species: "dragon" }).success).toBe(false);
    expect(PatchMeBodySchema.safeParse({ yongiName: "" }).success).toBe(false);
  });

  it("GET /me 응답", () => {
    const res = { user, agent: { awake: true, wakeSteps: [] }, identity: { verified: true, methodLabel: "카카오로 됨" } };
    expect(roundTrip(ACCOUNT_ROUTES.meGet.response.schema, res)).toEqual(res);
  });

  it("깨우기 prepare: step은 선택, 모르는 단계는 거절", () => {
    const body = ACCOUNT_ROUTES.agentWakePrepare.body;
    expect(roundTrip(body, {})).toEqual({});
    expect(roundTrip(body, { step: "enroll" })).toEqual({ step: "enroll" });
    expect(body.safeParse({ step: "fly" }).success).toBe(false);
  });

  it("complete 본문은 { result: SignResult }", () => {
    const body = { result: { resultHandle: "h", txHash: ("0x" + "ab".repeat(32)) as `0x${string}` } };
    expect(roundTrip(ACCOUNT_ROUTES.agentWakeComplete.body, body)).toEqual(body);
    expect(roundTrip(ACCOUNT_ROUTES.meDelete.body, body)).toEqual(body);
    expect(ACCOUNT_ROUTES.agentWakeComplete.body.safeParse({ txHash: "0x1" }).success).toBe(false);
    expect(ACCOUNT_ROUTES.agentWakeComplete.body.safeParse({ result: { txHash: "0x1" } }).success).toBe(false);
  });

  it("faucet 응답과 지갑 내역의 txHash는 32바이트 해시", () => {
    const faucet = ACCOUNT_ROUTES.walletFaucet.response.schema;
    expect(faucet.safeParse({ txHash: "0x" + "cd".repeat(32) }).success).toBe(true);
    expect(faucet.safeParse({ txHash: "0xabc" }).success).toBe(false);
  });

  it("푸시 토큰 플랫폼, 알림 설정 일부 수정", () => {
    expect(PushTokenBodySchema.safeParse({ token: "t", platform: "web" }).success).toBe(false);
    const patch = ACCOUNT_ROUTES.notificationsPatch.body;
    expect(roundTrip(patch, { done: false })).toEqual({ done: false });
  });

  it("본인 인증, 구글 연결", () => {
    const req = ACCOUNT_ROUTES.identityRequest.body;
    expect(req.safeParse({ name: "홍길동", phone: "010-1234-5678", birth: "1996.03.21" }).success).toBe(true);
    expect(req.safeParse({ name: "홍길동", phone: "01012345678", birth: "1996.03.21" }).success).toBe(true);
    expect(req.safeParse({ name: "홍", phone: "010-1234-5678", birth: "1996.03.21" }).success).toBe(false);
    expect(req.safeParse({ name: "홍길동", phone: "010-1234-567", birth: "1996.03.21" }).success).toBe(false);
    expect(req.safeParse({ name: "홍길동", phone: "010-1234-5678", birth: "1996.02.31" }).success).toBe(false);
    expect(req.safeParse({ name: "홍길동", phone: "010-1234-5678", birth: "1899.01.01" }).success).toBe(false);
    expect(ACCOUNT_ROUTES.identitySignin.body.safeParse({ message: "m", signature: "0xab" }).success).toBe(true);
    const complete = ACCOUNT_ROUTES.identityComplete.response.schema;
    expect(complete.safeParse({ status: "pending" }).success).toBe(true);
    expect(complete.safeParse({ status: "taken", address: "0xabc" }).success).toBe(true);
    expect(complete.safeParse({ status: "taken" }).success).toBe(false);
    expect(complete.safeParse({ status: "verified", identity: { verified: true, methodLabel: "카카오로 됨" } }).success).toBe(true);
    const ex = { code: "c", codeVerifier: "v", redirectUri: "yongi://cb" };
    expect(roundTrip(ACCOUNT_ROUTES.connectionsGoogleExchange.body, ex)).toEqual(ex);
  });
});

describe("계정 경로 목록 (api.md)", () => {
  const defs: RouteDef[] = Object.values(ACCOUNT_ROUTES);
  it("스물한 경로", () => {
    expect(defs.map(routeKey).sort()).toEqual(
      [
        "api POST /auth/pouchi/session", "api POST /auth/logout", "api POST /me/delete/prepare", "api DELETE /me",
        "api GET /me", "api PATCH /me", "api POST /identity/start", "api POST /identity/signin", "api POST /identity/request", "api POST /identity/complete",
        "api POST /agent/wake/prepare", "api POST /agent/wake/complete", "api GET /wallet", "api POST /wallet/faucet",
        "api GET /services", "api GET /connections", "api POST /connections/google/exchange", "api DELETE /connections/:id",
        "api POST /push/token", "api GET /notifications/settings", "api PATCH /notifications/settings",
      ].sort(),
    );
  });
  it("경로의 동적 칸마다 params, 로그인 말고는 세션", () => {
    for (const d of defs) {
      if (pathParamNames(d.path).length > 0) expect(d.params).toBeDefined();
      if (d.path !== "/auth/pouchi/session") expect(d.auth).toBe("session");
    }
  });
});
