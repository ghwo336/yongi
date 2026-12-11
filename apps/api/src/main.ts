import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX } from "@yongi/shared";
import { AppModule } from "./app.module";
import { mountIntroVideo } from "./common/intro-video";
import { ConfigError, loadConfig } from "./config/config";

/** 서버가 듣는 포트. 앞단(caddy)이 /api를 여기로 넘긴다 (docs infra). 환경 변수 이름을 더하지 않으려 상수로 둔다. */
const API_PORT = 3001;

async function bootstrap(): Promise<void> {
  // 설정이 틀리면 어느 변수인지 말하고 뜨지 않는다 (loadConfig가 던진다)
  const config = loadConfig(process.env);
  if (config.worker) {
    // 작업자 프로세스: HTTP 없이 jobs 처리기만 돈다 (WORKER=1, 같은 이미지)
    const worker = await NestFactory.createApplicationContext(AppModule);
    worker.enableShutdownHooks();
    return;
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ""));
  // 용이 소개 영상 정적 파일 (DR-113, 인증 없음). 설정이 비면 404
  mountIntroVideo(app, config.introVideoFile);
  app.enableShutdownHooks();
  await app.listen(API_PORT, "0.0.0.0");
}

bootstrap().catch((e: unknown) => {
  console.error(e instanceof ConfigError ? e.message : e);
  process.exit(1);
});
