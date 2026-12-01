import { Global, Module } from "@nestjs/common";
import { APP_CONFIG, loadConfig } from "./config";

/** 설정 검증은 모듈 시작 때 한 번. 틀리면 이 팩토리가 던져서 앱이 뜨지 않는다. */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig(process.env) }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
