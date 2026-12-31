// 業務ユーザー向けの文書を読み、配布用の内容を取り出す。
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parseFrontMatter } from "../scripts/check-docs.mjs";

export const HISTORY = "変更管理表";
export const QUESTIONS = "確認してほしいこと";
const DEV_COLUMNS = new Set(["コードでの名前"]);
const KIND_ORDER = ["RD", "BD", "SCR", "DOM"];

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

/** 文章の中の最初の表を、見出しをキーにした配列で返す。 */
export function readTable(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l, i) => l.startsWith("|") && /^\|[\s:|-]+\|$/.test(lines[i + 1]?.trim() ?? ""));
  if (start < 0) return [];
  const head = cells(lines[start]);
  const rows = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    const row = cells(line);
    if (row.some(Boolean)) rows.push(Object.fromEntries(head.map((h, i) => [h, row[i] ?? ""])));
  }
  return rows;
}

/** 開発者向けの節と列、管理用のコメントを除く。画面の目印だけは残す。 */
export function forBusiness(text) {
  const lines = text
    .replace(/<!-- dev -->[\s\S]*?<!-- \/dev -->/g, "")
    .replace(/<!--(?! stories:)[\s\S]*?-->/g, "")
    .split(/\r?\n/);
  let drop = [];
  return lines
    .map((line, i) => {
      if (!line.startsWith("|")) {
        drop = [];
        return line;
      }
      const row = cells(line);
      if (!lines[i - 1]?.startsWith("|")) drop = row.flatMap((c, n) => (DEV_COLUMNS.has(c) ? [n] : []));
      return drop.length === 0 ? line : `| ${row.filter((_, n) => !drop.includes(n)).join(" | ")} |`;
    })
    .join("\n");
}

export function sections(body, level) {
  const mark = "#".repeat(level);
  return body.split(new RegExp(`^(?=${mark} )`, "m")).filter((s) => s.startsWith(`${mark} `)).map((s) => {
    const end = s.indexOf("\n");
    return { title: s.slice(level + 1, end < 0 ? undefined : end).trim(), text: end < 0 ? "" : s.slice(end + 1) };
  });
}

/** Excelのセル用に、Markdownの記号を減らして短くする。 */
export function plain(text) {
  return text
    .replace(/```[\s\S]*?```/g, "（図は確認資料を参照）")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\|[\s:|-]+\|$\n?/gm, "")
    .replace(/^\|(.*)\|\s*$/gm, (_, row) => cells(`|${row}|`).join(" / "))
    .replace(/\*\*|`/g, "")
    .replace(/^(\s*)- /gm, "$1・")
    .replace(/^#{1,6} .*$/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function collect(root) {
  const docs = files(join(root, "docs"))
    .filter((f) => f.endsWith(".md") && !/[\\/]_template[^\\/]*$/.test(f))
    .map((f) => ({ file: relative(root, f), raw: readFileSync(f, "utf8") }))
    .map((d) => ({ ...d, meta: parseFrontMatter(d.raw) }))
    .filter((d) => d.meta?.audience === "business")
    .map(({ file, raw, meta }) => {
      const body = forBusiness(raw.replace(/^---[\s\S]*?\n---\r?\n/, ""));
      return { file, ...meta, body, parts: sections(body, 2) };
    })
    .sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));

  const part = (doc, title) => doc.parts.find((p) => p.title === title)?.text ?? "";
  const questions = docs.flatMap((d) =>
    readTable(part(d, QUESTIONS)).filter((q) => q["内容"]).map((q) => ({
      id: `${d.id} ${q["番号"]}`, doc: d.title, text: plain(q["内容"]), owner: q["決める人"], due: q["期限"],
    })),
  );
  const history = docs.flatMap((d) => readTable(part(d, HISTORY)).map((h) => ({ id: d.id, doc: d.title, ...h })));
  const items = docs.flatMap((d) => {
    const base = { doc: d.title, version: d.version };
    const requirements = d.parts.flatMap((p) => sections(p.text, 3)).flatMap((s) => {
      const m = /^((?:REQ|NFR)-\d{3})\s*(.*)$/.exec(s.title);
      return m ? [{ ...base, id: m[1], name: m[2], text: plain(s.text) }] : [];
    });
    if (requirements.length > 0) return requirements;
    if (d.id.startsWith("SCR")) return [{ ...base, id: d.id, name: d.title, text: plain(part(d, "操作")) }];
    return d.parts.filter((p) => ![HISTORY, QUESTIONS].includes(p.title)).map((p, i) => ({
      ...base, id: `${d.id}-${i + 1}`, name: p.title, text: plain(p.text),
    })).concat(d.parts.length <= 1 ? [{ ...base, id: d.id, name: d.title, text: plain(d.body.split(`## ${HISTORY}`)[0]) }] : []);
  });
  return { docs, questions, items, history };
}
function order(doc) {
  const index = KIND_ORDER.indexOf(doc.id.split("-")[0]);
  return index < 0 ? KIND_ORDER.length : index;
}
