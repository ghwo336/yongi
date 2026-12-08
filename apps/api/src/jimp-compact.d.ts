/** jimp-compact (순수 JS 이미지 처리, 이미 lockfile에 있던 것): 쓰는 모양만 적은 타입. */
declare module "jimp-compact" {
  interface JimpImage {
    bitmap: { width: number; height: number; data: Buffer };
    scaleToFit(w: number, h: number): JimpImage;
    getPixelColor(x: number, y: number): number;
    setPixelColor(color: number, x: number, y: number): JimpImage;
    quality(q: number): JimpImage;
    getBufferAsync(mime: string): Promise<Buffer>;
  }
  interface JimpStatic {
    MIME_JPEG: string;
    read(data: Buffer): Promise<JimpImage>;
    new (w: number, h: number, color?: number): JimpImage;
    intToRGBA(i: number): { r: number; g: number; b: number; a: number };
  }
  const Jimp: JimpStatic;
  export default Jimp;
}
