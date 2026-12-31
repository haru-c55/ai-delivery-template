// 設計書とチケットの整合性を検査する。外部ライブラリは使わない。
// 使い方: node scripts/check-docs.mjs [--trace] [--root <dir>]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DOC_STATUS = ["draft", "review", "approved"];
const TICKET_STATUS = ["todo", "doing", "review", "done"];
const ID = /^[A-Z]+-\d{3}$/;
const HEADING_ITEM = /^#{2,4} ((?:REQ|NFR)-\d{3})\b\s*(.*)$/gm;
const TABLE_ITEM = /^\| *(API-\d{3}) *\|/gm;

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "storybook-static") return [];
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

  const files = [...walk(join(root, "docs")), ...walk(join(root, "work"))].filter((f) => f.endsWith(".md"));
  for (const path of files) {
    if (path.endsWith("_template.md")) continue;
    const file = relative(root, path);
    const text = readFileSync(path, "utf8");
    const meta = parseFrontMatter(text);
    if (!meta) {
      errors.push(`${file}: 先頭に id、title、status を書いてください`);
      continue;
    }
    const isTicket = file.startsWith("work");
    const doc = {
      file, text, isTicket, id: meta.id, title: meta.title, status: meta.status,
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

    for (const match of text.matchAll(HEADING_ITEM)) add(match[1], file, match[2], doc);
    for (const match of text.matchAll(TABLE_ITEM)) add(match[1], file, "", doc);
    for (const match of text.matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)[^)]*\)/g)) {
      if (!existsSync(resolve(dirname(path), decodeURI(match[1])))) errors.push(`${file}: リンク先がありません: ${match[1]}`);
    }
  }

  for (const doc of docs) {
    for (const ref of doc.refs) {
      const target = items.get(ref);
      if (!target) errors.push(`${doc.file}: 参照先 ${ref} がありません`);
      else if (doc.isTicket && !doc.example && doc.status !== "todo" && !target.doc.isTicket && target.doc.status !== "approved") {
        errors.push(`${doc.file}: ${ref} が未承認のため、${doc.status} に進められません`);
      }
    }
  }

  const packageFiles = walk(join(root, "packages"));
  const tests = packageFiles
    .filter((f) => /\.(test|spec)\.[jt]sx?$/.test(f))
    .map((f) => ({ file: relative(root, f), text: readFileSync(f, "utf8") }));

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

  for (const path of packageFiles.filter((f) => /[\\/]packages[\\/]domain[\\/]src[\\/].*\.ts$/.test(f) && !f.endsWith(".test.ts"))) {
    const text = readFileSync(path, "utf8");
    for (const match of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)) {
      if (!match[1].startsWith("./")) errors.push(`${relative(root, path)}: ドメインから ${match[1]} に依存できません`);
    }
  }
  return { errors, warnings, trace, docs };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const rootIndex = args.indexOf("--root");
  const root = rootIndex >= 0 ? resolve(args[rootIndex + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { errors, warnings, trace, docs } = inspect(root);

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
