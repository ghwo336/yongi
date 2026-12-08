import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { ConnectionHandle } from "@yongi/connectors";
import { AppError } from "@yongi/shared";
import type { ConnectionView, ServiceView } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { decryptText, encryptText } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { ConnectionsRepository } from "./connections.repository";
import type { ConnectionRow } from "./connections.repository";
import { GOOGLE_OAUTH, GoogleOAuthError } from "./google-oauth";
import type { GoogleOAuthPort } from "./google-oauth";
import { GOOGLE_DISCONNECT, SERVICE_CATALOG } from "./service-catalog";

const PROVIDER = "google-calendar" as const;
const KEY_VERSION = "v1";
/** 받아도 되는 범위는 이 목록뿐이다 (1차는 읽기 전용, 쓰기 범위 금지, google-calendar.md). 목록 밖 범위가 하나라도 오면 거절한다. */
const CALENDAR_READ_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.events.readonly"];
/** 일정 만들기 범위 (Y-31, Q-87): 쓰기를 고른 사용자에게만 증분 동의로 더 받는다. 이 밖의 쓰기 범위는 받지 않는다. */
export const CALENDAR_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const CALENDAR_SCOPES: readonly string[] = [...CALENDAR_READ_SCOPES, CALENDAR_WRITE_SCOPE];
const ALLOWED_SCOPES: ReadonlySet<string> = new Set([
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  ...CALENDAR_SCOPES,
]);

/** 액세스 토큰이 이 시간 안에 끝나면 미리 갱신한다 (읽는 동안 끝나지 않게). */
const REFRESH_MARGIN_MS = 60_000;

/** 일정을 읽을 연결이 없다: 연결한 적 없음(`not_connected`)이거나 다시 연결해야 함(`expired`). 사용자에게 보일 글이 아니라 호출한 쪽이 풀어 쓴다. */
export class ConnectionUnusableError extends Error {
  constructor(readonly reason: "not_connected" | "expired") {
    super("구글 캘린더 연결을 쓸 수 없다: " + reason);
    this.name = "ConnectionUnusableError";
  }
}

/**
 * 사용자 계정 연결 (구글 캘린더)과 서비스 목록 읽기. 토큰은 암호화 칸에만 두고 응답, 로그에 내지 않는다.
 * 구글 설정(클라이언트 ID, 토큰 키. 시크릿은 웹 클라이언트일 때만)이 없으면 연결은 `SERVICE_UNAVAILABLE`("설정 없음")로 거절한다. 구글은 설정이 있을 때만 부른다.
 */
@Injectable()
export class ConnectionsService {
  private readonly log = new Logger(ConnectionsService.name);

  constructor(
    @Inject(ConnectionsRepository) private readonly repo: ConnectionsRepository,
    @Inject(GOOGLE_OAUTH) private readonly oauth: GoogleOAuthPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async list(userId: string): Promise<ConnectionView[]> {
    return (await this.repo.listOfUser(userId)).map(toView);
  }

  /** 구글 연결의 지금 상태와 받은 수준 (일정 만들기 카드를 띄울지 정한다). 토큰은 풀지 않는다. */
  async access(userId: string): Promise<"not_connected" | "expired" | "read" | "read_write"> {
    const row = (await this.repo.listOfUser(userId)).find((r) => r.provider === PROVIDER);
    if (row === undefined) return "not_connected";
    if (row.status !== "connected") return "expired";
    return levelOfScopes(row.scopes);
  }

  /** `GET /services`: 보드의 행 순서대로. 연결이 필요한 서비스는 사용자의 연결 상태를, 나머지는 항상 연결됨. */
  async services(userId: string): Promise<ServiceView[]> {
    const rows = await this.repo.listOfUser(userId);
    return SERVICE_CATALOG.map((entry): ServiceView => {
      const base = { id: entry.id, name: entry.name, desc: entry.desc, icon: entry.icon, group: entry.group, groupLabel: entry.groupLabel };
      if (entry.accountProvider === undefined) return { ...base, connectable: false, connected: true };
      const row = rows.find((r) => r.provider === entry.accountProvider);
      if (row === undefined) return { ...base, connectable: true, connected: false };
      const connected = row.status === "connected";
      return {
        ...base,
        connectable: true,
        connected,
        connectionId: row.id,
        ...(connected ? { disconnect: { title: GOOGLE_DISCONNECT.title, say: GOOGLE_DISCONNECT.say, lines: GOOGLE_DISCONNECT.lines.map((l) => ({ ...l })) } } : {}),
      };
    });
  }

  /** 코드를 받아 서버가 토큰을 교환하고 암호화 저장한다. 설정이 없으면 구글을 부르지 않는다. */
  async exchangeGoogle(userId: string, body: { code: string; codeVerifier: string; redirectUri: string }): Promise<{ connection: ConnectionView }> {
    const google = this.config.google;
    if (google === undefined) throw new AppError("SERVICE_UNAVAILABLE", "설정 없음: GOOGLE_OAUTH_CLIENT_ID, CONNECTION_TOKEN_KEY (구글 연결)");
    let tokens;
    try {
      tokens = await this.oauth.exchange({ ...body, clientId: google.clientId, ...(google.clientSecret === undefined ? {} : { clientSecret: google.clientSecret }) });
    } catch (error) {
      // 토큰, 본문, 코드는 로그에 넣지 않는다
      if (error instanceof GoogleOAuthError && error.kind === "misconfigured") this.log.error("구글 클라이언트 설정 불일치 (GOOGLE_OAUTH_CLIENT_ID, 앱의 클라이언트 ID, 시크릿 유무 확인)");
      if (error instanceof GoogleOAuthError && error.kind === "rejected") throw new AppError("VALIDATION", "구글 연결 코드가 맞지 않거나 만료됐다. 다시 연결해 주세요");
      throw new AppError("SERVICE_UNAVAILABLE", "지금은 구글에 못 가용");
    }
    const calendarScopes = tokens.scopes.filter((s) => CALENDAR_SCOPES.includes(s));
    if (calendarScopes.length === 0 || tokens.scopes.some((s) => !ALLOWED_SCOPES.has(s))) {
      // 목록 밖 범위가 왔거나 일정 읽기 범위가 없다: 받아 둔 토큰을 바로 폐기하고 저장하지 않는다
      await this.oauth.revoke(tokens.refreshToken ?? tokens.accessToken);
      throw new AppError("VALIDATION", "일정 읽기 권한만 받을 수 있다");
    }
    const sealed = encryptText(google.tokenKey, JSON.stringify({ accessToken: tokens.accessToken, ...(tokens.refreshToken === undefined ? {} : { refreshToken: tokens.refreshToken }) }));
    const row = await this.repo.upsert({
      id: uuidv7(),
      userId,
      provider: PROVIDER,
      scopes: tokens.scopes,
      tokenEnc: sealed,
      keyVersion: KEY_VERSION,
      status: "connected",
      expiresAt: new Date(this.clock.nowMs() + tokens.expiresInSec * 1000),
    });
    return { connection: toView(row) };
  }

  /**
   * 저장된 구글 연결을 꺼내 `fn`에 `ConnectionHandle`로 준다 (`ctx.connection`). 토큰은 풀어서 이 호출 안에서만 쓰고 로그에 내지 않는다.
   * 액세스 토큰이 끝났거나 곧 끝나면 갱신 토큰으로 새로 받아 암호화해 저장한다 (구글이 새 갱신 토큰을 주면 그것도). 구글이 갱신 토큰을 거절하면(invalid_grant)
   * 연결을 `expired`로 두고 `ConnectionUnusableError("expired")`. 연결 행이 없으면 `not_connected`, 이미 expired면 구글을 부르지 않고 `expired`.
   * `fn`이 `CONNECTION_EXPIRED`(구글이 아직 유효해 보이던 액세스 토큰을 거절)로 실패하면 한 번만 강제로 갱신해 다시 한다 (읽기 전용이라 안전하다). 새 토큰도 거절당하면 `expired`.
   * 설정(구글 클라이언트 ID, 토큰 키)이 없으면 `SERVICE_UNAVAILABLE`. 구글에 닿지 못하면 `SERVICE_UNAVAILABLE` (연결 상태는 그대로).
   */
  async withConnection<T>(userId: string, fn: (handle: ConnectionHandle) => Promise<T>): Promise<T> {
    const google = this.config.google;
    if (google === undefined) throw new AppError("SERVICE_UNAVAILABLE", "설정 없음: GOOGLE_OAUTH_CLIENT_ID, CONNECTION_TOKEN_KEY (구글 연결)");
    const row = (await this.repo.listOfUser(userId)).find((r) => r.provider === PROVIDER);
    if (row === undefined) throw new ConnectionUnusableError("not_connected");
    if (row.status !== "connected") throw new ConnectionUnusableError("expired");
    const current = await this.usableHandle(google, row, false);
    try {
      return await fn(current.handle);
    } catch (error) {
      if (!isExpiredError(error)) throw error;
      // 구글이 방금 받은 토큰도 거절했다면 다시 연결해야 한다
      if (current.refreshed) return this.giveUp(row.id, current.tokenEnc);
      const fresh = (await this.repo.listOfUser(userId)).find((r) => r.provider === PROVIDER);
      if (fresh === undefined || fresh.status !== "connected") throw new ConnectionUnusableError(fresh === undefined ? "not_connected" : "expired");
      const forced = await this.usableHandle(google, fresh, true);
      try {
        return await fn(forced.handle);
      } catch (again) {
        if (isExpiredError(again)) return this.giveUp(fresh.id, forced.tokenEnc);
        throw again;
      }
    }
  }

  private async giveUp(id: string, tokenEnc: string): Promise<never> {
    await this.expire(id, tokenEnc);
    throw new ConnectionUnusableError("expired");
  }

  private async usableHandle(google: NonNullable<AppConfig["google"]>, row: ConnectionRow, force: boolean, retried = false): Promise<{ handle: ConnectionHandle; tokenEnc: string; refreshed: boolean }> {
    let tokens: { accessToken?: string; refreshToken?: string };
    try {
      tokens = JSON.parse(decryptText(google.tokenKey, row.tokenEnc)) as { accessToken?: string; refreshToken?: string };
    } catch {
      this.log.error("구글 연결 토큰을 풀지 못했다 (CONNECTION_TOKEN_KEY 확인): " + row.id);
      throw new AppError("INTERNAL", "연결 토큰을 읽지 못했다");
    }
    const scopes = Array.isArray(row.scopes) ? (row.scopes as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const nowMs = this.clock.nowMs();
    const expiresAtMs = row.expiresAt?.getTime() ?? 0;
    if (!force && tokens.accessToken !== undefined && expiresAtMs > nowMs + REFRESH_MARGIN_MS) {
      return { handle: { connectionId: row.id, serviceId: PROVIDER, accessToken: tokens.accessToken, expiresAtMs, scopes }, tokenEnc: row.tokenEnc, refreshed: false };
    }
    if (tokens.refreshToken === undefined) {
      // 갱신할 길이 없다 (구글이 갱신 토큰을 안 줬다): 다시 연결
      await this.expire(row.id, row.tokenEnc);
      throw new ConnectionUnusableError("expired");
    }
    let next;
    try {
      next = await this.oauth.refresh({ refreshToken: tokens.refreshToken, clientId: google.clientId, ...(google.clientSecret === undefined ? {} : { clientSecret: google.clientSecret }) });
    } catch (error) {
      // 토큰과 응답 본문은 로그에 넣지 않는다
      if (error instanceof GoogleOAuthError && error.kind === "rejected") {
        // 동시에 온 다른 요청이 이미 갱신해 갱신 토큰이 바뀌었을 수 있다 (회전): 행을 다시 읽어 바뀌었으면 새 토큰으로 한 번만 다시 한다
        const latest = retried ? undefined : await this.repo.find(row.id);
        if (latest !== undefined && latest.status === "connected" && latest.tokenEnc !== row.tokenEnc) return this.usableHandle(google, latest, false, true);
        await this.expire(row.id, row.tokenEnc);
        throw new ConnectionUnusableError("expired");
      }
      if (error instanceof GoogleOAuthError && error.kind === "misconfigured") this.log.error("구글 클라이언트 설정 불일치 (갱신 중): " + row.id);
      throw new AppError("SERVICE_UNAVAILABLE", "지금은 구글에 못 가용");
    }
    const newExpiresAtMs = nowMs + next.expiresInSec * 1000;
    const refreshToken = next.refreshToken ?? tokens.refreshToken;
    const tokenEnc = encryptText(google.tokenKey, JSON.stringify({ accessToken: next.accessToken, refreshToken }));
    await this.repo.updateTokens(row.id, row.tokenEnc, { tokenEnc, expiresAt: new Date(newExpiresAtMs) });
    return { handle: { connectionId: row.id, serviceId: PROVIDER, accessToken: next.accessToken, expiresAtMs: newExpiresAtMs, scopes }, tokenEnc, refreshed: true };
  }

  /**
   * 연결을 expired로 둔다. 아직 `connection_expired` 알림은 보내지 않는다 (google-calendar.md MUST: "연결이 만료되면 제안을 멈추고 `connection_expired` 알림 한 번",
   * 알림 종류는 notification-kinds.ts에 있다). 문구와 딥링크가 정해지면 여기서 한 번만 보낸다 (이미 expired인 행은 `withConnection`이 먼저 막아 두 번 오지 않는다).
   */
  private async expire(id: string, tokenEnc: string): Promise<void> {
    await this.repo.markExpired(id, tokenEnc);
    this.log.warn("구글 연결이 만료됐다 (다시 연결 필요): " + id);
  }

  /** 끊기: 행을 지우고 구글 토큰을 폐기한다. 남의 연결이나 없는 연결은 NOT_FOUND (있는지 알리지 않는다). 폐기가 실패해도 행은 이미 지웠다. */
  async disconnect(userId: string, id: string): Promise<void> {
    const row = /^[0-9a-f-]{36}$/i.test(id) ? await this.repo.deleteOwned(userId, id) : undefined;
    if (row === undefined) throw new AppError("NOT_FOUND", "연결이 없다");
    await this.revokeQuietly(row);
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    for (const row of await this.repo.deleteAllOf(event.userId)) await this.revokeQuietly(row);
  }

  private async revokeQuietly(row: ConnectionRow): Promise<void> {
    const google = this.config.google;
    if (google === undefined) return;
    try {
      const tokens = JSON.parse(decryptText(google.tokenKey, row.tokenEnc)) as { accessToken?: string; refreshToken?: string };
      const token = tokens.refreshToken ?? tokens.accessToken;
      if (token !== undefined && !(await this.oauth.revoke(token))) this.log.warn("구글 토큰 폐기가 실패했다 (연결 행은 지웠다): " + row.id);
    } catch {
      this.log.warn("구글 토큰을 읽어 폐기하지 못했다 (연결 행은 지웠다): " + row.id);
    }
  }
}

function isExpiredError(error: unknown): boolean {
  return error instanceof AppError && error.code === "CONNECTION_EXPIRED";
}

/** 받은 범위로 수준을 정한다: `calendar.events`가 있으면 일정 만들기까지(read_write), 아니면 읽기만 (Y-31). */
export function levelOfScopes(scopes: unknown): "read" | "read_write" {
  return Array.isArray(scopes) && scopes.includes(CALENDAR_WRITE_SCOPE) ? "read_write" : "read";
}

function toView(row: ConnectionRow): ConnectionView {
  return { id: row.id, serviceId: PROVIDER, status: row.status === "connected" ? "connected" : "expired", level: levelOfScopes(row.scopes) };
}
