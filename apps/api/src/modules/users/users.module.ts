import { Module } from "@nestjs/common";
import { AgentsModule } from "../agents/agents.module";
import { IdentityModule } from "../identity/identity.module";
import { UsersController } from "./users.controller";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

/** 사용자와 프로필. 의존: identity, agents. */
@Module({
  imports: [IdentityModule, AgentsModule],
  controllers: [UsersController],
  providers: [UsersRepository, UsersService],
  exports: [UsersService],
})
export class UsersModule {}
