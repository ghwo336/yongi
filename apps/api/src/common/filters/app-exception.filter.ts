import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { Catch, HttpException, Logger } from "@nestjs/common";
import type { AppErrorCode, ErrorResponse } from "@yongi/shared";
import { AppError, httpStatusFor } from "@yongi/shared";
import type { Response } from "express";
import { ZodError } from "zod";

type Mapped = { status: number; body: ErrorResponse };

function body(code: AppErrorCode, message: string, extra: { field?: string; facts?: ErrorResponse["error"]["facts"]; reason?: string } = {}): Mapped {
  const error: ErrorResponse["error"] = { code, message };
  if (extra.field !== undefined) error.field = extra.field;
  if (extra.facts !== undefined) error.facts = extra.facts;
  if (extra.reason !== undefined) error.reason = extra.reason;
  return { status: httpStatusFor(code), body: { error } };
}

/** 모든 오류를 `{ error: { code: AppErrorCode, message, field?, facts?, reason? } }`로 맞춘다. 응답 형식을 맞추는 곳은 이 필터 하나다. */
export function mapException(exception: unknown): Mapped {
  if (exception instanceof AppError) {
    return body(exception.code, exception.message, { field: exception.field, facts: exception.facts, reason: exception.reason });
  }
  if (exception instanceof ZodError) {
    const first = exception.issues[0];
    return body("VALIDATION", first?.message ?? "입력이 올바르지 않다", {
      field: first && first.path.length > 0 ? first.path.map(String).join(".") : undefined,
    });
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status === 404) return body("NOT_FOUND", "없는 경로이거나 없는 자원");
    if (status === 401) return body("AUTH_REQUIRED", "로그인이 필요하다");
    if (status === 403) return body("FORBIDDEN", "권한이 없다");
    if (status === 400 || status === 413 || status === 415) return body("VALIDATION", "요청을 읽을 수 없다");
  }
  return body("INTERNAL", "서버 오류");
}

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("Errors");

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const mapped = mapException(exception);
    if (mapped.body.error.code === "INTERNAL") {
      // 알 수 없는 오류는 로그에 남긴다. 요청 본문, 토큰은 찍지 않는다.
      this.logger.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(mapped.status).json(mapped.body);
  }
}
