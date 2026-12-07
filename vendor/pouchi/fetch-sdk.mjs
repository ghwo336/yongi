// 파우치 서버 SDK(@pouchi/sdk)를 받아 vendor/pouchi/sdk에 푼다. 저장소에는 SDK 파일을 넣지 않는다 (재배포 허락이 글로 없다).
// 받는 곳과 sha256은 파우치 표준 SDK 공식 manifest(https://auth.pouchi.io/downloads/manifest.json, currentWebSdk)의 0.5.2 값이다 (2026-12-07 갱신, 서버 진입점 server.js는 0.5.1과 같음). 맞지 않으면 지우고 실패한다.
// 2026-12-02: 같은 파일(sha256 같음)이 pouchi.io/downloads/sdk/에서 auth.pouchi.io/downloads/npm/으로 옮겨졌다 (옛 주소 404).
// 사용: pnpm --filter @yongi/api pouchi:fetch-sdk   (POUCHI_ADAPTER=beta8로 서버를 띄우기 전에 한 번)
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const VERSION = "0.5.2";
const FILE = "pouchi-sdk-0.5.2.tgz";
const URL_BASE = "https://auth.pouchi.io/downloads/npm/";
// verify-allow: R5 공개 SDK 파일의 sha256 (키 아님)
const SHA256 = "4803e3a7fa1d38a76aa3f2426184730ae16f7ac9bd4a1f28fd717e4fc9332d41";

const target = join(here, "sdk");
const stamp = join(target, ".sha256");

function say(text) {
  process.stdout.write(text + "\n");
}

if (existsSync(stamp) && readFileSync(stamp, "utf8").trim() === SHA256 && existsSync(join(target, "package", "dist", "server.js"))) {
  say("있음: @pouchi/sdk " + VERSION);
} else {
  const response = await globalThis.fetch(URL_BASE + FILE);
  if (!response.ok) throw new Error(FILE + " 받기 실패 (HTTP " + String(response.status) + ")");
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== SHA256) throw new Error(FILE + " sha256이 다르다 (기대 " + SHA256 + ", 실제 " + actual + ")");
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const tgz = join(target, FILE);
  writeFileSync(tgz, bytes);
  try {
    execFileSync("tar", ["-xzf", tgz, "-C", target], { stdio: "inherit" });
  } finally {
    rmSync(tgz, { force: true });
  }
  writeFileSync(stamp, SHA256 + "\n");
  say("받음: @pouchi/sdk " + VERSION);
}
