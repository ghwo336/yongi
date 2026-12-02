import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { S3PhotoStore, presignUrl } from "./photo-store";

describe("presignUrl: AWS 문서의 서명 예시와 같은 값", () => {
  it("GET /test.txt, 24시간 (aws 문서 Signature V4 query string 예시)", () => {
    const url = presignUrl({
      method: "GET",
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      accessKey: "AKIAIOSFODNN7EXAMPLE", // verify-allow: R5 AWS 문서의 공개 예시 키 (비밀 아님)
      secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", // verify-allow: R5 AWS 문서의 공개 예시 키 (비밀 아님)
      region: "us-east-1",
      expiresSec: 86_400,
      nowMs: Date.UTC(2013, 4, 24, 0, 0, 0),
    });
    expect(url).toBe( // verify-allow: R5 AWS 문서의 공개 예시 키가 들어 있는 기대 주소 (비밀 아님)
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });
});

type Seen = { method: string; url: string; headers: IncomingHttpHeaders; body: Buffer };

describe("S3PhotoStore (가짜 S3 서버)", () => {
  let server: Server;
  let endpoint: string;
  const seen: Seen[] = [];
  let status = 200;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
        res.statusCode = status;
        res.end(status === 200 ? "" : "<Error>SECRET-DETAIL</Error>");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    endpoint = "http://127.0.0.1:" + String(typeof address === "object" && address !== null ? address.port : 0);
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const store = (): S3PhotoStore => new S3PhotoStore({ endpoint, bucket: "yongi-photos", accessKey: "test-access", secretKey: "test-secret" }, () => Date.UTC(2026, 11, 2, 3, 4, 5));

  it("put: 경로 방식 주소, 서명 헤더, 본문 해시", async () => {
    status = 200;
    seen.length = 0;
    const body = Buffer.from("photo-bytes");
    await store().put("listings/u1/p1.jpg", body, "image/jpeg");
    const req = seen[0] as Seen;
    expect(req.method).toBe("PUT");
    expect(req.url).toBe("/yongi-photos/listings/u1/p1.jpg");
    expect(req.body.equals(body)).toBe(true);
    expect(req.headers["content-type"]).toBe("image/jpeg");
    expect(req.headers["x-amz-date"]).toBe("20261202T030405Z");
    expect(req.headers["x-amz-content-sha256"]).toMatch(/^[0-9a-f]{64}$/);
    const auth = String(req.headers["authorization"]);
    expect(auth).toMatch(/^AWS4-HMAC-SHA256 Credential=test-access\/20261202\/us-east-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    expect(auth).not.toContain("test-secret");
  });

  it("delete: 있는 것도 없는 것(404)도 괜찮다", async () => {
    status = 200;
    seen.length = 0;
    await store().delete("listings/u1/p1.jpg");
    expect(seen[0]?.method).toBe("DELETE");
    status = 404;
    await expect(store().delete("listings/u1/missing.jpg")).resolves.toBeUndefined();
  });

  it("실패하면 상태만 말하고 응답 본문은 말하지 않는다", async () => {
    status = 403;
    await expect(store().put("k.jpg", Buffer.from("x"), "image/jpeg")).rejects.toThrow(/상태 403/);
    await expect(store().put("k.jpg", Buffer.from("x"), "image/jpeg")).rejects.not.toThrow(/SECRET-DETAIL/);
  });

  it("signedUrl: 짧은 읽기 주소 (만료, 서명, 키 이름)", () => {
    const url = new URL(store().signedUrl("listings/u1/p1.jpg", 300));
    expect(url.pathname).toBe("/yongi-photos/listings/u1/p1.jpg");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Credential")).toBe("test-access/20261202/us-east-1/s3/aws4_request");
    expect(url.toString()).not.toContain("test-secret");
  });
});
