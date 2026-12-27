/* Locksmith Express MK — website dashboard (no dependencies). Edits data/content.json; Publish commits it and the site rebuilds. */
(() => {
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat(9)) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
};
const DRAFT = "lemk_admin_draft_v1";
const S = { c: null, d: null, saved: "", base: null, pending: new Map(), panel: "overview", info: null, towns: null, media: null, sel: {}, search: {} };
const $app = $("#app");

/* ---------------- api / ui helpers ---------------- */
async function api(a, body, qs = "") {
  const r = await fetch(`/api/admin/?a=${a}${qs}`, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json", "X-Admin-Request": "1" } : {}, credentials: "same-origin", body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ ok: false, error: "The server sent an unexpected response." }));
  if (r.status === 401 && a !== "login" && a !== "session") { showLogin(); throw new Error("Your session ended — please sign in again."); }
  if (!j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}
function toast(msg, kind = "") { let t = $(".toasts"); if (!t) { t = h("div", { class: "toasts" }); document.body.append(t); } const n = h("div", { class: "toast " + kind }, msg); t.append(n); setTimeout(() => n.remove(), kind === "bad" ? 7000 : 3500); }
function modal({ title, body, foot, cls = "", onClose }) {
  const bg = h("div", { class: "modal-bg" });
  const close = () => { bg.remove(); onClose && onClose(); };
  const m = h("div", { class: "modal " + cls, role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "modal-h" }, h("h3", {}, title), h("button", { class: "btn sm ghost", onclick: close, "aria-label": "Close" }, "✕")),
    h("div", { class: "modal-b" }, body), foot ? h("div", { class: "modal-f" }, foot) : null);
  bg.append(m); bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); }); document.body.append(bg);
  return { close, el: m };
}
const get = (path) => path.split(".").reduce((o, k) => o?.[k], S.c);
// Opening a town or list can create empty placeholders; treat those as "no change" and never publish them.
function normContent(c) {
  const o = structuredClone(c), ov = o.towns?.overrides || {};
  for (const k of Object.keys(ov)) { const v = ov[k]; for (const f of Object.keys(v)) if (Array.isArray(v[f]) ? !v[f].length : !v[f]) delete v[f]; if (!Object.keys(v).length) delete ov[k]; }
  return o;
}
const dirty = () => JSON.stringify(normContent(S.c)) !== S.saved || S.pending.size > 0;
let draftT;
function touch() {
  updateBar();
  clearTimeout(draftT);
  draftT = setTimeout(() => { try { dirty() ? localStorage.setItem(DRAFT, JSON.stringify({ c: S.c, base: S.base })) : localStorage.removeItem(DRAFT); } catch {} }, 500);
}
const slugify = (s) => String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const blankOf = (specs) => Object.fromEntries(specs.map((f) => [f.k, f.t === "list" || f.t === "strs" ? [] : f.t === "bool" ? (f.def ?? true) : f.t === "num" ? (f.def ?? 0) : f.def ?? ""]));

/* ---------------- field renderers ---------------- */
const T = (k, l, o) => ({ k, l, t: "text", ...o }), A = (k, l, o) => ({ k, l, t: "area", ...o }), H = (k, l, o) => ({ k, l, t: "html", ...o });
const I = (k, l, o) => ({ k, l, t: "img", ...o }), B = (k, l, o) => ({ k, l, t: "bool", ...o }), N = (k, l, o) => ({ k, l, t: "num", ...o });
const COL = (k, l, o) => ({ k, l, t: "color", ...o }), SEL = (k, l, opts, o) => ({ k, l, t: "sel", opts, ...o });
const STR = (k, l, o) => ({ k, l, t: "strs", ...o }), LIST = (k, l, of, o) => ({ k, l, t: "list", of, ...o });

function field(parent, key, spec) {
  const val = parent[key];
  const set = (v) => { parent[key] = v; touch(); };
  const wrap = (kids) => h("label", { class: "f" + (spec.cls ? " " + spec.cls : "") }, h("span", { class: "l" }, spec.l, spec.max ? h("span", { class: "count" }) : null), kids, spec.hint ? h("span", { class: "hint" }, spec.hint) : null);
  const counter = (inp, root) => { if (!spec.max) return; const c = $(".count", root), f = () => { c.textContent = `${inp.value.length}/${spec.max}`; c.classList.toggle("over", inp.value.length > spec.max); }; inp.addEventListener("input", f); f(); };
  switch (spec.t) {
    case "text": { const i = h("input", { type: "text", value: val ?? "", placeholder: spec.ph || "", oninput: () => set(i.value) }); const w = wrap(i); counter(i, w); return w; }
    case "area": { const i = h("textarea", { rows: spec.rows || 3, class: spec.code ? "code" : "", spellcheck: spec.code ? "false" : "true", oninput: () => set(i.value) }); i.value = val ?? ""; const w = wrap(i); counter(i, w); return w; }
    case "num": { const i = h("input", { type: "number", value: val ?? 0, step: spec.step || 1, min: spec.min ?? "", max: spec.max ?? "", oninput: () => set(i.value === "" ? 0 : +i.value) }); return wrap(i); }
    case "color": { const t = h("input", { type: "text", value: val ?? "", oninput: () => { set(t.value); if (/^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; } }), c = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(val) ? val : "#2c3e50", oninput: () => { t.value = c.value; set(c.value); } }); return wrap(h("div", { class: "color-row" }, c, t)); }
    case "sel": { const opts = typeof spec.opts === "function" ? spec.opts() : spec.opts; const s = h("select", { onchange: () => set(s.value) }, opts.map(([v, l]) => h("option", { value: v }, l))); s.value = val ?? ""; return wrap(s); }
    case "bool": { const i = h("input", { type: "checkbox", onchange: () => { set(i.checked); spec.after && spec.after(); } }); i.checked = !!val; return h("label", { class: "sw" }, i, h("span", { class: "tg" }), h("span", {}, spec.l), spec.hint ? h("span", { class: "hint", style: "font-weight:400;color:#6b7280;font-size:.78rem" }, "— " + spec.hint) : null); }
    case "img": return imgField(parent, key, spec);
    case "html": return richField(parent, key, spec);
    case "strs": return strsField(parent, key, spec);
    case "list": return listField(parent, key, spec);
  }
  return h("div", {}, "?");
}
function strsField(parent, key, spec) {
  const root = h("div", { class: "f" }), arr = parent[key] || (parent[key] = []);
  const draw = () => {
    root.replaceChildren(...[h("span", { class: "l" }, spec.l), ...arr.map((v, i) => h("div", { class: "srow" }, h("input", { class: "inp", type: "text", value: v, oninput: (e) => { arr[i] = e.target.value; touch(); } }), h("button", { class: "btn sm", title: "Move up", onclick: () => { if (i) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; touch(); draw(); } } }, "↑"), h("button", { class: "btn sm bad", title: "Remove", onclick: () => { arr.splice(i, 1); touch(); draw(); } }, "✕"))),
      h("button", { class: "btn sm", onclick: () => { arr.push(""); touch(); draw(); const ins = root.querySelectorAll("input"); ins[ins.length - 1]?.focus(); } }, "+ Add"), spec.hint ? h("span", { class: "hint" }, spec.hint) : null].filter(Boolean));
  };
  draw(); return root;
}
function listField(parent, key, spec) {
  const arr = parent[key] || (parent[key] = []);
  const root = h("div", { class: "f" });
  const title = (it, i) => (spec.item ? spec.item(it, i) : it.title || it.label || it.name || it.q || it.slug || "") || `Item ${i + 1}`;
  const draw = () => {
    const list = h("div", { class: "list" });
    arr.forEach((it, i) => {
      const t = h("span", { class: "t" }, title(it, i));
      const move = (d) => (e) => { e.preventDefault(); const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; touch(); draw(); };
      const det = h("details", { class: "item", open: arr.length <= 2 || undefined },
        h("summary", {}, h("span", { class: "n" }, i + 1), t, h("span", { class: "ctl" },
          h("button", { title: "Move up", onclick: move(-1) }, "↑"), h("button", { title: "Move down", onclick: move(1) }, "↓"),
          h("button", { title: "Duplicate", onclick: (e) => { e.preventDefault(); arr.splice(i + 1, 0, structuredClone(it)); touch(); draw(); } }, "⧉"),
          h("button", { title: "Delete", onclick: (e) => { e.preventDefault(); if (confirm("Delete this item?")) { arr.splice(i, 1); touch(); draw(); } } }, "✕"))),
        h("div", { class: "body" }, spec.of.map((f) => field(it, f.k, f))));
      det.addEventListener("input", () => (t.textContent = title(it, i)));
      list.append(det);
    });
    root.replaceChildren(...[h("span", { class: "l", style: "display:block;font-size:.82rem;font-weight:600;margin-bottom:.4rem" }, spec.l, ` (${arr.length})`),
      arr.length ? list : h("div", { class: "empty" }, "Nothing here yet."),
      h("button", { class: "btn sm", onclick: () => { arr.push(structuredClone(spec.blank || blankOf(spec.of))); touch(); draw(); root.querySelector(".list").lastElementChild?.setAttribute("open", ""); } }, "+ " + (spec.add || "Add item")),
      spec.hint ? h("span", { class: "hint" }, spec.hint) : null].filter(Boolean));
  };
  draw(); return root;
}
function cleanHtml(src) {
  const t = new DOMParser().parseFromString(`<body>${src || ""}</body>`, "text/html");
  t.querySelectorAll("script,style,iframe,object,embed,link,meta,base,form").forEach((n) => n.remove());
  t.querySelectorAll("*").forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name); }));
  return t.body.innerHTML;
}
function richField(parent, key, spec) {
  const area = h("div", { class: "rte-area", contenteditable: "true", spellcheck: "true" }); area.innerHTML = cleanHtml(parent[key]);
  const src = h("textarea", { class: "rte-src", hidden: true, spellcheck: "false" });
  const sync = () => { parent[key] = area.innerHTML; touch(); };
  area.addEventListener("input", sync);
  src.addEventListener("input", () => { parent[key] = src.value; touch(); });
  const cmd = (c, v) => (e) => { e.preventDefault(); area.focus(); document.execCommand(c, false, v); sync(); };
  const btn = (label, title, fn) => h("button", { type: "button", title, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  let srcOn = false;
  const bar = h("div", { class: "rte-bar" },
    btn("B", "Bold", cmd("bold")), btn("I", "Italic", cmd("italic")), btn("H2", "Heading", cmd("formatBlock", "h2")), btn("H3", "Sub-heading", cmd("formatBlock", "h3")), btn("¶", "Paragraph", cmd("formatBlock", "p")),
    btn("• List", "Bulleted list", cmd("insertUnorderedList")), btn("1. List", "Numbered list", cmd("insertOrderedList")),
    btn("🔗", "Add link", (e) => { e.preventDefault(); const u = prompt("Link address (https://… or /page/ or tel:+1…)"); if (u) { area.focus(); document.execCommand("createLink", false, u); sync(); } }),
    btn("Unlink", "Remove link", cmd("unlink")), btn("Clear", "Clear formatting", cmd("removeFormat")),
    btn("</>", "Edit HTML source", (e) => { e.preventDefault(); srcOn = !srcOn; if (srcOn) { src.value = parent[key] || ""; } else { area.innerHTML = cleanHtml(src.value); parent[key] = area.innerHTML; touch(); } src.hidden = !srcOn; area.hidden = srcOn; e.currentTarget.classList.toggle("on", srcOn); }));
  return h("div", { class: "f" }, h("span", { class: "l" }, spec.l), h("div", { class: "rte" }, bar, area, src), spec.hint ? h("span", { class: "hint" }, spec.hint) : null);
}
function imgField(parent, key, spec) {
  const root = h("div", { class: "f" });
  const draw = () => {
    const v = parent[key] || "", pend = S.pending.get(v.replace(/^\//, ""));
    const th = h("div", { class: "th" + (spec.contain ? " contain" : "") }); if (v) th.style.backgroundImage = `url("${pend ? pend.url : v}")`;
    root.replaceChildren(...[h("span", { class: "l", style: "display:block;font-size:.82rem;font-weight:600;margin-bottom:.3rem" }, spec.l),
      h("div", { class: "imgf" }, th, h("div", { class: "meta" }, h("div", { class: "path" }, v || "No image chosen"),
        h("div", { class: "row" }, h("button", { type: "button", class: "btn sm", onclick: async () => { const p = await pickImage(v); if (p != null) { parent[key] = p; touch(); draw(); } } }, "Choose / upload"), v && !spec.req ? h("button", { type: "button", class: "btn sm bad", onclick: () => { parent[key] = ""; touch(); draw(); } }, "Remove") : null))),
      spec.hint ? h("span", { class: "hint" }, spec.hint) : null].filter(Boolean));
  };
  draw(); return root;
}

/* ---------------- images: library + upload ---------------- */
async function mediaList() { if (!S.media) S.media = (await api("media")).files; return S.media; }
async function prepImage(file, maxW = 1600) {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error("Please choose a PNG, JPG, WebP or GIF image.");
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, maxW / bmp.width), w = Math.max(1, Math.round(bmp.width * sc)), hh = Math.max(1, Math.round(bmp.height * sc));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = hh; cv.getContext("2d").drawImage(bmp, 0, 0, w, hh);
  const enc = (type, q) => new Promise((r) => cv.toBlob(r, type, q));
  let q = 0.82, blob = await enc("image/webp", q), ext = "webp";
  if (!blob || blob.type !== "image/webp") { blob = await enc("image/jpeg", 0.85); ext = "jpg"; }
  while (blob.size > 2_800_000 && q > 0.4) { q -= 0.12; blob = await enc(ext === "webp" ? "image/webp" : "image/jpeg", q); }
  if (blob.size > 2_800_000) throw new Error("That image is too large even after compression — try a smaller one.");
  return { blob, ext };
}
async function uploadImage(file) {
  const { blob, ext } = await prepImage(file);
  const base = slugify(file.name.replace(/\.[^.]+$/, "")).slice(0, 40) || "image";
  const name = `${base}-${Date.now().toString(36).slice(-4)}.${ext}`, path = `assets/uploads/${name}`;
  const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
  const r = await api("blob", { path, data });
  const url = URL.createObjectURL(blob);
  S.pending.set(path, { sha: r.sha, url }); S.media = null;
  touch();
  return "/" + path;
}
function pickImage(current) {
  return new Promise((resolve) => {
    let done = false; const finish = (v) => { if (!done) { done = true; m.close(); resolve(v); } };
    const grid = h("div", { class: "media" }), q = h("input", { class: "inp", type: "search", placeholder: "Search images…", style: "margin-bottom:.8rem" });
    const upBox = h("div", { class: "drop" }, "Drag an image here or ", h("label", { class: "btn sm", style: "cursor:pointer" }, "browse files", h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", hidden: true, onchange: (e) => go(e.target.files[0]) })), h("div", { class: "hint", style: "font-size:.78rem;margin-top:.5rem" }, "Images are resized and compressed automatically (max 1600px wide)."));
    const go = async (f) => { if (!f) return; upBox.firstChild.textContent = "Uploading…"; try { finish(await uploadImage(f)); } catch (e) { toast(e.message, "bad"); upBox.firstChild.textContent = "Drag an image here or "; } };
    upBox.addEventListener("dragover", (e) => { e.preventDefault(); upBox.classList.add("over"); }); upBox.addEventListener("dragleave", () => upBox.classList.remove("over"));
    upBox.addEventListener("drop", (e) => { e.preventDefault(); upBox.classList.remove("over"); go(e.dataTransfer.files[0]); });
    const urlIn = h("input", { class: "inp", type: "text", placeholder: "/assets/… or https://…", value: current || "" });
    const draw = async () => {
      let files; try { files = await mediaList(); } catch (e) { grid.replaceChildren(h("p", {}, e.message)); return; }
      const all = [...[...S.pending].map(([p, v]) => ({ path: "/" + p, url: v.url, fresh: true })), ...files], term = q.value.toLowerCase();
      grid.replaceChildren(...all.filter((f) => f.path.toLowerCase().includes(term)).map((f) => h("button", { class: "m" + (f.path === current ? " sel" : ""), title: f.path, onclick: () => finish(f.path) }, h("div", { class: "im" + (/_60dp_|icon/i.test(f.path) ? " contain" : ""), style: `background-image:url("${f.url || f.path}")` }), h("div", { class: "cap" }, f.fresh ? h("span", { class: "new" }, "NEW · ") : null, f.path.split("/").pop()))));
    };
    q.addEventListener("input", draw);
    const tabs = h("div", { class: "tabs" }); const panes = {};
    panes.lib = h("div", {}, q, grid); panes.up = h("div", {}, upBox); panes.url = h("div", {}, h("label", { class: "f" }, h("span", { class: "l" }, "Image address"), urlIn), h("button", { class: "btn pri", onclick: () => finish(urlIn.value.trim()) }, "Use this address"));
    const show = (k) => { Object.entries(panes).forEach(([n, p]) => (p.hidden = n !== k)); [...tabs.children].forEach((b) => b.classList.toggle("on", b.dataset.k === k)); };
    [["lib", "Library"], ["up", "Upload new"], ["url", "Web address"]].forEach(([k, l]) => tabs.append(h("button", { "data-k": k, onclick: () => show(k) }, l)));
    const m = modal({ title: "Choose an image", body: [tabs, ...Object.values(panes)], onClose: () => finish(null) }); show("lib"); draw();
  });
}

/* ---------------- schema: panels ---------------- */
const slugOpts = () => Object.keys(S.c.servicePages).map((s) => [s, S.c.servicePages[s].name || s]);
const TOK = "You can use {phone} and {email} — they update automatically.";
const PANELS = [
  { id: "overview", title: "Overview", icon: "📊", g: "" },
  { id: "hero", title: "Hero & Quote Form", icon: "🏠", g: "Homepage", desc: "The big top section of the homepage and the headline on every town page.", live: "/", blocks: [
    { title: "Hero section", path: "hero", fields: [I("image", "Background image", { req: true }), COL("overlayColor", "Overlay colour"), N("overlayOpacity", "Overlay strength (0–1)", { step: 0.05, min: 0, max: 1 }), T("badge", "Small badge above the title"), T("title", "Main title", { max: 80 }), A("subtitle", "Subtitle", { rows: 3 }), STR("features", "Tick-mark list"), T("callLabel", "Call button text", { hint: TOK }), T("secondaryLabel", "Second button text"), T("formTitle", "Form heading")] },
    { title: "Scrolling towns bar", desc: "The orange \"Now serving\" strip under the hero.", path: "ticker", fields: [B("enabled", "Show the bar"), T("label", "Label"), T("allLabel", "Right-hand link text", { hint: "{total} = number of towns" })] }] },
  { id: "servicescards", title: "Service Cards", icon: "🧰", g: "Homepage", desc: "The photo cards under the hero (also shown on state and town pages).", live: "/#services", blocks: [
    { title: "Section text", path: "services", fields: [T("eyebrow", "Small heading"), T("title", "Title"), A("desc", "Description", { rows: 3 })] },
    { title: "Cards", path: "services", fields: [LIST("cards", "Service cards", [SEL("slug", "Links to service page", slugOpts), T("title", "Card title (leave empty to use the page name)"), A("excerpt", "Short text", { rows: 2 }), I("image", "Card photo")], { add: "Add a card", item: (c) => c.title || (S.c.servicePages[c.slug]?.name ?? c.slug) })] }] },
  { id: "coverage", title: "Areas, Map & Search", icon: "🗺️", g: "Homepage", desc: "The town sections of the homepage. Choose which towns are featured under Areas → Towns.", live: "/#coverage", blocks: [
    { title: "Service coverage", path: "coverage", fields: [T("eyebrow", "Small heading"), T("title", "Title"), T("maMore", "Massachusetts button", { hint: "{ma} = number of MA towns" }), T("ctMore", "Connecticut button", { hint: "{ct} = number of CT towns" })] },
    { title: "Find your town", path: "directory", fields: [T("eyebrow", "Small heading", { hint: "{total} = number of towns" }), T("title", "Title"), A("desc", "Description"), T("placeholder", "Search box hint")] },
    { title: "Service-area map", path: "map", fields: [T("eyebrow", "Small heading"), T("title", "Title"), A("desc", "Description", { hint: "{total} = number of towns" }), T("badge", "Badge on the map"), A("note", "Note under the map", { hint: TOK })] }] },
  { id: "about", title: "About Section", icon: "👥", g: "Homepage", live: "/#about", blocks: [{ title: "Who we are", path: "about", fields: [T("eyebrow", "Small heading"), T("title", "Title"), I("image", "Photo"), T("imageAlt", "Photo description (for accessibility)"), T("badgeTop", "Badge — top word"), T("badgeBottom", "Badge — bottom word"), T("lead", "Lead sentence"), A("text", "Paragraph"), LIST("features", "Feature boxes", [I("icon", "Icon", { contain: true }), T("label", "Text")], { add: "Add a feature" }), T("ctaLabel", "Button text")] }] },
  { id: "why", title: "Why Choose Us", icon: "⭐", g: "Homepage", live: "/#why-choose-us", blocks: [{ title: "Why choose us", path: "why", fields: [T("eyebrow", "Small heading"), T("title", "Title"), A("desc", "Description"), I("bgImage", "Background image"), LIST("items", "Reasons", [I("icon", "Icon", { contain: true }), T("title", "Title"), A("text", "Text", { rows: 2 })], { add: "Add a reason" })] }] },
  { id: "how", title: "How It Works", icon: "🔧", g: "Homepage", live: "/#how-it-works", blocks: [{ title: "How it works", path: "how", fields: [T("eyebrow", "Small heading"), T("title", "Title"), A("desc", "Description"), I("image", "Picture on the right"), LIST("steps", "Steps", [T("title", "Step title"), A("text", "Step text (optional)", { rows: 2 })], { add: "Add a step" })] }] },
  { id: "stats", title: "Numbers Bar", icon: "🔢", g: "Homepage", desc: "The animated counters (also on the About page).", blocks: [{ title: "Counters", path: "stats", fields: [LIST("items", "Counters", [I("icon", "Icon", { contain: true }), N("number", "Number"), T("suffix", "After the number (+, %, /7)"), T("label", "Label")], { item: (s) => `${s.number}${s.suffix} ${s.label}`, add: "Add a counter" })] }] },
  { id: "testimonials", title: "Testimonials", icon: "💬", g: "Homepage", desc: "Only publish reviews from real customers who agreed to be quoted.", live: "/#", blocks: [{ title: "Testimonials", path: "testimonials", fields: [T("eyebrow", "Small heading"), T("title", "Title"), LIST("items", "Reviews", [T("name", "Customer name"), T("location", "Town"), N("rating", "Stars (1–5)", { min: 1, max: 5, def: 5 }), A("text", "Review", { rows: 4 })], { item: (r) => `${r.name} — ${r.location}`, add: "Add a review" })] }] },
  { id: "faq", title: "FAQ", icon: "❓", g: "Homepage", live: "/faq/", blocks: [
    { title: "Homepage questions", path: "faq", fields: [T("eyebrow", "Small heading"), T("title", "Title"), LIST("items", "Questions", [T("q", "Question"), A("a", "Answer")], { add: "Add a question", item: (f) => f.q })] },
    { title: "FAQ page", desc: "The /faq/ page shows the homepage questions plus these extra ones.", path: "faq", fields: [T("pageTitle", "Page title"), T("pageHeading", "Section title"), LIST("extraItems", "Extra questions", [T("q", "Question"), A("a", "Answer")], { add: "Add a question", item: (f) => f.q })] }] },
  { id: "banners", title: "Banners & Google", icon: "📣", g: "Homepage", desc: "The orange emergency band, the Google Business Profile card and the orange contact strip above the footer.", blocks: [
    { title: "Emergency banner", path: "emergency", fields: [B("enabled", "Show on pages"), T("kicker", "Small heading"), T("title", "Title"), A("text", "Text"), T("callHint", "Small text above the phone number"), T("quoteLabel", "Quote button")] },
    { title: "Google Business Profile card", path: "gbp", fields: [B("enabled", "Show on pages"), T("eyebrow", "Small heading"), T("title", "Title"), A("text", "Text"), T("viewLabel", "View button"), T("reviewLabel", "Review button")] },
    { title: "Contact strip above the footer", path: "quickBar", fields: [T("emailLabel", "Email label"), T("phoneLabel", "Phone label"), T("background", "Background (CSS)", { hint: "e.g. linear-gradient(135deg, #dd8c11, #ddbc89)" })] }] },
  { id: "business", title: "Business & Contact", icon: "🏢", g: "Site-wide", desc: "Your phone, email and links — used everywhere on the site.", blocks: [
    { title: "Business details", path: "site", cols: 2, fields: [T("name", "Full business name"), T("shortName", "Short name"), T("phone", "Phone number", { hint: "Shown everywhere; the tap-to-call link updates automatically." }), T("email", "Public email address"), T("hours", "Opening hours"), T("hoursNote", "Hours note"), T("gbpUrl", "Google Business Profile link", { hint: "Used by the “View us on Google” and review buttons." })] },
    { title: "Logo & share image", path: "site", fields: [I("logo", "Logo", { req: true, contain: true }), I("ogImage", "Image shown when the site is shared (1200×630)", { req: true })] },
    { title: "Social profiles", desc: "Leave empty to hide. Icons appear in the footer.", path: "site", cols: 2, fields: [T("facebook", "Facebook link"), T("instagram", "Instagram link"), T("youtube", "YouTube link"), T("tiktok", "TikTok link")] },
    { title: "Quote form", path: "site", cols: 2, fields: [T("formId", "255adv form ID", { hint: "From your embed code: …/widget/form/<ID>" }), T("formTitle", "Form title (accessibility)")] }] },
  { id: "header", title: "Header & Top Bar", icon: "🔝", g: "Site-wide", blocks: [
    { title: "Announcement bar (very top)", path: "topbar", fields: [T("liveText", "Left text"), T("areasText", "Coverage text"), B("showEmail", "Show the email address")] },
    { title: "Menu", path: "nav", fields: [LIST("items", "Menu links", [T("label", "Text"), T("url", "Link", { ph: "/services/residential-locksmith/" })], { add: "Add a link", item: (i) => `${i.label}  →  ${i.url}` }), T("areasLabel", "Name of the Service Areas menu"), SEL("ctaMode", "Orange button shows", [["phone", "The phone number"], ["label", "A text label"]]), T("ctaLabel", "Button label (if text)")] },
    { title: "Floating call bar (bottom of screen)", path: "floatingBar", fields: [B("enabled", "Show the bar"), T("callLabel", "Call button"), T("callSuffix", "Extra text (desktop)"), T("quoteLabel", "Quote button"), T("quoteUrl", "Quote button link")] }] },
  { id: "footer", title: "Footer", icon: "🔻", g: "Site-wide", blocks: [{ title: "Footer", path: "footer", fields: [A("about", "About text"), T("badge", "Badge text"), T("gbpLabel", "Google badge label"), T("servicesTitle", "Services column title"), T("areasTitle", "Areas column title"), T("contactTitle", "Contact column title"), T("copyright", "Copyright text"), LIST("services", "Service links", [T("label", "Text"), T("url", "Link")], { add: "Add a link", item: (l) => l.label }), LIST("links", "Bottom links", [T("label", "Text"), T("url", "Link")], { add: "Add a link", item: (l) => l.label })] }] },
  { id: "tracking", title: "Tracking & Code", icon: "📈", g: "Site-wide", desc: "Analytics and advertising pixels. Leave a field empty to switch it off.", blocks: [
    { title: "Tracking IDs", path: "site", cols: 2, fields: [T("ga4", "Google Analytics 4 ID", { ph: "G-XXXXXXXXXX" }), T("googleAds", "Google Ads ID", { ph: "AW-XXXXXXXXX" }), T("metaPixel", "Meta (Facebook) Pixel ID"), T("trackerId", "255adv tracking ID", { ph: "tk_…" })] },
    { title: "Custom code (advanced)", desc: "Pasted as-is on every page. Only add code you trust.", path: "site", fields: [A("customHead", "Inside <head>", { rows: 5, code: true }), A("customBodyEnd", "Before </body>", { rows: 5, code: true })] }] },
  { id: "aboutpage", title: "About Page", icon: "📄", g: "Pages", live: "/about/", blocks: [{ title: "About page", path: "aboutPage", fields: [T("title", "Page title"), T("storyEyebrow", "Story — small heading"), T("storyTitle", "Story — title"), I("image", "Photo"), T("imageAlt", "Photo description"), T("lead", "Lead sentence"), A("text", "Paragraph", { rows: 5 }), STR("features", "Feature list"), T("ctaLabel", "Button text"), T("whyEyebrow", "Second section — small heading"), T("whyTitle", "Second section — title"), A("whyDesc", "Second section — description"), LIST("whyItems", "Second section — items", [I("icon", "Icon", { contain: true }), T("title", "Title"), A("text", "Text", { rows: 2 })], { add: "Add an item" }), T("metaTitle", "Google title", { max: 60 }), A("metaDesc", "Google description", { max: 160, rows: 2 })] }] },
  { id: "contactpage", title: "Contact Page", icon: "✉️", g: "Pages", live: "/contact/", blocks: [{ title: "Contact page", path: "contactPage", fields: [T("title", "Page title"), H("introHtml", "Text above the form (optional)"), T("metaTitle", "Google title", { max: 60 }), A("metaDesc", "Google description", { max: 160, rows: 2 })] }] },
  { id: "legal", title: "Legal & Small Pages", icon: "⚖️", g: "Pages", blocks: [
    { title: "Privacy policy", path: "legal", fields: [H("privacy", "Privacy policy text")] },
    { title: "Terms of service", path: "legal", fields: [H("terms", "Terms of service text")] },
    { title: "Thank-you & 404 pages", path: "utility", fields: [A("thankYouText", "Thank-you page message"), A("notFoundText", "“Page not found” message")] },
    { title: "Labels on every service page", path: "serviceCommon", fields: [T("archiveTitle", "Name of the services list page"), T("sidebarListTitle", "Sidebar — list heading"), T("sidebarFormTitle", "Sidebar — form heading"), T("helpTitle", "Help box — title"), T("helpText", "Help box — text")] }] },
  { id: "campaigns", title: "Ad Landing Pages", icon: "🎯", g: "Pages", desc: "Pages for Google Ads / Meta ads (/lp/…). They are hidden from Google search.", blocks: [{ title: "Landing pages", path: "", fields: [LIST("campaigns", "Landing pages", [B("enabled", "Published"), T("slug", "Address (URL)", { hint: "Page lives at /lp/<address>/" }), T("eyebrow", "Small badge"), T("title", "Headline"), A("sub", "Sub-headline"), T("city", "City"), T("state", "State"), T("service", "Service"), STR("bullets", "Bullet points"), LIST("faqs", "Questions", [T("q", "Question"), A("a", "Answer")], { add: "Add a question" }), T("metaTitle", "Browser title")], { add: "Add a landing page", item: (c) => `${c.title}  (/lp/${c.slug}/)`, blank: { enabled: true, slug: "new-page", eyebrow: "24/7 LOCKSMITH", title: "New landing page", sub: "", city: "Springfield", state: "MA", service: "General Request", bullets: [], faqs: [], formKind: "general", metaTitle: "" } })] }] },
  { id: "services", title: "Service Pages", icon: "🔑", g: "Pages", custom: true, live: "/services/" },
  { id: "towns", title: "Towns & Areas", icon: "📍", g: "Areas", custom: true, live: "/areas/" },
  { id: "seo", title: "Google Titles & Descriptions", icon: "🔍", g: "Growth", custom: true },
  { id: "media", title: "Media Library", icon: "🖼️", g: "Library", custom: true },
  { id: "history", title: "History & Backup", icon: "🕘", g: "Library", custom: true },
];
const PANEL_BY = Object.fromEntries(PANELS.map((p) => [p.id, p]));
const SECTION_NAMES = { site: "Business & contact", topbar: "Top bar", nav: "Menu", floatingBar: "Floating bar", hero: "Hero", ticker: "Towns bar", services: "Service cards", coverage: "Coverage", directory: "Town search", map: "Map", about: "About section", why: "Why choose us", how: "How it works", stats: "Numbers", emergency: "Emergency banner", testimonials: "Testimonials", gbp: "Google card", faq: "FAQ", quickBar: "Contact strip", footer: "Footer", serviceCommon: "Service labels", servicePages: "Service pages", aboutPage: "About page", contactPage: "Contact page", pages: "Google titles", legal: "Legal pages", utility: "Small pages", towns: "Towns & areas", campaigns: "Ad landing pages" };

function renderBlocks(panel) {
  const box = h("div", {});
  for (const b of panel.blocks) {
    const parent = b.path ? get(b.path) : S.c;
    box.append(h("div", { class: "card" }, b.title ? h("h2", {}, b.title) : null, b.desc ? h("p", { class: "desc" }, b.desc) : null, h("div", { class: b.cols === 2 ? "grid2" : "" }, b.fields.map((f) => field(parent, f.k, f)))));
  }
  return box;
}

/* ---------------- custom panels ---------------- */
function picker({ items, selected, onPick, placeholder, key }) {
  const q = h("input", { class: "inp", type: "search", placeholder, value: S.search[key] || "" });
  const list = h("div", {});
  const draw = () => { S.search[key] = q.value; const t = q.value.toLowerCase(); list.replaceChildren(...items().filter((i) => i.label.toLowerCase().includes(t)).slice(0, 200).map((i) => h("button", { class: "pk" + (i.id === selected() ? " on" : ""), onclick: () => { onPick(i.id); } }, i.label, i.off ? h("span", { class: "off" }, "off") : null))); };
  q.addEventListener("input", draw); draw();
  return h("div", { class: "picker" }, q, list);
}
function servicesPanel() {
  const sp = S.c.servicePages;
  let sel = S.sel.service && sp[S.sel.service] ? S.sel.service : Object.keys(sp)[0];
  const wrap = h("div", { class: "split" }), right = h("div", {});
  const isDefault = (slug) => slug in S.d.servicePages;
  const drawRight = () => {
    const s = sp[sel]; S.sel.service = sel;
    right.replaceChildren(
      h("div", { class: "card" }, h("div", { class: "card-h" }, h("h2", {}, s.name || sel), h("div", {}, h("a", { class: "btn sm", href: `/services/${sel}/`, target: "_blank", rel: "noopener" }, "View page ↗"), " ", !isDefault(sel) ? h("button", { class: "btn sm bad", onclick: () => { if (confirm(`Delete the page “${s.name}”? This cannot be undone after publishing.`)) { delete sp[sel]; touch(); sel = Object.keys(sp)[0]; render(); } } }, "Delete page") : null)),
        h("p", { class: "desc" }, `Address: /services/${sel}/`), field(s, "enabled", B("enabled", "Page is published", { hint: "Turn off to hide this service everywhere" })), h("div", { class: "grid2" }, field(s, "name", T("name", "Service name")), field(s, "badge", T("badge", "Small badge in the page header"))),
        field(s, "heroImage", I("heroImage", "Main photo", { req: true })), field(s, "heroAlt", T("heroAlt", "Photo description (for accessibility & Google)")), h("div", { class: "grid2" }, field(s, "thumb", I("thumb", "Thumbnail (services list)")), field(s, "excerpt", A("excerpt", "Short text (services list)", { rows: 4 })))),
      h("div", { class: "card" }, h("h2", {}, "Page content"), h("p", { class: "desc" }, "The main text of the page. Use the toolbar for headings, bullet lists and links."), field(s, "body", H("body", ""))),
      h("div", { class: "card" }, h("h2", {}, "Trust, steps & questions"), field(s, "whyTitle", T("whyTitle", "“Why trust us” heading")), field(s, "why", LIST("why", "Reasons", [T("title", "Title"), A("text", "Text", { rows: 2 })], { add: "Add a reason" })), field(s, "howTitle", T("howTitle", "“How it works” heading")), field(s, "how", LIST("how", "Steps", [T("title", "Title"), A("text", "Text", { rows: 2 })], { add: "Add a step" })), field(s, "faqTitle", T("faqTitle", "FAQ heading")), field(s, "faqs", LIST("faqs", "Questions", [T("q", "Question"), A("a", "Answer")], { add: "Add a question", item: (f) => f.q }))),
      h("div", { class: "card" }, h("h2", {}, "Google search result"), field(s, "metaTitle", T("metaTitle", "Title", { max: 60 })), field(s, "metaDesc", A("metaDesc", "Description", { max: 160, rows: 2 }))));
  };
  const left = picker({ key: "svc", placeholder: "Search services…", items: () => Object.entries(sp).map(([id, s]) => ({ id, label: s.name || id, off: s.enabled === false })), selected: () => sel, onPick: (id) => { sel = id; S.sel.service = id; render(); } });
  left.append(h("button", { class: "btn sm", style: "margin-top:.6rem;width:100%", onclick: () => {
    const name = prompt("Name of the new service page (e.g. “Garage Door Locks”)"); if (!name) return;
    let slug = slugify(name); if (!slug || sp[slug]) slug = slug + "-" + Date.now().toString(36).slice(-3);
    const base = structuredClone(S.d.servicePages["residential-locksmith"]);
    sp[slug] = { ...base, enabled: true, name, excerpt: "", body: "<p>Write the page content here.</p>", metaTitle: `${name} | Locksmith Express MK`, metaDesc: `${name} from Locksmith Express MK — 24/7 mobile locksmith service across Massachusetts and Connecticut.`, thumb: base.heroImage };
    sel = slug; touch(); toast("Page created. Add it to the homepage cards under Homepage → Service Cards.", "ok"); render();
  } }, "+ New service page"));
  wrap.append(left, right); drawRight(); return wrap;
}
async function loadTowns() { if (!S.towns) { const r = await fetch("/assets/towns-all.json", { cache: "no-store" }); S.towns = r.ok ? await r.json() : []; } return S.towns; }
function townsPanel(root) {
  const TW = S.c.towns, all = S.towns, byKey = Object.fromEntries(all.map((t) => [t.k, t]));
  let sel = S.sel.town;
  const nameOf = (k) => (byKey[k] ? `${byKey[k].n}, ${byKey[k].st}` : k);
  const featEditor = (arrKey, st, title) => {
    const arr = TW[arrKey], box = h("div", { class: "card" }), dl = h("datalist", { id: "dl-" + st }, all.filter((t) => t.st === st).map((t) => h("option", { value: t.n })));
    const draw = () => {
      const inp = h("input", { class: "inp", list: "dl-" + st, placeholder: "Type a town to add…", style: "max-width:320px" });
      inp.addEventListener("change", () => { const t = all.find((x) => x.st === st && x.n.toLowerCase() === inp.value.trim().toLowerCase()); if (t && !arr.includes(t.k.split("/")[1])) { arr.push(t.k.split("/")[1]); touch(); draw(); } else if (inp.value) toast("Town not found in " + st, "bad"); inp.value = ""; });
      box.replaceChildren(h("h2", {}, title), h("p", { class: "desc" }, "These appear first on the homepage, in the scrolling bar, the menu and the footer. Order matters."),
        h("div", { class: "tags" }, arr.map((slug, i) => h("span", { class: "tag" }, nameOf(`${st}/${slug}`), h("button", { title: "Move earlier", onclick: () => { if (i) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; touch(); draw(); } } }, "←"), h("button", { title: "Remove", onclick: () => { arr.splice(i, 1); touch(); draw(); } }, "✕")))), inp, dl);
    }; draw(); return box;
  };
  const right = h("div", {});
  const draw = () => {
    S.sel.town = sel;
    if (!sel) { right.replaceChildren(h("div", { class: "card" }, h("h2", {}, "Edit a single town"), h("p", { class: "desc" }, "Search for a town on the left to customise its page (intro text, headline, photo, questions) or switch its page off."))); return; }
    const t = byKey[sel], ov = TW.overrides[sel] || (TW.overrides[sel] = {}), off = TW.disabled.includes(sel);
    const prune = () => { if (!Object.values(ov).some((v) => (Array.isArray(v) ? v.length : v))) delete TW.overrides[sel]; };
    right.replaceChildren(h("div", { class: "card" }, h("div", { class: "card-h" }, h("h2", {}, `${t.n}, ${t.st}`), h("a", { class: "btn sm", href: `/areas/${t.st === "MA" ? "massachusetts" : "connecticut"}/${sel.split("/")[1]}/`, target: "_blank", rel: "noopener" }, "View page ↗")),
      h("p", { class: "desc" }, "Anything you leave empty uses the automatic text for this town."),
      h("label", { class: "sw" }, h("input", { type: "checkbox", checked: !off, onchange: (e) => { if (e.target.checked) TW.disabled = TW.disabled.filter((x) => x !== sel); else TW.disabled.push(sel); touch(); draw(); } }), h("span", { class: "tg" }), h("span", {}, "This town's page is published")),
      field(ov, "intro", A("intro", "Local introduction", { rows: 4, hint: "Replaces the automatic intro paragraph." })), h("div", { class: "grid2" }, field(ov, "heroTitle", T("heroTitle", "Hero headline")), field(ov, "heroSub", T("heroSub", "Hero sub-text"))),
      field(ov, "image", I("image", "Photo on the page")), field(ov, "needs", STR("needs", "Common local situations (4 recommended)")), field(ov, "faqs", LIST("faqs", "Extra questions for this town", [T("q", "Question"), A("a", "Answer")], { add: "Add a question", item: (f) => f.q })),
      h("div", { class: "grid2" }, field(ov, "metaTitle", T("metaTitle", "Google title", { max: 60 })), field(ov, "metaDesc", A("metaDesc", "Google description", { max: 160, rows: 2 }))),
      h("button", { class: "btn sm", onclick: () => { prune(); sel = null; draw(); } }, "Done")));
  };
  const left = picker({ key: "town", placeholder: `Search ${all.length} towns…`, items: () => all.map((t) => ({ id: t.k, label: `${t.n}, ${t.st}`, off: TW.disabled.includes(t.k) })), selected: () => sel, onPick: (id) => { sel = id; left.querySelectorAll(".pk").forEach((b) => b.classList.remove("on")); draw(); } });
  const custom = Object.keys(TW.overrides).length;
  root.append(h("div", { class: "split" }, left, h("div", {}, h("div", { class: "card" }, h("h2", {}, "Coverage"), h("p", { class: "desc" }, `${all.length - TW.disabled.length} of ${all.length} town pages are live. ${custom ? custom + " have custom text." : ""} Every town in Massachusetts (351) and Connecticut (169) has its own page.`)), right,
    featEditor("featuredMA", "MA", "Featured Massachusetts towns"), featEditor("featuredCT", "CT", "Featured Connecticut towns"),
    h("div", { class: "card" }, h("h2", {}, "Text used on every town page"), h("p", { class: "desc" }, "Use {town} (Springfield, MA), {city}, {st} (MA) and {stateName} (Massachusetts)."), field(TW, "heroBadge", T("heroBadge", "Hero badge")), field(TW, "heroTitle", T("heroTitle", "Hero headline")), field(TW, "heroSub", A("heroSub", "Hero sub-text")), field(TW, "servicesTitle", T("servicesTitle", "Services heading")), field(TW, "aboutTitle", T("aboutTitle", "Local section heading")), field(TW, "nearbyTitle", T("nearbyTitle", "Nearby towns heading")), field(TW, "faqTitle", T("faqTitle", "FAQ heading")), field(TW, "metaTitle", T("metaTitle", "Google title")), field(TW, "metaDesc", A("metaDesc", "Google description", { rows: 2 }))))));
  draw();
}
function seoPanel() {
  const rows = [];
  const add = (label, url, obj, tk, dk) => rows.push({ label, url, obj, tk, dk });
  add("Homepage", "/", S.c.pages["/"], "title", "description"); add("Services list", "/services/", S.c.pages["/services/"], "title", "description");
  add("Areas We Serve", "/areas/", S.c.pages["/areas/"], "title", "description"); add("FAQ page", "/faq/", S.c.pages["/faq/"], "title", "description");
  add("About page", "/about/", S.c.aboutPage, "metaTitle", "metaDesc"); add("Contact page", "/contact/", S.c.contactPage, "metaTitle", "metaDesc");
  for (const [slug, s] of Object.entries(S.c.servicePages)) add(s.name, `/services/${slug}/`, s, "metaTitle", "metaDesc");
  const box = h("div", {}), card = h("div", { class: "card" }, h("h2", {}, "How your pages look on Google"), h("p", { class: "desc" }, "Keep titles under 60 characters and descriptions under 160. Town pages use the template under Areas → Towns & Areas."));
  for (const r of rows) {
    const serp = h("div", { class: "serp" }, h("div", { class: "su" }, "locksmithexpressmk.com" + r.url), h("div", { class: "st" }), h("div", { class: "sd" })), upd = () => { $(".st", serp).textContent = (r.obj[r.tk] || "").slice(0, 70); $(".sd", serp).textContent = (r.obj[r.dk] || "").slice(0, 165); };
    const t = field(r.obj, r.tk, T(r.tk, "Title", { max: 60 })), d = field(r.obj, r.dk, A(r.dk, "Description", { max: 160, rows: 2 }));
    card.append(h("div", { class: "seo-row" }, h("div", { class: "u" }, r.label, h("small", {}, r.url), h("a", { href: r.url, target: "_blank", rel: "noopener", style: "font-size:.78rem" }, "view ↗")), h("div", {}, serp, t, d)));
    card.lastChild.addEventListener("input", upd); upd();
  }
  box.append(card);
  const extra = S.c.pages, custom = Object.keys(extra).filter((u) => !["/", "/services/", "/areas/", "/faq/"].includes(u));
  box.append(h("div", { class: "card" }, h("h2", {}, "Override any other page"), h("p", { class: "desc" }, "Set a custom Google title/description — or hide a page from Google — for any address on the site (e.g. /areas/massachusetts/springfield/)."),
    ...custom.map((u) => h("div", { class: "item", style: "padding:.8rem 1rem;margin-bottom:.6rem" }, h("div", { class: "card-h" }, h("b", {}, u), h("button", { class: "btn sm bad", onclick: () => { delete extra[u]; touch(); render(); } }, "Remove")), field(extra[u], "title", T("title", "Title", { max: 60 })), field(extra[u], "description", A("description", "Description", { max: 160, rows: 2 })), field(extra[u], "noindex", B("noindex", "Hide from Google (noindex)")))),
    h("button", { class: "btn sm", onclick: () => { let u = prompt("Page address, e.g. /areas/massachusetts/springfield/"); if (!u) return; if (!u.startsWith("/")) u = "/" + u; if (!u.endsWith("/")) u += "/"; extra[u] ||= { title: "", description: "", noindex: false }; touch(); render(); } }, "+ Add a page override")));
  return box;
}
async function mediaPanel() {
  const box = h("div", {}), files = await mediaList();
  const up = h("div", { class: "drop" }, "Drag images here or ", h("label", { class: "btn sm", style: "cursor:pointer" }, "browse", h("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: (e) => go([...e.target.files]) })));
  const grid = h("div", { class: "media" });
  const go = async (fs) => { for (const f of fs) { try { await uploadImage(f); toast(`Uploaded ${f.name}`, "ok"); } catch (e) { toast(e.message, "bad"); } } render(); };
  up.addEventListener("dragover", (e) => { e.preventDefault(); up.classList.add("over"); }); up.addEventListener("dragleave", () => up.classList.remove("over")); up.addEventListener("drop", (e) => { e.preventDefault(); up.classList.remove("over"); go([...e.dataTransfer.files]); });
  const all = [...[...S.pending].map(([p, v]) => ({ path: "/" + p, url: v.url, fresh: true })), ...files];
  grid.append(...all.map((f) => h("button", { class: "m", title: "Click to copy the address", onclick: () => { navigator.clipboard?.writeText(f.path); toast("Copied " + f.path, "ok"); } }, h("div", { class: "im" + (/_60dp_/.test(f.path) ? " contain" : ""), style: `background-image:url("${f.url || f.path}")` }), h("div", { class: "cap" }, f.fresh ? h("span", { class: "new" }, "NEW · ") : null, f.path.replace("/assets/", "")))));
  box.append(h("div", { class: "card" }, h("h2", {}, "Upload images"), h("p", { class: "desc" }, "Uploads go live when you press Publish. Photos are resized (max 1600px) and compressed automatically. To use an image, choose it from any “Choose / upload” button."), up), h("div", { class: "card" }, h("h2", {}, `Library (${all.length})`), grid));
  return box;
}
async function historyPanel() {
  const box = h("div", {});
  box.append(h("div", { class: "card" }, h("h2", {}, "Backup"), h("p", { class: "desc" }, "Download all your editable content as a file."), h("button", { class: "btn", onclick: () => { const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(S.c, null, 1)], { type: "application/json" })), download: `website-content-${new Date().toISOString().slice(0, 10)}.json` }); a.click(); } }, "⬇ Download content backup"),
    " ", h("label", { class: "btn" }, "⬆ Load a backup", h("input", { type: "file", accept: "application/json", hidden: true, onchange: async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); S.c = deepMerge(S.d, j); touch(); toast("Backup loaded — review it, then press Publish.", "ok"); render(); } catch { toast("That file is not a valid backup.", "bad"); } } }))));
  const hist = h("div", { class: "card" }, h("h2", {}, "Published versions"), h("p", { class: "desc" }, "Restoring a version loads it into the editor — you still need to press Publish to put it live."));
  box.append(hist);
  try {
    const { commits } = await api("history");
    if (!commits.length) hist.append(h("div", { class: "empty" }, S.info.backend === "local" ? "Version history is available on the live dashboard." : "No published versions yet."));
    else hist.append(h("div", { class: "hist" }, commits.map((c) => h("div", { class: "hrow" }, h("div", { class: "m1" }, h("b", {}, c.message), h("small", {}, new Date(c.date).toLocaleString() + " · " + c.author)), h("button", { class: "btn sm", onclick: async () => { if (dirty() && !confirm("Replace your unpublished edits with this version?")) return; try { const r = await api("version", null, "&sha=" + c.sha); S.c = r.content; touch(); toast("Version loaded into the editor.", "ok"); S.panel = "overview"; render(); } catch (e) { toast(e.message, "bad"); } } }, "Restore")))));
  } catch (e) { hist.append(h("div", { class: "empty" }, e.message)); }
  return box;
}
function overviewPanel() {
  const sp = Object.values(S.c.servicePages), box = h("div", {});
  const nTowns = S.towns?.length ?? 520, off = S.c.towns.disabled.length;
  const live = h("span", { class: "chip" }, "checking…");
  fetch("/version.json?" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { live.className = "chip live"; live.textContent = j ? `Live commit ${j.sha.slice(0, 7)} · built ${new Date(j.built).toLocaleString()}` : "Site is live"; }).catch(() => (live.textContent = "—"));
  const go = (id) => () => { S.panel = id; render(); };
  const stat = (n, l) => h("div", { class: "stat" }, h("b", {}, n), h("span", {}, l));
  const chk = (ok, t, fix) => h("div", { class: "check" }, h("span", { class: ok ? "ok" : "wn" }, ok ? "✔" : "●"), h("span", {}, t, !ok && fix ? h("span", {}, " — ", h("a", { href: "#", onclick: (e) => { e.preventDefault(); go(fix)(); } }, "fix")) : null));
  const q = (icon, t, sub, id) => h("button", { class: "qa", onclick: go(id) }, h("i", {}, icon), h("div", {}, h("b", {}, t), h("span", {}, sub)));
  box.append(h("p", { class: "lead" }, "Edit anything on the website here. Changes stay in your browser until you press ", h("b", {}, "Publish"), " — then the site rebuilds and goes live in about a minute."),
    h("div", { class: "stats" }, stat(sp.filter((s) => s.enabled !== false).length, "service pages"), stat(nTowns - off, "town pages live"), stat(S.c.testimonials.items.length, "testimonials"), stat(S.c.faq.items.length + S.c.faq.extraItems.length, "FAQ answers"), stat(S.c.campaigns.filter((c) => c.enabled !== false).length, "ad landing pages")),
    h("div", { class: "card" }, h("div", { class: "card-h" }, h("h2", {}, "Website status"), live), h("div", { class: "desc", style: "margin:0" }, S.info.backend === "local" ? "You are editing locally: Publish rebuilds the preview site immediately." : `Publishing saves to GitHub (${S.info.repo}) and Vercel rebuilds the site automatically.`)),
    h("div", { class: "card" }, h("h2", {}, "Quick actions"), h("div", { class: "quick" }, q("📞", "Change phone or email", "Business & Contact", "business"), q("🏠", "Edit the homepage headline", "Hero & Quote Form", "hero"), q("🔑", "Edit a service page", "Service Pages", "services"), q("📍", "Edit a town page", "Towns & Areas", "towns"), q("🖼️", "Upload a photo", "Media Library", "media"), q("💬", "Add a testimonial", "Testimonials", "testimonials"), q("🔍", "Google titles", "SEO", "seo"), q("📈", "Tracking pixels", "Tracking & Code", "tracking"))),
    h("div", { class: "card" }, h("h2", {}, "Setup checklist"), chk(digitsOf(S.c.site.phone) >= 10, "Phone number set", "business"), chk(!!S.c.site.gbpUrl, "Google Business Profile link set", "business"), chk(!!(S.c.site.facebook || S.c.site.instagram || S.c.site.youtube || S.c.site.tiktok), "At least one social profile linked", "business"), chk(!!(S.c.site.ga4 || S.c.site.googleAds), "Google Analytics / Ads connected", "tracking"), chk(!!S.c.site.metaPixel, "Meta Pixel connected", "tracking"), chk(!!S.c.site.formId, "Quote form connected", "business"), chk(S.c.testimonials.items.length >= 3, "At least 3 testimonials", "testimonials")));
  return box;
}
const digitsOf = (s) => String(s || "").replace(/\D/g, "").length;
function deepMerge(base, over) { const isO = (v) => v && typeof v === "object" && !Array.isArray(v); if (over === undefined) return structuredClone(base); if (isO(base) && isO(over)) { const o = {}; for (const k of new Set([...Object.keys(base), ...Object.keys(over)])) o[k] = k in over ? deepMerge(base[k], over[k]) : structuredClone(base[k]); return o; } return structuredClone(over); }

/* ---------------- publish ---------------- */
function problems() {
  const out = [], s = S.c.site;
  if (digitsOf(s.phone) < 10) out.push("Phone number needs at least 10 digits (Business & Contact).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.email || "")) out.push("Email address looks invalid (Business & Contact).");
  if (!/^[A-Za-z0-9]{6,40}$/.test(s.formId || "")) out.push("Quote form ID is missing or invalid (Business & Contact).");
  for (const [slug, p] of Object.entries(S.c.servicePages)) { if (!p.name?.trim()) out.push(`A service page (${slug}) has no name.`); if (!p.heroImage) out.push(`“${p.name}” has no main photo.`); }
  S.c.campaigns.forEach((c) => { if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug || "")) out.push(`Ad page address “${c.slug}” must be lowercase letters, numbers and dashes.`); });
  S.c.nav.items.forEach((i) => { if (!i.url?.startsWith("/") && !/^https?:/.test(i.url || "")) out.push(`Menu link “${i.label}” needs an address starting with /`); });
  return out;
}
function changedSections() { const was = JSON.parse(S.saved), cur = normContent(S.c); return Object.keys(cur).filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(was[k])).map((k) => SECTION_NAMES[k] || k); }
async function publish() {
  const bad = problems();
  if (bad.length) { modal({ title: "Please fix these first", cls: "sm", body: h("ul", {}, bad.map((b) => h("li", {}, b))), foot: h("button", { class: "btn pri", onclick: () => $(".modal-bg").remove() }, "OK") }); return; }
  const secs = changedSections(), msg = h("input", { class: "inp", type: "text", value: "Update website content", maxlength: 100 });
  const ok = await new Promise((resolve) => {
    const m = modal({ title: "Publish changes", cls: "sm", onClose: () => resolve(false), body: [h("p", {}, S.info.backend === "local" ? "This rebuilds the local preview site." : "This updates the live website. It takes about a minute to go live."), secs.length || S.pending.size ? h("ul", {}, secs.map((s) => h("li", {}, s)), S.pending.size ? h("li", {}, `${S.pending.size} new image${S.pending.size > 1 ? "s" : ""}`) : null) : h("p", {}, "No content changes."), h("label", { class: "f" }, h("span", { class: "l" }, "Note (for the history)"), msg)], foot: [h("button", { class: "btn", onclick: () => { m.close(); resolve(false); } }, "Cancel"), h("button", { class: "btn pri", onclick: () => { resolve(true); $(".modal-bg").remove(); } }, "Publish now")] });
  });
  if (!ok) return;
  const steps = ["Saving your changes", S.info.backend === "local" ? "Rebuilding the site" : "Waiting for the website to rebuild"].map((t) => h("li", {}, t));
  const pm = modal({ title: "Publishing…", cls: "sm", body: h("ul", { class: "steps" }, steps) });
  const mark = (i, c) => (steps[i].className = c);
  try {
    mark(0, "run");
    const r = await api("publish", { content: normContent(S.c), baseSha: S.base, files: [...S.pending].map(([p, v]) => ({ path: p, sha: v.sha })), message: msg.value.trim() || "Update website content" });
    S.base = r.baseSha; S.saved = JSON.stringify(normContent(S.c)); S.pending.clear(); S.media = null; try { localStorage.removeItem(DRAFT); } catch {}
    mark(0, "done"); updateBar();
    if (r.commit) {
      mark(1, "run"); const t0 = Date.now(); let live = false;
      while (Date.now() - t0 < 5 * 60e3) { await new Promise((x) => setTimeout(x, 5000)); try { const j = await (await fetch("/version.json?" + Date.now(), { cache: "no-store" })).json(); if (j.sha === r.commit) { live = true; break; } } catch {} }
      if (live) { mark(1, "done"); pm.el.querySelector("h3").textContent = "Your changes are live ✔"; } else { mark(1, "run"); pm.el.querySelector("h3").textContent = "Published — the site is still rebuilding"; $(".modal-b", pm.el).append(h("p", { class: "desc" }, "It can take a few minutes. You can close this window.")); }
    } else { mark(1, "done"); pm.el.querySelector("h3").textContent = "Done ✔"; }
    $(".modal-b", pm.el).append(h("p", {}, h("button", { class: "btn pri", onclick: () => pm.close() }, "Close"), " ", h("a", { class: "btn", href: "/", target: "_blank", rel: "noopener" }, "Open website ↗")));
  } catch (e) { mark(0, "fail"); pm.el.querySelector("h3").textContent = "Could not publish"; $(".modal-b", pm.el).append(h("p", { class: "err" }, e.message), h("button", { class: "btn", onclick: () => pm.close() }, "Close")); }
}

/* ---------------- shell ---------------- */
function updateBar() {
  const d = dirty(), chip = $("#chip"), pub = $("#pubBtn"), dis = $("#disBtn");
  if (!chip) return;
  chip.className = "chip" + (d ? " dirty" : ""); chip.textContent = d ? "● Unpublished changes" : "All changes published";
  pub.disabled = !d; dis.hidden = !d;
}
async function render() {
  const p = PANEL_BY[S.panel] || PANELS[0];
  const groups = []; PANELS.forEach((x) => { let g = groups.find((y) => y.name === x.g); if (!g) groups.push((g = { name: x.g, items: [] })); g.items.push(x); });
  const side = h("aside", { class: "side", id: "side" }, h("div", { class: "brand" }, h("b", {}, "🔑"), h("div", {}, "Website Dashboard", h("small", {}, "Locksmith Express MK"))),
    h("nav", { class: "nav" }, groups.map((g) => [g.name ? h("div", { class: "nav-h" }, g.name) : null, g.items.map((x) => h("a", { "data-p": x.id, class: x.id === p.id ? "on" : "", onclick: () => { S.panel = x.id; $("#side").classList.remove("open"); render(); window.scrollTo(0, 0); } }, h("i", {}, x.icon), x.title))])));
  const content = h("div", { class: "page" });
  const top = h("div", { class: "top" }, h("button", { class: "btn sm menu-btn", onclick: () => $("#side").classList.toggle("open") }, "☰"), h("h1", {}, p.title), h("span", { class: "chip", id: "chip" }), p.live ? h("a", { class: "btn sm", href: p.live, target: "_blank", rel: "noopener" }, "View live ↗") : null,
    h("button", { class: "btn sm", id: "disBtn", hidden: true, onclick: async () => { if (confirm("Discard all unpublished changes?")) { try { localStorage.removeItem(DRAFT); } catch {} await boot(true); } } }, "Discard"),
    h("button", { class: "btn pri", id: "pubBtn", onclick: publish }, "Publish"), h("button", { class: "btn sm ghost", onclick: async () => { await api("logout", {}); location.reload(); } }, "Sign out"));
  $app.replaceChildren(h("div", { class: "shell" }, side, h("div", { class: "main" }, top, content)));
  if (p.desc) content.append(h("p", { class: "lead" }, p.desc));
  try {
    if (p.id === "overview") { if (!S.towns) await loadTowns().catch(() => {}); content.append(overviewPanel()); }
    else if (p.id === "services") content.append(servicesPanel());
    else if (p.id === "towns") { await loadTowns(); if (!S.towns.length) content.append(h("div", { class: "card" }, "The town list is not available yet — publish once, then reload.")); else townsPanel(content); }
    else if (p.id === "seo") content.append(seoPanel());
    else if (p.id === "media") content.append(await mediaPanel());
    else if (p.id === "history") content.append(await historyPanel());
    else content.append(renderBlocks(p));
  } catch (e) { content.append(h("div", { class: "card" }, h("p", { class: "err" }, e.message))); }
  updateBar();
}

/* ---------------- login / boot ---------------- */
function showLogin(info) {
  const pw = h("input", { class: "inp", type: "password", autocomplete: "current-password", autofocus: true, placeholder: "Dashboard password" }), err = h("div", { class: "err", hidden: true });
  const submit = async (e) => { e.preventDefault(); err.hidden = true; try { await api("login", { password: pw.value }); await boot(); } catch (x) { err.textContent = x.message; err.hidden = false; pw.select(); } };
  const setup = info && !info.configured;
  $app.replaceChildren(h("div", { class: "login-wrap" }, h("form", { class: "login", onsubmit: submit },
    h("div", { class: "brand" }, h("b", { style: "background:#FF6B35;display:grid;place-items:center;width:42px;height:42px;border-radius:11px;color:#fff;font-size:1.2rem" }, "🔑"), h("div", {}, "Locksmith Express MK", h("small", {}, "Website dashboard"))),
    setup ? [h("h1", {}, "One-time setup needed"), h("div", { class: "setup" }, h("p", {}, "Add these in Vercel → Project → Settings → Environment Variables, then redeploy:"), h("ol", {}, (info.missing || []).map((m) => h("li", {}, h("code", {}, m), m === "ADMIN_PASSWORD" ? " — choose a strong password" : " — a GitHub token with “Contents: Read and write” on this repository"))))] :
      [h("h1", {}, "Sign in"), h("p", {}, "Edit your website content, photos and pages."), h("label", { class: "f" }, h("span", { class: "l" }, "Password"), pw), err, h("button", { class: "btn pri", style: "width:100%", type: "submit" }, "Sign in")])));
  pw.focus();
}
async function boot(reload) {
  try {
    const info = await api("session"); S.info = info;
    if (!info.configured || !info.authed) return showLogin(info);
    const r = await api("load");
    S.d = r.defaults; S.c = r.content; S.base = r.baseSha; S.saved = JSON.stringify(normContent(r.content)); S.pending.clear(); S.media = null;
    try {
      const dr = JSON.parse(localStorage.getItem(DRAFT) || "null");
      if (!reload && dr && dr.base === r.baseSha && JSON.stringify(normContent(dr.c)) !== S.saved && confirm("You have unpublished edits from your last visit. Restore them?")) S.c = dr.c; else if (dr) localStorage.removeItem(DRAFT);
    } catch {}
    render();
  } catch (e) { $app.replaceChildren(h("p", { class: "boot" }, "Could not load the dashboard: " + e.message)); }
}
window.addEventListener("beforeunload", (e) => { if (S.c && dirty()) { e.preventDefault(); e.returnValue = ""; } });
boot();
})();
