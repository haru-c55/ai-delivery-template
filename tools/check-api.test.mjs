import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { inspectApi } from "./check-api.mjs";
import { collect, forBusiness } from "./content.mjs";

const example = resolve(fileURLToPath(import.meta.url), "../fixtures/api");
/** 正しい一式を写し、1か所だけ変えて調べる。 */
function run(file, from, to) {
  const root = mkdtempSync(join(tmpdir(), "check-api-"));
  try {
    cpSync(example, root, { recursive: true });
    if (file) {
      const path = join(root, file);
      const text = readFileSync(path, "utf8");
      assert.ok(text.includes(from), `${file} に ${from} がない`);
      writeFileSync(path, text.replace(from, to));
    }
    return inspectApi(root).errors;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const API = "api/openapi.yaml";
const cases = [
  ["版の食い違い", API, 'version: "1.0"', 'version: "1.1"', "版 1.1"],
  ["一覧にないAPI", API, "x-api-id: API-001", "x-api-id: API-009", "API-009 がAPI一覧にありません"],
  ["操作名の食い違い", API, "operationId: getItem", "operationId: readItem", "readItem が違います"],
  ["存在しない要件", API, "[REQ-001]", "[REQ-009]", "REQ-009"],
  ["応答のないエラー", API, '"404":', '"410":', "NOT_FOUND を返す 404"],
  ["定義にないエラー", API, "x-error-codes: [NOT_FOUND]", "x-error-codes: [NOT_FOUND, GONE]", "GONE がエラー定義にありません"],
  ["一覧の抜け", API, "enum: [NOT_FOUND]", "enum: []", "ErrorCode に NOT_FOUND"],
  ["ドメインにないコード", "docs/err.md", "| ドメイン |\n", "| ドメイン |\n| `OTHER` | x | 表示 | - | ドメイン |\n", "OTHER が、業務ルールのコード"],
  ["表示のないエラー", "docs/err.md", "| 見つかりません |", "| |", "利用者への表示"],
  ["設計書の知らないコード", "docs/dd.md", "`NOT_FOUND`", "`UNKNOWN`", "UNKNOWN"],
];
test("そろっていればエラーにならない", () => assert.deepEqual(run(), []));
for (const [name, file, from, to, expected] of cases) {
  test(`${name}を見つける`, () => {
    const errors = run(file, from, to);
    assert.ok(errors.some((e) => e.includes(expected)), JSON.stringify(errors));
  });
}
test("社内向けと開発者向けの内容を配布資料から除く", () => {
  const text = forBusiness("a\n<!-- internal -->\n社内\n<!-- /internal -->\n<!-- dev -->\n開発\n<!-- /dev -->\n| コード | HTTP |\n|---|---|\n| X | 404 |\n");
  assert.ok(!/社内|開発|HTTP|404/.test(text));
  assert.ok(text.includes("| X |"));
});
test("受け入れテストは確認資料に入れず、別に取り出す", () => {
  const { docs, acceptance } = collect(example);
  assert.ok(!docs.some((d) => d.id.startsWith("UAT")));
  assert.deepEqual(acceptance[0].cases.map((c) => [c.id, c.requirement]), [["UAT-001-1", "REQ-001"]]);
});
