import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { PaymentModule } from "../payment/payment.module";
import { AgentsController } from "./agents.controller";
import { AgentsRepository } from "./agents.repository";
import { AgentsService } from "./agents.service";

/** 용이 깨우기. 의존: payment, chain. */
@Module({
  imports: [PaymentModule, ChainModule],
  controllers: [AgentsController],
  providers: [AgentsRepository, AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}
