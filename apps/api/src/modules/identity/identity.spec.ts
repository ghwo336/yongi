import { API_ROUTES, AppError, ErrorResponseSchema } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { keccak256, toBytes } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { DbModule } from "../../db/db.module";
import { ChainReader } from "../chain/chain-reader";
import { IdentityModule } from "./identity.module";
import { IdentityRepository } from "./identity.repository";
import { IdentityService } from "./identity.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const OTHER = "0x00000000000000000000000000000000000000c3" as Address;
const UID = keccak256(toBytes("attestation-1"));
const NOW = 1_800_000_000_000;

const SCHEMA = keccak256(toBytes("schema"));
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ATTESTER = "0x00000000000000000000000000000000000000aa" as Address;
type Att = { recipient: Address; schema: `0x${string}`; attester: Address; revoked: boolean; expiresAtMs: number | null } | null;
let pinnedMissing = false;
let attestation: Att = null;
const fakeChain = {
  eas: {
    attestation: async () => attestation,
    pinned: () => {
      if (pinnedMissing) throw new AppError("SERVICE_UNAVAILABLE", "설정 없음");
      return { address: ATTESTER, schema: SCHEMA, attester: ATTESTER };
    },
  },
};
const clock = { nowMs: () => NOW };

describe("IdentityService (체인 목)", () => {
  let t: TestDb;
  let svc: IdentityService;
  let userId: string;
  beforeAll(async () => {
    t = await createTestDb();
    svc = new IdentityService(new IdentityRepository(t.db), fakeChain as unknown as ChainReader, clock);
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  it("처음엔 인증 안 됨", async () => {
    expect(await svc.status(userId)).toEqual({ verified: false });
  });

  it("인증 안 됨: attestation이 없음, 폐기됨, 기한 지남, 남의 지갑이면 기록하지 않는다", async () => {
    const schema = SCHEMA;
    const cases: Att[] = [
      null,
      { recipient: WALLET, schema, attester: ATTESTER, revoked: true, expiresAtMs: null },
      { recipient: WALLET, schema, attester: ATTESTER, revoked: false, expiresAtMs: NOW },
      { recipient: OTHER, schema, attester: ATTESTER, revoked: false, expiresAtMs: null },
    ];
    for (const c of cases) {
      attestation = c;
      expect(await svc.complete(userId, WALLET, { attestationUid: UID })).toEqual({ verified: false });
    }
    expect(await svc.status(userId)).toEqual({ verified: false });
  });

  it("고정한 스키마와 발행자가 아니면 인증 안 됨 (남의 스키마, 남의 발행자의 attestation은 믿지 않는다)", async () => {
    const good = { recipient: WALLET, schema: SCHEMA, attester: ATTESTER, revoked: false, expiresAtMs: null };
    attestation = { ...good, schema: keccak256(toBytes("other-schema")) };
    expect(await svc.complete(userId, WALLET, { attestationUid: UID })).toEqual({ verified: false });
    attestation = { ...good, attester: OTHER };
    expect(await svc.complete(userId, WALLET, { attestationUid: UID })).toEqual({ verified: false });
    expect(await svc.status(userId)).toEqual({ verified: false });
  });

  it("스키마, 발행자가 설정에 고정되기 전(Q-11)에는 확인을 거절한다 (SERVICE_UNAVAILABLE, 기록 없음)", async () => {
    attestation = { recipient: WALLET, schema: SCHEMA, attester: ATTESTER, revoked: false, expiresAtMs: null };
    pinnedMissing = true;
    await expect(svc.complete(userId, WALLET, { attestationUid: UID })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    pinnedMissing = false;
    expect(await svc.status(userId)).toEqual({ verified: false });
  });

  it("인증됨: 내 지갑에 온 유효한 attestation이면 기록하고 methodLabel을 준다 (주소 대소문자 무시)", async () => {
    attestation = { recipient: WALLET.toUpperCase().replace("0X", "0x") as Address, schema: SCHEMA, attester: ATTESTER, revoked: false, expiresAtMs: NOW + 1 };
    expect(await svc.complete(userId, WALLET, { attestationUid: UID })).toEqual({ verified: true, methodLabel: "카카오로 됨" });
    expect(await svc.status(userId)).toEqual({ verified: true, methodLabel: "카카오로 됨" });
  });

  it("결과에 attestationUid가 없거나 모양이 틀리면 VALIDATION", async () => {
    await expect(svc.complete(userId, WALLET, {})).rejects.toMatchObject({ code: "VALIDATION", field: "result.attestationUid" });
    await expect(svc.complete(userId, WALLET, { attestationUid: "0x12" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("account.deleted를 받으면 그 사용자의 행만 지운다", async () => {
    const other = await insertUser(t.db);
    attestation = { recipient: OTHER, schema: SCHEMA, attester: ATTESTER, revoked: false, expiresAtMs: null };
    await svc.complete(other, OTHER, { attestationUid: UID });
    await svc.onAccountDeleted({ userId });
    expect(await svc.status(userId)).toEqual({ verified: false });
    expect((await svc.status(other)).verified).toBe(true);
  });
});

describe("identity 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let userId: string;
  beforeAll(async () => {
    t = await createTestDb();
    userId = await insertUser(t.db);
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(userId, WALLET) }), IdentityModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(ChainReader).useValue(fakeChain),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    expect((await app.call("POST", "/identity/start")).status).toBe(401);
    expect((await app.call("POST", "/identity/complete", { body: { result: { attestationUid: UID } } })).status).toBe(401);
  });

  it("start는 시작 주소를 준다 (응답이 경로 스키마를 통과)", async () => {
    const { data } = await callRoute(app, API_ROUTES.identityStart, { token: "tok" });
    expect(data.url).toBe("yongi-mock://identity/start");
  });

  it("complete: 인증 안 됨 -> verified false, 인증됨 -> true", async () => {
    attestation = null;
    const no = await callRoute(app, API_ROUTES.identityComplete, { token: "tok", body: { result: { attestationUid: UID } } });
    expect(no.data.identity).toEqual({ verified: false });
    attestation = { recipient: WALLET, schema: SCHEMA, attester: ATTESTER, revoked: false, expiresAtMs: null };
    const yes = await callRoute(app, API_ROUTES.identityComplete, { token: "tok", body: { result: { attestationUid: UID } } });
    expect(yes.data.identity).toEqual({ verified: true, methodLabel: "카카오로 됨" });
  });

  it("틀린 본문은 VALIDATION 400", async () => {
    const r = await app.call("POST", "/identity/complete", { token: "tok", body: { result: "nope" } });
    expect(r.status).toBe(400);
    expect(ErrorResponseSchema.parse(r.json).error.code).toBe("VALIDATION");
  });

  it("account.deleted 사건은 이벤트 이미터로 받는다", async () => {
    const emitter = app.app.get(EventEmitter2);
    await emitter.emitAsync("account.deleted", { userId });
    expect((await app.app.get(IdentityService).status(userId)).verified).toBe(false);
  });
});
