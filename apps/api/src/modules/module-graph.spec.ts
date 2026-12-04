import "reflect-metadata";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ModulesContainer } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../test/config";
import { createTestDb } from "../../test/db";
import type { TestDb } from "../../test/db";
import { configModule } from "../../test/harness";
import { CommonModule } from "../common/common.module";
import { DbModule } from "../db/db.module";
import { FEATURE_MODULES } from "./index";
import { MODULE_GRAPH, MODULE_NAMES, moduleClassName } from "./module-graph";

/** 위키(structure.md 모듈 표)는 새 클론에 없으므로 이 시험은 위키를 읽지 않는다. 상수(module-graph.ts)와 실제 Nest 주입을 비교한다. */

type Graph = Record<string, readonly string[]>;

function findCycle(graph: Graph): string[] | null {
  const state = new Map<string, 1 | 2>();
  const visit = (name: string, path: string[]): string[] | null => {
    if (state.get(name) === 1) return [...path, name];
    if (state.get(name) === 2) return null;
    state.set(name, 1);
    for (const dep of graph[name] ?? []) {
      const found = visit(dep, [...path, name]);
      if (found !== null) return found;
    }
    state.set(name, 2);
    return null;
  };
  for (const name of Object.keys(graph)) {
    const found = visit(name, []);
    if (found !== null) return found;
  }
  return null;
}

describe("모듈 그래프 상수", () => {
  it("모듈 28개, 모든 의존은 그래프 안의 모듈이고 자기 자신을 가리키지 않는다", () => {
    expect(MODULE_NAMES).toHaveLength(28);
    for (const [name, deps] of Object.entries(MODULE_GRAPH as Graph)) {
      for (const dep of deps) {
        expect(MODULE_NAMES as readonly string[], name + " -> " + dep).toContain(dep);
        expect(dep).not.toBe(name);
      }
      expect(new Set(deps).size, name + " 의존 중복").toBe(deps.length);
    }
  });

  it("순환이 없다", () => {
    expect(findCycle(MODULE_GRAPH as Graph)).toBeNull();
  });

  it("순환을 잡아내는 검사 자체가 동작한다", () => {
    expect(findCycle({ a: ["b"], b: ["c"], c: ["a"] })).toEqual(["a", "b", "c", "a"]);
  });

  it("바닥 모듈(의존 없음)은 identity, jobs, chain, pouchi 넷이다 (identity는 마루 KYC 서버를 부르고 체인을 읽지 않는다)", () => {
    expect(MODULE_NAMES.filter((n) => MODULE_GRAPH[n].length === 0).sort()).toEqual(["chain", "identity", "jobs", "pouchi"]);
  });
});

describe("실제 Nest 주입과 비교 (앱 모듈 전체가 뜬다)", () => {
  let t: TestDb;
  let moduleRef: TestingModule;

  beforeAll(async () => {
    t = await createTestDb();
    moduleRef = await Test.createTestingModule({
      imports: [configModule(testConfig({ databaseUrl: t.url })), CommonModule, DbModule, ...FEATURE_MODULES],
    }).compile();
    await moduleRef.init();
  });
  afterAll(async () => {
    await moduleRef.close();
    await t.drop();
  });

  const classNames = new Map(MODULE_NAMES.map((n) => [moduleClassName(n), n]));
  // 전역으로 연결되는 기능 모듈 (auth는 SESSION_VERIFIER를 전역으로 내보낸다)
  const globalFeature = new Set<string>(["auth"]);

  it("모듈 클래스 28개가 모두 올라왔고 이름이 그래프와 같다", () => {
    expect(FEATURE_MODULES.map((m) => m.name).sort()).toEqual([...classNames.keys()].sort());
    const container = moduleRef.get(ModulesContainer, { strict: false });
    const loaded = [...container.values()].map((m) => m.metatype?.name ?? "").filter((n) => classNames.has(n));
    expect(loaded.sort()).toEqual([...classNames.keys()].sort());
  });

  it("각 모듈이 import한 모듈 집합이 그래프의 의존과 같다 (전역 auth는 암묵 연결이라 선언된 import만 본다)", () => {
    const actual: Record<string, string[]> = {};
    for (const cls of FEATURE_MODULES) {
      const declared = (Reflect.getMetadata("imports", cls) ?? []) as Array<{ name: string }>;
      actual[classNames.get(cls.name) ?? cls.name] = declared.map((d) => classNames.get(d.name) ?? "?" + d.name).sort();
    }
    const expected: Record<string, string[]> = {};
    for (const n of MODULE_NAMES) expected[n] = [...MODULE_GRAPH[n]].sort();
    expect(actual).toEqual(expected);
    expect(findCycle(actual)).toBeNull();
  });

  it("Nest가 만든 모듈 연결도 선언과 어긋나지 않는다 (전역 모듈 연결만 더 있다)", () => {
    const container = moduleRef.get(ModulesContainer, { strict: false });
    for (const mod of container.values()) {
      const name = classNames.get(mod.metatype?.name ?? "");
      if (name === undefined) continue;
      const linked = [...mod.imports].filter((i) => !i.isGlobal).map((i) => classNames.get(i.metatype?.name ?? "")).filter((n): n is NonNullable<typeof n> => n !== undefined);
      expect(linked.sort(), name).toEqual([...MODULE_GRAPH[name]].filter((d) => !globalFeature.has(d)).sort());
    }
  });

  it("서비스가 주입받는 다른 모듈의 제공자는 모두 그래프가 허락한 의존의 것이다", () => {
    const container = moduleRef.get(ModulesContainer, { strict: false });
    const owner = new Map<unknown, string>();
    for (const mod of container.values()) {
      const name = classNames.get(mod.metatype?.name ?? "");
      if (name === undefined) continue;
      for (const token of mod.providers.keys()) owner.set(token, name);
    }
    const violations: string[] = [];
    for (const mod of container.values()) {
      const name = classNames.get(mod.metatype?.name ?? "");
      if (name === undefined) continue;
      const allowed = new Set<string>(MODULE_GRAPH[name]);
      for (const wrapper of mod.providers.values()) {
        const metatype = wrapper.metatype;
        if (typeof metatype !== "function") continue;
        const params = (Reflect.getMetadata("self:paramtypes", metatype) ?? []) as Array<{ index: number; param: unknown }>;
        for (const { param } of params) {
          const target = owner.get(param);
          if (target !== undefined && target !== name && !allowed.has(target)) violations.push(name + " 의 " + metatype.name + " 이 " + target + " 를 주입한다 (표에 없는 의존)");
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("import 목록에 forwardRef가 없다 (그래프 밖 순환을 우회하지 않는다)", () => {
    for (const cls of FEATURE_MODULES) {
      const imports = (Reflect.getMetadata("imports", cls) ?? []) as unknown[];
      for (const i of imports) expect(typeof i, cls.name).toBe("function");
    }
  });
});

describe("소스에 forwardRef를 쓰지 않는다", () => {
  const srcDir = fileURLToPath(new URL("..", import.meta.url));
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const full = join(dir, n);
      if (statSync(full).isDirectory()) return files(full);
      return full.endsWith(".ts") && !full.endsWith(".spec.ts") ? [full] : [];
    });
  }

  it("apps/api/src 어디에도 없다", () => {
    const offenders = files(srcDir).filter((f) => /forwardRef/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
