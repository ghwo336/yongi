import { AppError, CHAT_PHOTO_UPLOAD_MAX_BYTES } from "@yongi/shared";
import Jimp from "jimp-compact";
import { describe, expect, it } from "vitest";
import { hasMetadataTraces, jpegMarkers, realJpeg, withMetadata } from "../../../test/chat-photo-kit";
import { CHAT_PHOTO_MAX_PIXELS, reencodeChatPhoto, renderChatPhoto } from "./chat-photo-image";

const codeOf = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : "other:" + String(e);
  }
  return "none";
};

// 허용 표식: SOI 뒤에서 이미지 데이터 시작(SOS)까지 JFIF(E0), 표(DB, C4), 크기(C0), 재시작(DD)뿐이어야 한다
const ALLOWED_MARKERS = new Set([0xe0, 0xdb, 0xc4, 0xc0, 0xc2, 0xdd, 0xda]);

describe("대화 사진 다시 인코딩 (위치 정보 포함 메타데이터를 모두 지운다)", () => {
  it("GPS가 든 EXIF, XMP, IPTC, 주석이 있는 JPEG: 원본에는 정말 있고, 결과에는 아무 흔적도 없다", async () => {
    const original = withMetadata(await realJpeg(800, 600), { gps: true });
    // 시험이 의미 있으려면 원본에 위치 정보가 실제로 있어야 한다
    expect(jpegMarkers(original)).toEqual(expect.arrayContaining([0xe1, 0xed, 0xfe]));
    expect(original.toString("latin1")).toContain("Exif");
    expect(hasMetadataTraces(original)).toBe(true);

    const out = await reencodeChatPhoto(original);
    expect(out.contentType).toBe("image/jpeg");
    for (const m of jpegMarkers(out.bytes)) expect(ALLOWED_MARKERS.has(m), "표식 0x" + m.toString(16)).toBe(true);
    expect(hasMetadataTraces(out.bytes)).toBe(false);
    // 다시 쓴 것은 원본 바이트를 담고 있지 않다 (위치 글자 37, 126 같은 값 포함)
    expect(out.bytes.includes(original.subarray(60, 140))).toBe(false);
    expect({ w: out.w, h: out.h }).toEqual({ w: 800, h: 600 });
  });

  it("두 번째 걸러내기 전의 중간 결과에도 위치 정보와 EXIF 미리 보기, 주석이 없다 (jpeg-js가 쥔 원본 EXIF를 인코딩 전에 비운다)", async () => {
    const original = withMetadata(await realJpeg(800, 600), { gps: true, orientation: 1 });
    expect(hasMetadataTraces(original)).toBe(true);
    const intermediate = await renderChatPhoto(original);
    expect(hasMetadataTraces(intermediate)).toBe(false);
    expect(jpegMarkers(intermediate)).not.toContain(0xe1);
    expect(jpegMarkers(intermediate)).not.toContain(0xfe);
    expect(intermediate.includes(Buffer.from("Exif"))).toBe(false);
  });

  it("긴 변이 1600보다 길면 1600으로 줄이고 비율을 지킨다, 작은 그림은 키우지 않는다", async () => {
    const big = await reencodeChatPhoto(await realJpeg(2400, 1600));
    expect({ w: big.w, h: big.h }).toEqual({ w: 1600, h: 1067 });
    const tall = await reencodeChatPhoto(await realJpeg(1000, 4000));
    expect({ w: tall.w, h: tall.h }).toEqual({ w: 400, h: 1600 });
    const small = await reencodeChatPhoto(await realJpeg(320, 240));
    expect({ w: small.w, h: small.h }).toEqual({ w: 320, h: 240 });
  });

  it("EXIF 방향 1~8을 그림에 반영하고 (왼쪽 위 빨간 칸이 가야 할 모서리로 간다) 방향 정보는 남지 않는다", async () => {
    const img = new Jimp(120, 60, 0xffffffff);
    for (let x = 0; x < 30; x += 1) for (let y = 0; y < 30; y += 1) img.setPixelColor(0xff0000ff, x, y);
    const base = await img.quality(95).getBufferAsync(Jimp.MIME_JPEG);
    // [방향, 결과 가로, 결과 세로, 빨간 칸이 있는 모서리]
    const cases: [number, number, number, "TL" | "TR" | "BL" | "BR"][] = [
      [1, 120, 60, "TL"],
      [2, 120, 60, "TR"],
      [3, 120, 60, "BR"],
      [4, 120, 60, "BL"],
      [5, 60, 120, "TL"],
      [6, 60, 120, "TR"],
      [7, 60, 120, "BR"],
      [8, 60, 120, "BL"],
    ];
    for (const [orientation, w, h, corner] of cases) {
      const out = await reencodeChatPhoto(withMetadata(base, { orientation, gps: true }));
      expect({ orientation, w: out.w, h: out.h }).toEqual({ orientation, w, h });
      expect(jpegMarkers(out.bytes)).not.toContain(0xe1);
      const decoded = await Jimp.read(out.bytes);
      const at = { TL: [6, 6], TR: [w - 7, 6], BL: [6, h - 7], BR: [w - 7, h - 7] } as const;
      for (const name of ["TL", "TR", "BL", "BR"] as const) {
        const { r, g } = Jimp.intToRGBA(decoded.getPixelColor(at[name][0], at[name][1]));
        const red = r > 200 && g < 80;
        expect({ orientation, corner: name, red }).toEqual({ orientation, corner: name, red: name === corner });
      }
    }
  });

  it("JPEG만: PNG, 빈 파일, 아무 글은 CHAT_PHOTO_INVALID", async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
    expect(await codeOf(reencodeChatPhoto(png))).toBe("CHAT_PHOTO_INVALID");
    expect(await codeOf(reencodeChatPhoto(Buffer.alloc(0)))).toBe("CHAT_PHOTO_INVALID");
    expect(await codeOf(reencodeChatPhoto(Buffer.from("not an image")))).toBe("CHAT_PHOTO_INVALID");
  });

  it("끊긴 JPEG, 풀 수 없는 JPEG은 CHAT_PHOTO_INVALID", async () => {
    const good = await realJpeg(200, 100);
    expect(await codeOf(reencodeChatPhoto(good.subarray(0, 30)))).toBe("CHAT_PHOTO_INVALID");
    // 머리는 온전한데 데이터가 깨졌다: 풀기에서 거절되거나 (풀리면) 메타데이터 없는 JPEG이다. 어느 쪽이든 던지거나 깨끗해야 한다
    const broken = Buffer.concat([good.subarray(0, good.length - 40), Buffer.alloc(30, 0xab), Buffer.from([0xff, 0xd9])]);
    const code = await codeOf(reencodeChatPhoto(broken));
    expect(["CHAT_PHOTO_INVALID", "none"]).toContain(code);
  });

  it("5MB를 넘으면 CHAT_PHOTO_TOO_LARGE (풀기 전에 거절)", async () => {
    const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(CHAT_PHOTO_UPLOAD_MAX_BYTES)]);
    expect(await codeOf(reencodeChatPhoto(huge))).toBe("CHAT_PHOTO_TOO_LARGE");
  });

  it("머리에 적힌 크기가 터무니없이 크면 풀지 않고 거절한다", async () => {
    const good = await realJpeg(64, 64);
    const patched = Buffer.from(good);
    // SOF0 조각을 찾아 가로 세로를 8000 x 8000으로 고친다
    let pos = 2;
    while (patched[pos + 1] !== 0xc0) pos += 2 + patched.readUInt16BE(pos + 2);
    patched.writeUInt16BE(8000, pos + 5);
    patched.writeUInt16BE(8000, pos + 7);
    expect(8000 * 8000).toBeGreaterThan(CHAT_PHOTO_MAX_PIXELS);
    expect(CHAT_PHOTO_MAX_PIXELS).toBeGreaterThanOrEqual(2048 * 2048);
    expect(CHAT_PHOTO_MAX_PIXELS).toBeLessThan(5_000_000);
    expect(await codeOf(reencodeChatPhoto(patched))).toBe("CHAT_PHOTO_INVALID");
  });
});
