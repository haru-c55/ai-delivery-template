// 設計書とチケットの整合性を検査する。外部ライブラリは使わない。
// 使い方: node scripts/check-docs.mjs [--trace] [--root <dir>] [--base <比べるgitの版>]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isTest, languageOf } from "./languages.mjs";

const DOC_STATUS = ["draft", "review", "approved"];
const TICKET_STATUS = ["todo", "doing", "review", "done"];
const ID = /^[A-Z]+-\d{3}$/;
/** ARC-000 の表に必ず残す項目。 */
export const TECH_ITEMS = ["構成", "言語", "フレームワーク", "画面", "DB", "API形式", "認証", "テスト", "CI", "実行環境"];
/** 版と変更管理表が必要な文書。 */
const VERSIONED = /^(RD|DOM|ARC|ADR|BD|BT|SCR|DD|OPS|RB)-/;
const SKIP_DIRS = new Set([
  "node_modules", "storybook-static", ".git", ".next", ".venv", "venv", "__pycache__", "vendor", "target", "build", "dist", "examples",
]);
const HEADING_ITEM = /^#{2,4} ((?:REQ|NFR)-\d{3})\b\s*(.*)$/gm;
const TABLE_ITEM = /^\| *(API-\d{3}) *\|/gm;

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

/** 1行1項目の front matter だけを扱う。 */
export function parseFrontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([a-z_]+):\s*(.*?)\s*$/.exec(line);
    if (!pair) continue;
    const list = /^\[(.*)\]$/.exec(pair[2]);
    data[pair[1]] = list ? list[1].split(",").map((v) => v.trim()).filter(Boolean) : pair[2];
  }
  return data;
}

/** 変更管理表の最後の行を返す。 */
function lastChange(text) {
  const table = /^## 変更管理表\s*\n+((?:\|.*(?:\n|$))+)/m.exec(text)?.[1];
  const rows = table?.trim().split("\n").slice(2);
  if (!rows?.length) return null;
  const [version, date, summary, , , , approver] = rows.at(-1).split("|").slice(1).map((c) => c.trim());
  return { version, date, summary, approver };
}

/** 比べる版から本文が変わったのに、version が同じ文書を見つける。 */
export function findUnversioned(root, base) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const strip = (text) => text.replace(/^---[\s\S]*?\n---\n/, "").replace(/\n## 変更管理表[\s\S]*$/, "").trim();
  return git("-c", "core.quotepath=off", "diff", "--relative", "--name-only", "--diff-filter=M", base, "--", "docs").split("\n").filter((f) => f.endsWith(".md")).flatMap((file) => {
    const before = git("show", `${base}:./${file}`);
    const after = readFileSync(join(root, file), "utf8");
    const [old, now] = [parseFrontMatter(before), parseFrontMatter(after)];
    const same = old?.status === "approved" && VERSIONED.test(now?.id ?? "") && old.version === now.version;
    return same && strip(before) !== strip(after) ? [`${file}: 承認済みの内容が変わっています。version を上げ、変更管理表に書いてください`] : [];
  });
}

/** 技術選定で、まだ終わっていないことの一覧を返す。 */
function openTechnology(docs, items) {
  const doc = docs.find((d) => d.kind === "technology");
  if (!doc) return ["技術選定の文書（kind: technology）がありません"];
  const rows = new Map(
    [...doc.text.matchAll(/^\|([^|\n]*)\|([^|\n]*)\|([^|\n]*)\|/gm)].map((m) => [m[1].trim(), { decision: m[2].trim(), adr: m[3].trim() }]),
  );
  const open = doc.status === "approved" ? [] : [`${doc.id} が未承認`];
  for (const name of TECH_ITEMS) {
    const row = rows.get(name);
    if (!row || row.decision === "" || row.decision === "未決定") open.push(`${name}が未決定`);
    else if (row.decision !== "不要") {
      const adr = items.get(row.adr);
      if (!adr) open.push(`${name}のADRがない`);
      else if (adr.doc.status !== "approved") open.push(`${name}の${row.adr}が未承認`);
    }
  }
  return open;
}

export function inspect(root) {
  const errors = [];
  const warnings = [];
  const items = new Map(); // ID → { file, title, doc }
  const docs = [];

  const add = (id, file, title, doc) => {
    const existing = items.get(id);
    if (existing) errors.push(`${file}: ${id} が ${existing.file} と重複しています`);
    else items.set(id, { file, title, doc });
  };

  const files = [...walk(join(root, "docs")), ...walk(join(root, "work", "tickets"))].filter((f) => f.endsWith(".md"));
  for (const path of files) {
    if (/^_template.*\.md$/.test(basename(path))) continue;
    const file = relative(root, path);
    const text = readFileSync(path, "utf8");
    const meta = parseFrontMatter(text);
    if (!meta) {
      errors.push(`${file}: 先頭に id、title、status を書いてください`);
      continue;
    }
    const isTicket = file.startsWith("work");
    const doc = {
      file, text, isTicket, id: meta.id, title: meta.title, status: meta.status, kind: meta.kind, type: meta.type,
      example: meta.example === "true", refs: Array.isArray(meta.refs) ? meta.refs : [],
    };
    docs.push(doc);

    if (!ID.test(meta.id ?? "")) errors.push(`${file}: id は「英大文字-3桁の数字」にしてください`);
    else add(meta.id, file, meta.title, doc);
    if (!meta.title) errors.push(`${file}: title がありません`);
    if (meta.refs !== undefined && !Array.isArray(meta.refs)) errors.push(`${file}: refs は [A-001, B-001] の形にしてください`);
    const allowed = isTicket ? TICKET_STATUS : DOC_STATUS;
    if (!allowed.includes(meta.status)) errors.push(`${file}: status は ${allowed.join(" / ")} のどれかにしてください`);
    if (meta.status === "approved" && !(meta.approved_by && meta.approved_at)) {
      errors.push(`${file}: approved には approved_by と approved_at が必要です`);
    }
    if (isTicket && doc.refs.length === 0) errors.push(`${file}: refs に要件か設計書を入れてください`);

    if (VERSIONED.test(meta.id ?? "")) {
      const change = lastChange(text);
      if (!/^\d+\.\d+$/.test(meta.version ?? "")) errors.push(`${file}: version は 0.1 の形で書いてください`);
      if (!change) errors.push(`${file}: 最後に「変更管理表」を付けてください`);
      else {
        if (change.version !== meta.version) errors.push(`${file}: version ${meta.version} と、変更管理表の最後の版 ${change.version} が違います`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(change.date) || !change.summary) errors.push(`${file}: 変更管理表の最後の行に、日付と変更内容を書いてください`);
        if (meta.status === "approved" && !change.approver) errors.push(`${file}: 承認した版の行に、承認者を書いてください`);
      }
    }
    for (const match of text.matchAll(HEADING_ITEM)) add(match[1], file, match[2], doc);
    for (const match of text.matchAll(TABLE_ITEM)) add(match[1], file, "", doc);
    for (const match of text.matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)[^)]*\)/g)) {
      if (!existsSync(resolve(dirname(path), decodeURI(match[1])))) errors.push(`${file}: リンク先がありません: ${match[1]}`);
    }
  }

  const technology = openTechnology(docs, items);
  for (const doc of docs) {
    const gated = doc.isTicket && !doc.example && doc.type !== "spike" && doc.status !== "todo";
    if (gated && technology.length > 0) {
      errors.push(`${doc.file}: 技術選定が終わっていないため、${doc.status} に進められません（${technology.join("、")}）`);
    }
    for (const ref of doc.refs) {
      const target = items.get(ref);
      if (!target) errors.push(`${doc.file}: 参照先 ${ref} がありません`);
      else if (gated && !target.doc.isTicket && target.doc.status !== "approved") {
        errors.push(`${doc.file}: ${ref} が未承認のため、${doc.status} に進められません`);
      }
    }
  }

  const sources = walk(root).filter((f) => languageOf(f) && !f.startsWith(join(root, "scripts") + sep));
  const tests = sources.filter(isTest).map((f) => ({ file: relative(root, f), text: readFileSync(f, "utf8") }));

  const trace = [...items]
    .filter(([id]) => /^(REQ|NFR)-/.test(id))
    .map(([id, item]) => {
      const mentions = docs.filter((d) => d !== item.doc && d.refs.includes(id));
      return {
        id, title: item.title, doc: item.doc,
        design: mentions.filter((d) => !d.isTicket).map((d) => d.id),
        tickets: mentions.filter((d) => d.isTicket).map((d) => `${d.id}(${d.status})`),
        tests: tests.filter((t) => t.text.includes(id)).map((t) => t.file),
      };
    });
  for (const row of trace) {
    if (row.design.length === 0) {
      (row.doc.status === "approved" ? errors : warnings).push(`${row.id}: 対応する設計書がありません`);
    }
    if (row.id.startsWith("REQ") && row.tickets.some((t) => t.endsWith("(done)")) && row.tests.length === 0) {
      errors.push(`${row.id}: 完了したチケットがあるのに、テストに ${row.id} がありません`);
    }
  }

  const configPath = join(root, "delivery.config.json");
  let domains = [];
  if (existsSync(configPath)) {
    try {
      domains = JSON.parse(readFileSync(configPath, "utf8")).domain ?? [];
    } catch {
      errors.push("delivery.config.json: JSONとして読めません");
    }
  }
  for (const name of domains) {
    const domain = resolve(root, name);
    const files = sources.filter((f) => f.startsWith(domain + sep) && !isTest(f));
    if (files.length === 0) errors.push(`delivery.config.json: ${name} に、検査できるソースがありません`);
    for (const path of files) {
      const language = languageOf(path);
      for (const used of language.imports(readFileSync(path, "utf8"))) {
        if (!language.allowed(used, path, domain)) errors.push(`${relative(root, path)}: ドメインから ${used} に依存できません`);
      }
    }
  }
  return { errors, warnings, trace, docs };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const rootIndex = args.indexOf("--root");
  const root = rootIndex >= 0 ? resolve(args[rootIndex + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { errors, warnings, trace, docs } = inspect(root);
  const baseIndex = args.indexOf("--base");
  if (baseIndex >= 0) {
    try {
      errors.push(...findUnversioned(root, args[baseIndex + 1]));
    } catch {
      errors.push(`gitの ${args[baseIndex + 1]} と比べられません`);
    }
  }

  if (args.includes("--trace")) {
    const cell = (list) => list.join(", ") || "なし";
    console.log("| 要件 | 名前 | 設計 | チケット | テスト |\n|---|---|---|---|---|");
    for (const row of trace) {
      console.log(`| ${row.id} | ${row.title} | ${cell(row.design)} | ${cell(row.tickets)} | ${cell(row.tests)} |`);
    }
    console.log();
  }
  for (const message of warnings) console.warn(`注意: ${message}`);
  for (const message of errors) console.error(`エラー: ${message}`);
  console.log(`文書 ${docs.length}件（例題 ${docs.filter((d) => d.example).length}件） エラー ${errors.length}件 注意 ${warnings.length}件`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}
