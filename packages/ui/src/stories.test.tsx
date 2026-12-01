import fs from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react-native";
import type { ComponentType, ReactElement } from "react";

/**
 * 하네스 스토리 목록이 읽히고 전부 그려지는지 본다 (docs/wiki/tech/app/ui/_index.md "하네스 필수").
 * 부품 폴더 규칙(본체, styles, stories, test, README, index)도 같이 본다.
 */
const SRC = __dirname;

type StoryLike = { args?: Record<string, unknown>; render?: (args: Record<string, unknown>, context: never) => ReactElement };
type MetaLike = { title: string; component: ComponentType<Record<string, unknown>>; args?: Record<string, unknown> };

/** 부품 폴더는 <Name>.tsx 본체로 찾는다 (스토리 파일이 없는 부품도 걸려야 한다). theme은 부품이 아니다. */
function partDirs(): { area: string; name: string; dir: string }[] {
  const found: { area: string; name: string; dir: string }[] = [];
  for (const area of fs.readdirSync(SRC)) {
    const areaDir = path.join(SRC, area);
    if (!fs.statSync(areaDir).isDirectory() || area === "testing") continue;
    for (const name of fs.readdirSync(areaDir)) {
      const dir = path.join(areaDir, name);
      if (fs.statSync(dir).isDirectory() && fs.existsSync(path.join(dir, `${name}.tsx`)) && name !== "theme") {
        found.push({ area, name, dir });
      }
    }
  }
  return found;
}

const parts = partDirs();

describe("부품 폴더", () => {
  test("부품이 하나 이상 있다", () => {
    expect(parts.length).toBeGreaterThan(0);
  });

  test.each(parts)("$area/$name 파일 구성", ({ name, dir }) => {
    for (const file of [`${name}.tsx`, `${name}.styles.ts`, `${name}.stories.tsx`, `${name}.test.tsx`, "README.md", "index.ts"]) {
      expect({ name, file, exists: fs.existsSync(path.join(dir, file)) }).toEqual({ name, file, exists: true });
    }
  });
});

describe("하네스 스토리", () => {
  test.each(parts)("$area/$name 스토리가 전부 그려진다", async ({ area, name, dir }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(path.join(dir, `${name}.stories`)) as Record<string, unknown>;
    const meta = mod["default"] as MetaLike;
    expect(meta.title).toBe(`${area}/${name}`);
    const stories = Object.entries(mod).filter(([key]) => key !== "default") as [string, StoryLike][];
    expect(stories.length).toBeGreaterThan(0);
    for (const [, story] of stories) {
      const args = { ...meta.args, ...story.args };
      const element = story.render ? story.render(args, {} as never) : <meta.component {...args} />;
      const view = await render(element);
      await view.unmount();
    }
  });
});
