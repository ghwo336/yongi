import { Logger } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { ServerBridgeError, ServerWaasApiError, ServerWaasBindingError } from "@pouchi/sdk/server";

const log = new Logger("Pouchi");

/** 어느 일을 하다 난 오류인가. 같은 오류도 일에 따라 우리 코드가 다르다. */
export type PouchiOp = "login" | "createSign" | "getSign" | "bridgeResult";

/**
 * SDK 오류를 AppErrorCode(POUCHI_*)로 바꿔 던질 오류를 만든다 (errors.md). 로그에는 오류 종류와 코드, 상태만 남긴다:
 * 오류 메시지와 요청 본문, 키는 찍지 않는다.
 * 파우치 오류 코드는 이 SDK 버전에서 일부 빠질 수 있다 (YF-03). 코드를 모르면 상태와 종류로만 가른다.
 */
export function mapSdkError(error: unknown, op: PouchiOp): AppError {
  if (error instanceof AppError) return error;
  const what = describe(error);
  log.warn("파우치 호출 실패 op=" + op + " " + what);

  if (error instanceof ServerBridgeError) {
    return op === "login" ? new AppError("AUTH_REQUIRED", "파우치 로그인 결과를 확인할 수 없다") : new AppError("POUCHI_SUBMISSION_FAILED", "브리지 결과를 확인할 수 없다");
  }
  if (error instanceof ServerWaasBindingError) {
    // 키가 기대한 테넌트, 환경, 체인과 다르다: 서버 설정 문제다. 사용자에게 파우치 탓으로 말하지 않는다.
    return new AppError("INTERNAL", "파우치 설정이 맞지 않는다");
  }
  if (error instanceof ServerWaasApiError) return mapApiError(error, op);
  if (isTransport(error)) return new AppError("POUCHI_TIMEOUT", "파우치 응답을 받지 못했다");
  return new AppError("INTERNAL", "파우치 호출 중 알 수 없는 오류");
}

function mapApiError(error: ServerWaasApiError, op: PouchiOp): AppError {
  const code = error.code.toUpperCase();
  if (code.includes("SPONSOR")) return new AppError("POUCHI_SPONSORSHIP_EXHAUSTED", "파우치 가스 대납 한도가 끝났다");
  if (code.includes("IN_PROGRESS") || error.status === 429) return new AppError("POUCHI_BUSY", "파우치가 앞선 서명을 처리 중이다");
  if (error.status === 401 || error.status === 403) {
    // 앱 키가 거절당했거나 승인 전이다 (서버 설정 문제)
    return new AppError("INTERNAL", "파우치가 서버 키를 받아들이지 않았다");
  }
  if (error.status === 404 && (op === "getSign" || op === "bridgeResult")) return new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 서명 요청");
  if (op === "login" && error.status >= 400 && error.status < 500) return new AppError("AUTH_REQUIRED", "파우치 로그인 결과를 확인할 수 없다");
  if (error.status >= 500) return new AppError("POUCHI_TIMEOUT", "파우치가 응답하지 못했다");
  return new AppError("POUCHI_SUBMISSION_FAILED", "파우치가 요청을 받아들이지 않았다");
}

/** 네트워크로 응답을 못 받은 오류 (fetch 실패, 시간 초과). 값 검사 오류와 가른다. */
function isTransport(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "AbortError" || error.name === "TimeoutError") return true;
  return error instanceof TypeError && (error.message.includes("fetch failed") || error.cause !== undefined);
}

function describe(error: unknown): string {
  if (error instanceof ServerWaasApiError) return "ServerWaasApiError status=" + String(error.status) + " code=" + error.code;
  if (error instanceof ServerBridgeError) return "ServerBridgeError code=" + error.code;
  if (error instanceof ServerWaasBindingError) return "ServerWaasBindingError field=" + error.field;
  return error instanceof Error ? error.name : typeof error;
}
