import { createApiClient } from "./api";
import type { AppConfig } from "./config";
import { clipboard, haptics, links } from "./device";
import { createGoogleAuth } from "./google-auth";
import { identity } from "./identity";
import { photos } from "./photos";
import { pouchi } from "./pouchi";
import { push } from "./push";
import type { AppServices } from "./services";
import { session } from "./session";
import { expoFetchTransport } from "./sse";

/** 실제 서비스 묶음 (시험은 testing/render.tsx의 목을 쓴다). 세션 거절(AUTH_REQUIRED)은 `onAuthRequired`가 맡는다 (Q-30). */
export function createAppServices(config: AppConfig, onAuthRequired: () => void): AppServices {
  return {
    api: createApiClient({ baseUrl: config.apiUrl, getToken: () => session.get(), onAuthRequired }),
    session,
    sse: expoFetchTransport,
    pouchi,
    push,
    identity,
    google: createGoogleAuth(config.googleIosClientId),
    haptics,
    clipboard,
    links,
    photos,
  };
}
