import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { PouchiModule } from "../pouchi/pouchi.module";
import { PaymentService } from "./payment.service";

/** 결제 판정. 의존: chain, pouchi. 컨트롤러가 없다 (결제와 전화의 입구는 errand-actions의 confirm 하나). */
@Module({ imports: [ChainModule, PouchiModule], providers: [PaymentService], exports: [PaymentService] })
export class PaymentModule {}
