import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * drizzle는 이미 올린 마이그레이션 중 가장 늦은 `when`보다 작은 항목을 건너뛴다. 새 마이그레이션의 `when`은 앞 것보다 항상 커야 한다 (손으로 고친 항목, 병합 뒤에도).
 */
describe("drizzle 저널", () => {
  const journal = JSON.parse(readFileSync(fileURLToPath(new URL("../../drizzle/meta/_journal.json", import.meta.url)), "utf8")) as { entries: Array<{ idx: number; when: number; tag: string }> };

  it("when이 항목 순서대로 엄격히 늘어난다", () => {
    for (let i = 1; i < journal.entries.length; i += 1) {
      const prev = journal.entries[i - 1];
      const cur = journal.entries[i];
      expect(cur?.when, (cur?.tag ?? "") + " 의 when이 앞 항목 " + (prev?.tag ?? "") + " 보다 커야 한다").toBeGreaterThan(prev?.when ?? 0);
    }
  });

  it("idx가 0부터 빠짐없이 이어지고 태그 번호와 같다", () => {
    journal.entries.forEach((e, i) => {
      expect(e.idx).toBe(i);
      expect(e.tag.startsWith(String(i).padStart(4, "0") + "_")).toBe(true);
    });
  });
});
