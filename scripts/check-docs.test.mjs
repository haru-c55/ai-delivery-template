import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { inspect } from "./check-docs.mjs";

function run(files) {
  const root = mkdtempSync(join(tmpdir(), "check-docs-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    return inspect(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const md = (meta, body = "") => `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body}`;
const approved = { status: "approved", approved_by: "担当者", approved_at: "2027-01-05" };
const good = {
  "docs/r.md": md({ id: "RD-001", title: "要件", ...approved }, "### REQ-001 提出\n"),
  "docs/d.md": md({ id: "DD-001", title: "設計", ...approved, refs: "[REQ-001]" }),
  "work/tickets/t.md": md({ id: "T-001", title: "作る", status: "doing", refs: "[REQ-001, DD-001]" }),
};
const has = (result, text) => assert.ok(result.errors.some((e) => e.includes(text)), JSON.stringify(result.errors));

test("正しい文書はエラーにならない", () => assert.deepEqual(run(good).errors, []));
test("未承認の設計書では、着手できない", () =>
  has(run({ ...good, "docs/d.md": md({ id: "DD-001", title: "設計", status: "review", refs: "[REQ-001]" }) }), "未承認"));
test("承認者のない承認を見つける", () =>
  has(run({ "docs/r.md": md({ id: "RD-001", title: "要件", status: "approved" }) }), "approved_by"));
test("存在しない参照を見つける", () =>
  has(run({ ...good, "docs/d.md": md({ id: "DD-001", title: "設計", ...approved, refs: "[REQ-999]" }) }), "REQ-999"));
test("IDの重複を見つける", () => has(run({ ...good, "docs/x.md": good["docs/r.md"] }), "重複"));
test("切れたリンクを見つける", () =>
  has(run({ "docs/r.md": md({ id: "RD-001", title: "要件", status: "draft" }, "[x](./none.md)") }), "none.md"));
test("設計のない承認済みの要件を見つける", () => has(run({ "docs/r.md": good["docs/r.md"] }), "対応する設計書"));
test("テストのない完了を見つけ、テストがあれば通す", () => {
  const done = { ...good, "work/tickets/t.md": md({ id: "T-001", title: "作る", status: "done", refs: "[REQ-001]" }) };
  has(run(done), "テストに REQ-001");
  assert.deepEqual(run({ ...done, "packages/domain/src/a.test.ts": 'test("REQ-001")' }).errors, []);
});
test("ドメインから外への依存を見つける", () => {
  has(run({ "packages/domain/src/a.ts": 'import x from "react";' }), "react");
  has(run({ "packages/domain/src/a.ts": 'import "../../ui/x.ts";' }), "../../ui");
});
