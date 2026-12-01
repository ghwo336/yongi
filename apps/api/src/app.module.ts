import { Module } from "@nestjs/common";
import { CommonModule } from "./common/common.module";
import { ConfigModule } from "./config/config.module";
import { DbModule } from "./db/db.module";

@Module({ imports: [ConfigModule, CommonModule, DbModule] })
export class AppModule {}
