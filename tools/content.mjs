// Editable site content: data/defaults.json (generated from the original design + copy) deep-merged with
// data/content.json (what the admin dashboard saves). The build reads only the merged result.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib.mjs";

export const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
export function deepMerge(base, over) {
  if (over === undefined) return structuredClone(base);
  if (isObj(base) && isObj(over)) {
    const out = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(over)])) out[k] = k in over ? deepMerge(base[k], over[k]) : structuredClone(base[k]);
    return out;
  }
  return structuredClone(over); // arrays and primitives are replaced wholesale
}
const readJson = (rel, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { return fallback; } };
export const loadDefaults = () => readJson("data/defaults.json", {});
export function loadContent() {
  const defaults = loadDefaults();
  return { defaults, content: deepMerge(defaults, readJson("data/content.json", {})) };
}

/* ---------- small helpers used by the renderers ---------- */
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–", hellip: "…", middot: "·", rarr: "→" };
export const decode = (s) => String(s ?? "").replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#0*(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
export const plain = (html) => decode(String(html ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** Strip scripts, inline event handlers and javascript: links from admin-authored rich HTML. */
export const safeHtml = (h) => String(h ?? "")
  .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[\s\S]*?(<\/\s*\1\s*>|$)/gi, "")
  .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, "")
  .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
  .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
