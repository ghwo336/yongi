// 연결이 던지는 유일한 오류 (interface.md, money/errors.md "연결 오류 → AppErrorCode"). 서버 감싸기가 AppErrorCode로 바꾼다.
import type { ConnectorErrorName } from "@yongi/shared";

export class ConnectorError extends Error {
  readonly code: ConnectorErrorName;
  readonly retryAfterMs?: number;
  constructor(code: ConnectorErrorName, message: string, retryAfterMs?: number) {
    super(message);
    this.name = "ConnectorError";
    this.code = code;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}
