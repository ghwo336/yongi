// forge build 산출물(contracts/out)에서 ABI를 읽어 packages/shared/src/abi/*.ts 를 만든다.
// 결정적이다: 같은 산출물이면 같은 바이트. 사용: node contracts/scripts/gen-abi.mjs [--check]
//   --check  파일을 쓰지 않고, 있는 파일과 다르면 1로 끝낸다 (verify 규칙 A0)
import process from "node:process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = join(root, "contracts", "out");
const abiDir = join(root, "packages", "shared", "src", "abi");

// [컨트랙트 이름, 내보낼 상수 이름, 파일 이름]
const TARGETS = [["ErrandRouter", "errandRouterAbi", "errand-router.ts"]];

function render(contract, constName) {
  const artifact = JSON.parse(readFileSync(join(outDir, `${contract}.sol`, `${contract}.json`), "utf8"));
  const body = JSON.stringify(artifact.abi, null, 2);
  return [
    `// 생성물: 손으로 고치지 않는다. 원본은 contracts/src/${contract}.sol, 다시 만들기는 \`pnpm contracts:abi\`.`,
    `export const ${constName} = ${body} as const;`,
    "",
  ].join("\n");
}

function renderIndex() {
  const lines = TARGETS.map(([, , file]) => `export * from "./${file.replace(/\.ts$/, "")}";`);
  return [
    "// 생성물: 손으로 고치지 않는다. 다시 만들기는 `pnpm contracts:abi` (contracts/scripts/gen-abi.mjs).",
    ...lines,
    "",
  ].join("\n");
}

const check = process.argv.includes("--check");
const files = new Map(TARGETS.map(([c, n, f]) => [join(abiDir, f), render(c, n)]));
files.set(join(abiDir, "index.ts"), renderIndex());

// ABI의 ErrandRouter 오류 이름이 shared 대응표(ROUTER_ERROR_CODES)와 같은 집합인가 (위키 errors.md 표와 같다)
function routerErrorNames() {
  // 라우터가 직접 선언한 오류. OpenZeppelin이 더하는 오류(소유자, 초기화, 업그레이드, 재진입)는 대응표 밖이다.
  const source = readFileSync(join(root, "contracts", "src", "ErrandRouter.sol"), "utf8");
  const abi = JSON.parse(readFileSync(join(outDir, "ErrandRouter.sol", "ErrandRouter.json"), "utf8")).abi;
  const inAbi = new Set(abi.filter((e) => e.type === "error").map((e) => e.name));
  return [...source.matchAll(/^\s*error (\w+)\(/gm)].map((m) => m[1]).filter((n) => inAbi.has(n));
}

function sharedRouterErrorNames() {
  const text = readFileSync(join(root, "packages", "shared", "src", "errors", "chain-errors.ts"), "utf8");
  const block = text.match(/export const ROUTER_ERROR_CODES = \{([\s\S]*?)\} as const/);
  if (!block) throw new Error("ROUTER_ERROR_CODES를 찾지 못했다");
  return [...block[1].matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
}

let stale = 0;
if (check) {
  const abiNames = new Set(routerErrorNames());
  const sharedNames = new Set(sharedRouterErrorNames());
  for (const n of abiNames) {
    if (!sharedNames.has(n)) {
      process.stderr.write(`shared 오류 대응표에 없는 컨트랙트 오류: ${n}` + "\n");
      stale += 1;
    }
  }
  for (const n of sharedNames) {
    if (!abiNames.has(n)) {
      process.stderr.write(`컨트랙트에 없는 shared 오류 이름: ${n}` + "\n");
      stale += 1;
    }
  }
}
for (const [path, text] of files) {
  if (check) {
    const current = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (current !== text) {
      process.stderr.write(`ABI 생성물이 최신이 아니다: ${path}` + "\n");
      stale += 1;
    }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}
process.exit(stale ? 1 : 0);
