import { Module } from "@nestjs/common";
import { CommonModule } from "./common/common.module";
import { ConfigModule } from "./config/config.module";
import { DbModule } from "./db/db.module";
import { FEATURE_MODULES } from "./modules";

@Module({ imports: [ConfigModule, CommonModule, DbModule, ...FEATURE_MODULES] })
export class AppModule {}
