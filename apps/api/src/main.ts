import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX } from "@yongi/shared";
import { AppModule } from "./app.module";
import { ConfigError } from "./config/config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ""));
  app.enableShutdownHooks();
  await app.listen(Number.parseInt(process.env["PORT"] ?? "3000", 10), "0.0.0.0");
}

bootstrap().catch((e: unknown) => {
  // 설정이 틀리면 어느 변수인지 말하고 뜨지 않는다 (docs/wiki/ops/secrets.md "필수와 선택").
  console.error(e instanceof ConfigError ? e.message : e);
  process.exit(1);
});
