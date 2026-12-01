import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Address } from "@yongi/shared";
import { AppError, isAddress } from "@yongi/shared";
import type { Hex } from "viem";
import { decodeBridgeHandle, peekEnvelope } from "./bridge-handle";
import type { PouchiSdkClient, PouchiSdkClientFactory, RealPouchiSettings } from "./sdk-client";
import { mapSdkError } from "./sdk-errors";
import type { PouchiOp } from "./sdk-errors";
import type { PouchiPort, SigningStatus } from "./pouchi.port";

const REQUEST_ID_PREFIX = "p1.";
const HEX_DATA = /^0x(?:[0-9a-fA-F]{2})*$/;
const MAX_UINT256 = 2n ** 256n - 1n;
/** 파우치가 주는 만료 시각이 초 단위로 보이면(이 값보다 작으면) 밀리초로 바꾼다 (미확인: 단위, 추론). */
const MS_THRESHOLD = 10 ** 12;

/**
 * 실제 파우치 서버 SDK(0.5.x) 구현 (POUCHI_ADAPTER=beta8). SDK 호출은 `PouchiSdkClient` 하나로만 한다.
 * 서명 요청은 만든 쪽(서버)이 아니면 못 만든다: 앱에 주는 `requestId`는 SDK의 요청 id, 브리지 의도 id, 멱등 키(errandRef)를
 * 앱 키로 묶어 표시한 불투명 글자다. 앱이 위조할 수 없으므로 `getSigningRequest`가 돌려주는 idempotencyKey를 믿고
 * 결제가 "이 심부름의 요청인가"를 가릴 수 있다 (파우치 응답에는 멱등 키가 없다).
 * 결제 성공은 이 어댑터가 정하지 않는다: 요청 상태와 해시는 힌트이고 판정은 체인 영수증이다 (payment-flow.md).
 */
export class SdkPouchiAdapter implements PouchiPort {
  private client: Promise<PouchiSdkClient> | undefined;
  /** 요청 id 표시용 키. 서버 비밀(SESSION_SECRET)에서 용도 이름으로 뽑는다. 파우치 앱 키를 쓰지 않는다 (제3자와 나눈 값이고 바꾸면 진행 중 id가 깨진다). */
  private readonly markKey: Buffer;
  /** 서명 결과 핸들은 한 번만 교환된다. 확인이 끝난 핸들은 다시 교환하지 않고 요청 상태만 다시 본다 (판정이 같은 핸들로 여러 번 부른다). */
  private readonly verifiedHandles = new Set<string>();

  constructor(
    private readonly settings: RealPouchiSettings,
    private readonly makeClient: PouchiSdkClientFactory,
    private readonly nowMs: () => number,
    markSecret: string,
  ) {
    this.markKey = createHmac("sha256", markSecret).update("pouchi-request-id.v1").digest();
  }

  async verifyLogin(input: { kind: "session_handle" | "access_token"; value: string }): Promise<{ walletId: string; walletAddress: Address; tenantId: string; appId?: string }> {
    // 네이티브 브리지가 주는 것은 세션 핸들 쌍뿐이다. 접근 토큰 길은 이 구현에 없다.
    const handle = input.kind === "session_handle" ? decodeBridgeHandle(input.value) : null;
    const peek = handle === null ? null : peekEnvelope(handle.envelope);
    if (handle === null || peek === null || (peek.flow !== "login" && peek.flow !== "signup")) throw authRequired();
    const appId = this.settings.appIds.find((id) => id === peek.aud);
    if (appId === undefined) throw authRequired();
    try {
      const client = await this.getClient();
      const done = await client.completeBridgeResult({
        envelope: handle.envelope,
        codeVerifier: handle.codeVerifier,
        appId,
        requestId: peek.requestId,
        flow: peek.flow,
      });
      // ownerVerified가 거짓이면 등록된 소유자 기기가 아니다 (기기 복원이 먼저 필요). 우리 세션을 내지 않는다.
      if (!done.ok || !done.ownerVerified || !isAddress(done.wallet.walletAddress) || done.wallet.tenantId !== this.settings.tenantId) throw authRequired();
      return { walletId: done.wallet.walletId, walletAddress: done.wallet.walletAddress.toLowerCase() as Address, tenantId: done.wallet.tenantId, appId };
    } catch (e) {
      throw this.fail(e, "login");
    }
  }

  async createSignRequest(input: { to: Address; value: bigint; data: Hex; idempotencyKey: string; title: string; walletId?: string; appId?: string }): Promise<{ requestId: string; expiresAtMs: number }> {
    if (input.walletId === undefined || input.walletId === "") throw new AppError("VALIDATION", "서명 요청에는 사용자 지갑 id가 필요하다");
    if (input.idempotencyKey === "") throw new AppError("VALIDATION", "멱등 키가 비어 있다");
    if (!isAddress(input.to) || !HEX_DATA.test(input.data) || input.value < 0n || input.value > MAX_UINT256) throw new AppError("VALIDATION", "서명 요청 값이 올바르지 않다");
    if (input.appId !== undefined && !this.settings.appIds.includes(input.appId)) throw new AppError("VALIDATION", "등록되지 않은 앱 ID");
    const appId = input.appId ?? this.settings.appIds[0] ?? "";
    try {
      const client = await this.getClient();
      // 같은 멱등 키는 파우치가 같은 요청을 돌려준다. 이 어댑터는 호출을 되풀이하지 않는다.
      const made = await client.createSignRequest({
        appId,
        walletId: input.walletId,
        requester: { appName: this.settings.appName, origin: this.settings.appOrigin },
        title: input.title,
        to: input.to,
        value: input.value.toString(),
        data: input.data,
        idempotencyKey: input.idempotencyKey,
      });
      return { requestId: this.encodeRequestId({ s: made.request.id, t: made.transferIntentId, k: input.idempotencyKey }), expiresAtMs: toMs(made.expiresAt) };
    } catch (e) {
      throw this.fail(e, "createSign");
    }
  }

  async getSigningRequest(requestId: string): Promise<{ status: SigningStatus; txHash?: Hex; idempotencyKey?: string }> {
    const id = this.decodeRequestId(requestId);
    return this.statusOf(id.s, id.k, "getSign");
  }

  async completeBridgeResult(resultHandle: string): Promise<{ requestId: string; status: SigningStatus; txHash?: Hex; idempotencyKey?: string }> {
    const handle = decodeBridgeHandle(resultHandle);
    const peek = handle === null ? null : peekEnvelope(handle.envelope);
    if (handle === null || peek === null || peek.flow !== "sign" || handle.requestId === undefined) throw new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 결과 핸들");
    const id = this.decodeRequestId(handle.requestId);
    const appId = this.settings.appIds.find((a) => a === peek.aud);
    if (appId === undefined) throw new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 결과 핸들");
    const handleKey = createHash("sha256").update(handle.envelope).update("\n").update(handle.requestId).digest("hex");
    let claimedHash: Hex | undefined;
    if (!this.verifiedHandles.has(handleKey)) {
      try {
        const client = await this.getClient();
        const done = await client.completeBridgeResult({ envelope: handle.envelope, codeVerifier: handle.codeVerifier, appId, requestId: peek.requestId, flow: "sign" });
        if (done.ok) {
          // 파우치가 교환해 준 의도 id가 우리가 이 요청에 만든 것과 같아야 한다 (다른 요청의 결과를 가져다 붙이지 못한다).
          if (done.wallet.transferIntentId !== id.t) throw new AppError("POUCHI_SUBMISSION_FAILED", "결과가 이 서명 요청의 것이 아니다");
          claimedHash = toHash(done.claims.transactionHash);
        }
        if (this.verifiedHandles.size >= 1000) this.verifiedHandles.clear();
        this.verifiedHandles.add(handleKey);
      } catch (e) {
        throw this.fail(e, "bridgeResult");
      }
    }
    // 닫음이나 실패한 결과도 요청 상태는 파우치에 물어서 답한다 (아직 pending이면 pending).
    const view = await this.statusOf(id.s, id.k, "bridgeResult");
    const txHash = view.txHash ?? (view.status === "approved" ? claimedHash : undefined);
    return { requestId: handle.requestId, status: view.status, ...(txHash === undefined ? {} : { txHash }), idempotencyKey: id.k };
  }

  private async statusOf(signingRequestId: string, idempotencyKey: string, op: PouchiOp): Promise<{ status: SigningStatus; txHash?: Hex; idempotencyKey: string }> {
    try {
      const client = await this.getClient();
      const { request } = await client.getSigningRequest(signingRequestId);
      // failed(승인 뒤 체인에서 되돌림, 버려짐)는 포트의 상태에 없다. 해시 없는 거절로 돌려주고, 결제 판정은 체인 기록으로만 한다.
      const reported: SigningStatus = request.status === "failed" ? "rejected" : request.status;
      // 기한이 지났는데 아직 대기면 만료다 (파우치가 만료 표시를 늦게 줄 때도 같은 답)
      const status: SigningStatus = reported === "pending" && Number.isFinite(request.expiresAt) && toMs(request.expiresAt) < this.nowMs() ? "expired" : reported;
      const txHash = status === "approved" ? toHash(request.transactionHash) : undefined;
      return txHash === undefined ? { status, idempotencyKey } : { status, txHash, idempotencyKey };
    } catch (e) {
      throw this.fail(e, op);
    }
  }

  /** 처음 쓸 때 만든다. 실패한 시도는 남기지 않아 다음 호출이 새로 시도한다 (서버가 뜰 때 네트워크가 필요 없다). */
  private getClient(): Promise<PouchiSdkClient> {
    if (this.client === undefined) {
      const attempt = this.makeClient();
      this.client = attempt;
      attempt.catch(() => {
        if (this.client === attempt) this.client = undefined;
      });
    }
    return this.client;
  }

  private fail(error: unknown, op: PouchiOp): AppError {
    return mapSdkError(error, op);
  }

  // ---- 요청 id: base64url(JSON {s, t, k}) + 앱 키로 만든 표시. 앱은 열어 보지 않는다.
  private encodeRequestId(id: { s: string; t: string; k: string }): string {
    const body = Buffer.from(JSON.stringify(id), "utf8").toString("base64url");
    return REQUEST_ID_PREFIX + body + "." + this.mark(body);
  }

  private decodeRequestId(requestId: string): { s: string; t: string; k: string } {
    const bad = (): AppError => new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 서명 요청");
    if (!requestId.startsWith(REQUEST_ID_PREFIX) || requestId.length > 4096) throw bad();
    const [body, mark, ...rest] = requestId.slice(REQUEST_ID_PREFIX.length).split(".");
    if (body === undefined || mark === undefined || rest.length > 0) throw bad();
    const want = Buffer.from(this.mark(body));
    const got = Buffer.from(mark);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw bad();
    try {
      const raw: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
      const { s, t, k } = raw as Record<string, unknown>;
      if (typeof s !== "string" || typeof t !== "string" || typeof k !== "string") throw bad();
      return { s, t, k };
    } catch {
      throw bad();
    }
  }

  private mark(body: string): string {
    return createHmac("sha256", this.markKey).update(body).digest("base64url");
  }
}

function authRequired(): AppError {
  return new AppError("AUTH_REQUIRED", "파우치 로그인 결과를 확인할 수 없다");
}

function toMs(value: number): number {
  return value < MS_THRESHOLD ? value * 1000 : value;
}

function toHash(value: string | null | undefined): Hex | undefined {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value) ? (value as Hex) : undefined;
}
