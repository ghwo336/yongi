import { defineConfig } from "vitest/config";

export default defineConfig({
  // Nest 데코레이터는 legacy 방식이다. 주입은 @Inject(토큰)으로 명시하므로 메타데이터 방출은 필요 없다.
  oxc: { decorator: { legacy: true } },
  test: {
    include: ["src/**/*.spec.ts", "test/**/*.spec.ts"],
    globalSetup: ["./test/global-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
