// 見積書（EST）の量から、単価を入れると金額が出るExcelを dist/ に作る。
// 使い方: node tools/estimate.mjs [--root <dir>]
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "../scripts/check-docs.mjs";
import { readTable, section } from "../scripts/markdown.mjs";

const here = resolve(fileURLToPath(import.meta.url), "..");
const at = process.argv.indexOf("--root");
const root = at > 0 ? resolve(process.argv[at + 1]) : resolve(here, "..");
const fail = (message) => {
  console.error(`エラー: ${message}`);
  process.exit(1);
};
const { errors, docs } = inspect(root);
if (errors.length > 0) fail(`先に文書の検査を通してください\n${errors.join("\n")}`);
const estimates = docs.filter((d) => d.id?.startsWith("EST-"));
if (estimates.length === 0) fail("見積書がありません。docs/01_requirements/_template-estimate.md から作ってください");
const { title } = JSON.parse(readFileSync(join(root, "delivery.config.json"), "utf8"));
const out = join(root, "dist");
mkdirSync(out, { recursive: true });
for (const doc of estimates) {
  const rows = (name) => readTable(section(doc.text, name) ?? "");
  const data = join(out, ".estimate.json");
  const target = join(out, `見積もり_${doc.id}_v${doc.version}.xlsx`);
  writeFileSync(data, JSON.stringify({ title, id: doc.id, version: doc.version, labor: rows("開発と体制"), running: rows("動かし続ける費用"), terms: rows("計算の条件") }));
  const run = spawnSync("uv", ["run", "--quiet", join(here, "estimate_sheet.py"), data, target], { stdio: "inherit" });
  rmSync(data);
  if (run.error || run.status !== 0) fail("Excelを作れませんでした。uv が必要です（https://docs.astral.sh/uv/）");
  console.log(target);
}
console.log("単価を入れたファイルは、見てよい人だけの場所に置いてください（このリポジトリに入れない）");
