// 設計書とチケットの整合性を検査する。外部ライブラリは使わない。
// 使い方: node scripts/check-docs.mjs [--trace] [--changes] [--root <dir>] [--base <比べるgitの版>]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isTest, languageOf } from "./languages.mjs";
import { readTable, section } from "./markdown.mjs";

const DOC_STATUS = ["draft", "review", "approved"];
const CHANGE_STATUS = [...DOC_STATUS, "rejected"];
const TICKET_STATUS = ["todo", "doing", "review", "done"];
const ID = /^[A-Z]+-\d{3}$/;
/** ARC-000 の表に必ず残す項目。 */
export const TECH_ITEMS = ["構成", "言語", "フレームワーク", "画面", "DB", "API形式", "認証", "テスト", "CI", "実行環境", "ブランチ戦略", "リリース戦略"];
/** 「作る設計書の一覧」に必ず残す行。 */
export const DELIVERABLES = [
  "体制と関係者", "要件定義", "計画とリスク", "見積書", "用語集", "ドメインモデル", "全体構成図", "共通部品の設計", "画面設計とモック", "画面遷移図", "API仕様（OpenAPI）", "エラー定義", "ER図",
  "シーケンス図", "外部連携", "バッチ", "帳票", "テスト計画", "受け入れテスト", "移行と切り替え", "運用設計", "費用の管理（FinOps）", "可観測性の設計", "障害対応の手順書", "本番前の確認",
];
/** 要件定義の「要件の確認表」に必ず残す行。説明は docs/01_requirements/viewpoints.md。 */
export const VIEWPOINTS = [
  "規模と伸び", "性能", "拡張", "稼働時間と停止", "障害と災害からの復旧", "セキュリティ", "個人情報と機密", "法令と規程",
  "記録と監査", "保存と廃棄", "利用環境", "アクセシビリティ", "言語と時間帯", "製品の指定と乗り換え", "環境", "移行",
  "テストと受け入れ", "教育とマニュアル", "問い合わせ窓口", "運用と保守", "部品の更新とライセンス", "引き継ぎと終了", "設置場所と環境への配慮", "予算と納期",
];
export const SIGNOFF = "合意（サインオフ）";
/** 版と変更管理表が必要な文書。 */
const VERSIONED = /^(DOC|PJ|PLN|EST|RD|DOM|ARC|CMN|ADR|BD|BT|SCR|ERR|DB|IF|BAT|RPT|DD|OPS|FIN|OBS|MIG|PRR|TP|UAT|RB)-/;
const SKIP_DIRS = new Set([
  "node_modules", "storybook-static", ".git", ".next", ".venv", "venv", "__pycache__", "vendor", "target", "build", "dist", "examples",
]);
const HEADING_ITEM = /^#{2,4} ((?:REQ|NFR)-\d{3})\b\s*(.*)$/gm;
const TABLE_ITEM = /^\| *(API-\d{3}) *\|/gm;

const isAcceptance = (doc) => /^UAT-/.test(doc.id ?? "");
const isTestDoc = (doc) => /^(TP|UAT)-/.test(doc.id ?? "");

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
  const row = readTable(section(text, "変更管理表") ?? "").at(-1);
  return row ? { version: row["版"], date: row["日付"], summary: row["変更内容"], approver: row["承認者"] } : null;
}

/** 承認済みの文書で、合意の記録が足りないところを返す。 */
function openSignoff(text, meta) {
  const table = section(text, SIGNOFF);
  if (table === null) return meta.id?.startsWith("RD-") ? [`「${SIGNOFF}」の節がありません`] : [];
  const rows = readTable(table);
  if (rows.length === 0) return ["合意する人がいません"];
  return rows.flatMap((r) => {
    const who = r["立場"] || "立場の記入がない行";
    if (!["合意", "条件つき合意"].includes(r["結果"])) return [`${who}の合意がありません`];
    if (r["結果"] === "条件つき合意" && !r["条件"]) return [`${who}の条件が書かれていません`];
    if (r["対象の版"] !== meta.version) return [`${who}が合意した版 ${r["対象の版"] || "なし"} と、今の版 ${meta.version} が違います`];
    return r["氏名"] && /^\d{4}-\d{2}-\d{2}$/.test(r["日付"]) ? [] : [`${who}の氏名か日付がありません`];
  });
}

/** 要件の確認表で、決まっていない観点を返す。 */
function openViewpoints(doc, items) {
  const table = section(doc.text, "要件の確認表");
  if (table === null) {
    const other = /要件の確認表: (RD-\d{3}) を参照/.exec(doc.text)?.[1];
    return other && other !== doc.id && items.has(other) ? [] : ["「要件の確認表」がありません"];
  }
  const rows = new Map(readTable(table).map((r) => [r["観点"], r]));
  return VIEWPOINTS.flatMap((name) => {
    const { 決定: decision, 番号または理由: note = "" } = rows.get(name) ?? {};
    if (decision === "不要") return note ? [] : [`${name}を不要とする理由がありません`];
    if (decision !== "決めた") return [`${name}が決まっていません`];
    const ids = note.match(/[A-Z]+-\d{3}/g) ?? [];
    return ids.length > 0 && ids.every((id) => items.has(id)) ? [] : [`${name}を決めた要件か文書の番号がありません`];
  });
}

/** 見積書で、幅、根拠、単価の出典が足りないところと、書いてはいけない金額を返す。 */
function openEstimate(doc) {
  const problems = [];
  const amount = /\d[\d,.]*\s*(?:千|万|億)?(?:円|ドル)|[¥￥$]\s?\d/.exec(doc.text)?.[0];
  if (amount) problems.push(`金額「${amount}」は書かず、見積もりのExcelに入れてください`);
  const check = (name, needs) => {
    const rows = readTable(section(doc.text, name) ?? "");
    if (rows.length === 0) problems.push(`「${name}」がありません`);
    for (const row of rows) {
      const label = `${name} ${row["番号"]}`;
      const values = ["少なめ", "標準", "多め"].map((k) => (row[k] ? Number(row[k].replaceAll(",", "")) : Number.NaN));
      if (values.some(Number.isNaN)) problems.push(`${label}: 少なめ、標準、多めを数字で書いてください`);
      else if (values[0] > values[1] || values[1] > values[2]) problems.push(`${label}: 少なめ ≦ 標準 ≦ 多め にしてください`);
      for (const key of needs) if (!row[key]) problems.push(`${label}: ${key}がありません`);
    }
  };
  check("開発と体制", ["工程", "役割", "根拠"]);
  check("動かし続ける費用", ["分類", "量の根拠", "単価の出典", "確認日"]);
  return problems;
}

/** 担当か期限のないリスクと課題、期限を過ぎたものを返す。 */
function openPlan(doc, today) {
  const rows = ["リスク", "課題"].flatMap((name) => readTable(section(doc.text, name) ?? "")).filter((r) => r["状態"] === "対応中" || !r["状態"]);
  return {
    problems: rows.flatMap((r) => (r["状態"] && r["担当"] && /^\d{4}-\d{2}-\d{2}$/.test(r["期限"]) ? [] : [`${r["番号"]}: 状態、担当、期限（日付）を書いてください`])),
    late: rows.filter((r) => /^\d{4}-/.test(r["期限"]) && r["期限"] < today).map((r) => `${r["番号"]} の期限 ${r["期限"]} を過ぎています`),
  };
}

/** 費用の管理で、責任者、通知の行動、1件あたりの費用が足りないところを返す。 */
function openFinops(doc) {
  const need = (name, keys) => {
    const rows = readTable(section(doc.text, name) ?? "");
    if (rows.length === 0) return [`「${name}」がありません`];
    return rows.flatMap((r) => keys.filter((k) => !r[k]).map((k) => `${name}「${Object.values(r)[0]}」の${k}がありません`));
  };
  return [...need("責任者", ["担当"]), ...need("予算と通知", ["通知の条件", "通知先", "行動", "自動で止めるか"]), ...need("1件あたりの費用", ["計算"])];
}

/** 運用設計で、要件につながらないSLO、手順のない呼び出し、埋まっていない欄を返す。 */
function openOperations(doc, items) {
  const problems = [];
  const slos = readTable(section(doc.text, "SLOとエラーバジェット") ?? "");
  const alerts = readTable(section(doc.text, "監視と通知") ?? "");
  if (slos.length === 0) problems.push("SLOがありません");
  for (const slo of slos) {
    const ids = (slo["要件"] ?? "").match(/(REQ|NFR)-\d{3}/g) ?? [];
    if (ids.length === 0 || ids.some((id) => !items.has(id))) problems.push(`SLO「${slo["指標"]}」が、実在する要件とつながっていません`);
  }
  for (const alert of alerts) {
    const [name, action] = [alert["条件"], alert["対応（呼び出し / チケット）"]];
    if (!["呼び出し", "チケット"].includes(action)) problems.push(`通知「${name}」の対応を、呼び出しかチケットにしてください`);
    const runbook = /RB-\d{3}/.exec(alert["手順"] ?? "")?.[0];
    if (action === "呼び出し" && !items.has(runbook)) problems.push(`呼び出し「${name}」に、手順書（RB-xxx）がありません`);
  }
  if (doc.status === "approved" && [...slos, ...alerts].some((row) => Object.values(row).includes(""))) problems.push("SLOか通知の表に空欄があります");
  return problems;
}

/** 承認された本番前の確認で、済んでいない行と証拠のない行を返す。 */
function openReadiness(doc) {
  const rows = readTable(doc.text);
  if (rows.length === 0) return ["確認の表がありません"];
  return rows.flatMap((r) => {
    if (!["済", "対象外"].includes(r["結果"])) return [`「${r["確かめること"]}」が済んでいません`];
    return r["証拠"] && r["確かめた人"] ? [] : [`「${r["確かめること"]}」の証拠か、確かめた人がありません`];
  });
}

/** 比べる版から本文が変わったのに、version が同じ文書を見つける。 */
export function findUnversioned(root, base) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const strip = (text) => text.replace(/^---[\s\S]*?\n---\n/, "").replace(/\n## 変更管理表[\s\S]*$/, "").replace(/<!-- log -->[\s\S]*?<!-- \/log -->/g, "").trim();
  const changed = git("-c", "core.quotepath=off", "diff", "--relative", "--name-only", "--diff-filter=M", base, "--", "docs", "api").split("\n");
  const apiChange = changed.filter((f) => f === "api/openapi.yaml").flatMap((file) => {
    const version = (text) => /^\s+version:\s*["']?([\d.]+)/m.exec(text)?.[1];
    const same = version(git("show", `${base}:./${file}`)) === version(readFileSync(join(root, file), "utf8"));
    const wasApproved = git("grep", "-lE", "^status: approved", base, "--", "docs").split("\n").filter(Boolean)
      .some((name) => /^\| *API-\d{3} *\|/m.test(git("show", `${base}:./${name.slice(base.length + 1)}`)));
    return same && wasApproved ? [`${file}: 承認済みのAPIが変わっています。API一覧のある文書と一緒に、version を上げてください`] : [];
  });
  return apiChange.concat(changed.filter((f) => f.endsWith(".md")).flatMap((file) => {
    const before = git("show", `${base}:./${file}`);
    const after = readFileSync(join(root, file), "utf8");
    const [old, now] = [parseFrontMatter(before), parseFrontMatter(after)];
    const same = old?.status === "approved" && VERSIONED.test(now?.id ?? "") && old.version === now.version;
    return same && strip(before) !== strip(after) ? [`${file}: 承認済みの内容が変わっています。version を上げ、変更管理表に書いてください`] : [];
  }));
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

/** 作る設計書の一覧で、まだ決まっていないことを返す。 */
function openDeliverables(docs) {
  const doc = docs.find((d) => d.kind === "deliverables");
  if (!doc) return ["作る設計書の一覧（kind: deliverables）がありません"];
  const rows = new Map(readTable(doc.text).map((r) => [r["設計書"], r]));
  const open = doc.status === "approved" ? [] : [`${doc.id} が未承認`];
  for (const name of DELIVERABLES) {
    const row = rows.get(name);
    if (!["作る", "不要"].includes(row?.["決定"])) open.push(`${name}が未決定`);
    else if (row["決定"] === "不要" && !row["リンクまたは理由"]) open.push(`${name}を不要とする理由がない`);
  }
  return open;
}

export function inspect(root, today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date())) {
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
      file, text, isTicket, id: meta.id, title: meta.title, status: meta.status, kind: meta.kind, type: meta.type, version: meta.version,
      example: meta.example === "true", refs: Array.isArray(meta.refs) ? meta.refs : [],
    };
    docs.push(doc);

    if (!ID.test(meta.id ?? "")) errors.push(`${file}: id は「英大文字-3桁の数字」にしてください`);
    else add(meta.id, file, meta.title, doc);
    if (!meta.title) errors.push(`${file}: title がありません`);
    if (meta.refs !== undefined && !Array.isArray(meta.refs)) errors.push(`${file}: refs は [A-001, B-001] の形にしてください`);
    const allowed = isTicket ? TICKET_STATUS : meta.id?.startsWith("CR-") ? CHANGE_STATUS : DOC_STATUS;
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
    if (meta.status === "approved") {
      for (const problem of openSignoff(text, meta)) errors.push(`${file}: ${problem}`);
    }
    const flow = meta.id?.startsWith("DD-") && meta.status !== "draft" ? section(text, "処理の流れ") : null;
    if (flow !== null && !flow.includes("sequenceDiagram") && !/シーケンス図: 不要（.+）/.test(flow)) {
      errors.push(`${file}: 「処理の流れ」にシーケンス図を入れるか、「シーケンス図: 不要（理由）」と書いてください`);
    }
    for (const match of text.matchAll(HEADING_ITEM)) add(match[1], file, match[2], doc);
    for (const match of text.matchAll(TABLE_ITEM)) add(match[1], file, "", doc);
    for (const match of text.matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)[^)]*\)/g)) {
      if (!existsSync(resolve(dirname(path), decodeURI(match[1])))) errors.push(`${file}: リンク先がありません: ${match[1]}`);
    }
  }

  for (const doc of docs) {
    if (doc.id?.startsWith("OPS-") && doc.status !== "draft") errors.push(...openOperations(doc, items).map((p) => `${doc.file}: ${p}`));
    const report = (list) => errors.push(...list.map((p) => `${doc.file}: ${p}`));
    if (doc.id?.startsWith("RD-") && doc.status === "approved") report(openViewpoints(doc, items));
    if (doc.id?.startsWith("EST-") && doc.status !== "draft") report(openEstimate(doc));
    if (doc.id?.startsWith("FIN-") && doc.status !== "draft") report(openFinops(doc));
    if (doc.id?.startsWith("PLN-") && doc.status !== "draft") {
      const { problems, late } = openPlan(doc, today);
      report(problems);
      if (!doc.example) warnings.push(...late.map((p) => `${doc.file}: ${p}`));
    }
    if (doc.id?.startsWith("PRR-") && doc.status === "approved") errors.push(...openReadiness(doc).map((p) => `${doc.file}: ${p}`));
  }

  // 合意した要件と基本設計の変更には、承認された変更依頼がいる
  for (const doc of docs.filter((d) => /^(RD|BD)-/.test(d.id ?? ""))) {
    for (const row of readTable(section(doc.text, "変更管理表") ?? "")) {
      if (!/^\d+\.\d+$/.test(row["版"]) || Number.parseFloat(row["版"]) <= 1) continue;
      const requests = (row["理由"] ?? "").match(/CR-\d{3}/g) ?? [];
      if (requests.length === 0) errors.push(`${doc.file}: 版 ${row["版"]} の理由に、変更依頼（CR-xxx）を書いてください`);
      for (const id of requests) {
        const status = items.get(id)?.doc.status;
        if (status !== "approved" && (doc.status === "approved" || !status || status === "rejected")) {
          errors.push(`${doc.file}: 版 ${row["版"]} の ${id} が${status ? "承認されていません" : "ありません"}`);
        }
      }
    }
  }

  const technology = openTechnology(docs, items);
  const deliverables = openDeliverables(docs);
  for (const doc of docs) {
    const gated = doc.isTicket && !doc.example && doc.type !== "spike" && doc.status !== "todo";
    if (gated && technology.length > 0) {
      errors.push(`${doc.file}: 技術選定が終わっていないため、${doc.status} に進められません（${technology.join("、")}）`);
    }
    if (gated && deliverables.length > 0) {
      errors.push(`${doc.file}: 作る設計書が決まっていないため、${doc.status} に進められません（${deliverables.join("、")}）`);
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
        design: mentions.filter((d) => !d.isTicket && !isTestDoc(d) && !/^(CR|EST|PLN)-/.test(d.id ?? "")).map((d) => d.id),
        acceptance: mentions.filter((d) => isAcceptance(d) && readTable(section(d.text, "テスト") ?? "").some((r) => r["要件"]?.includes(id))).map((d) => d.id),
        tickets: mentions.filter((d) => d.isTicket).map((d) => `${d.id}(${d.status})`),
        tests: tests.filter((t) => t.text.includes(id)).map((t) => t.file),
      };
    });
  const hasAcceptance = docs.some(isAcceptance);
  for (const row of trace) {
    if (hasAcceptance && row.id.startsWith("REQ") && row.acceptance.length === 0) warnings.push(`${row.id}: 受け入れテストがありません`);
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
    console.log("| 要件 | 名前 | 設計 | チケット | 自動テスト | 受け入れ |\n|---|---|---|---|---|---|");
    for (const row of trace) {
      console.log(`| ${row.id} | ${row.title} | ${cell(row.design)} | ${cell(row.tickets)} | ${cell(row.tests)} | ${cell(row.acceptance)} |`);
    }
    console.log();
  }
  if (args.includes("--changes")) {
    console.log("| 変更依頼 | 名前 | 状態 | 関係する文書 |\n|---|---|---|---|");
    for (const d of docs.filter((x) => x.id?.startsWith("CR-"))) console.log(`| ${d.id} | ${d.title} | ${d.status} | ${d.refs.join(", ")} |`);
    console.log();
  }
  for (const message of warnings) console.warn(`注意: ${message}`);
  for (const message of errors) console.error(`エラー: ${message}`);
  console.log(`文書 ${docs.length}件（例題 ${docs.filter((d) => d.example).length}件） エラー ${errors.length}件 注意 ${warnings.length}件`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}
