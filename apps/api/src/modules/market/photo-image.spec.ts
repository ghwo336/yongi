import { AppError } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, cleanPhoto } from "./photo-image";

/** 시험용 JPEG: SOI, (APP1 EXIF + GPS 글자), (APP13), (COM), (APP2 색 프로필), SOF0(w x h), SOS, 데이터, EOI. */
function jpeg(width: number, height: number, withMeta = true): Buffer {
  const seg = (marker: number, payload: Buffer): Buffer => {
    const header = Buffer.alloc(4);
    header[0] = 0xff;
    header[1] = marker;
    header.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([header, payload]);
  };
  const sof = Buffer.alloc(15);
  sof[0] = 8; // 정밀도
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = 3; // 성분 수
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  const data = Buffer.from([0x12, 0x34, 0x56, 0xff, 0xd9]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...(withMeta
      ? [
          seg(0xe1, Buffer.from("Exif\0\0GPSLatitude=37.5665 GPSLongitude=126.9780")),
          seg(0xed, Buffer.from("Photoshop 3.0 IPTC-secret")),
          seg(0xfe, Buffer.from("comment-secret")),
          seg(0xe2, Buffer.from("ICC_PROFILE\0keepme")),
        ]
      : []),
    seg(0xc0, sof),
    sos,
    data,
  ]);
}

function png(width: number, height: number, withMeta = true): Buffer {
  const crc = Buffer.alloc(4); // 이 시험은 CRC를 검사하지 않는다 (조각 구조만)
  const chunk = (type: string, payload: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(payload.length, 0);
    return Buffer.concat([len, Buffer.from(type, "latin1"), payload, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(withMeta ? [chunk("tEXt", Buffer.from("Location\0Seoul-secret")), chunk("eXIf", Buffer.from("GPS-secret")), chunk("tIME", Buffer.alloc(7))] : []),
    chunk("IDAT", Buffer.from([1, 2, 3])),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("cleanPhoto", () => {
  it("JPEG: 크기를 읽고 EXIF(GPS), IPTC, 주석을 지우고 색 프로필과 이미지 데이터는 둔다", () => {
    const result = cleanPhoto(jpeg(640, 480));
    expect(result).toMatchObject({ type: "jpeg", contentType: "image/jpeg", width: 640, height: 480 });
    const text = result.bytes.toString("latin1");
    expect(text).not.toContain("GPSLatitude");
    expect(text).not.toContain("Exif");
    expect(text).not.toContain("IPTC-secret");
    expect(text).not.toContain("comment-secret");
    expect(text).toContain("keepme");
    expect(result.bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(result.bytes.subarray(result.bytes.length - 5)).toEqual(Buffer.from([0x12, 0x34, 0x56, 0xff, 0xd9]));
    expect(result.bytes.length).toBeLessThan(jpeg(640, 480).length);
  });

  it("JPEG: 끝 표시(EOI) 뒤에 붙은 것(두 번째 사진, 덧붙인 데이터)은 버린다", () => {
    const base = jpeg(640, 480, false);
    const second = Buffer.concat([Buffer.from("SECOND-IMAGE-GPS-secret"), jpeg(10, 10, true)]);
    const result = cleanPhoto(Buffer.concat([base, second]));
    expect(result.bytes.equals(base)).toBe(true);
    expect(result.bytes.toString("latin1")).not.toContain("secret");
  });

  it("JPEG: MPF(사진 안 사진)와 제조사 응용 조각은 버리고 ICC 색 프로필과 JFIF는 둔다", () => {
    const seg = (marker: number, payload: Buffer): Buffer => {
      const header = Buffer.alloc(4);
      header[0] = 0xff;
      header[1] = marker;
      header.writeUInt16BE(payload.length + 2, 2);
      return Buffer.concat([header, payload]);
    };
    const plain = jpeg(40, 30, false);
    const withExtras = Buffer.concat([
      plain.subarray(0, 2),
      seg(0xe0, Buffer.from("JFIF\0keep-jfif")),
      seg(0xe2, Buffer.from("MPF\0multi-picture-secret")),
      seg(0xe2, Buffer.from("ICC_PROFILE\0keep-icc")),
      seg(0xe4, Buffer.from("vendor-secret")),
      seg(0xef, Buffer.from("app15-secret")),
      plain.subarray(2),
    ]);
    const text = cleanPhoto(withExtras).bytes.toString("latin1");
    expect(text).toContain("keep-jfif");
    expect(text).toContain("keep-icc");
    expect(text).not.toContain("multi-picture-secret");
    expect(text).not.toContain("vendor-secret");
    expect(text).not.toContain("app15-secret");
  });

  it("메타데이터가 없는 JPEG는 바이트가 그대로다", () => {
    const original = jpeg(10, 20, false);
    expect(cleanPhoto(original).bytes.equals(original)).toBe(true);
  });

  it("PNG: 크기를 읽고 텍스트, EXIF, 시각 조각을 지운다", () => {
    const result = cleanPhoto(png(300, 200));
    expect(result).toMatchObject({ type: "png", contentType: "image/png", width: 300, height: 200 });
    const text = result.bytes.toString("latin1");
    expect(text).not.toContain("Seoul-secret");
    expect(text).not.toContain("GPS-secret");
    expect(text).not.toContain("tEXt");
    expect(text).not.toContain("tIME");
    expect(text).toContain("IDAT");
    expect(text).toContain("IEND");
  });

  const rejects = (bytes: Uint8Array): AppError => {
    try {
      cleanPhoto(bytes);
    } catch (e) {
      if (e instanceof AppError) return e;
    }
    throw new Error("거절해야 한다");
  };

  it("JPEG, PNG가 아니거나 깨졌거나 비었거나 너무 크면 MARKET_PHOTO_INVALID", () => {
    expect(rejects(Buffer.from([])).code).toBe("MARKET_PHOTO_INVALID");
    expect(rejects(Buffer.from("GIF89a....")).code).toBe("MARKET_PHOTO_INVALID");
    // HEIC (ftyp heic): 위치 정보를 안전하게 지울 수 없어 받지 않는다
    expect(rejects(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(16)])).code).toBe("MARKET_PHOTO_INVALID");
    expect(rejects(jpeg(10, 10).subarray(0, 20)).code).toBe("MARKET_PHOTO_INVALID"); // 끊긴 JPEG
    expect(rejects(png(10, 10).subarray(0, png(10, 10).length - 12)).code).toBe("MARKET_PHOTO_INVALID"); // IEND 없음
    expect(rejects(Buffer.alloc(MAX_PHOTO_BYTES + 1, 0xff)).code).toBe("MARKET_PHOTO_INVALID");
    expect(rejects(jpeg(0, 0)).code).toBe("MARKET_PHOTO_INVALID");
  });
});
