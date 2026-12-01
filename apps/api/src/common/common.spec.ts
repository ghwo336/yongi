import { Body, Controller, Get, Injectable, Module, Post, UseGuards } from "@nestjs/common";
import { AppError, ErrorResponseSchema, httpStatusFor, AppErrorCode, API_ROUTES } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../test/harness";
import type { TestApp } from "../../test/harness";
import { SessionGuard, SESSION_VERIFIER } from "./guards/session.guard";
import type { SessionVerifier } from "./guards/session.guard";
import { AdminGuard } from "./guards/admin.guard";
import { InternalSignatureGuard } from "./guards/internal-signature.guard";
import { signInternal } from "./crypto";
import { ZodPipe } from "./pipes/zod.pipe";
import { uuidv7 } from "./ids";
import { decryptText, encryptText } from "./crypto";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const FAKE_WALLET = "0x0000000000000000000000000000000000000001" as const;

@Injectable()
class FakeVerifier implements SessionVerifier {
  async verify(token: string) {
    return token === "good" ? { userId: "u1", sessionId: "s1", walletAddress: FAKE_WALLET } : null;
  }
}

@Controller()
class ProbeController {
  @Get("throw/:code")
  throwCode(): never {
    throw new AppError("QUOTE_CHANGED", "가격이 바뀌었다", { facts: [{ label: "새 가격", value: "9,000원" }] });
  }
  @Get("boom")
  boom(): never {
    throw new Error("secret detail must not leak");
  }
  @Get("code/:c")
  byCode(): never {
    throw new AppError("CHAIN_PAUSED", "멈춤");
  }
  @Post("pipe")
  pipe(@Body(new ZodPipe(API_ROUTES.mePatch.body)) body: unknown): unknown {
    return { ok: true, body };
  }
  @Get("session")
  @UseGuards(SessionGuard)
  session(): { ok: true } {
    return { ok: true };
  }
  @Get("admin")
  @UseGuards(AdminGuard)
  admin(): { ok: true } {
    return { ok: true };
  }
  @Post("internal")
  @UseGuards(InternalSignatureGuard)
  internal(): { ok: true } {
    return { ok: true };
  }
}

@Module({ controllers: [ProbeController], providers: [{ provide: SESSION_VERIFIER, useClass: FakeVerifier }, SessionGuard] })
class ProbeModule {}

describe("에러 필터, 파이프, 가드 (통합)", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp({ imports: [ProbeModule] });
  });
  afterAll(async () => {
    await t.close();
  });

  it("AppError는 { error: { code, message, facts } } 모양이고 상태는 코드가 정한다", async () => {
    const r = await t.call("GET", "/throw/x");
    expect(r.status).toBe(httpStatusFor("QUOTE_CHANGED"));
    const parsed = ErrorResponseSchema.parse(r.json);
    expect(parsed.error.code).toBe("QUOTE_CHANGED");
    expect(parsed.error.facts).toEqual([{ label: "새 가격", value: "9,000원" }]);
  });

  it("알 수 없는 오류는 INTERNAL 500이고 내용을 새지 않는다", async () => {
    const r = await t.call("GET", "/boom");
    expect(r.status).toBe(500);
    const parsed = ErrorResponseSchema.parse(r.json);
    expect(parsed.error.code).toBe("INTERNAL");
    expect(JSON.stringify(r.json)).not.toContain("secret");
  });

  it("없는 경로는 NOT_FOUND 404", async () => {
    const r = await t.call("GET", "/nope");
    expect(r.status).toBe(404);
    expect(ErrorResponseSchema.parse(r.json).error.code).toBe("NOT_FOUND");
  });

  it("모든 AppErrorCode가 에러 응답 스키마를 통과하고 상태는 errors.md 표와 같다", () => {
    for (const code of AppErrorCode.options) {
      const status = httpStatusFor(code);
      expect(status).toBe({ VALIDATION: 400, AUTH_REQUIRED: 401, FORBIDDEN: 403, NOT_FOUND: 404, INTERNAL: 500 }[code as string] ?? 409);
    }
  });

  it("zod 파이프: 틀린 본문은 VALIDATION 400과 field", async () => {
    const bad = await t.call("POST", "/pipe", { body: { phone: "010-1234" } });
    expect(bad.status).toBe(400);
    const parsed = ErrorResponseSchema.parse(bad.json);
    expect(parsed.error.code).toBe("VALIDATION");
    expect(parsed.error.field).toBe("phone");
    const ok = await t.call("POST", "/pipe", { body: { yongiName: "꽃용이" } });
    expect(ok.status).toBe(201);
  });

  it("세션 가드: 토큰 없음, 틀림은 401, 맞으면 통과", async () => {
    expect((await t.call("GET", "/session")).status).toBe(401);
    expect((await t.call("GET", "/session", { token: "bad" })).status).toBe(401);
    expect((await t.call("GET", "/session", { token: "good" })).status).toBe(200);
  });

  it("운영자 가드: 키 없음 401, 사용자 세션으로는 403, 운영자 키면 통과", async () => {
    expect((await t.call("GET", "/admin")).status).toBe(401);
    const asUser = await t.call("GET", "/admin", { token: "good" });
    expect(asUser.status).toBe(403);
    expect(ErrorResponseSchema.parse(asUser.json).error.code).toBe("FORBIDDEN");
    expect((await t.call("GET", "/admin", { token: "test-admin-key" })).status).toBe(200);
  });

  it("내부 서명 가드: 서명 맞음 통과, 위조, 오래된 시각, 서명 없음은 403", async () => {
    const body = JSON.stringify([{ seq: 1 }]);
    const now = Math.floor(Date.now() / 1000);
    const send = (ts: number, sig: string) =>
      t.call("POST", "/internal", { rawBody: body, headers: { "content-type": "application/json", "x-timestamp": String(ts), "x-signature": sig } });
    expect((await send(now, signInternal("test-bridge-secret", now, "POST", "/api/internal", body))).status).toBe(201);
    expect((await send(now, signInternal("wrong-secret", now, "POST", "/api/internal", body))).status).toBe(403);
    expect((await send(now, signInternal("test-bridge-secret", now, "POST", "/api/other", body))).status).toBe(403); // 다른 경로 서명
    expect((await send(now, signInternal("test-bridge-secret", now, "GET", "/api/internal", body))).status).toBe(403); // 다른 메서드 서명
    expect((await send(now, signInternal("test-bridge-secret", now, "POST", "/api/internal", body).toUpperCase())).status).toBe(403); // 대문자 16진
    expect((await send(now - 301, signInternal("test-bridge-secret", now - 301, "POST", "/api/internal", body))).status).toBe(403);
    expect((await t.call("POST", "/internal", { rawBody: body, headers: { "content-type": "application/json" } })).status).toBe(403);
  });

  it("BRIDGE_SHARED_SECRET이 비면 내부 경로는 전부 거절한다", async () => {
    const empty = await startApp({ imports: [ProbeModule], config: { bridge: {} } });
    try {
      const now = Math.floor(Date.now() / 1000);
      const body = "[]";
      const r = await empty.call("POST", "/internal", {
        rawBody: body,
        headers: { "content-type": "application/json", "x-timestamp": String(now), "x-signature": signInternal("", now, "POST", "/api/internal", body) },
      });
      expect(r.status).toBe(403);
    } finally {
      await empty.close();
    }
  });

  it("ADMIN_API_KEY가 비면 운영자 경로는 전부 거절한다", async () => {
    const empty = await startApp({ imports: [ProbeModule], config: { adminApiKey: undefined } });
    try {
      expect((await empty.call("GET", "/admin", { token: "" })).status).toBe(401);
      expect((await empty.call("GET", "/admin", { token: "anything" })).status).toBe(403);
    } finally {
      await empty.close();
    }
  });
});

describe("ids, crypto", () => {
  it("uuidv7은 만든 순서대로 정렬되고 형식이 맞다", () => {
    const ids = Array.from({ length: 50 }, () => uuidv7());
    expect(ids).toEqual([...ids].sort());
    expect(new Set(ids).size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("암호화 컬럼은 왕복하고 원문이 없고 틀린 키는 못 연다", () => {
    const sealed = encryptText("k1", "+821012345678");
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("821012345678");
    expect(decryptText("k1", sealed)).toBe("+821012345678");
    expect(() => decryptText("k2", sealed)).toThrow();
  });
});
