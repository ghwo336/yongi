import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { IdentityController } from "./identity.controller";
import { IdentityRepository } from "./identity.repository";
import { IdentityService } from "./identity.service";

/** 본인 인증. 의존: chain. */
@Module({
  imports: [ChainModule],
  controllers: [IdentityController],
  providers: [IdentityRepository, IdentityService],
  exports: [IdentityService],
})
export class IdentityModule {}
