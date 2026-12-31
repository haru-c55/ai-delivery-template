// api/ にあるOpenAPIの書式を調べる。1つもなければ何もしない。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(fileURLToPath(import.meta.url), "../..");
const at = process.argv.indexOf("--root");
const dir = join(at > 0 ? resolve(process.argv[at + 1]) : repo, "api");
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith("openapi.yaml")).map((f) => join(dir, f)) : [];
if (files.length > 0) {
  const run = spawnSync("npx", ["--no-install", "redocly", "lint", "--config", join(repo, "redocly.yaml"), ...files], {
    cwd: repo, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, REDOCLY_TELEMETRY: "off", REDOCLY_SUPPRESS_UPDATE_NOTICE: "true" },
  });
  process.exitCode = run.status ?? 1;
}
