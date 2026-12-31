// ひな形のコピーを、案件用に1回だけ整える。終わると、このファイルも消える。
// 使い方: npm run init -- "案件名" [--name リポジトリ名] [--keep-examples]
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const stop = (message) => {
  console.error(`エラー: ${message}`);
  process.exit(1);
};
const git = (...args) => {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
const { values, positionals } = parseArgs({
  allowPositionals: true, options: { name: { type: "string" }, "keep-examples": { type: "boolean", default: false } },
});
const title = positionals[0]?.trim();
const name = values.name ?? basename(root).toLowerCase();
const keep = values["keep-examples"];

if (!title || positionals.length > 1) stop('案件名を1つ書いてください。例: npm run init -- "経費精算の刷新" --name expense');
if (/[\r\n<>]/.test(title)) stop("案件名に、改行と < > は使えません");
if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) stop(`リポジトリ名は半角の英小文字、数字、. _ - で書いてください: ${name}（--name で指定できます）`);
const configPath = join(root, "delivery.config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
if (config.title !== "<案件名>") stop(`すでに「${config.title}」として整えてあります`);
if (/[/:]ai-delivery-template(\.git)?$/.test(git("remote", "get-url", "origin") ?? "")) {
  stop("ここはひな形の本体です。案件用のリポジトリにコピーしてから実行してください");
}
// 元に戻せるよう、コミット済みの状態から始める
if (git("rev-parse", "--verify", "HEAD") === null || git("status", "--porcelain") !== "") {
  stop("先に、今の内容をすべてコミットしてください（失敗したときに元へ戻すため）");
}

const edit = (file, change) => {
  const path = join(root, file);
  writeFileSync(path, change(readFileSync(path, "utf8")));
};
/** 「template:start」から「template:end」までの行を消す。例題を残すときは目印の行だけを消す。 */
const strip = (text) => {
  let inside = false;
  return text.split("\n").filter((line) => {
    if (line.includes("template:start")) return (inside = true) && false;
    if (line.includes("template:end")) return (inside = false);
    return keep || !inside;
  }).join("\n");
};

writeFileSync(configPath, `${JSON.stringify({ ...config, title }, null, 2)}\n`);
edit("README.md", (text) => strip(text).replace(/^# .*$/m, () => `# ${title}`));
edit("AGENTS.md", strip);
edit(".github/workflows/check.yml", strip);
edit("package.json", (text) => {
  const data = JSON.parse(text);
  data.name = name;
  data.license = "UNLICENSED";
  delete data.scripts.init;
  if (!keep) {
    delete data.workspaces;
    for (const key of Object.keys(data.scripts)) if (key.startsWith("example:")) delete data.scripts[key];
  }
  return `${JSON.stringify(data, null, 2)}\n`;
});
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
for (const entry of readdirSync(join(root, "docs"), { recursive: true })) {
  if (entry.endsWith(".md")) edit(join("docs", entry), (text) => text.replace(/^(\| 0\.1 \| )\d{4}-\d{2}-\d{2}( \| 初版 )/m, `$1${today}$2`));
}
if (!keep) rmSync(join(root, "examples"), { recursive: true, force: true });
// ひな形のMIT-0を外す（表示の義務はない）。案件の権利は契約で決める
for (const file of ["LICENSE", "CONTRIBUTING.md", "tools/init.mjs", "tools/init.test.mjs"]) rmSync(join(root, file), { force: true });

const npm = (...args) => {
  const run = spawnSync("npm", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (run.status !== 0) stop(`npm ${args.join(" ")} に失敗しました。直すか、git restore . で元に戻してください`);
};
if (process.env.INIT_SKIP_NPM !== "1") {
  npm("install", "--no-fund");
  npm("run", "check");
}
console.log(`
「${title}」の準備ができました。

次にすること
1. 差分を確かめてコミットする
2. 非公開のリポジトリで、main への直接pushを禁止し、PR、自動検査 check、人の承認を必須にする
3. 成果物の権利と、顧客の情報をAIに入れてよいかを、契約と会社の決まりで確かめる
4. docs/00_guide/documents.md で、作る設計書を決める
5. Claude Codeなら /requirements から始める`);
