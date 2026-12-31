// 業務ユーザー向けの確認資料（PDF）と確認表（Excel）を dist/ に作る。
// 使い方: node tools/package.mjs [--root <dir>]
import { execFileSync, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { chromium } from "playwright";
import { inspect } from "../scripts/check-docs.mjs";
import { HISTORY, collect } from "./content.mjs";

const here = resolve(fileURLToPath(import.meta.url), "..");
const repo = resolve(here, "..");
const rootArg = process.argv.indexOf("--root");
const root = rootArg > 0 ? resolve(process.argv[rootArg + 1]) : repo;
const fail = (message) => {
  console.error(`エラー: ${message}`);
  process.exit(1);
};

const checked = inspect(root);
if (checked.errors.length > 0) fail(`先に文書の検査を通してください\n${checked.errors.join("\n")}`);
const config = JSON.parse(readFileSync(join(root, "delivery.config.json"), "utf8"));
const content = collect(root);
if (content.docs.length === 0) fail("audience: business の文書がありません");

const git = (...args) => {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const dirty = git("status", "--porcelain", "--", ".") !== "";
const revision = (git("rev-parse", "--short", "HEAD") || "記録なし") + (dirty ? "（未コミットの変更あり）" : "");
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const storybook = config.storybook ? resolve(root, config.storybook) : "";
const mounts = { "/modules/": join(repo, "node_modules"), ...(storybook ? { "/storybook/": storybook } : {}) };
let page_html = "";
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (path === "/document") return res.setHeader("content-type", "text/html; charset=utf-8").end(page_html);
  for (const [prefix, dir] of Object.entries(mounts)) {
    const file = resolve(dir, path.slice(prefix.length));
    if (path.startsWith(prefix) && file.startsWith(dir + sep) && existsSync(file) && statSync(file).isFile()) {
      res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      return createReadStream(file).pipe(res);
    }
  }
  res.writeHead(404).end();
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const FONT = "/modules/@fontsource-variable/noto-sans-jp/index.css";
const FAMILY = '"Noto Sans JP Variable", sans-serif';

const browser = await chromium.launch().catch(() => fail("ブラウザがありません。npx playwright install --only-shell chromium を実行してください"));
try {
  // 画面の画像
  const wanted = [...new Set(content.docs.flatMap((d) => [...d.body.matchAll(/<!-- stories: (.+?) -->/g)].map((m) => m[1])))];
  const shots = new Map(wanted.map((title) => [title, []]));
  if (wanted.length > 0) {
    const indexPath = join(storybook, "index.json");
    const built = storybook !== "" && existsSync(indexPath);
    const stories = built ? Object.values(JSON.parse(readFileSync(indexPath, "utf8")).entries).filter((e) => e.type === "story") : [];
    const page = await browser.newPage({ viewport: { width: 540, height: 400 }, deviceScaleFactor: 2 });
    for (const title of wanted) {
      const found = stories.filter((s) => s.title === title && !s.tags?.includes("no-print"));
      if (found.length === 0) {
        // 承認済みの文書で画面が欠けていたら止め、作成中なら「準備中」として進める
        const doc = content.docs.find((d) => d.status === "approved" && d.body.includes(`<!-- stories: ${title} -->`));
        const reason = built ? `Storybookに「${title}」がありません` : `Storybookのビルド結果がなく「${title}」を入れられません`;
        if (doc) fail(`${reason}（${doc.id} は承認済み）`);
        console.warn(`注意: ${reason}。「画面は準備中」と入れます`);
      }
      for (const story of found) {
        await page.goto(`${origin}/storybook/iframe.html?id=${encodeURIComponent(story.id)}&viewMode=story`);
        await page.addStyleTag({ url: FONT });
        await page.addStyleTag({ content: `body { font-family: ${FAMILY} !important; }` });
        const target = page.locator("#storybook-root");
        await target.locator(":scope > *").first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        const image = await target.screenshot({ animations: "disabled" });
        shots.get(title).push({ name: story.name, src: `data:image/png;base64,${image.toString("base64")}` });
      }
    }
    await page.close();
  }

  // 確認資料
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const table = (head, rows) =>
    `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const STATUS = { draft: "作成中", review: "確認中", approved: "承認済み" };
  marked.use({
    renderer: {
      code: ({ text, lang }) => (lang === "mermaid" ? `<pre class="mermaid">${esc(text)}</pre>` : `<pre><code>${esc(text)}</code></pre>`),
      html: ({ text }) => {
        const title = /<!-- stories: (.+?) -->/.exec(text)?.[1];
        if (!title) return esc(text);
        if (shots.get(title).length === 0) return `<p class="pending">画面は準備中です（${esc(title)}）</p>`;
        return `<div class="shots">${shots.get(title).map((s) => `<figure><figcaption>${esc(s.name)}</figcaption><img src="${s.src}" alt=""></figure>`).join("")}</div>`;
      },
    },
  });
  const title = esc(config.title);
  const example = content.docs.some((d) => d.example === "true");
  page_html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${title} 確認資料</title>
<link rel="stylesheet" href="${FONT}"><style>${readFileSync(join(here, "print.css"), "utf8")}</style></head><body>
<section class="cover ids"><h1>${title}<br>確認資料</h1>
${table(["資料の版", "作成日", "原本の記録番号"], [[config.version, date, revision]])}
${example ? "<p>この資料は、ひな形に付いている例題です。</p>" : ""}
<h2>この資料について</h2><p>内容を読み、次の「確認してほしいこと」と各項目への意見を、一緒に配った確認表（Excel）に書いて返してください。REQ-001などの番号は、確認表の番号と同じです。</p>
<h2>含まれる文書</h2>${table(["番号", "文書", "版", "状態"], content.docs.map((d) => [d.id, d.title, d.version, STATUS[d.status]]))}</section>
<section class="page ids"><h1>確認してほしいこと</h1>${table(["番号", "内容", "決める人", "期限"], content.questions.map((q) => [q.id, q.text, q.owner, q.due]))}</section>
${content.docs.map((d) => `<section class="page">${marked.parse(d.body)}</section>`).join("\n")}
</body></html>`;
  const page = await browser.newPage();
  await page.goto(`${origin}/document`);
  await page.addScriptTag({ url: "/modules/mermaid/dist/mermaid.min.js" });
  await page.evaluate(async (fontFamily) => {
    await document.fonts.ready;
    window.mermaid.initialize({ startOnLoad: false, theme: "neutral", fontFamily, securityLevel: "strict" });
    await window.mermaid.run({ querySelector: ".mermaid" });
    await document.fonts.ready;
  }, FAMILY);

  const out = join(root, "dist");
  mkdirSync(out, { recursive: true });
  const name = `${config.title.replace(/[\\/:*?"<>|\s]/g, "_")}_v${config.version}`;
  const pdf = join(out, `確認資料_${name}.pdf`);
  const small = "font-size:8px;width:100%;padding:0 16mm;color:#555;display:flex;justify-content:space-between;font-family:sans-serif";
  await page.pdf({
    path: pdf, format: "A4", printBackground: true, displayHeaderFooter: true, outline: true, tagged: true,
    margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" }, headerTemplate: "<span></span>",
    footerTemplate: `<div style="${small}"><span>${title} v${esc(config.version)} / ${date}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  });

  // 確認表
  const data = join(out, ".review.json");
  const { docs: _, acceptance, ...review } = content;
  const base = { title: config.title, version: config.version, date, revision, historyTitle: HISTORY };
  const sheet = (kind, value, target) => {
    writeFileSync(data, JSON.stringify({ ...base, ...value }));
    const run = spawnSync("uv", ["run", "--quiet", join(here, "review_sheet.py"), kind, data, target], { stdio: "inherit" });
    rmSync(data);
    if (run.error || run.status !== 0) fail("Excelを作れませんでした。uv が必要です（https://docs.astral.sh/uv/）");
    return target;
  };
  const xlsx = join(out, `確認表_${name}.xlsx`);
  const made = [pdf, sheet("write", review, xlsx)];
  for (const test of acceptance) made.push(sheet("write-uat", test, join(out, `受け入れテスト_${test.id}_v${test.version}.xlsx`)));
  if (dirty) console.warn("注意: 未コミットの変更があります。配る前にコミットして、作り直してください");
  console.log(made.join("\n"));
} finally {
  await browser.close();
  server.close();
}
