import { getChainConfig } from "@yongi/shared";
import * as native from "@yongi/pouchi-native";
import type { PouchiLoginResult, SignRequestInput, SignRequestResult } from "@yongi/pouchi-native";
import type { AppConfig } from "./config";

/** pouchi-native 얇은 어댑터 (structure.md `lib/pouchi.ts`). 화면과 컨테이너는 이것만 부른다. 1a는 목 구현. */
export type PouchiAdapter = {
  login(): Promise<PouchiLoginResult>;
  openSignRequest(input: SignRequestInput): Promise<SignRequestResult>;
  /** SIWE 같은 문장 서명. 지금 실제 브리지는 지원하지 않아 UNSUPPORTED로 던진다. */
  signSiweMessage(message: string): Promise<string>;
  logout(): Promise<void>;
};

export const pouchi: PouchiAdapter = {
  login: () => native.login(),
  openSignRequest: (input) => native.openSignRequest(input),
  signSiweMessage: (message) => native.signSiweMessage(message),
  logout: () => native.logout(),
};

/** 앱을 켤 때 한 번. 체인 ID는 shared 설정에서 (앱 설정과 .env에는 체인 값을 두지 않는다). */
export function configurePouchi(config: AppConfig["pouchi"]): void {
  native.configure({ ...config, chainId: getChainConfig().chainId });
}
