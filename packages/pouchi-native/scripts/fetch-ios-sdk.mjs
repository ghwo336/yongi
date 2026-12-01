// iOS 파우치 SDK(PouchiNativeSDK의 xcframework 여섯 개)를 받아 ios/Frameworks에 푼다.
// 받는 곳과 sha256은 native-sdk.cjs (파우치 Package.swift의 binaryTarget 값과 같다). 맞지 않으면 지우고 실패한다.
// 사용: pnpm --filter @yongi/pouchi-native fetch:ios-sdk  (config plugin이 prebuild 때도 부른다)
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = createRequire(import.meta.url)("../native-sdk.cjs").ios;
const target = join(root, "ios", "Frameworks");

function say(text) {
  process.stdout.write(text + "\n");
}

async function fetchOne(name, sha256) {
  const dest = join(target, name + ".xcframework");
  // 받을 때 zip의 sha256을 꼬리표로 남긴다. 폴더가 있어도 꼬리표가 기록과 같아야 믿는다 (바뀌었거나 일부만 있으면 다시 받는다).
  const stampFile = join(target, name + ".sha256");
  if (existsSync(dest) && existsSync(stampFile) && readFileSync(stampFile, "utf8").trim() === sha256) {
    say("있음: " + name);
    return;
  }
  rmSync(dest, { recursive: true, force: true });
  const file = name + "-" + manifest.version + ".xcframework.zip";
  const response = await globalThis.fetch(manifest.baseUrl + "/" + file);
  if (!response.ok) throw new Error(file + " 받기 실패 (HTTP " + String(response.status) + ")");
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) throw new Error(file + " sha256이 다르다 (기대 " + sha256 + ", 실제 " + actual + ")");
  const zip = join(target, file);
  writeFileSync(zip, bytes);
  try {
    execFileSync("unzip", ["-q", "-o", zip, "-d", target], { stdio: "inherit" });
  } finally {
    rmSync(zip, { force: true });
  }
  if (!existsSync(dest)) throw new Error(file + " 안에 " + name + ".xcframework가 없다");
  writeFileSync(stampFile, sha256 + "\n");
  say("받음: " + name);
}

mkdirSync(target, { recursive: true });
for (const [name, sha256] of Object.entries(manifest.frameworks)) {
  await fetchOne(name, sha256);
}
