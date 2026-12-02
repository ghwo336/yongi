import process from "node:process";
import { runDeployCli } from "../cli-deploy";

// pnpm exec 는 패키지 폴더에서 돈다. 사람이 친 상대 경로는 처음 있던 곳 기준이다.
if (process.env.INIT_CWD !== undefined && process.env.INIT_CWD !== "") process.chdir(process.env.INIT_CWD);

process.exitCode = await runDeployCli(process.argv.slice(2), process.env, {
  out: (line) => process.stdout.write(line + "\n"),
  err: (line) => process.stderr.write(line + "\n"),
});
