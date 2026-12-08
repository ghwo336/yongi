import { createHash, createHmac } from "node:crypto";

/**
 * 사진 저장소 (S3 호환, 경로 방식 주소: `<endpoint>/<bucket>/<key>`). 설정(PHOTO_STORE_*)이 비면 쓰지 않고 분명히 거절한다 (market.service).
 * 서명은 AWS Signature V4를 직접 만든다 (의존성 없음). 오브젝트 키는 서버가 만들고 사용자가 정하지 않는다.
 */
export type PhotoStoreConfig = { endpoint: string; bucket: string; accessKey: string; secretKey: string; region?: string };

export interface PhotoStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** 서명된 짧은 읽기 주소. */
  signedUrl(key: string, ttlSec: number, nowMs?: number): string;
  delete(key: string): Promise<void>;
  /** 저장된 바이트 (대화 사진을 모델에 줄 때). 없으면 null. */
  get(key: string): Promise<Buffer | null>;
}

const sha256 = (data: string | Uint8Array): string => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string): Buffer => createHmac("sha256", key).update(data).digest();

/** RFC 3986 인코딩 (S3 서명 규칙: 슬래시는 경로에서만 둔다). */
function uriEncode(value: string, keepSlash: boolean): string {
  let out = "";
  for (const ch of value) {
    if (/[A-Za-z0-9_.~-]/.test(ch)) out += ch;
    else if (ch === "/" && keepSlash) out += ch;
    else for (const b of Buffer.from(ch, "utf8")) out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

function amzDate(nowMs: number): { date: string; stamp: string } {
  const iso = new Date(nowMs).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { stamp: iso, date: iso.slice(0, 8) };
}

function signingKey(secret: string, date: string, region: string): Buffer {
  return hmac(hmac(hmac(hmac("AWS4" + secret, date), region), "s3"), "aws4_request");
}

export type PresignInput = {
  method: "GET";
  /** `host`와 경로는 서명에 들어간다. */
  host: string;
  path: string;
  accessKey: string;
  secretKey: string;
  region: string;
  expiresSec: number;
  nowMs: number;
  scheme?: "https" | "http";
};

/** 쿼리 서명(presigned) 주소. AWS 문서의 예시 값으로 시험한다. */
export function presignUrl(input: PresignInput): string {
  const { date, stamp } = amzDate(input.nowMs);
  const scope = date + "/" + input.region + "/s3/aws4_request";
  const params: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", input.accessKey + "/" + scope],
    ["X-Amz-Date", stamp],
    ["X-Amz-Expires", String(input.expiresSec)],
    ["X-Amz-SignedHeaders", "host"],
  ];
  const canonicalQuery = params
    .map(([k, v]) => [uriEncode(k, false), uriEncode(v, false)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => k + "=" + v)
    .join("&");
  const canonicalPath = uriEncode(input.path, true);
  const canonicalRequest = [input.method, canonicalPath, canonicalQuery, "host:" + input.host + "\n", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey(input.secretKey, date, input.region)).update(stringToSign).digest("hex");
  return (input.scheme ?? "https") + "://" + input.host + canonicalPath + "?" + canonicalQuery + "&X-Amz-Signature=" + signature;
}

export class S3PhotoStore implements PhotoStore {
  private readonly base: URL;
  private readonly region: string;

  constructor(private readonly config: PhotoStoreConfig, private readonly now: () => number = Date.now) {
    this.base = new URL(config.endpoint);
    this.region = config.region ?? "us-east-1";
  }

  private objectPath(key: string): string {
    const prefix = this.base.pathname.replace(/\/+$/, "");
    return prefix + "/" + this.config.bucket + "/" + key;
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.request("PUT", key, bytes, contentType);
  }

  async delete(key: string): Promise<void> {
    await this.request("DELETE", key, new Uint8Array(0), undefined);
  }

  async get(key: string): Promise<Buffer | null> {
    const response = await fetch(this.signedUrl(key, 60), { signal: AbortSignal.timeout(10_000) });
    if (response.status === 404) return null;
    // 주소에 서명이 들어 있어 상태만 말한다
    if (!response.ok) throw new Error("사진 저장소 GET 실패: 상태 " + String(response.status));
    return Buffer.from(await response.arrayBuffer());
  }

  signedUrl(key: string, ttlSec: number, nowMs: number = this.now()): string {
    return presignUrl({
      method: "GET",
      host: this.base.host,
      path: this.objectPath(key),
      accessKey: this.config.accessKey,
      secretKey: this.config.secretKey,
      region: this.region,
      expiresSec: ttlSec,
      nowMs,
      scheme: this.base.protocol === "http:" ? "http" : "https",
    });
  }

  private async request(method: "PUT" | "DELETE", key: string, body: Uint8Array, contentType: string | undefined): Promise<void> {
    const { date, stamp } = amzDate(this.now());
    const path = uriEncode(this.objectPath(key), true);
    const payloadHash = sha256(body);
    const headers: Record<string, string> = { host: this.base.host, "x-amz-content-sha256": payloadHash, "x-amz-date": stamp };
    if (contentType !== undefined) headers["content-type"] = contentType;
    const names = Object.keys(headers).sort();
    const canonicalHeaders = names.map((n) => n + ":" + (headers[n] as string).trim() + "\n").join("");
    const signedHeaders = names.join(";");
    const canonicalRequest = [method, path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = date + "/" + this.region + "/s3/aws4_request";
    const stringToSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonicalRequest)].join("\n");
    const signature = createHmac("sha256", signingKey(this.config.secretKey, date, this.region)).update(stringToSign).digest("hex");
    const authorization = "AWS4-HMAC-SHA256 Credential=" + this.config.accessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
    const { host: _host, ...sendHeaders } = headers;
    const response = await fetch(this.base.protocol + "//" + this.base.host + path, {
      method,
      headers: { ...sendHeaders, authorization },
      ...(method === "PUT" ? { body: Buffer.from(body) } : {}),
    });
    if (!response.ok && !(method === "DELETE" && response.status === 404)) {
      // 응답 본문에 서명 정보가 있을 수 있어 상태만 말한다
      throw new Error("사진 저장소 " + method + " 실패: 상태 " + String(response.status));
    }
  }
}
