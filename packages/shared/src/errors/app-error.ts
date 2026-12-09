import type { FactLine } from "../domain/fact-line";
import type { AppErrorCode } from "./codes";

/** 에러는 AppErrorCode를 가진 이 클래스로만 던진다 (문자열 throw 금지, code-style.md). */
export class AppError extends Error {
  readonly code: AppErrorCode;
  /** 입력 검증 오류가 붙을 칸 이름 (InputError 보드). */
  readonly field?: string;
  readonly facts?: FactLine[];
  /** 같은 거절을 되풀이하지 않게 앱이 모양을 고르는 이유 코드 (DR-94, `ChatRejectReason`). 모르는 값은 앱이 보통 실패로 본다. */
  readonly reason?: string;

  constructor(code: AppErrorCode, message: string, options: { field?: string; facts?: FactLine[]; reason?: string; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    if (options.field !== undefined) this.field = options.field;
    if (options.facts !== undefined) this.facts = options.facts;
    if (options.reason !== undefined) this.reason = options.reason;
  }
}
