// 言語ごとの、テストファイルの見分け方と、ドメインから使ってよい import の決まり。
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const posix = (path) => path.split(sep).join("/");
const inside = (dir, path) => path === dir || path.startsWith(dir + sep);
const matches = (text, regex) => [...text.matchAll(regex)].map((m) => m[1]);
const withoutBlockComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const PYTHON_ALLOWED = new Set([
  "__future__", "abc", "calendar", "collections", "dataclasses", "datetime", "decimal", "enum", "fractions",
  "functools", "itertools", "math", "operator", "re", "statistics", "string", "types", "typing", "uuid", "zoneinfo",
]);
const GO_DENIED = /^(database\/sql|net|os|syscall|plugin)(\/|$)/;
const JAVA_DENIED = /^java\.(sql|net|nio|rmi)\./;

function goModule(file) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const path = join(dir, "go.mod");
    if (existsSync(path)) return { dir, name: /^module\s+(\S+)/m.exec(readFileSync(path, "utf8"))?.[1] };
    if (dirname(dir) === dir) return null;
  }
}

/** ソースの根からの位置を、ドット区切りのパッケージ名にする。 */
const dotted = (path) => posix(path).split("/").filter(Boolean).join(".");

export const LANGUAGES = [
  {
    source: /\.[cm]?[jt]sx?$/,
    test: /\.(test|spec)\.[cm]?[jt]sx?$/,
    imports: (text) => matches(withoutBlockComments(text), /(?:\bfrom|\bimport|\brequire)\s*\(?\s*["']([^"']+)["']/g),
    allowed: (name, file, domain) => name.startsWith(".") && inside(domain, resolve(dirname(file), name)),
  },
  {
    source: /\.go$/,
    test: /_test\.go$/,
    imports: (text) => {
      const body = withoutBlockComments(text);
      const blocks = matches(body, /^import\s*\(([\s\S]*?)\)/gm).flatMap((b) => matches(b, /"([^"]+)"/g));
      return [...blocks, ...matches(body, /^import\s+(?:[\w.]+\s+)?"([^"]+)"/gm)];
    },
    allowed: (name, file, domain) => {
      if (!name.split("/")[0].includes(".")) {
        const local = goModule(file)?.name;
        if (!local || !(name === local || name.startsWith(`${local}/`))) return !GO_DENIED.test(name);
      }
      const module = goModule(file);
      if (!module?.name) return false;
      const prefix = `${module.name}/${posix(relative(module.dir, domain))}`;
      return name === prefix || name.startsWith(`${prefix}/`);
    },
  },
  {
    source: /\.java$/,
    test: /(Test|Tests|IT)\.java$/,
    imports: (text) => matches(withoutBlockComments(text), /^\s*import\s+(?:static\s+)?([\w.*]+)\s*;/gm),
    allowed: (name, _file, domain) => {
      if (name.startsWith("java.")) return !JAVA_DENIED.test(name);
      const prefix = dotted(posix(domain).split("/src/main/java/")[1] ?? "");
      return prefix !== "" && name.startsWith(`${prefix}.`);
    },
  },
  {
    source: /\.py$/,
    test: /(^|[\\/])(test_[^\\/]*|[^\\/]*_test)\.py$/,
    imports: (text) => [
      ...matches(text, /^\s*from\s+(\S+)\s+import\b/gm),
      ...matches(text, /^\s*import\s+([^#\n]+)/gm).flatMap((l) => l.split(",").map((n) => n.trim().split(/\s+/)[0])),
    ],
    allowed: (name, file, domain) => {
      const dots = /^\.+/.exec(name)?.[0].length ?? 0;
      if (dots > 0) return inside(domain, resolve(dirname(file), "../".repeat(dots - 1) || "."));
      if (PYTHON_ALLOWED.has(name.split(".")[0])) return true;
      const path = posix(domain);
      const prefix = dotted(path.includes("/src/") ? path.slice(path.lastIndexOf("/src/") + 5) : path.split("/").at(-1));
      return name === prefix || name.startsWith(`${prefix}.`);
    },
  },
];

export const isTest = (file) => LANGUAGES.some((l) => l.test.test(file));
export const languageOf = (file) => LANGUAGES.find((l) => l.source.test(file));
