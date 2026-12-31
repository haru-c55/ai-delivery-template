// Markdownの節と表を読む。外部ライブラリは使わない。
export const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

/** 文章の中の最初の表を、見出しをキーにした配列で返す。空の行は除く。 */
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

/** 指定した深さの見出しごとに分ける。 */
export function sections(body, level) {
  const mark = "#".repeat(level);
  return body.split(new RegExp(`^(?=${mark} )`, "m")).filter((s) => s.startsWith(`${mark} `)).map((s) => {
    const end = s.indexOf("\n");
    return { title: s.slice(level + 1, end < 0 ? undefined : end).trim(), text: end < 0 ? "" : s.slice(end + 1) };
  });
}

/** 見出し2の節の本文。なければ null。 */
export const section = (text, title) => sections(text, 2).find((s) => s.title === title)?.text ?? null;
