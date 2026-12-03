import { Global, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { CLOCK, systemClock } from "./clock";
import { AppExceptionFilter } from "./filters/app-exception.filter";
import { AdminGuard } from "./guards/admin.guard";
import { IdempotencyStore } from "./idempotency";
import { InternalSignatureGuard } from "./guards/internal-signature.guard";

/** 가드, 시계, 에러 필터, 같은 키 다시 묻기(멱등 저장소). 세션 가드(SessionGuard)는 SESSION_VERIFIER를 내보내는 auth 모듈과 같이 쓴다. */
@Global()
@Module({
  imports: [EventEmitterModule.forRoot()],
  providers: [{ provide: CLOCK, useValue: systemClock }, { provide: APP_FILTER, useClass: AppExceptionFilter }, AdminGuard, InternalSignatureGuard, IdempotencyStore],
  exports: [CLOCK, AdminGuard, InternalSignatureGuard, IdempotencyStore],
})
export class CommonModule {}
