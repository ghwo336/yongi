import { Global, Module } from "@nestjs/common";
import { SESSION_VERIFIER } from "../../common/guards/session.guard";
import { AgentsModule } from "../agents/agents.module";
import { PouchiModule } from "../pouchi/pouchi.module";
import { UsersModule } from "../users/users.module";
import { AuthController } from "./auth.controller";
import { AuthRepository } from "./auth.repository";
import { AuthService } from "./auth.service";

/**
 * 파우치 로그인 검증과 세션. 의존: pouchi, users, agents.
 * 세션 가드가 어느 모듈에서나 쓰이므로 SESSION_VERIFIER만 전역으로 내보낸다 (다른 모듈이 auth를 import하지 않는다).
 */
@Global()
@Module({
  imports: [PouchiModule, UsersModule, AgentsModule],
  controllers: [AuthController],
  providers: [AuthRepository, AuthService, { provide: SESSION_VERIFIER, useExisting: AuthService }],
  exports: [AuthService, SESSION_VERIFIER],
})
export class AuthModule {}
