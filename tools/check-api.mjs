// OpenAPI、エラー定義、API一覧、業務ルールのコードが食い違っていないかを調べる。
// 書式そのものは redocly lint が調べる。
// 使い方: node tools/check-api.mjs [--root <dir>]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { inspect } from "../scripts/check-docs.mjs";
import { readTable, section } from "../scripts/markdown.mjs";

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const bare = (text) => (text ?? "").replaceAll("`", "").trim();
const missing = (from, to) => [...from].filter((x) => !to.has(x));

export function inspectApi(root) {
  const { docs, trace } = inspect(root);
  const errors = [];
  const errorDocs = docs.filter((d) => d.kind === "errors");
  const rows = errorDocs.flatMap((d) => readTable(section(d.text, "エラー一覧") ?? ""));
  const defined = new Map();
  for (const row of rows) {
    const code = bare(row["コード"]);
    if (!/^[A-Z][A-Z0-9_]*$/.test(code)) errors.push(`エラー定義: コードは英大文字と _ で書いてください: ${code}`);
    if (defined.has(code)) errors.push(`エラー定義: ${code} が重複しています`);
    if (!row["利用者への表示"]) errors.push(`エラー定義: ${code} の、利用者への表示がありません`);
    defined.set(code, { http: bare(row.HTTP), place: row["検知する場所"] ?? "" });
  }

  // 詳細設計が使うコード
  for (const doc of docs.filter((d) => d.id?.startsWith("DD-"))) {
    for (const row of readTable(section(doc.text, "異常系") ?? "")) {
      for (const [, code] of (row["エラーコード"] ?? "").matchAll(/`([A-Z][A-Z0-9_]*)`/g)) {
        if (!defined.has(code)) errors.push(`${doc.file}: ${code} がエラー定義にありません`);
      }
    }
  }

  // 業務ルールのコード
  const configPath = join(root, "delivery.config.json");
  const domains = existsSync(configPath) ? (JSON.parse(readFileSync(configPath, "utf8")).domain ?? []) : [];
  if (domains.length > 0) {
    const source = domains.flatMap((d) => readdirSync(join(root, d), { recursive: true, withFileTypes: true }))
      .filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), "utf8")).join("\n");
    for (const [code, { place }] of defined) {
      if (place.includes("ドメイン") && !new RegExp(`\\b${code}\\b`).test(source)) errors.push(`エラー定義: ${code} が、業務ルールのコードにありません`);
    }
  }

  // API一覧とOpenAPI
  const lists = docs.filter((d) => /^\| *API-\d{3} *\|/m.test(d.text));
  const listed = new Map(lists.flatMap((d) => readTable(section(d.text, "API一覧") ?? "")).map((r) => [r.ID, r]));
  const path = join(root, "api", "openapi.yaml");
  if (!existsSync(path)) return { errors, operations: 0, codes: defined.size };

  const api = parse(readFileSync(path, "utf8"));
  const version = String(api.info?.version);
  for (const d of lists) if (d.version !== version) errors.push(`openapi.yaml の版 ${version} と、${d.id} の版 ${d.version} が違います`);
  const operations = Object.entries(api.paths ?? {}).flatMap(([url, item]) =>
    METHODS.filter((m) => item[m]).map((m) => ({ name: `${m.toUpperCase()} ${url}`, ...item[m] })));
  const ids = new Set();
  const used = new Set();
  const requirements = new Set(trace.map((t) => t.id));
  for (const op of operations) {
    const id = op["x-api-id"];
    if (ids.has(id)) errors.push(`${op.name}: ${id} が重複しています`);
    ids.add(id);
    const row = listed.get(id);
    if (!row) errors.push(`${op.name}: x-api-id の ${id} がAPI一覧にありません`);
    else if (bare(row["操作名"]) !== op.operationId) errors.push(`${id}: API一覧の操作名と、operationId の ${op.operationId} が違います`);
    const wanted = op["x-requirements"] ?? [];
    if (wanted.length === 0) errors.push(`${op.name}: x-requirements がありません`);
    for (const r of wanted) if (!requirements.has(r)) errors.push(`${op.name}: 要件 ${r} がありません`);
    const statuses = new Set();
    for (const code of op["x-error-codes"] ?? []) {
      used.add(code);
      const http = defined.get(code)?.http;
      if (!http) errors.push(`${op.name}: ${code} がエラー定義にありません`);
      else {
        statuses.add(http);
        if (!op.responses?.[http]) errors.push(`${op.name}: ${code} を返す ${http} の応答がありません`);
      }
    }
    for (const s of Object.keys(op.responses ?? {})) {
      if (/^[45]/.test(s) && !statuses.has(s)) errors.push(`${op.name}: ${s} で返すコードが x-error-codes にありません`);
    }
  }
  for (const id of missing(listed.keys(), ids)) errors.push(`API一覧の ${id} が openapi.yaml にありません`);

  const overHttp = new Set([...defined].filter(([, d]) => /^\d{3}$/.test(d.http)).map(([code]) => code));
  const codes = new Set(api.components?.schemas?.ErrorCode?.enum ?? []);
  for (const c of missing(overHttp, codes)) errors.push(`openapi.yaml の ErrorCode に ${c} がありません`);
  for (const c of missing(codes, overHttp)) errors.push(`ErrorCode の ${c} が、エラー定義のHTTPのエラーにありません`);
  for (const c of missing(overHttp, used)) errors.push(`${c} を返す操作が openapi.yaml にありません`);
  return { errors, operations: operations.length, codes: defined.size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--root");
  const root = at > 0 ? resolve(process.argv[at + 1]) : resolve(fileURLToPath(import.meta.url), "../..");
  const { errors, operations, codes } = inspectApi(root);
  for (const e of errors) console.error(`エラー: ${e}`);
  console.log(`API ${operations}件 エラー定義 ${codes}件 食い違い ${errors.length}件`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}
