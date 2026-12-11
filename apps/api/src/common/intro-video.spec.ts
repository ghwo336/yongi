import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INTRO_VIDEO } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../test/harness";
import type { TestApp } from "../../test/harness";
import { mountIntroVideo } from "./intro-video";

describe("용이 소개 영상 정적 파일 (DR-113)", () => {
  let dir: string;
  let file: string;
  const bytes = Buffer.from(Array.from({ length: 64 }, (_, i) => i));
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "yongi-intro-"));
    file = join(dir, "intro.mp4");
    writeFileSync(file, bytes);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  async function withApp(path: string | undefined, run: (app: TestApp) => Promise<void>): Promise<void> {
    const app = await startApp({}, undefined, (nest) => mountIntroVideo(nest, path));
    try {
      await run(app);
    } finally {
      await app.close();
    }
  }

  it("인증 없이 파일 전체를 mp4로 준다", async () => {
    await withApp(file, async (app) => {
      const res = await fetch(app.url + "/api" + INTRO_VIDEO.path);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("video/mp4");
      expect(res.headers.get("accept-ranges")).toBe("bytes");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes);
    });
  });

  it("바이트 범위 요청에는 206과 그 조각만 (영상 재생기가 쓴다)", async () => {
    await withApp(file, async (app) => {
      const res = await fetch(app.url + "/api" + INTRO_VIDEO.path, { headers: { Range: "bytes=10-19" } });
      expect(res.status).toBe(206);
      expect(res.headers.get("content-range")).toBe("bytes 10-19/64");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes.subarray(10, 20));
    });
  });

  it("설정이 비면 404 (앱은 영상 실패로 보인다)", async () => {
    await withApp(undefined, async (app) => {
      const res = await app.call("GET", INTRO_VIDEO.path);
      expect(res.status).toBe(404);
      expect(res.json).toMatchObject({ error: { code: "NOT_FOUND" } });
    });
  });

  it("설정한 파일이 없으면 404이고 경로를 싣지 않는다", async () => {
    await withApp(join(dir, "missing.mp4"), async (app) => {
      const res = await app.call("GET", INTRO_VIDEO.path);
      expect(res.status).toBe(404);
      expect(JSON.stringify(res.json)).not.toContain(dir);
    });
  });

  it("GET, HEAD 밖의 메서드는 받지 않는다", async () => {
    await withApp(file, async (app) => {
      const res = await app.call("POST", INTRO_VIDEO.path, { body: {} });
      expect(res.status).toBe(404);
    });
  });
});
