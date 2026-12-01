import { Global, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { CLOCK, systemClock } from "./clock";
import { AppExceptionFilter } from "./filters/app-exception.filter";
import { AdminGuard } from "./guards/admin.guard";
import { InternalSignatureGuard } from "./guards/internal-signature.guard";

/** 가드, 시계, 에러 필터. 세션 가드(SessionGuard)는 SESSION_VERIFIER를 내보내는 auth 모듈과 같이 쓴다. */
@Global()
@Module({
  imports: [EventEmitterModule.forRoot()],
  providers: [{ provide: CLOCK, useValue: systemClock }, { provide: APP_FILTER, useClass: AppExceptionFilter }, AdminGuard, InternalSignatureGuard],
  exports: [CLOCK, AdminGuard, InternalSignatureGuard],
})
export class CommonModule {}
