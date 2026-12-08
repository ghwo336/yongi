import Jimp from "jimp-compact";
import type { PhotoStore } from "../src/modules/market/photo-store";

/** 시험용 진짜 JPEG (풀 수 있는 그림). 위치 정보 등은 `withExif`로 따로 붙인다. */
export async function realJpeg(width: number, height: number, color = 0xff8800ff): Promise<Buffer> {
  return new Jimp(width, height, color).quality(90).getBufferAsync(Jimp.MIME_JPEG);
}

const seg = (marker: number, payload: Buffer): Buffer => {
  const header = Buffer.alloc(4);
  header[0] = 0xff;
  header[1] = marker;
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
};

/** EXIF(TIFF, 큰 끝 순서): 방향(선택)과 GPS 위도, 경도 (서울 근처). 시험이 위치 정보가 정말 들어 있음을 보이는 데 쓴다. */
export function exifTiff(options: { orientation?: number; gps?: boolean } = {}): Buffer {
  const entries: Buffer[] = [];
  const u16 = (n: number): Buffer => {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(n);
    return b;
  };
  const u32 = (n: number): Buffer => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const entry = (tag: number, type: number, count: number, value: Buffer): Buffer => Buffer.concat([u16(tag), u16(type), u32(count), value]);
  const ifd0Count = (options.orientation === undefined ? 0 : 1) + (options.gps === true ? 1 : 0);
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const gpsIfdOffset = 8 + ifd0Size;
  if (options.orientation !== undefined) entries.push(entry(0x0112, 3, 1, Buffer.concat([u16(options.orientation), u16(0)])));
  if (options.gps === true) entries.push(entry(0x8825, 4, 1, u32(gpsIfdOffset)));
  const ifd0 = Buffer.concat([u16(ifd0Count), ...entries, u32(0)]);
  let gps = Buffer.alloc(0);
  if (options.gps === true) {
    // GPS IFD: 위도 참조, 위도, 경도 참조, 경도 (값은 IFD 뒤)
    const gpsEntries = 4;
    const gpsSize = 2 + gpsEntries * 12 + 4;
    const dataStart = gpsIfdOffset + gpsSize;
    const rational3 = (a: number, b: number, c: number): Buffer => Buffer.concat([u32(a), u32(1), u32(b), u32(1), u32(c), u32(1)]);
    const lat = rational3(37, 33, 59);
    const lon = rational3(126, 58, 41);
    gps = Buffer.concat([
      u16(gpsEntries),
      entry(0x0001, 2, 2, Buffer.from("N\0\0\0", "latin1")),
      entry(0x0002, 5, 3, u32(dataStart)),
      entry(0x0003, 2, 2, Buffer.from("E\0\0\0", "latin1")),
      entry(0x0004, 5, 3, u32(dataStart + lat.length)),
      u32(0),
      lat,
      lon,
    ]);
  }
  return Buffer.concat([Buffer.from("MM\0*", "latin1"), u32(8), ifd0, gps]);
}

/** JPEG의 SOI 바로 뒤에 EXIF(APP1), IPTC(APP13), 주석(COM), XMP(APP1)를 끼운다. */
export function withMetadata(jpeg: Buffer, options: { orientation?: number; gps?: boolean } = { gps: true }): Buffer {
  return Buffer.concat([
    jpeg.subarray(0, 2),
    seg(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), exifTiff(options)])),
    seg(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>owner=hojae-secret</x:xmpmeta>", "latin1")),
    seg(0xed, Buffer.from("Photoshop 3.0\0IPTC-secret-caption", "latin1")),
    seg(0xfe, Buffer.from("comment-secret", "latin1")),
    jpeg.subarray(2),
  ]);
}

/** 머리 조각(이미지 데이터 시작 전까지)의 표식 번호 목록. */
export function jpegMarkers(jpeg: Buffer): number[] {
  const out: number[] = [];
  let pos = 2;
  while (pos + 4 <= jpeg.length) {
    const marker = jpeg[pos + 1] as number;
    out.push(marker);
    if (marker === 0xda) break;
    pos += 2 + jpeg.readUInt16BE(pos + 2);
  }
  return out;
}

/** 사진 저장소 가짜 (메모리). 시험이 저장된 바이트를 직접 본다. */
export class MemoryChatStore implements PhotoStore {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();
  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(key, { bytes: Buffer.from(bytes), contentType });
  }
  signedUrl(key: string, ttlSec: number): string {
    return "https://photos.test/" + key + "?ttl=" + String(ttlSec);
  }
  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
  async get(key: string): Promise<Buffer | null> {
    return this.objects.get(key)?.bytes ?? null;
  }
}

/** 이 바이트에 위치 정보나 메타데이터의 낌새가 있는가 (표식이 아니라 글자까지 본다). */
export function hasMetadataTraces(bytes: Buffer): boolean {
  const text = bytes.toString("latin1");
  return ["Exif", "GPS", "xmpmeta", "Photoshop", "IPTC", "comment-secret", "hojae-secret", "http://ns.adobe.com"].some((needle) => text.includes(needle));
}
