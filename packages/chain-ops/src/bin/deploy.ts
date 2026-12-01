import process from "node:process";
import { runDeployCli } from "../cli-deploy";

process.exitCode = await runDeployCli(process.argv.slice(2), process.env, {
  out: (line) => process.stdout.write(line + "\n"),
  err: (line) => process.stderr.write(line + "\n"),
});
