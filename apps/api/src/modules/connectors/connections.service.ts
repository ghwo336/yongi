import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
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
const CALENDAR_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.events.readonly"];
const ALLOWED_SCOPES: ReadonlySet<string> = new Set([
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  ...CALENDAR_SCOPES,
]);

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
        ...(connected ? { disconnect: { title: GOOGLE_DISCONNECT.title, lines: GOOGLE_DISCONNECT.lines.map((l) => ({ ...l })) } } : {}),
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

function toView(row: ConnectionRow): ConnectionView {
  return { id: row.id, serviceId: PROVIDER, status: row.status === "connected" ? "connected" : "expired" };
}
