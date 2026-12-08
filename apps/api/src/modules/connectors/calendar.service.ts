import { Inject, Injectable } from "@nestjs/common";
import { CALENDAR_WRITE_SCOPE } from "@yongi/connectors";
import type { CalendarEventDraft, CalendarItem } from "@yongi/connectors";
import { ConnectionUnusableError, ConnectionsService } from "./connections.service";
import { ConnectorsService } from "./connectors.service";

/** 일정 읽기 결과. 연결이 없거나 만료면 던지지 않고 이유를 돌려준다 (호출한 쪽이 사용자에게 풀어 쓴다). 그 밖의 실패(구글 장애, 설정 없음)는 AppError로 던진다. */
export type CalendarReading = { status: "ok"; items: CalendarItem[] } | { status: "not_connected" } | { status: "expired" };

/** 일정 만들기 결과. created와 exists는 만들어졌다, rejected는 구글이 확실히 거절, unknown은 받았는지 모른다. 나머지는 구글을 부르기 전에 막혔다. */
export type CalendarCreating = { status: "created" | "exists" | "rejected" | "unknown" | "not_connected" | "expired" | "scope_missing" };

class ScopeMissing extends Error {}

/**
 * 저장된 구글 연결(`ConnectionsService.withConnection`)로 일정을 읽는다 (`ConnectorsService.readCalendar`). 일정 원문은 저장하지 않는다:
 * 읽은 값은 호출한 쪽이 쓰고 버린다. 읽기 전용이다 (돈, 전화, 쓰기 없음).
 */
@Injectable()
export class CalendarService {
  constructor(
    @Inject(ConnectionsService) private readonly connections: ConnectionsService,
    @Inject(ConnectorsService) private readonly connectors: ConnectorsService,
  ) {}

  /** 구글 연결 상태와 받은 수준 (일정 만들기를 열 수 있나). */
  access(userId: string): Promise<"not_connected" | "expired" | "read" | "read_write"> {
    return this.connections.access(userId);
  }

  /**
   * 일정 만들기. writes 모듈이 사용자 확인 뒤에 저장된 내용으로만 부른다. 쓰기 범위가 없으면 구글을 부르지 않는다.
   * 구글이 401이면(만들지 않았다) 연결을 다시 확인해 한 번 다시 한다: 일정 id가 쓰기 id라 같은 쓰기가 두 번 들어가지 않는다.
   * 그 밖의 오류는 자동으로 다시 하지 않는다. 시간 초과와 5xx는 `unknown` (보냈는지 모른다).
   */
  async createEvent(userId: string, draft: CalendarEventDraft): Promise<CalendarCreating> {
    try {
      const outcome = await this.connections.withConnection(userId, async (handle) => {
        if (!handle.scopes.includes(CALENDAR_WRITE_SCOPE)) throw new ScopeMissing();
        return this.connectors.createCalendarEvent(userId, draft, handle);
      });
      return { status: outcome.kind };
    } catch (error) {
      if (error instanceof ScopeMissing) return { status: "scope_missing" };
      if (error instanceof ConnectionUnusableError) return { status: error.reason };
      throw error;
    }
  }

  async read(userId: string, range: { fromMs: number; toMs: number }): Promise<CalendarReading> {
    try {
      const items = await this.connections.withConnection(userId, (handle) => this.connectors.readCalendar(userId, range, handle));
      return { status: "ok", items };
    } catch (error) {
      if (error instanceof ConnectionUnusableError) return { status: error.reason };
      throw error;
    }
  }
}
