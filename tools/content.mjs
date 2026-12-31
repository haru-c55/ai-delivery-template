// 業務ユーザー向けの文書を読み、配布用の内容を取り出す。
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { SIGNOFF, parseFrontMatter } from "../scripts/check-docs.mjs";
import { cells, readTable, sections } from "../scripts/markdown.mjs";

export const HISTORY = "変更管理表";
export const QUESTIONS = "確認してほしいこと";
const DEV_COLUMNS = new Set(["コードでの名前", "HTTP", "検知する場所", "記録（ログ）"]);
const KIND_ORDER = ["PJ", "PLN", "RD", "BD", "SCR", "RPT", "ERR", "DOM"];

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

/** 開発者向けと社内向けの節、開発者向けの列、管理用のコメントを除く。画面の目印だけは残す。 */
export function forBusiness(text) {
  const lines = text
    .replace(/<!-- (dev|internal) -->[\s\S]*?<!-- \/\1 -->/g, "")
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
  const all = files(join(root, "docs"))
    .filter((f) => f.endsWith(".md") && !/[\\/]_template[^\\/]*$/.test(f))
    .map((f) => ({ file: relative(root, f), raw: readFileSync(f, "utf8") }))
    .map((d) => ({ ...d, meta: parseFrontMatter(d.raw) }))
    .filter((d) => ["business", "acceptance"].includes(d.meta?.audience))
    .map(({ file, raw, meta }) => {
      const body = forBusiness(raw.replace(/^---[\s\S]*?\n---\r?\n/, ""));
      return { file, ...meta, body, parts: sections(body, 2) };
    })
    .sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
  const docs = all.filter((d) => d.audience === "business");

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
    return d.parts.filter((p) => ![HISTORY, QUESTIONS, SIGNOFF].includes(p.title)).map((p, i) => ({
      ...base, id: `${d.id}-${i + 1}`, name: p.title, text: plain(p.text),
    })).concat(d.parts.length <= 1 ? [{ ...base, id: d.id, name: d.title, text: plain(d.body.split(`## ${HISTORY}`)[0]) }] : []);
  });
  const signoffs = docs.flatMap((d) => readTable(part(d, SIGNOFF)).map((r) => ({ id: d.id, doc: d.title, version: d.version, role: r["立場"], org: r["会社、部署"] })));
  const acceptance = all.filter((d) => d.audience === "acceptance").map((d) => ({
    id: d.id, title: d.title, version: d.version, prepare: plain(part(d, "準備")),
    cases: readTable(part(d, "テスト")).map((c) => ({ id: `${d.id}-${c["番号"]}`, requirement: c["要件"], who: c["試す人"], action: plain(c["操作"]), expected: plain(c["期待する結果"]) })),
    history: readTable(part(d, HISTORY)).map((h) => ({ id: d.id, doc: d.title, ...h })),
  }));
  return { docs, questions, items, history, signoffs, acceptance };
}
function order(doc) {
  const index = KIND_ORDER.indexOf(doc.id.split("-")[0]);
  return index < 0 ? KIND_ORDER.length : index;
}
