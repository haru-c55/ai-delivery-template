import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = resolve(fileURLToPath(import.meta.url), "../..");
const SKIP = new Set(["node_modules", ".git", "dist", "storybook-static"]);

function withCopy(work) {
  const root = mkdtempSync(join(tmpdir(), "init-"));
  const git = (...args) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });
  const init = (...args) => spawnSync("node", [join(root, "tools", "init.mjs"), ...args], { encoding: "utf8", env: { ...process.env, INIT_SKIP_NPM: "1" } });
  const read = (file) => readFileSync(join(root, file), "utf8");
  try {
    cpSync(repo, root, { recursive: true, filter: (path) => !SKIP.has(basename(path)) });
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "x");
    work({ root, git, init, read });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
test("案件名を入れ、例題とその設定をすべて消す", () => withCopy(({ root, init, read }) => {
  const run = init("経費 $& 精算", "--name", "expense");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(read("delivery.config.json")).title, "経費 $& 精算");
  assert.match(read("README.md"), /^# 経費 \$& 精算\n/);
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual([pkg.name, pkg.license, pkg.workspaces, pkg.scripts.init], ["expense", "UNLICENSED", undefined, undefined]);
  assert.ok(!existsSync(join(root, "LICENSE")) && !existsSync(join(root, "CONTRIBUTING.md")));
  assert.ok(!existsSync(join(root, "examples")) && !existsSync(join(root, "tools/init.mjs")));
  for (const file of ["README.md", "AGENTS.md", "package.json", ".github/workflows/check.yml"]) {
    assert.doesNotMatch(read(file), /MIT-0|example|例題|template:|ai-delivery-template|npm run init/, file);
  }
  assert.match(read(".github/workflows/check.yml"), /npm run check/);
}));
test("例題を残せる", () => withCopy(({ root, init, read }) => {
  assert.equal(init("案件", "--name", "x", "--keep-examples").status, 0);
  assert.ok(existsSync(join(root, "examples")));
  assert.match(read(".github/workflows/check.yml"), /example:check/);
  assert.ok(JSON.parse(read("package.json")).workspaces);
}));
test("本体、未コミット、書き間違いでは何も変えない", () => withCopy(({ root, git, init, read }) => {
  const refuse = (expected, ...args) => {
    const run = init(...args);
    assert.equal(run.status, 1);
    assert.match(run.stderr, expected);
    assert.match(read("delivery.config.json"), /<案件名>/);
    assert.ok(existsSync(join(root, "examples")));
  };
  refuse(/案件名を1つ/);
  refuse(/リポジトリ名は/, "案件", "--name", "日本語");
  git("remote", "add", "origin", "https://example.com/a/ai-delivery-template.git");
  refuse(/ひな形の本体/, "案件", "--name", "x");
  git("remote", "remove", "origin");
  writeFileSync(join(root, "memo.txt"), "x");
  refuse(/コミット/, "案件", "--name", "x");
}));
