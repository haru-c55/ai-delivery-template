import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { TECH_ITEMS, findUnversioned, inspect } from "./check-docs.mjs";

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
const HISTORY = (version, approver) =>
  `\n## 変更管理表\n| 版 | 日付 | 変更内容 | 理由 | 影響する文書 | 変更者 | 承認者 |\n|---|---|---|---|---|---|---|\n| ${version} | 2027-01-05 | 初版 | | | | ${approver} |\n`;
/** 版と変更管理表を付ける。meta で上書きできる。 */
const md = (meta, body = "") => plainMd({ version: "1.0", ...meta }, body + HISTORY("1.0", meta.status === "approved" ? "担当者" : ""));
const plainMd = (meta, body = "") => `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body}`;
const approved = { status: "approved", approved_by: "担当者", approved_at: "2027-01-05" };
const table = (decide = () => "| 決めた | ADR-001 |") => TECH_ITEMS.map((name) => `| ${name} ${decide(name)}`).join("\n");
const technology = (body, meta = approved) => md({ id: "ARC-000", title: "技術選定", kind: "technology", ...meta }, body);
const good = {
  "docs/arc.md": technology(table()),
  "docs/adr.md": md({ id: "ADR-001", title: "技術", ...approved }),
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
test("技術選定が終わるまで着手できず、試作だけは着手できる", () => {
  const open = { ...good, "docs/arc.md": technology(table((n) => (n === "言語" ? "| 未決定 | |" : "| 決めた | ADR-001 |"))) };
  has(run(open), "言語が未決定");
  const { "docs/arc.md": _, ...missing } = good;
  has(run(missing), "技術選定の文書");
  has(run({ ...good, "docs/arc.md": technology("| 構成 | A | ADR-001 |") }), "CIが未決定");
  has(run({ ...good, "docs/arc.md": technology(table(), { status: "review" }) }), "ARC-000 が未承認");
  has(run({ ...good, "docs/adr.md": md({ id: "ADR-001", title: "技術", status: "review" }) }), "ADR-001が未承認");
  const spike = md({ id: "T-001", title: "試す", status: "doing", type: "spike", refs: "[REQ-001]" });
  assert.deepEqual(run({ ...open, "work/tickets/t.md": spike }).errors, []);
});
test("不要とした項目にはADRがなくてよい", () =>
  assert.deepEqual(run({ ...good, "docs/arc.md": technology(table((n) => (n === "DB" ? "| 不要 | |" : "| 決めた | ADR-001 |"))) }).errors, []));

test("各言語のテストから要件を見つける", () => {
  for (const file of ["a/x.spec.ts", "a/x_test.go", "a/src/test/java/XTest.java", "a/test_x.py"]) {
    const row = run({ ...good, [file]: "REQ-001" }).trace.find((r) => r.id === "REQ-001");
    assert.deepEqual(row.tests, [file]);
  }
});

const domainCases = {
  TypeScript: {
    dir: "packages/domain/src", file: "order/a.ts", extra: {},
    ok: 'import { b } from "../b.ts";\n// from "react"', ng: { react: 'import x from "react";', "../../../ui/x.ts": 'import "../../../ui/x.ts";' },
  },
  Go: {
    dir: "backend/internal/order/domain", file: "a.go", extra: { "backend/go.mod": "module example.com/app\n" },
    ok: 'package domain\nimport (\n  "errors"\n  "time"\n  v "example.com/app/internal/order/domain/value"\n)',
    ng: { "database/sql": 'import "database/sql"', "github.com/x/y": 'import (\n "github.com/x/y"\n)', "example.com/app/internal/order/infra": 'import "example.com/app/internal/order/infra"' },
  },
  Java: {
    dir: "backend/src/main/java/com/example/order/domain", file: "A.java", extra: {},
    ok: "package com.example.order.domain;\nimport java.time.Instant;\nimport com.example.order.domain.value.Money;",
    ng: { "org.springframework.stereotype.Service": "import org.springframework.stereotype.Service;", "java.sql.Date": "import java.sql.Date;", "com.example.order.infra.Db": "import com.example.order.infra.Db;" },
  },
  Python: {
    dir: "backend/src/app/order/domain", file: "a.py", extra: {},
    ok: "from __future__ import annotations\nimport re, uuid as u\nfrom dataclasses import dataclass\nfrom .value import Money\nfrom app.order.domain.value import X",
    ng: { sqlalchemy: "import sqlalchemy", "app.order.infra": "from app.order.infra import db", "..infra": "from ..infra import db", requests: "import re, requests" },
  },
};
for (const [language, { dir, file, extra, ok, ng }] of Object.entries(domainCases)) {
  test(`${language}: ドメインから外への依存だけを見つける`, () => {
    const files = (text) => ({ "delivery.config.json": JSON.stringify({ domain: [dir] }), ...extra, [`${dir}/${file}`]: text });
    assert.deepEqual(run(files(ok)).errors, []);
    for (const [name, text] of Object.entries(ng)) has(run(files(text)), `ドメインから ${name} に`);
  });
}
test("ドメインの場所の書き間違いを見つける", () =>
  has(run({ "delivery.config.json": '{"domain":["none"]}' }), "検査できるソースがありません"));

test("変更管理表の抜けと、版の食い違いを見つける", () => {
  const meta = { id: "RD-001", title: "要件", status: "draft" };
  has(run({ "docs/r.md": plainMd({ ...meta, version: "0.1" }) }), "変更管理表");
  has(run({ "docs/r.md": plainMd(meta, HISTORY("1.0", "")) }), "version は");
  has(run({ "docs/r.md": plainMd({ ...meta, version: "1.1" }, HISTORY("1.0", "")) }), "違います");
  has(run({ "docs/r.md": plainMd({ ...meta, ...approved, version: "1.0" }, HISTORY("1.0", "")) }), "承認者を書いて");
});
test("承認済みの内容を、版を上げずに変えたことを見つける", () => {
  const root = mkdtempSync(join(tmpdir(), "check-docs-"));
  const git = (...args) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });
  const meta = { id: "RD-001", title: "要件", ...approved };
  try {
    mkdirSync(join(root, "docs"));
    const file = join(root, "docs", "要件.md");
    writeFileSync(file, md(meta, "7年\n"));
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "x");
    assert.deepEqual(findUnversioned(root, "HEAD"), []);
    writeFileSync(file, md(meta, "5年\n"));
    assert.equal(findUnversioned(root, "HEAD").length, 1);
    writeFileSync(file, plainMd({ ...meta, version: "1.1" }, `5年\n${HISTORY("1.1", "担当者")}`));
    assert.deepEqual(findUnversioned(root, "HEAD"), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
