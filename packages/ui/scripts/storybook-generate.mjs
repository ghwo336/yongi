// 하네스 스토리 목록(.rnstorybook/storybook.requires.ts)을 만든다.
// 생성 파일은 require()를 쓰므로 린트 규칙에 걸린다. 머리에 린트 끔 표식을 붙여 커밋할 수 있게 한다.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generated = path.join(root, ".rnstorybook", "storybook.requires.ts");
const HEADER = "/* eslint-disable */\n";

execFileSync(process.execPath, [path.join(root, "node_modules/@storybook/react-native/bin/get-stories.js"), "--config-path", ".rnstorybook"], {
  cwd: root,
  stdio: "inherit",
});

const text = fs.readFileSync(generated, "utf8");
if (!text.startsWith(HEADER)) {
  fs.writeFileSync(generated, HEADER + text);
}
