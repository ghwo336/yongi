import { Inject, Injectable } from "@nestjs/common";
import type { CalendarItem } from "@yongi/connectors";
import { ConnectionUnusableError, ConnectionsService } from "./connections.service";
import { ConnectorsService } from "./connectors.service";

/** 일정 읽기 결과. 연결이 없거나 만료면 던지지 않고 이유를 돌려준다 (호출한 쪽이 사용자에게 풀어 쓴다). 그 밖의 실패(구글 장애, 설정 없음)는 AppError로 던진다. */
export type CalendarReading = { status: "ok"; items: CalendarItem[] } | { status: "not_connected" } | { status: "expired" };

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
