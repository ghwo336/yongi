import { createApiClient } from "./api";
import type { AppConfig } from "./config";
import { clipboard, haptics, links } from "./device";
import { createGoogleAuth } from "./google-auth";
import { createMarooKyc } from "./maroo-kyc";
import type { MarooKycClient } from "./maroo-kyc";
import type * as KycMock from "./maroo-kyc-mock";
import { introVideoUrl } from "./intro-video";
import { photos } from "./photos";
import { pouchi } from "./pouchi";
import { push } from "./push";
import type { AppServices } from "./services";
import { session } from "./session";
import { expoFetchTransport } from "./sse";

/** 목 KYC는 개발 빌드에서 목 모드를 명시적으로 켰을 때만 (release 번들에는 들어가지 않는다). 그 밖에는 주소가 없으면 닫힌 클라이언트. */
function kycFor(config: AppConfig): MarooKycClient {
  if (__DEV__ && config.pouchiMock) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("./maroo-kyc-mock") as typeof KycMock).createMockMarooKyc();
  }
  return createMarooKyc(config.marooKycUrl);
}

/** 실제 서비스 묶음 (시험은 testing/render.tsx의 목을 쓴다). 세션 거절(AUTH_REQUIRED)은 `onAuthRequired`가 맡는다 (Q-30). */
export function createAppServices(config: AppConfig, onAuthRequired: () => void): AppServices {
  return {
    api: createApiClient({ baseUrl: config.apiUrl, getToken: () => session.get(), onAuthRequired }),
    session,
    sse: expoFetchTransport,
    pouchi,
    push,
    kyc: kycFor(config),
    google: createGoogleAuth(config.googleIosClientId),
    haptics,
    clipboard,
    links,
    photos,
    introVideoUrl: introVideoUrl(config.apiUrl),
  };
}
