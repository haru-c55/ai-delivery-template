import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { DELIVERABLES, TECH_ITEMS, VIEWPOINTS, findUnversioned, inspect } from "./check-docs.mjs";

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
const signoff = (row) => `\n## 合意（サインオフ）\n| 立場 | 氏名 | 対象の版 | 結果 | 条件 | 日付 |\n|---|---|---|---|---|---|\n${row}\n`;
const SIGNED = signoff("| 業務の責任者 | 担当者 | 1.0 | 合意 | | 2027-01-05 |");
const viewpoints = (decide = () => "不要 | 使わない") => `\n## 要件の確認表\n| 観点 | 決定 | 番号または理由 |\n|---|---|---|\n${VIEWPOINTS.map((n) => `| ${n} | ${decide(n)} |`).join("\n")}\n`;
const md = (meta, body = "") =>
  plainMd({ version: "1.0", ...meta }, body + (meta.id?.startsWith("RD") && meta.status === "approved" ? viewpoints() + SIGNED : "") + HISTORY("1.0", meta.status === "approved" ? "担当者" : ""));
const plainMd = (meta, body = "") => `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${body}`;
const approved = { status: "approved", approved_by: "担当者", approved_at: "2027-01-05" };
const table = (decide = () => "| 決めた | ADR-001 |") => TECH_ITEMS.map((name) => `| ${name} ${decide(name)}`).join("\n");
const technology = (body, meta = approved) => md({ id: "ARC-000", title: "技術選定", kind: "technology", ...meta }, body);
const deliverables = (decide = () => "作る | |", meta = approved) =>
  md({ id: "DOC-001", title: "一覧", kind: "deliverables", ...meta }, `| 設計書 | 決定 | リンクまたは理由 |\n|---|---|---|\n${DELIVERABLES.map((n) => `| ${n} | ${decide(n)}`).join("\n")}\n`);
const good = {
  "docs/doc.md": deliverables(),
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

    // 毎週直すリスクや実績は、版を上げなくてよい
    const plan = (risk, body = "日程") => writeFileSync(join(root, "docs", "plan.md"), md({ id: "PLN-001", title: "計画", ...approved }, `${body}\n<!-- log -->\n${risk}\n<!-- /log -->\n`));
    plan("a");
    git("add", ".");
    git("commit", "-qm", "plan");
    plan("b");
    assert.deepEqual(findUnversioned(root, "HEAD"), []);
    plan("b", "日程の変更");
    assert.equal(findUnversioned(root, "HEAD").length, 1);

    mkdirSync(join(root, "api"));
    const api = (version, path) => writeFileSync(join(root, "api", "openapi.yaml"), `info:\n  version: "${version}"\npaths: ${path}\n`);
    api("1.0", "a");
    writeFileSync(join(root, "docs", "bt.md"), md({ id: "BT-001", title: "API", ...approved }, "| ID |\n|---|\n| API-001 |\n"));
    git("add", ".");
    git("commit", "-qm", "y");
    api("1.0", "b");
    assert.equal(findUnversioned(root, "HEAD").length, 1);
    api("1.1", "b");
    assert.deepEqual(findUnversioned(root, "HEAD"), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("作る設計書が決まるまで着手できない", () => {
  has(run({ ...good, "docs/doc.md": deliverables((n) => (n === "ER図" ? "未決定 | |" : "作る | |")) }), "ER図が未決定");
  has(run({ ...good, "docs/doc.md": deliverables((n) => (n === "バッチ" ? "不要 | |" : "作る | |")) }), "バッチを不要とする理由");
  has(run({ ...good, "docs/doc.md": deliverables(undefined, { status: "review" }) }), "DOC-001 が未承認");
  const { "docs/doc.md": _, ...missing } = good;
  has(run(missing), "作る設計書の一覧");
});
test("合意がそろわない要件定義の承認を見つける", () => {
  const rd = (row) => ({ "docs/r.md": plainMd({ id: "RD-001", title: "要件", version: "1.0", ...approved }, viewpoints() + (row ? signoff(row) : "") + HISTORY("1.0", "担当者")) });
  has(run(rd()), "節がありません");
  has(run(rd("| 業務の責任者 | | | | | |")), "業務の責任者の合意がありません");
  has(run(rd("| 業務の責任者 | 担当者 | 0.9 | 合意 | | 2027-01-05 |")), "0.9 と、今の版 1.0");
  has(run(rd("| 業務の責任者 | 担当者 | 1.0 | 条件つき合意 | | 2027-01-05 |")), "条件が書かれていません");
  has(run(rd("| 業務の責任者 | | 1.0 | 合意 | | 2027-01-05 |")), "氏名か日付");
  assert.deepEqual(run(rd("| 業務の責任者 | 担当者 | 1.0 | 合意 | | 2027-01-05 |")).errors.filter((e) => e.startsWith("docs")), []);
});
test("詳細設計にシーケンス図か、不要の理由を求める", () => {
  const dd = (body) => run({ "docs/d.md": md({ id: "DD-001", title: "設計", status: "review" }, `## 処理の流れ\n${body}\n`) });
  has(dd("文章だけ"), "シーケンス図");
  assert.deepEqual(dd("シーケンス図: 不要（1つの部品で終わるため）").errors, []);
  assert.deepEqual(dd("```mermaid\nsequenceDiagram\n```").errors, []);
});
test("受け入れテストのない要件に注意を出す", () => {
  const uat = (id) => md({ id: "UAT-001", title: "受け入れ", status: "draft", refs: "[REQ-001]" }, `## テスト\n| 番号 | 要件 |\n|---|---|\n| 1 | ${id} |\n`);
  assert.ok(run({ ...good, "docs/u.md": uat("なし") }).warnings.some((w) => w.includes("受け入れテスト")));
  const result = run({ ...good, "docs/u.md": uat("REQ-001") });
  assert.deepEqual([result.warnings, result.trace[0].acceptance, result.trace[0].design], [[], ["UAT-001"], ["DD-001"]]);
});
test("合意後の要件の変更に、承認された変更依頼を求める", () => {
  const history = (reason) => `${HISTORY("1.0", "担当者")}| 1.1 | 2027-02-01 | 変更 | ${reason} | | | 担当者 |\n`;
  const rd = (reason, cr) => run({
    "docs/r.md": plainMd({ id: "RD-001", title: "要件", version: "1.1", ...approved }, viewpoints() + signoff("| 業務の責任者 | 担当者 | 1.1 | 合意 | | 2027-02-01 |") + history(reason)),
    ...(cr ? { "docs/c.md": plainMd({ id: "CR-001", title: "変更", ...cr }) } : {}),
  });
  has(rd("要望"), "変更依頼（CR-xxx）");
  has(rd("CR-001"), "CR-001 がありません");
  has(rd("CR-001", { status: "review" }), "承認されていません");
  has(rd("CR-001", { status: "rejected" }), "承認されていません");
  assert.deepEqual(rd("CR-001", approved).errors, []);
});
test("要件につながらないSLOと、手順書のない呼び出しを見つける", () => {
  const ops = ({ need = "REQ-001", action = "呼び出し", runbook = "RB-001", to = "当番", status = "review" } = {}) => run({
    ...good,
    "docs/rb.md": md({ id: "RB-001", title: "手順", status: "draft" }),
    "docs/o.md": md({ id: "OPS-001", title: "運用", ...approved, status },
      `## SLOとエラーバジェット\n| 要件 | 指標 |\n|---|---|\n| ${need} | 成功率 |\n## 監視と通知\n| 条件 | 対応（呼び出し / チケット） | 通知先 | 手順 |\n|---|---|---|---|\n| 失敗 | ${action} | ${to} | ${runbook} |\n`),
  });
  assert.deepEqual(ops().errors, []);
  assert.deepEqual(ops({ status: "approved" }).errors, []);
  assert.deepEqual(ops({ action: "チケット", runbook: "調べる" }).errors, []);
  has(ops({ need: "NFR-099" }), "実在する要件");
  has(ops({ need: "" }), "実在する要件");
  has(ops({ action: "高" }), "呼び出しかチケット");
  has(ops({ runbook: "後で書く" }), "手順書（RB-xxx）");
  has(ops({ runbook: "RB-009" }), "手順書（RB-xxx）");
  has(ops({ to: "", status: "approved" }), "空欄");
});
test("証拠のない本番前の確認は承認できない", () => {
  const prr = (result, proof) => run({ ...good, "docs/p.md": md({ id: "PRR-001", title: "確認", ...approved },
    `| 観点 | 確かめること | 結果 | 証拠 | 確かめた人 |\n|---|---|---|---|---|\n| 復旧 | 戻せた | ${result} | ${proof} | 担当者 |\n`) });
  has(prr("未", ""), "済んでいません");
  has(prr("済", ""), "証拠");
  assert.deepEqual(prr("済", "記録の場所").errors, []);
});
test("決まっていない観点のある要件定義は承認できない", () => {
  const rd = (table) => run({ "docs/r.md": plainMd({ id: "RD-001", title: "要件", version: "1.0", ...approved }, `### NFR-001 速さ\n${table}${SIGNED}${HISTORY("1.0", "担当者")}`) });
  const one = (value) => rd(viewpoints((n) => (n === "性能" ? value : "不要 | 使わない")));
  has(rd(""), "要件の確認表");
  has(one("未決定 | "), "性能が決まっていません");
  has(one("不要 | "), "性能を不要とする理由");
  has(one("決めた | NFR-009"), "番号がありません");
  has(one("決めた | 速くする"), "番号がありません");
  assert.ok(!one("決めた | NFR-001").errors.some((e) => e.includes("性能")));
  const second = { "docs/s.md": plainMd({ id: "RD-002", title: "追加", version: "1.0", ...approved }, `要件の確認表: RD-001 を参照\n${SIGNED}${HISTORY("1.0", "担当者")}`) };
  assert.ok(!run({ ...good, ...second }).errors.some((e) => e.includes("s.md")));
  has(run(second), "要件の確認表");
});
test("観点の説明と、ひな形の行がそろっている", () => {
  const read = (name) => readFileSync(new URL(`../docs/01_requirements/${name}`, import.meta.url), "utf8");
  for (const name of VIEWPOINTS) {
    assert.ok(read("viewpoints.md").includes(`| ${name} |`), name);
    assert.ok(read("_template.md").includes(`| ${name} | 未決定 |`), name);
  }
});
test("見積書の幅、根拠、出典の抜けと、書かれた金額を見つける", () => {
  const est = ({ days = "1 | 2 | 3", why = "実績", source = "公式", extra = "" } = {}) => run({ "docs/e.md": md({ id: "EST-001", title: "見積", status: "review" },
    `${extra}\n## 開発と体制\n| 番号 | 工程 | 役割 | 少なめ | 標準 | 多め | 根拠 |\n|---|---|---|---|---|---|---|\n| 1 | 開発 | 担当 | ${days} | ${why} |\n## 動かし続ける費用\n| 番号 | 分類 | 少なめ | 標準 | 多め | 量の根拠 | 単価の出典 | 確認日 |\n|---|---|---|---|---|---|---|---|\n| 1 | AI | 0 | 1 | 1,000 | 件数 | ${source} | 2027-01-05 |\n`) });
  assert.deepEqual(est().errors, []);
  has(est({ days: "3 | 2 | 4" }), "少なめ ≦ 標準");
  has(est({ days: "1 | | 3" }), "数字で書いて");
  has(est({ why: "" }), "根拠がありません");
  has(est({ source: "" }), "単価の出典がありません");
  for (const money of ["80,000円", "100 万円", "$20", "￥500"]) has(est({ extra: `単価は${money}` }), "Excelに入れて");
});
test("担当や期限のないリスクはエラー、期限切れは注意にする", () => {
  const plan = (row) => {
    const root = mkdtempSync(join(tmpdir(), "check-docs-"));
    try {
      mkdirSync(join(root, "docs"));
      writeFileSync(join(root, "docs", "p.md"),
        md({ id: "PLN-001", title: "計画", status: "review" }, `## リスク\n| 番号 | 担当 | 期限 | 状態 |\n|---|---|---|---|\n| RSK-001 | ${row} |\n`));
      return inspect(root, "2027-02-01");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
  has(plan(" | 2027-02-10 | 対応中"), "RSK-001");
  has(plan("担当者 | 近いうち | 対応中"), "RSK-001");
  assert.match(plan("担当者 | 2027-01-31 | 対応中").warnings.join(), /期限 2027-01-31/);
  assert.deepEqual(plan("担当者 | 2027-02-01 | 対応中").warnings, []);
  assert.deepEqual(plan("担当者 | 2027-01-31 | 終了").warnings, []);
});
test("行動のない予算の通知を見つける", () => {
  const fin = (action) => run({ "docs/f.md": md({ id: "FIN-001", title: "費用", status: "review" },
    `## 責任者\n| 役割 | 担当 |\n|---|---|\n| 費用 | 担当者 |\n## 予算と通知\n| 対象 | 通知の条件 | 通知先 | 行動 | 自動で止めるか |\n|---|---|---|---|---|\n| 月 | 80% | 担当 | ${action} | 止めない |\n## 1件あたりの費用\n| 指標 | 計算 |\n|---|---|\n| 1件 | 費用 ÷ 件数 |\n`) });
  assert.deepEqual(fin("調べる").errors, []);
  has(fin(""), "行動がありません");
});
