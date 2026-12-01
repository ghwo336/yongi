import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addAssociatedDomain, addCallbackActivity, addMavenRepository, fetchIosSdk, isReleaseBuild, parseReturnUrl } from "../plugin/with-pouchi.cjs";
import sdk from "../native-sdk.cjs";

type Manifest = { manifest: { application: Array<{ activity?: Array<Record<string, unknown>> }> } };
const root = join(__dirname, "..");

function manifest(): Manifest {
  return { manifest: { application: [{ activity: [{ $: { "android:name": ".MainActivity" } }] }] } };
}

describe("복귀 주소 읽기", () => {
  it("https는 호스트와 경로로 나눈다 (도메인을 코드에 적지 않고 값에서 읽는다)", () => {
    expect(parseReturnUrl("https://app.example.test/pouchi/callback")).toEqual({ scheme: "https", host: "app.example.test", path: "/pouchi/callback" });
  });

  it("비어 있으면 null, 모양이 틀리거나 경로 없는 https는 오류", () => {
    expect(parseReturnUrl(undefined)).toBeNull();
    expect(parseReturnUrl("  ")).toBeNull();
    expect(() => parseReturnUrl("not a url")).toThrow(/주소 모양/);
    expect(() => parseReturnUrl("https://app.example.test")).toThrow(/경로/);
  });

  it("개발용 사용자 지정 스킴도 읽는다", () => {
    expect(parseReturnUrl("yongi://pouchi/callback")).toMatchObject({ scheme: "yongi", host: "pouchi", path: "/callback" });
  });
});

describe("iOS Associated Domains", () => {
  it("applinks:<호스트>를 더하고 두 번 더하지 않는다. 있던 값은 지키지 않고 둔다", () => {
    const once = addAssociatedDomain({ "com.apple.developer.associated-domains": ["webcredentials:x.test"], other: 1 }, "app.example.test");
    expect(once).toEqual({ "com.apple.developer.associated-domains": ["webcredentials:x.test", "applinks:app.example.test"], other: 1 });
    expect(addAssociatedDomain(once, "app.example.test")).toEqual(once);
    expect(addAssociatedDomain({}, "h.test")).toEqual({ "com.apple.developer.associated-domains": ["applinks:h.test"] });
  });
});

describe("Android 콜백 액티비티", () => {
  it("PouchiCallbackActivity에 autoVerify App Link intent filter를 더하고, 다시 해도 하나", () => {
    const m = manifest();
    const parsed = { scheme: "https", host: "app.example.test", path: "/pouchi/callback" };
    addCallbackActivity(m, parsed);
    addCallbackActivity(m, parsed);
    const activities = m.manifest.application[0]?.activity ?? [];
    const cb = activities.find((a) => (a.$ as Record<string, string>)["android:name"] === "io.pouchi.bridge.PouchiCallbackActivity");
    expect(cb).toBeDefined();
    expect((cb?.$ as Record<string, string>)["android:exported"]).toBe("true");
    // AAR이 같은 액티비티를 선언하므로 병합 규칙이 붙어 있다
    expect((cb?.$ as Record<string, string>)["tools:node"]).toBe("merge");
    expect((m.manifest as unknown as { $: Record<string, string> }).$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
    const filters = cb?.["intent-filter"] as Array<Record<string, unknown>>;
    expect(filters).toHaveLength(1);
    expect(filters[0]?.$).toEqual({ "android:autoVerify": "true" });
    expect(filters[0]?.data).toEqual([{ $: { "android:scheme": "https", "android:host": "app.example.test", "android:path": "/pouchi/callback" } }]);
    expect(activities).toHaveLength(2);
  });

  it("개발용 스킴은 autoVerify 없이", () => {
    const m = manifest();
    addCallbackActivity(m, { scheme: "yongi", host: "pouchi", path: "/callback" });
    const cb = (m.manifest.application[0]?.activity ?? []).find((a) => Array.isArray(a["intent-filter"]));
    expect((cb?.["intent-filter"] as Array<Record<string, unknown>>)[0]?.$).toBeUndefined();
  });
});

describe("iOS SDK 받기 실패", () => {
  const boom = (): void => {
    throw new Error("network");
  };

  it("개발 빌드는 알리고 계속하고, 출시 빌드(production)는 빌드를 실패시킨다", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(() => fetchIosSdk({}, boom)).not.toThrow();
    expect(warn).toHaveBeenCalled();
    expect(() => fetchIosSdk({ NODE_ENV: "production" }, boom)).toThrow(/출시 빌드/);
    expect(() => fetchIosSdk({ EAS_BUILD_PROFILE: "production" }, boom)).toThrow(/출시 빌드/);
    // 건너뛰기 표시도 출시 빌드에서는 통하지 않는다
    expect(() => fetchIosSdk({ POUCHI_SKIP_SDK_FETCH: "1", NODE_ENV: "production" }, boom)).toThrow(/출시 빌드/);
    expect(() => fetchIosSdk({ POUCHI_SKIP_SDK_FETCH: "1" }, boom)).not.toThrow();
    expect(isReleaseBuild({ EAS_BUILD_PROFILE: "development" })).toBe(false);
    warn.mockRestore();
  });
});

describe("Maven 저장소", () => {
  it("allprojects 저장소에 더하고, 이미 있으면 그대로", () => {
    const gradle = "allprojects {\n  repositories {\n    google()\n  }\n}\n";
    const out = addMavenRepository(gradle, "https://m.example.test/maven");
    expect(out).toContain('maven { url "https://m.example.test/maven" }');
    expect(addMavenRepository(out, "https://m.example.test/maven")).toBe(out);
    expect(addMavenRepository("// empty\n", "https://m.example.test/maven")).toContain("allprojects");
  });
});

describe("네이티브 SDK 기록과 파일이 맞는다", () => {
  it("android build.gradle이 native-sdk.cjs의 저장소와 의존을 쓴다", () => {
    const gradle = readFileSync(join(root, "android/build.gradle"), "utf8");
    expect(gradle).toContain(sdk.android.maven);
    expect(gradle).toContain(sdk.android.artifact);
  });

  it("iOS 프레임워크 여섯 개의 sha256이 64자리 16진수", () => {
    const entries = Object.entries(sdk.ios.frameworks);
    expect(entries).toHaveLength(6);
    for (const [, sum] of entries) expect(sum).toMatch(/^[0-9a-f]{64}$/);
  });

  it("모듈 이름이 JS와 네이티브 세 곳에서 같다", () => {
    const js = readFileSync(join(root, "src/native-module.ts"), "utf8");
    expect(js).toContain('NATIVE_MODULE_NAME = "YongiPouchi"');
    expect(readFileSync(join(root, "ios/YongiPouchiModule.swift"), "utf8")).toContain('Name("YongiPouchi")');
    expect(readFileSync(join(root, "android/src/main/java/expo/modules/yongipouchi/YongiPouchiModule.kt"), "utf8")).toContain('Name("YongiPouchi")');
  });
});
