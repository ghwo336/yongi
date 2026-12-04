/** 파우치 네이티브 모듈의 JS API 경계 (docs/wiki/tech/app/pouchi-native.md "JS API"). 어느 길(NA, NB)이든 같다. */
export type PouchiConfig = { apiUrl: string; tenantId: string; returnUrl: string; chainId: number };

export type PouchiLoginResult = { kind: "session_handle" | "access_token"; value: string };

export type SignRequestInput = { requestId: string; title: string };

/** 창에서 무슨 일이 있었나일 뿐이다. 결제 성공은 서버가 영수증으로 판정한다 (approved여도 앱은 서버 답을 기다린다). */
export type SignRequestResult = {
  status: "approved" | "rejected" | "cancelled" | "unknown";
  resultHandle?: string;
};

/** 바꿔 끼우는 구현. 1b에서 네이티브 SDK를 감싼 구현이 같은 모양으로 들어온다. */
export type PouchiNative = {
  configure(config: PouchiConfig): void;
  login(): Promise<PouchiLoginResult>;
  openSignRequest(input: SignRequestInput): Promise<SignRequestResult>;
  /** 문장 서명 (SIWE 같은 로그인 문장). 서명 값(0x 16진수)을 돌려준다. 파우치 브리지에 아직 없으면 UNSUPPORTED로 던진다. */
  signSiweMessage(message: string): Promise<string>;
  logout(): Promise<void>;
};

export type PouchiErrorCode =
  | "NOT_CONFIGURED"
  | "NOT_IMPLEMENTED"
  /** 이 구현(네이티브 브리지)이 그 일을 지원하지 않는다 (지금: 문장 서명). 사용자가 다시 눌러도 같다. */
  | "UNSUPPORTED"
  | "BUSY"
  | "LOGIN_CANCELLED"
  /** 이 빌드에 네이티브 모듈이 없다 (Expo Go, 모듈을 넣기 전 개발 빌드). 개발 빌드를 다시 만든다. */
  | "NATIVE_MODULE_MISSING"
  /** 네이티브 모듈은 있는데 파우치 SDK 파일이 없다 (iOS: `pnpm --filter @yongi/pouchi-native fetch:ios-sdk` 뒤 prebuild). */
  | "SDK_NOT_INSTALLED"
  /** 파우치 SDK나 네이티브 쪽이 오류를 냈다 (창을 열 수 없음, 복귀 주소 거절, 만료 등). message에 네이티브 코드가 있다. */
  | "NATIVE_FAILED";

/** 문자열 throw 대신 코드를 가진 오류 (code-style.md). */
export class PouchiError extends Error {
  readonly code: PouchiErrorCode;
  constructor(code: PouchiErrorCode, message: string) {
    super(message);
    this.name = "PouchiError";
    this.code = code;
  }
}
