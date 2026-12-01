export type Logger = { info(msg: string): void; warn(msg: string): void; error(msg: string): void };

/** 로그에는 번호 전문, 비밀, 통화 글(자막, 공유 값)을 쓰지 않는다. 호출하는 쪽이 번호는 maskNumber로 가린다. */
export const consoleLogger: Logger = {
  info: (m) => console.log("[call-bridge] " + m),
  warn: (m) => console.warn("[call-bridge] " + m),
  error: (m) => console.error("[call-bridge] " + m),
};

export const silentLogger: Logger = { info: () => undefined, warn: () => undefined, error: () => undefined };
