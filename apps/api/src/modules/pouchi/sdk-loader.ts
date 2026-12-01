import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AppError } from "@yongi/shared";
import type { PouchiSdkClient } from "./sdk-client";
import type { SdkClientOptions } from "./sdk-types";

/** 받은 SDK의 위치 (vendor/pouchi/fetch-sdk.mjs가 푼다). 설치본이 있으면 그것도 본다. */
const FETCHED = new URL("../../../../../vendor/pouchi/sdk/package/dist/server.js", import.meta.url);

export type SdkModule = { createVerifiedServerWaasClient(options: SdkClientOptions): Promise<PouchiSdkClient> };

export const SDK_MISSING_MESSAGE = "파우치 서버 SDK가 없다. `pnpm --filter @yongi/api pouchi:fetch-sdk`로 받는다 (POUCHI_ADAPTER=beta8에만 필요)";

/**
 * 파우치 SDK를 처음 쓸 때 불러온다 (POUCHI_ADAPTER=beta8일 때만). 없으면 이유를 말하고 던진다: 조용히 목으로 바꾸지 않는다.
 * `location`은 시험이 다른 곳을 가리키려고 넣는다.
 */
export async function loadSdk(location: URL = FETCHED): Promise<SdkModule> {
  const path = fileURLToPath(location);
  if (!existsSync(path)) throw new AppError("INTERNAL", SDK_MISSING_MESSAGE);
  const loaded = (await import(pathToFileURL(path).href)) as { default?: SdkModule } & Partial<SdkModule>;
  const mod = typeof loaded.createVerifiedServerWaasClient === "function" ? (loaded as SdkModule) : loaded.default;
  if (mod === undefined || typeof mod.createVerifiedServerWaasClient !== "function") throw new AppError("INTERNAL", "파우치 SDK 모양이 기대와 다르다");
  return mod;
}
