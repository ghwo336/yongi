import process from "node:process";
import { runPolicyCli } from "../cli-policy";

process.exitCode = await runPolicyCli(process.argv.slice(2), process.env, {
  out: (line) => process.stdout.write(line + "\n"),
  err: (line) => process.stderr.write(line + "\n"),
});
