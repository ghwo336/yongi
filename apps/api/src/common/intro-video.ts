import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, INTRO_VIDEO } from "@yongi/shared";
import type { NextFunction, Request, Response } from "express";

/** 파일이 없거나 설정이 비었을 때. 앱은 이 응답을 영상 실패로 받아 "영상을 불러오지 못했어요"를 보인다. */
function notFound(res: Response): void {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "용이 소개 영상 파일이 없다" } });
}

/**
 * 용이 소개 영상 정적 파일 (DR-113). 인증 없음, GET과 HEAD만. 파일 경로는 설정 INTRO_VIDEO_FILE (절대 경로).
 * 영상 재생기(iOS AVPlayer)는 바이트 범위 요청(Range)을 쓰므로 express sendFile의 범위 응답(206)을 그대로 쓴다.
 * 경로가 비었거나 파일이 없으면 404. 파일 경로나 이름은 응답에 싣지 않는다.
 */
export function introVideoHandler(file: string | undefined) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if ((req.method !== "GET" && req.method !== "HEAD") || (req.path !== "/" && req.path !== "")) {
      next();
      return;
    }
    if (file === undefined) {
      notFound(res);
      return;
    }
    res.sendFile(file, { acceptRanges: true, maxAge: "1h", headers: { "Content-Type": "video/mp4" } }, (err?: Error) => {
      if (err !== undefined && !res.headersSent) notFound(res);
    });
  };
}

/** Nest 경로보다 먼저 붙인다 (listen 전에 부른다). 경로는 shared `INTRO_VIDEO.path` 하나가 원본이다. */
export function mountIntroVideo(app: NestExpressApplication, file: string | undefined): void {
  app.use(API_PREFIX + INTRO_VIDEO.path, introVideoHandler(file));
}
