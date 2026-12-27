// Admin dashboard API — one Vercel function, routed by ?a=<action>.
//
// Content is stored in the Git repo (data/content.json + assets/uploads/*). "Publish" makes ONE commit via the
// GitHub API; Vercel then rebuilds the site from that commit (build = node tools/build.mjs).
//
// Required environment variables (Vercel → Settings → Environment Variables):
//   ADMIN_PASSWORD   the dashboard password
//   GITHUB_TOKEN     fine-grained token, repo access "Only select repositories → this repo", permission Contents: Read and write
// Optional: GITHUB_REPO (default teamaamer/locksmith), GITHUB_BRANCH (default main), SESSION_SECRET.
// Local preview (server.mjs) sets ADMIN_BACKEND=fs: files are read/written on disk and the site is rebuilt in place.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";

const ENV = process.env;
const REPO = ENV.GITHUB_REPO || "teamaamer/locksmith";
const BRANCH = ENV.GITHUB_BRANCH || "main";
const FS = ENV.ADMIN_BACKEND === "fs";
const ROOT = process.cwd();
const COOKIE = "lemk_admin";
const MAX_CONTENT = 1_500_000, MAX_IMAGE = 3_000_000;

/* ---------------- auth ---------------- */
const sha256 = (s) => crypto.createHash("sha256").update(s).digest();
const secret = () => ENV.SESSION_SECRET || sha256("lemk-admin:" + (ENV.ADMIN_PASSWORD || "")).toString("hex");
const sign = (p) => crypto.createHmac("sha256", secret()).update(p).digest("base64url");
const makeToken = () => { const p = Buffer.from(JSON.stringify({ exp: Date.now() + 12 * 3600e3, n: crypto.randomBytes(8).toString("hex") })).toString("base64url"); return p + "." + sign(p); };
function verifyToken(tok) {
  if (!tok || !ENV.ADMIN_PASSWORD) return false;
  const [p, s] = tok.split("."); if (!p || !s) return false;
  const e = sign(p); if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return false;
  try { return JSON.parse(Buffer.from(p, "base64url").toString()).exp > Date.now(); } catch { return false; }
}
const cookieOf = (req) => Object.fromEntries(String(req.headers.cookie || "").split(/;\s*/).map((c) => { const i = c.indexOf("="); return i < 0 ? [c, ""] : [c.slice(0, i), c.slice(i + 1)]; }))[COOKIE];
const attempts = new Map();
const throttled = (ip) => { const now = Date.now(); const a = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60e3); attempts.set(ip, a); return a.length >= 6; };

/* ---------------- storage: GitHub or local disk ---------------- */
async function gh(method, url, body) {
  const r = await fetch(`${ENV.GITHUB_API || "https://api.github.com"}/repos/${REPO}${url}`, { method, headers: { Authorization: `Bearer ${ENV.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "lemk-admin", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || `GitHub ${r.status}`), { status: r.status });
  return j;
}
const gitSha = (buf) => crypto.createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest("hex");
async function readFile(rel, ref = BRANCH) {
  if (FS) { try { const buf = await fs.readFile(path.join(ROOT, rel)); return { text: buf.toString("utf8"), sha: gitSha(buf) }; } catch { return null; } }
  try {
    const j = await gh("GET", `/contents/${rel}?ref=${encodeURIComponent(ref)}`);
    const text = j.content ? Buffer.from(j.content, "base64").toString("utf8") : Buffer.from((await gh("GET", `/git/blobs/${j.sha}`)).content, "base64").toString("utf8");
    return { text, sha: j.sha };
  } catch (e) { if (e.status === 404) return null; throw e; }
}
let mediaCache = { t: 0, v: null };
async function listMedia() {
  if (Date.now() - mediaCache.t < 20_000 && mediaCache.v) return mediaCache.v;
  const isImg = (p) => /\.(webp|png|jpe?g|gif)$/i.test(p) && /^assets\/(legacy|uploads)\/|^assets\/[^/]+$/.test(p);
  let out = [];
  if (FS) {
    const walk = async (d) => { for (const e of await fs.readdir(path.join(ROOT, d), { withFileTypes: true }).catch(() => [])) { const rel = `${d}/${e.name}`; if (e.isDirectory()) await walk(rel); else if (isImg(rel)) out.push({ path: "/" + rel, size: (await fs.stat(path.join(ROOT, rel))).size }); } };
    await walk("assets");
  } else {
    const t = await gh("GET", `/git/trees/${encodeURIComponent(BRANCH)}?recursive=1`);
    out = t.tree.filter((n) => n.type === "blob" && isImg(n.path)).map((n) => ({ path: "/" + n.path, size: n.size }));
  }
  out.sort((a, b) => (b.path.includes("/uploads/") - a.path.includes("/uploads/")) || a.path.localeCompare(b.path));
  mediaCache = { t: Date.now(), v: out };
  return out;
}
const magicOk = (buf, ext) => {
  const h = buf.subarray(0, 12);
  if (ext === "webp") return h.subarray(0, 4).toString() === "RIFF" && h.subarray(8, 12).toString() === "WEBP";
  if (ext === "png") return h[0] === 0x89 && h.subarray(1, 4).toString() === "PNG";
  if (ext === "jpg" || ext === "jpeg") return h[0] === 0xff && h[1] === 0xd8;
  if (ext === "gif") return h.subarray(0, 3).toString() === "GIF";
  return false;
};
const UPLOAD_RE = /^assets\/uploads\/[a-z0-9][a-z0-9._-]{0,80}\.(webp|jpe?g|png|gif)$/;

/* ---------------- content helpers ---------------- */
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const deepMerge = (base, over) => {
  if (over === undefined) return structuredClone(base);
  if (isObj(base) && isObj(over)) { const o = {}; for (const k of new Set([...Object.keys(base), ...Object.keys(over)])) o[k] = k in over ? deepMerge(base[k], over[k]) : structuredClone(base[k]); return o; }
  return structuredClone(over);
};
function validate(content, defaults) {
  if (!isObj(content)) return "Content must be an object.";
  const out = {};
  for (const k of Object.keys(defaults)) if (k in content) out[k] = content[k];
  const s = out.site || {};
  if (s.phone !== undefined && String(s.phone).replace(/\D/g, "").length < 10) return "Phone number needs at least 10 digits.";
  if (s.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s.email))) return "Email address looks invalid.";
  if (s.formId !== undefined && !/^[A-Za-z0-9]{6,40}$/.test(String(s.formId))) return "Form ID should be letters and numbers only.";
  for (const k of ["ga4", "googleAds", "metaPixel", "trackerId"]) if (s[k] !== undefined && !/^[A-Za-z0-9_-]{0,40}$/.test(String(s[k]))) return `Tracking ID "${k}" has invalid characters.`;
  for (const [slug, sp] of Object.entries(out.servicePages || {})) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return `Service URL "${slug}" must be lowercase letters, numbers and dashes.`;
  const text = JSON.stringify(out);
  if (text.length > MAX_CONTENT) return "Content is too large.";
  return { out, text };
}

/* ---------------- publish ---------------- */
function runBuild() {
  return new Promise((resolve, reject) => execFile(process.execPath, ["tools/build.mjs"], { cwd: ROOT, timeout: 120_000 }, (e, so, se) => (e ? reject(new Error(String(se || e.message).slice(0, 400))) : resolve(String(so).trim()))));
}
async function publish({ text, files, message, baseSha }) {
  const cur = await readFile("data/content.json");
  if ((cur?.sha || null) !== (baseSha || null)) throw Object.assign(new Error("Someone else published changes after you opened the dashboard. Reload to merge their changes."), { status: 409 });
  if (FS) { await fs.writeFile(path.join(ROOT, "data/content.json"), JSON.stringify(JSON.parse(text), null, 1) + "\n"); const log = await runBuild(); return { commit: null, built: log, baseSha: (await readFile("data/content.json")).sha }; }
  const pretty = JSON.stringify(JSON.parse(text), null, 1) + "\n";
  const ref = await gh("GET", `/git/ref/heads/${encodeURIComponent(BRANCH)}`);
  const head = await gh("GET", `/git/commits/${ref.object.sha}`);
  const blob = await gh("POST", "/git/blobs", { content: pretty, encoding: "utf-8" });
  const tree = await gh("POST", "/git/trees", { base_tree: head.tree.sha, tree: [{ path: "data/content.json", mode: "100644", type: "blob", sha: blob.sha }, ...files.map((f) => ({ path: f.path, mode: "100644", type: "blob", sha: f.sha }))] });
  const commit = await gh("POST", "/git/commits", { message, tree: tree.sha, parents: [ref.object.sha], author: { name: "Website Admin", email: "admin@locksmithexpressmk.com", date: new Date().toISOString() } });
  try { await gh("PATCH", `/git/refs/heads/${encodeURIComponent(BRANCH)}`, { sha: commit.sha }); }
  catch (e) { throw Object.assign(new Error("The site changed while publishing. Reload the dashboard and try again."), { status: 409 }); }
  mediaCache = { t: 0, v: null };
  return { commit: commit.sha, baseSha: blob.sha };
}

/* ---------------- handler ---------------- */
const send = (res, code, obj) => { res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.status(code).json(obj); };
export default async function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams, a = q.get("a") || "";
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  const configured = !!ENV.ADMIN_PASSWORD && (FS || !!ENV.GITHUB_TOKEN);
  const authed = verifyToken(cookieOf(req));
  const isPost = req.method === "POST";
  let body = {};
  if (isPost) {
    const host = req.headers.host, origin = req.headers.origin;
    if (origin && new URL(origin).host !== host) return send(res, 403, { ok: false, error: "origin" });
    if (req.headers["x-admin-request"] !== "1") return send(res, 403, { ok: false, error: "csrf" });
    try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}; } catch { return send(res, 400, { ok: false, error: "bad_json" }); }
  }
  try {
    if (a === "session") return send(res, 200, { ok: true, configured, missing: [!ENV.ADMIN_PASSWORD && "ADMIN_PASSWORD", !FS && !ENV.GITHUB_TOKEN && "GITHUB_TOKEN"].filter(Boolean), authed, backend: FS ? "local" : "github", repo: FS ? null : REPO, branch: BRANCH });
    if (a === "login" && isPost) {
      if (!configured) return send(res, 503, { ok: false, error: "not_configured" });
      if (throttled(ip)) return send(res, 429, { ok: false, error: "Too many attempts. Try again in 15 minutes." });
      await new Promise((r) => setTimeout(r, 350));
      const ok = crypto.timingSafeEqual(sha256(String(body.password || "")), sha256(ENV.ADMIN_PASSWORD));
      if (!ok) { attempts.get(ip).push(Date.now()); return send(res, 401, { ok: false, error: "Wrong password." }); }
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      res.setHeader("Set-Cookie", `${COOKIE}=${makeToken()}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=43200${secure}`);
      return send(res, 200, { ok: true });
    }
    if (a === "logout" && isPost) { res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=0`); return send(res, 200, { ok: true }); }
    if (!authed) return send(res, 401, { ok: false, error: "auth" });

    if (a === "load") {
      const [d, c] = await Promise.all([readFile("data/defaults.json"), readFile("data/content.json")]);
      if (!d) return send(res, 500, { ok: false, error: "data/defaults.json is missing from the repository (run the build once and commit it)." });
      const defaults = JSON.parse(d.text), saved = c ? JSON.parse(c.text) : {};
      return send(res, 200, { ok: true, defaults, content: deepMerge(defaults, saved), baseSha: c?.sha || null });
    }
    if (a === "media") return send(res, 200, { ok: true, files: await listMedia() });
    if (a === "history") {
      if (FS) return send(res, 200, { ok: true, commits: [] });
      const list = await gh("GET", `/commits?sha=${encodeURIComponent(BRANCH)}&path=data/content.json&per_page=25`);
      return send(res, 200, { ok: true, commits: list.map((c) => ({ sha: c.sha, message: c.commit.message.split("\n")[0], date: c.commit.author.date, author: c.commit.author.name })) });
    }
    if (a === "version") {
      const sha = String(q.get("sha") || ""); if (!/^[0-9a-f]{7,40}$/.test(sha)) return send(res, 400, { ok: false, error: "sha" });
      const [d, c] = await Promise.all([readFile("data/defaults.json"), readFile("data/content.json", sha)]);
      if (!c) return send(res, 404, { ok: false, error: "That version has no content file." });
      return send(res, 200, { ok: true, content: deepMerge(JSON.parse(d.text), JSON.parse(c.text)) });
    }
    if (a === "blob" && isPost) {
      const p = String(body.path || ""); if (!UPLOAD_RE.test(p)) return send(res, 400, { ok: false, error: "Image name must be lowercase letters/numbers (.webp, .jpg, .png, .gif)." });
      const buf = Buffer.from(String(body.data || ""), "base64");
      if (!buf.length || buf.length > MAX_IMAGE) return send(res, 400, { ok: false, error: `Image must be under ${MAX_IMAGE / 1e6} MB.` });
      if (!magicOk(buf, p.split(".").pop().toLowerCase())) return send(res, 400, { ok: false, error: "File content does not match its type." });
      if (FS) { await fs.mkdir(path.dirname(path.join(ROOT, p)), { recursive: true }); await fs.writeFile(path.join(ROOT, p), buf); mediaCache = { t: 0, v: null }; return send(res, 200, { ok: true, sha: "local" }); }
      const blob = await gh("POST", "/git/blobs", { content: buf.toString("base64"), encoding: "base64" });
      return send(res, 200, { ok: true, sha: blob.sha });
    }
    if (a === "publish" && isPost) {
      const d = await readFile("data/defaults.json");
      const v = validate(body.content, JSON.parse(d.text));
      if (typeof v === "string") return send(res, 400, { ok: false, error: v });
      const files = (Array.isArray(body.files) ? body.files : []).filter((f) => UPLOAD_RE.test(String(f.path)) && /^[0-9a-f]{40}$|^local$/.test(String(f.sha))).slice(0, 40);
      const message = String(body.message || "Update website content from dashboard").replace(/[\r\n]+/g, " ").slice(0, 120);
      const r = await publish({ text: v.text, files, message, baseSha: body.baseSha || null });
      return send(res, 200, { ok: true, ...r });
    }
    return send(res, 404, { ok: false, error: "unknown_action" });
  } catch (e) {
    console.error("[admin]", a, e.message);
    return send(res, e.status && e.status < 600 ? (e.status === 401 || e.status === 403 ? 502 : e.status) : 500, { ok: false, error: e.status === 401 || e.status === 403 ? "GitHub rejected the token (check GITHUB_TOKEN permissions)." : e.message });
  }
}
