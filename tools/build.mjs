#!/usr/bin/env node
// Static site generator (no dependencies):  node tools/build.mjs
// Design = the original Locksmith Express MK WordPress theme (data/legacy/*, css/legacy/*).
// Every piece of copy, image and setting comes from data/defaults.json merged with data/content.json,
// which the admin dashboard (/admin/) edits.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { biz, locations, faqData, esc, write, ROOT } from "./lib.mjs";
import { towns, byState, groupByCounty, ISLAND_COUNTIES } from "./towns.mjs";
import { loadContent, safeHtml } from "./content.mjs";
import { writeDefaults } from "./defaults.mjs";
import { GOOGLE_G } from "./assets.mjs";

writeDefaults();
const { content: C } = loadContent();
const LEG = (k) => JSON.parse(fs.readFileSync(path.join(ROOT, "data/legacy", k + ".json"), "utf8"));
const chrome = LEG("chrome");

/* ---------- site settings (dashboard → Business & Contact) ---------- */
const digits = (s) => String(s ?? "").replace(/\D/g, "");
Object.assign(biz, { name: C.site.name || biz.name, shortName: C.site.shortName || biz.shortName, phone: C.site.phone, phoneTel: "+1" + digits(C.site.phone).slice(-10), email: C.site.email, googleReviewsUrl: C.site.gbpUrl });
biz.tracking = { ...biz.tracking, ga4: C.site.ga4, googleAds: C.site.googleAds, metaPixel: C.site.metaPixel };
const TEL = biz.phoneTel, PHONE = biz.phone, GBP = biz.googleReviewsUrl, LOGO = C.site.logo, YEAR = new Date().getFullYear();

/* ---------- towns: apply disabled list, featured lists ---------- */
const tkey = (t) => `${t.st}/${t.slug}`;
write("assets/towns-all.json", JSON.stringify(towns.map((t) => ({ k: tkey(t), n: t.city, st: t.st, c: t.county }))));
const off = new Set(C.towns.disabled);
for (let i = towns.length - 1; i >= 0; i--) if (off.has(tkey(towns[i]))) towns.splice(i, 1);
for (const t of towns) t.near = t.near.filter((n) => !off.has(tkey(n.t)));
const TOWN = (st, slug) => towns.find((t) => t.st === st && t.slug === slug);
const FEAT_MA = C.towns.featuredMA.map((s) => TOWN("MA", s)).filter(Boolean);
const FEAT_CT = C.towns.featuredCT.map((s) => TOWN("CT", s)).filter(Boolean);
const FEATURED = new Set([...FEAT_MA, ...FEAT_CT]);
const N_MA = byState("MA").length, N_CT = byState("CT").length;

/* ---------- text helpers: {phone} {email} {total} {ma} {ct} {year}; X() = replace tokens + HTML-escape ---------- */
const T = (s) => String(s ?? "").replaceAll("{phone}", PHONE).replaceAll("{email}", biz.email).replaceAll("{total}", String(N_MA + N_CT)).replaceAll("{ma}", String(N_MA)).replaceAll("{ct}", String(N_CT)).replaceAll("{year}", String(YEAR));
const X = (s) => esc(T(s));
const TT = (s, t) => T(s).replaceAll("{town}", `${t.city}, ${t.st}`).replaceAll("{city}", t.city).replaceAll("{st}", t.st).replaceAll("{stateName}", t.state);
const XT = (s, t) => esc(TT(s, t));
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0x2c3e50; return [n >> 16, (n >> 8) & 255, n & 255]; };

const routes = [];
const emit = (url, html, { indexable = true, kind = "page", file, title = "" } = {}) => {
  routes.push({ url, indexable: indexable && !C.pages[url]?.noindex, kind, title });
  write(file ?? path.join(url.replace(/^\//, ""), "index.html"), html);
};

/* ---------- one CSS bundle from the original theme (+ our additions) ---------- */
const cssList = JSON.parse(fs.readFileSync(path.join(ROOT, "data/legacy/css.json"), "utf8")).filter((f) => f !== "all.min.css");
const bundle = [...cssList.map((f) => `/* ${f} */\n` + fs.readFileSync(path.join(ROOT, "css/legacy", f), "utf8")), "/* customizer */\n" + fs.readFileSync(path.join(ROOT, "css/legacy/customizer.css"), "utf8"), "/* site additions */\n" + fs.readFileSync(path.join(ROOT, "css/site.css"), "utf8")].join("\n\n");
write("css/theme.css", bundle);
const cssVer = Buffer.from(String(bundle.length)).toString("base64url").slice(0, 8);
const jsVer = crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT, "js/site.js"))).digest("hex").slice(0, 8);

/* ---------- text fixes applied to original-theme markup ---------- */
const fix = (h) => h
  .replace(/(?<!["'])tel:\+14134331135(?=\s*<\/a>)/g, PHONE)
  .replace(/Phone Numper/g, "Phone Number")
  .replace(/&#038;/g, "&amp;")
  .replace(/<img src="(\/assets\/legacy\/2026\/03\/[\w-]+_60dp_[\w-]+\.png)"/g, '<img src="$1" width="60" height="60"');

/* ---------- JSON-LD ---------- */
const socials = ["facebook", "instagram", "youtube", "tiktok"].map((k) => C.site[k]).filter(Boolean);
const localBusinessLd = () => ({
  "@context": "https://schema.org", "@type": "Locksmith", "@id": biz.url + "/#business", name: biz.name, alternateName: biz.shortName, url: biz.url,
  logo: biz.url + LOGO, image: biz.url + C.hero.image, telephone: "+1-" + digits(PHONE).slice(-10).replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3"), email: biz.email,
  description: "24/7 mobile locksmith serving every city and town in Massachusetts and Connecticut from our Springfield, MA base: lockouts, car keys, rekeying, lock changes, commercial and safe locksmith services.",
  openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "00:00", closes: "23:59" }],
  areaServed: [{ "@type": "State", name: "Massachusetts" }, { "@type": "State", name: "Connecticut" }],
  address: { "@type": "PostalAddress", addressLocality: "Springfield", addressRegion: "MA", addressCountry: "US" },
  sameAs: [GBP, ...socials].filter(Boolean),
});
const crumbsLd = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: biz.url + it.href })) });
const faqLd = (items) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((f) => ({ "@type": "Question", name: T(f.q), acceptedAnswer: { "@type": "Answer", text: T(f.a) } })) });

/* ---------- <head> ---------- */
function head({ title, desc, url, robots = "index, follow, max-image-preview:large", jsonld = [], preload = "" }) {
  const ov = C.pages[url] || {};
  title = ov.title || title; desc = ov.description || desc; if (ov.noindex) robots = "noindex, follow";
  const t = biz.tracking;
  const gtag = t.ga4 || t.googleAds
    ? `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${t.ga4 ? `gtag('config','${esc(t.ga4)}');` : ""}${t.googleAds ? `gtag('config','${esc(t.googleAds)}');` : ""}addEventListener('load',function(){setTimeout(function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${esc(t.ga4 || t.googleAds)}';document.head.appendChild(s)},2000)})</script>`
    : "";
  const metaPixel = t.metaPixel
    ? `<!-- Meta Pixel Code -->
<script>
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${esc(t.metaPixel)}');
fbq('track', 'PageView');
</script>
<noscript><img height="1" width="1" style="display:none" alt=""
src="https://www.facebook.com/tr?id=${esc(t.metaPixel)}&ev=PageView&noscript=1"
/></noscript>
<!-- End Meta Pixel Code -->`
    : "";
  const full = biz.url + url;
  return `<!doctype html>
<html lang="en-US">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(T(title))}</title>
  <meta name="description" content="${esc(T(desc))}">
  <meta name="robots" content="${robots}">
  <link rel="canonical" href="${full}">
  <meta name="format-detection" content="telephone=yes">
  <meta name="theme-color" content="#2C3E50">
  <meta name="geo.region" content="US-MA">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(biz.shortName)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:url" content="${full}">
  <meta property="og:title" content="${esc(T(title))}">
  <meta property="og:description" content="${esc(T(desc))}">
  <meta property="og:image" content="${biz.url}${C.site.ogImage}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/favicon-192.png">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  ${preload}
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&amp;family=Roboto:wght@300;400;500;700&amp;display=swap">
  <link rel="stylesheet" href="/assets/fa/all.min.css">
  <link rel="stylesheet" href="/css/theme.css?v=${cssVer}">
  ${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n  ")}
  ${gtag}
  ${metaPixel}
  ${C.site.customHead || ""}
</head>`;
}

/* ---------- header ---------- */
const NAVURL = { home: "/", residential: "/services/residential-locksmith/", commercial: "/services/commercial-locksmith/", automotive: "/services/automotive-locksmith/" };
function header(cur, { lp = false } = {}) {
  const tb = C.topbar;
  const topBar = `<div class="top-bar"><div class="container"><div class="top-bar-content">
  <div class="top-bar-left">
    <span class="top-bar-item tb-live"><span class="hero-live-dot" aria-hidden="true"></span><strong>${X(tb.liveText)}</strong></span>
    <span class="top-bar-item tb-areas"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><a href="/areas/">${X(tb.areasText)}</a></span>
  </div>
  <div class="top-bar-right">
    <span class="top-bar-item phone"><i class="fas fa-phone" aria-hidden="true"></i><a href="tel:${TEL}" class="phone-link" data-track="phone_click" data-cta="topbar">${esc(PHONE)}</a></span>
    ${tb.showEmail ? `<span class="top-bar-item email"><i class="fas fa-envelope" aria-hidden="true"></i><a href="mailto:${esc(biz.email)}" class="email-link">${esc(biz.email)}</a></span>` : ""}
  </div>
</div></div></div>`;
  const curUrl = NAVURL[cur];
  const lis = C.nav.items.map((i) => { const on = i.url === curUrl; return `<li class="menu-item menu-item-type-custom menu-item-object-custom${i.url === "/" ? " menu-item-home" : ""}${on ? " current-menu-item" : ""}"><a href="${esc(i.url)}"${on ? ' aria-current="page"' : ""}>${X(i.label)}</a></li>`; }).join("\n");
  const areasMenu = `<li class="menu-item menu-item-has-children menu-item-areas${cur === "areas" ? " current-menu-item" : ""}"><a href="/areas/">${X(C.nav.areasLabel)}</a><ul class="sub-menu"><li class="menu-item menu-all"><a href="/areas/massachusetts/">All ${N_MA} Massachusetts towns &rarr;</a></li><li class="menu-item menu-all"><a href="/areas/connecticut/">All ${N_CT} Connecticut towns &rarr;</a></li>${FEAT_MA.map((t) => `<li class="menu-item"><a href="${t.url}">${esc(t.city)}, MA</a></li>`).join("")}${FEAT_CT.slice(0, 4).map((t) => `<li class="menu-item"><a href="${t.url}">${esc(t.city)}, CT</a></li>`).join("")}</ul></li>`;
  const cta = `<a href="tel:${TEL}" class="btn btn-primary" data-track="phone_click" data-cta="header">${C.nav.ctaMode === "label" ? X(C.nav.ctaLabel) : `<i class="fas fa-phone-alt" aria-hidden="true"></i> <span>${esc(PHONE)}</span>`}</a>`;
  let h = fix(chrome.header)
    .replace(/<div class="top-bar">[\s\S]*?(?=<div class="main-header">)/, topBar + "\n")
    .replace(/ aria-current="page"/g, "")
    .replace(/href="\/" class="custom-logo-link"/, 'href="/" class="custom-logo-link" aria-label="Locksmith Express MK home"')
    .replaceAll("/assets/legacy/2026/03/cropped-cropped-logo-Locksmith-Express-mk.png", LOGO)
    .replace(/<ul id="primary-menu"[\s\S]*?<\/ul>/, () => `<ul id="primary-menu" class="primary-menu">${lis}${areasMenu}</ul>`)
    .replace(/<a href="tel:\+14134331135" class="btn btn-primary">[\s\S]*?<\/a>/, () => cta);
  if (lp) h = h.replace(/<nav id="site-navigation"[\s\S]*?<\/nav><!-- #site-navigation -->/, "").replace(/<button class="header-search-toggle"[\s\S]*?<\/button>/, "");
  const fb = C.floatingBar;
  return h + `
<div class="fullscreen-search-modal" id="fullscreenSearchModal" aria-hidden="true" role="dialog" aria-label="Search">
  <button class="search-modal-close" aria-label="Close Search"><i class="fas fa-times" aria-hidden="true"></i></button>
  <div class="search-modal-content">
    <form role="search" class="search-form" action="/" onsubmit="return false">
      <label for="search-form-1"><span class="screen-reader-text">Search for:</span></label>
      <div class="search-field-wrapper"><input type="search" id="search-form-1" class="search-field" placeholder="Search &hellip;" autocomplete="off"><button type="submit" class="search-submit"><i class="fas fa-search" aria-hidden="true"></i><span class="screen-reader-text">Search</span></button></div>
    </form>
    <p class="search-modal-hint">Type a service or a town</p>
    <ul class="search-results" id="searchResults"></ul>
  </div>
</div>${fb.enabled ? `
<div class="floating-cta-wrap floating-cta-split" id="floatingCta">
  <a href="tel:${TEL}" class="floating-cta-btn" style="background:#FF6B35;color:#ffffff;" aria-label="Call Us Now" data-track="phone_click" data-cta="floating-bar"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>${X(fb.callLabel)}<span class="fc-long">${X(fb.callSuffix)}</span></span></a>
  <a href="${esc(fb.quoteUrl)}" class="floating-cta-btn floating-cta-quote" data-quote data-track="quote_cta" data-cta="floating-bar"><i class="fas fa-file-signature" aria-hidden="true"></i><span>${X(fb.quoteLabel)}</span></a>
</div>` : ""}`;
}

/* ---------- footer + quick contact bar ---------- */
const svcOn = (slug) => (C.servicePages[slug] && C.servicePages[slug].enabled !== false ? C.servicePages[slug] : null);
const SOCIAL_ICON = { facebook: "fa-facebook-f", instagram: "fa-instagram", youtube: "fa-youtube", tiktok: "fa-tiktok" };
function footer({ lp = false } = {}) {
  const f = C.footer, q = C.quickBar;
  const quick = lp ? "" : `<div class="quick-contact-bar qcb-style-modern qcb-hover-scale" style="background:${esc(q.background)};color:#ffffff;"><div class="container"><div class="contact-items">
  <div class="contact-item glass-effect has-shadow" style="background:rgba(255, 255, 255, 0.1);"><div class="card-icon-wrap" style="color:#fcfcfc;"><i class="fas fa-envelope" aria-hidden="true" style="font-size:24px;"></i></div><div class="contact-item-content"><span class="contact-label">${X(q.emailLabel)}</span><a href="mailto:${esc(biz.email)}" class="email-link">${esc(biz.email)}</a></div></div>
  <div class="contact-item glass-effect has-shadow" style="background:rgba(255, 255, 255, 0.1);"><div class="card-icon-wrap" style="color:#fcfcfc;"><i class="fas fa-phone" aria-hidden="true" style="font-size:24px;"></i></div><div class="contact-item-content"><span class="contact-label">${X(q.phoneLabel)}</span><a href="tel:${TEL}" class="phone-link">${esc(PHONE)}</a></div></div>
</div></div></div>`;
  const cols = lp ? 2 : 4;
  const social = socials.length ? `<div class="footer-social">${["facebook", "instagram", "youtube", "tiktok"].filter((k) => C.site[k]).map((k) => `<a href="${esc(C.site[k])}" target="_blank" rel="noopener" aria-label="${k}"><i class="fab ${SOCIAL_ICON[k]}" aria-hidden="true"></i></a>`).join("")}</div>` : "";
  const linkCols = lp ? "" : `<div class="footer-col footer-col-links"><h3 class="footer-widget-title"><span>${X(f.servicesTitle)}</span></h3><ul class="footer-links">${f.services.filter((s) => s.label).map((s) => `<li><a href="${esc(s.url)}">${X(s.label)}</a></li>`).join("")}<li><a href="/services/">All services &rarr;</a></li></ul></div>
<div class="footer-col footer-col-links"><h3 class="footer-widget-title"><span>${X(f.areasTitle)}</span></h3><ul class="footer-links">${FEAT_MA.slice(0, 5).map((t) => `<li><a href="${t.url}">${esc(t.city)}, MA</a></li>`).join("")}${FEAT_CT.slice(0, 3).map((t) => `<li><a href="${t.url}">${esc(t.city)}, CT</a></li>`).join("")}<li><a href="/areas/massachusetts/">All Massachusetts towns &rarr;</a></li><li><a href="/areas/connecticut/">All Connecticut towns &rarr;</a></li></ul></div>`;
  const bottom = (lp ? f.links.filter((l) => /privacy|terms/i.test(l.url)) : f.links).map((l) => `<a href="${esc(l.url)}">${X(l.label)}</a>`).join("");
  return `${quick}<footer id="colophon" class="site-footer footer-cols-${cols} footer-dividers" role="contentinfo" style="--footer-bg:#1a1f2e;--footer-text:#a0aec0;--footer-heading:#ffffff;--footer-link:#cbd5e0;--footer-link-hover:#FF6B35;--footer-accent:#FF6B35;--footer-pad-top:60px;--footer-pad-bottom:40px;background:#1a1f2e;">
<div class="footer-main"><div class="container"><div class="footer-grid footer-grid-${cols}">
<div class="footer-col footer-col-about"><div class="footer-brand"><div class="footer-logo"><a href="/" class="custom-logo-link" rel="home"><img width="400" height="120" src="${esc(LOGO)}" class="custom-logo" alt="logo ${esc(biz.shortName)}" decoding="async" /></a></div></div>
<p class="footer-about-text">${X(f.about)}</p>
<div class="footer-badge mb-3"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>${X(f.badge)}</span></div><a class="footer-gbp" href="${esc(GBP)}" target="_blank" rel="noopener" data-track="google_profile_click" data-cta="footer">${GOOGLE_G}<span><small>${X(f.gbpLabel)}</small>Google</span></a>${social}</div>
${linkCols}
<div class="footer-col footer-col-contact"><h3 class="footer-widget-title"><span>${X(f.contactTitle)}</span></h3><ul class="footer-contact-list">
<li class="footer-contact-item"><span class="footer-contact-icon"><i class="fas fa-phone" aria-hidden="true"></i></span><div class="footer-contact-info"><span class="footer-contact-label">Phone</span><a href="tel:${TEL}" class="phone-link">${esc(PHONE)}</a></div></li>
<li class="footer-contact-item"><span class="footer-contact-icon"><i class="fas fa-envelope" aria-hidden="true"></i></span><div class="footer-contact-info"><span class="footer-contact-label">Email</span><a href="mailto:${esc(biz.email)}" class="email-link">${esc(biz.email)}</a></div></li>
<li class="footer-contact-item"><span class="footer-contact-icon"><i class="fas fa-clock" aria-hidden="true"></i></span><div class="footer-contact-info"><span class="footer-contact-label">Hours</span><span class="footer-hours">${X(C.site.hours)}<br />${X(C.site.hoursNote)}</span></div></li>
</ul></div>
</div></div></div>
<div class="footer-bottom" style="background:#0f1318;color:#718096;"><div class="container"><div class="footer-bottom-inner" style="justify-content:space-between;"><div class="footer-copyright">&copy; ${YEAR} ${esc(biz.shortName)}. ${X(f.copyright)}</div><div class="footer-bottom-right">${bottom}</div></div></div></div>
</footer>`;
}
function page({ cur = "", body, bodyClass = "", lp = false }) {
  const formJs = body.includes('class="lead-embed"') ? '\n<script src="https://api.255adv.com/js/form_embed.js"></script>' : "";
  const tracker = C.site.trackerId ? `\n<script src="https://api.255adv.com/js/external-tracking.js" data-tracking-id="${esc(C.site.trackerId)}"></script>` : "";
  return `<body class="${bodyClass} wp-custom-logo ltr">
<div id="page" class="site">
<a class="skip-link screen-reader-text" href="#primary">Skip to content</a>
${header(cur, { lp })}
${body}
${footer({ lp })}
</div>
<script src="/js/site.js?v=${jsVer}" defer></script>${formJs}${tracker}
${C.site.customBodyEnd || ""}
</body>
</html>`;
}

/* ---------- quote form: 255adv embed (one per page) ---------- */
function cf7Form() {
  const id = C.site.formId;
  return `<div class="lead-embed" id="quote"><div class="lead-embed-in">
<iframe
    src="https://api.255adv.com/widget/form/${esc(id)}"
    style="width:100%;height:793px;border:none;border-radius:0px"
    id="inline-${esc(id)}"
    data-layout="{'id':'INLINE'}"
    data-trigger-type="alwaysShow"
    data-trigger-value=""
    data-activation-type="alwaysActivated"
    data-activation-value=""
    data-deactivation-type="neverDeactivate"
    data-deactivation-value=""
    data-form-name="Form 0"
    data-height="793"
    data-layout-iframe-id="inline-${esc(id)}"
    data-form-id="${esc(id)}"
    data-cookie-consent="true"
    data-cookie-consent-provider="auto"
    title="${esc(T(C.site.formTitle))}"
    loading="lazy">
</iframe>
</div></div>`;
}
const swapForms = (html) => { let n = 0; return html.replace(/<div class="wpcf7 no-js"[\s\S]*?<\/form>\s*<\/div>/g, () => (n++ ? "" : cf7Form())); };

/* ================= reusable sections (markup identical to the original theme) ================= */
const sectionHeader = (sub, title, desc = "") => `<div class="section-header text-center"><span class="section-subtitle">${sub}</span><h2 class="section-title">${title}</h2>${desc ? `<p class="section-description">${desc}</p>` : ""}</div>`;

function heroSection({ h1, sub, features = C.hero.features, form, formTitle = C.hero.formTitle, badge = X(C.hero.badge), crumbs = null }) {
  const [r, g, b] = hexRgb(C.hero.overlayColor);
  return `<section class="hero-section" style="background-image: url(${esc(C.hero.image)});">
  <div class="hero-overlay" style="background: rgba(${r}, ${g}, ${b}, ${Number(C.hero.overlayOpacity) || 0.85});"></div>
  <div class="container"><div class="hero-content">
    <div class="hero-text">
      ${crumbs ? `<nav class="hero-crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${c.href}">${esc(c.name)}</a>`)).join('<i class="fas fa-chevron-right" aria-hidden="true"></i>')}</nav>` : ""}
      <span class="hero-live"><span class="hero-live-dot" aria-hidden="true"></span>${badge}</span>
      <h1 class="hero-title">${h1}</h1>
      <p class="hero-subtitle">${sub}</p>
      <ul class="hero-features">${features.map((f) => `<li class="hero-feature"><i class="fas fa-check-circle" aria-hidden="true"></i><span>${X(f)}</span></li>`).join("")}</ul>
      <div class="hero-cta-buttons">
        <a href="tel:${TEL}" class="hero-btn hero-btn-primary" data-track="phone_click" data-cta="hero"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>${X(C.hero.callLabel)}</span></a>
        <a href="#services" class="hero-btn hero-btn-secondary"><span>${X(C.hero.secondaryLabel)}</span><i class="fas fa-arrow-right" aria-hidden="true"></i></a>
      </div>
    </div>
    <div class="hero-form"><h2 class="form-title">${X(formTitle)}</h2>${form}</div>
  </div></div>
  <div class="hero-shapes"><div class="hero-shape hero-shape-1"></div><div class="hero-shape hero-shape-2"></div><div class="hero-shape hero-shape-3"></div></div>
</section>`;
}

function servicesSection({ title } = {}) {
  const S = C.services;
  const cards = S.cards.filter((c) => svcOn(c.slug)).map((c) => `<div class="service-card" style="box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);"><img width="1024" height="683" src="${esc(c.image)}" class="service-card-bg" alt="" loading="lazy" decoding="async" aria-hidden="true" /><div class="service-overlay"></div><div class="service-content"><div class="service-icon"><i class="fas fa-lock" aria-hidden="true"></i></div><h3 class="service-title"><a href="/services/${c.slug}/">${X(c.title || svcOn(c.slug).name)}</a></h3><div class="service-excerpt"><p>${X(c.excerpt)}</p></div></div><a href="/services/${c.slug}/" class="service-full-link" aria-label="${esc(c.title || svcOn(c.slug).name)}"></a></div>`).join("\n");
  return `<section class="services-section" id="services"><div class="container">${sectionHeader(X(S.eyebrow), title ?? X(S.title), X(S.desc))}<div class="services-grid">${cards}</div></div></section>`;
}
function aboutSection() {
  const A = C.about;
  return `<section class="about-section section-padding" id="about"><div class="container">${sectionHeader(X(A.eyebrow), X(A.title), X(A.desc))}
<div class="about-content-grid"><div class="about-image-wrapper"><div class="about-image-container"><img width="1024" height="683" src="${esc(A.image)}" class="about-image" alt="${esc(A.imageAlt)}" loading="lazy" decoding="async"><div class="about-badge"><div class="badge-content"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>${X(A.badgeTop)}</span><span>${X(A.badgeBottom)}</span></div></div></div></div>
<div class="about-text-wrapper"><p class="about-description">${X(A.lead)}</p><p class="about-extra-text">${X(A.text)}</p>
<div class="about-features-grid">${A.features.map((f) => `<div class="about-feature-item"><div class="feature-icon"><img src="${esc(f.icon)}" class="feature-icon-image" alt="${esc(f.label)}" loading="lazy" decoding="async" width="60" height="60"></div><span class="feature-text">${X(f.label)}</span></div>`).join("")}</div>
<div class="about-cta"><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="about"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>${X(A.ctaLabel)}</span></a></div></div></div></div></section>`;
}
function whySection({ eyebrow, title, desc, bg, items } = {}) {
  const W = C.why;
  eyebrow ??= W.eyebrow; title ??= W.title; desc ??= W.desc; items ??= W.items;
  const style = bg === null ? "" : ` style="background-image: url('${esc(bg ?? W.bgImage)}') !important;"`;
  return `<section class="why-section section-padding" id="why-choose-us"${style}><div class="why-overlay"></div><div class="container">${sectionHeader(X(eyebrow), X(title), X(desc))}
<div class="why-grid">${items.map((i) => `<div class="why-card"><div class="why-icon"><img src="${esc(i.icon)}" width="60" height="60" class="why-icon-image" alt="${esc(i.title)}" loading="lazy" decoding="async"></div><h4 class="why-title">${X(i.title)}</h4><p class="why-desc">${X(i.text)}</p></div>`).join("")}</div></div></section>`;
}
function howSection() {
  const H = C.how;
  return `<section id="how-it-works" class="how-it-works-section section-padding"><div class="container"><div class="section-header text-center mb-5"><span class="section-subtitle">${X(H.eyebrow)}</span><h2 class="section-title">${X(H.title)}</h2><p class="section-description">${X(H.desc)}</p></div>
<div class="how-content-wrapper"><div class="how-steps-grid-2x2">${H.steps.map((s, n) => `<div class="how-step-item"><div class="how-step-card"><div class="how-step-header"><span class="how-step-number">${n + 1}</span><div class="how-step-icon"><i class="fas fa-check"></i></div></div><div class="how-step-content"><h3 class="how-step-title">${X(s.title)}</h3><p class="how-step-desc">${X(s.text)}</p></div></div></div>`).join("")}</div>
<div class="how-image-side"><div class="how-image-container"><img width="512" height="512" src="${esc(H.image)}" class="how-featured-image" alt="" loading="lazy" decoding="async"></div></div></div></div></section>`;
}
function statsSection() {
  return `<section class="s-stats-section" style="background-image: url('');"><div class="s-stats-overlay" style="background-color: rgba(15, 23, 42, 0.85);"></div><div class="s-stats-shapes"><div class="s-shape s-shape-1"></div><div class="s-shape s-shape-2"></div></div><div class="container s-stats-container"><div class="s-stats-grid">${C.stats.items.map((s) => `<div class="s-stat-card"><div class="s-stat-content"><div class="s-stat-icon-wrapper"><img src="${esc(s.icon)}" class="s-stat-custom-icon" alt="${esc(s.label)}" loading="lazy" decoding="async" width="60" height="60"></div><div class="s-stat-data"><div class="s-stat-number-group"><span class="s-stat-counter" data-target="${+s.number || 0}">${+s.number || 0}</span><span class="s-stat-suffix">${X(s.suffix)}</span></div><h3 class="s-stat-label">${X(s.label)}</h3></div></div><div class="s-stat-glow"></div></div>`).join("")}</div></div></section>`;
}
function testimonialsSection() {
  const R = C.testimonials;
  return `<section class="testimonials-section"><div class="container">${sectionHeader(X(R.eyebrow), X(R.title))}<div class="testimonials-grid">${R.items.map((t) => `<div class="testimonial-card"><div class="testimonial-quote-icon"><i class="fas fa-quote-left" aria-hidden="true"></i></div><div class="testimonial-content">${X(t.text)}</div><div class="testimonial-rating">${'<i class="fas fa-star" aria-hidden="true"></i>'.repeat(Math.max(1, Math.min(5, +t.rating || 5)))}</div><div class="testimonial-author"><div class="testimonial-author-details"><cite class="testimonial-name">${X(t.name)}</cite><span class="testimonial-position">${X(t.location)}</span></div></div></div>`).join("")}</div></div></section>`;
}
function faqSection(items, { sub = X(C.faq.eyebrow), title = X(C.faq.title) } = {}) {
  return `<section class="faq-section"><div class="container">${sectionHeader(sub, title)}<div class="faq-container">${items.map((f) => `<div class="faq-item"><button class="faq-question" aria-expanded="false"><span>${X(f.q)}</span><i class="fas fa-chevron-down" aria-hidden="true"></i></button><div class="faq-answer" hidden><p>${X(f.a)}</p></div></div>`).join("")}</div></div></section>`;
}
function emergencySection() {
  const E = C.emergency; if (!E.enabled) return "";
  return `<section class="emergency-band"><div class="container emergency-inner">
  <div class="emergency-icon"><i class="fas fa-key" aria-hidden="true"></i></div>
  <div class="emergency-text"><span class="emergency-kicker">${X(E.kicker)}</span><h2>${X(E.title)}</h2><p>${X(E.text)}</p></div>
  <div class="emergency-actions"><a href="tel:${TEL}" class="emergency-call" data-track="phone_click" data-cta="emergency-band"><i class="fas fa-phone-alt" aria-hidden="true"></i><span><small>${X(E.callHint)}</small>${esc(PHONE)}</span></a><a href="/contact/" class="emergency-quote" data-quote data-track="quote_cta" data-cta="emergency-band">${X(E.quoteLabel)} <i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>
</div></section>`;
}
function gbpSection() {
  const G = C.gbp; if (!G.enabled) return "";
  return `<section class="gbp-section"><div class="container"><div class="gbp-card">
  <div class="gbp-logo">${GOOGLE_G}</div>
  <div class="gbp-text"><span class="section-subtitle">${X(G.eyebrow)}</span><h2>${X(G.title)}</h2><p>${X(G.text)}</p></div>
  <div class="gbp-actions"><a class="gbp-btn" href="${esc(GBP)}" target="_blank" rel="noopener" data-track="google_profile_click" data-cta="gbp-section">${GOOGLE_G}<span>${X(G.viewLabel)}</span></a><a class="gbp-btn gbp-btn-ghost" href="${esc(GBP)}" target="_blank" rel="noopener" data-track="google_review_click" data-cta="gbp-section"><i class="fas fa-star" aria-hidden="true"></i><span>${X(G.reviewLabel)}</span></a></div>
</div></div></section>`;
}
const townCard = (t, badge = "24/7 Available") => `<a class="location-card" href="${t.url}" style="background-color: rgba(255, 255, 255, 0.05);" data-track="location_page_click" data-city="${esc(t.city)}" data-state="${t.st}"><span class="location-name">${esc(t.city)}</span><span class="location-badge"><i class="fas fa-circle"></i> ${badge}</span></a>`;
function coverageSection(blocks, { sub = X(C.coverage.eyebrow), title = X(C.coverage.title), id = "coverage" } = {}) {
  return `<section class="service-coverage-section section-padding"${id ? ` id="${id}"` : ""}><div class="container">
  <div class="section-header text-center mb-5"><span class="subtitle">${sub}</span><h2 class="title h1">${title}</h2></div>
  <div class="coverage-grid states-count-${blocks.length}">${blocks.map((b) => `<div class="coverage-state-block"><h3 class="state-title text-center mb-4">${b.state}</h3>
  <div class="locations-grid">${b.list.map((t) => townCard(t, b.badge ? b.badge(t) : undefined)).join("")}</div>${b.more ? `<a class="coverage-more" href="${b.more.href}">${b.more.label} <i class="fas fa-arrow-right" aria-hidden="true"></i></a>` : ""}</div>`).join("")}</div>
  </div></section>`;
}
const homeCoverage = (opts = {}) => coverageSection([{ state: "Massachusetts", list: FEAT_MA, more: { href: "/areas/massachusetts/", label: X(C.coverage.maMore) } }, { state: "Connecticut", list: FEAT_CT, more: { href: "/areas/connecticut/", label: X(C.coverage.ctMore) } }], opts);
function tickerSection() {
  const K = C.ticker; if (!K.enabled) return "";
  const items = [...FEAT_MA, ...FEAT_CT].map((t) => `<a href="${t.url}">${esc(t.city)}, ${t.st}</a>`).join('<i class="fas fa-key" aria-hidden="true"></i>');
  return `<div class="town-ticker" aria-label="Towns we serve"><span class="tt-label"><i class="fas fa-map-marker-alt" aria-hidden="true"></i>${X(K.label)}</span><div class="tt-viewport"><div class="tt-track">${items}<i class="fas fa-key" aria-hidden="true"></i><span aria-hidden="true">${items.replace(/<a /g, '<a tabindex="-1" ')}</span><i class="fas fa-key" aria-hidden="true"></i></div></div><a class="tt-all" href="/areas/">${X(K.allLabel)} <i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>`;
}
// Map data: every town (Census 2023 internal points). Markers are service areas, not office locations.
write("assets/towns.json", JSON.stringify(towns.map((t) => ({ n: `${t.city}, ${t.st}`, u: t.url, c: [+t.c[0].toFixed(4), +t.c[1].toFixed(4)], f: FEATURED.has(t) ? 1 : 0 }))));
function mapSection({ focus = "", sub = X(C.map.eyebrow), title = X(C.map.title), desc = X(C.map.desc) } = {}) {
  return `<section class="service-map-section section-padding"${focus ? "" : ' id="service-map"'}><div class="container">
  ${sectionHeader(sub, title, desc)}
  <div class="svc-map-card"><span class="svc-map-badge">${X(C.map.badge)}</span>
  <div class="svc-map" id="svcMap" data-src="/assets/towns.json"${focus ? ` data-focus="${focus}"` : ""} role="region" aria-label="Map of ${esc(biz.shortName)} service areas">
    <noscript><p class="svc-map-fallback">We serve every city and town in Massachusetts and Connecticut. <a href="/areas/">See all service areas</a>.</p></noscript>
  </div></div>
  <p class="svc-map-note">${X(C.map.note).replace(esc(PHONE), `<a href="tel:${TEL}" data-track="phone_click" data-cta="map">${esc(PHONE)}</a>`)}</p>
  </div></section>`;
}
function townDirectory(list, { sub, title, desc, showState = false, collapsed = false } = {}) {
  return `<section class="town-directory section-padding${collapsed ? " is-collapsed" : ""}" id="all-towns"><div class="container">
  ${sectionHeader(sub, title, desc)}
  <div class="town-finder"><i class="fas fa-search" aria-hidden="true"></i><input type="search" data-town-filter placeholder="${esc(C.directory.placeholder)}" aria-label="Find your city or town" autocomplete="off"><span class="town-count" data-town-count>${list.length} towns</span></div>
  <div class="county-grid">${groupByCounty(list).map(([county, ts]) => `<div class="county-card" data-county><h3>${esc(county)}${showState ? `, ${ts[0].st}` : ""} <span>${ts.length}</span></h3><ul>${ts.map((t) => `<li><a href="${t.url}">${esc(t.city)}</a></li>`).join("")}</ul></div>`).join("")}</div>
  ${collapsed ? `<div class="town-expand"><button type="button" class="town-expand-btn" data-town-expand aria-expanded="false"><span>Show all ${list.length} towns</span> <i class="fas fa-chevron-down" aria-hidden="true"></i></button></div>` : ""}
  <p class="town-empty" data-town-empty hidden>We couldn&rsquo;t find that town &mdash; call <a href="tel:${TEL}">${esc(PHONE)}</a> and we&rsquo;ll confirm coverage for your address.</p>
  </div></section>`;
}
const dirOpts = (o = {}) => ({ sub: X(C.directory.eyebrow), title: X(C.directory.title), desc: X(C.directory.desc), ...o });
function pageHero(title, crumbs) {
  return `<div class="page-hero-wrap page-hero-wrap--plain"><div class="container"><div class="page-hero-inner">
  <nav class="page-breadcrumb" aria-label="Breadcrumb"><a href="/"><i class="fas fa-home" aria-hidden="true"></i> Home</a>${crumbs.slice(1, -1).map((c) => ` <i class="fas fa-chevron-right" aria-hidden="true"></i> <a href="${c.href}">${esc(c.name)}</a>`).join("")} <i class="fas fa-chevron-right" aria-hidden="true"></i> <span aria-current="page">${esc(crumbs.at(-1).name)}</span></nav>
  <h1 class="page-hero-title">${title}</h1></div></div></div>`;
}
const staticPage = (crumbs, title, content) => `<main id="primary" class="site-main static-page" role="main">${pageHero(title, crumbs)}
<div class="page-body"><div class="container"><div class="page-layout"><article class="page-content-area"><div class="page-entry-content">${content}</div></article></div></div></div></main>`;

/* ================= HOME ================= */
function home() {
  const H = C.hero;
  const main = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ h1: X(H.title), sub: X(H.subtitle), form: cf7Form() })}
${tickerSection()}${servicesSection()}${homeCoverage()}${townDirectory(towns, dirOpts({ showState: true, collapsed: true }))}${mapSection()}${aboutSection()}${whySection()}${howSection()}${statsSection()}${emergencySection()}${testimonialsSection()}${gbpSection()}${faqSection(C.faq.items)}
</main>`;
  const pg = C.pages["/"];
  const html = head({ title: pg.title, desc: pg.description, url: "/", jsonld: [localBusinessLd(), { "@context": "https://schema.org", "@type": "WebSite", "@id": biz.url + "/#website", url: biz.url, name: biz.shortName }, faqLd(C.faq.items)], preload: `<link rel="preload" as="image" href="${esc(H.image)}" fetchpriority="high">` });
  emit("/", html + page({ cur: "home", body: main, bodyClass: "home" }), { file: "index.html", title: "Home" });
}

/* ================= SERVICES ================= */
const SERVICE_COMMON = C.serviceCommon;
const serviceSlugs = Object.keys(C.servicePages).filter((s) => svcOn(s));
const heroImgTag = (s) => `<img width="1024" height="768" src="${esc(s.heroImage)}" class="attachment-large size-large wp-post-image" alt="${esc(s.heroAlt)}" style="width: 100%; height: auto; object-fit: cover; aspect-ratio: 4/3;" loading="eager" decoding="async" fetchpriority="high" />`;
const whyBox = (s) => (s.why.length ? `<!-- Why Choose Us Box -->\n<div class="service-content-box"><h3 class="service-box-title">${X(s.whyTitle)}</h3><div class="why-trust-grid">${s.why.map((w) => `<div class="why-trust-item"><div class="why-trust-icon"><i class="fas fa-check-circle" aria-hidden="true"></i></div><div><h4>${X(w.title)}</h4><p>${X(w.text)}</p></div></div>`).join("")}</div></div>\n` : "");
const howBox = (s) => (s.how.length ? `<!-- How It Works Box -->\n<div class="service-content-box"><h3 class="service-box-title text-center">${X(s.howTitle)}</h3><div class="how-works-grid">${s.how.map((w, n) => `<div class="how-works-step"><div class="how-works-number">${n + 1}</div><h4>${X(w.title)}</h4><p>${X(w.text)}</p></div>`).join("")}</div></div>\n` : "");
const faqBox = (s) => (s.faqs.length ? `<!-- FAQs Box -->\n<div class="service-content-box"><h3 class="service-box-title">${X(s.faqTitle)}</h3><div>${s.faqs.map((f) => `<details class="faq-item"><summary><span>${X(f.q)}</span><i class="fas fa-chevron-down"></i></summary><div class="faq-answer"><p>${X(f.a)}</p></div></details>`).join("")}</div></div>\n` : "");
function servicePages() {
  const list = [...serviceSlugs].sort((a, b) => C.servicePages[a].name.localeCompare(C.servicePages[b].name));
  const tpl = fix(LEG("residential-locksmith").main); // the original single-service page template
  for (const slug of serviceSlugs) {
    const s = C.servicePages[slug], url = `/services/${slug}/`;
    const sidebar = `<ul class="service-list">${list.map((o) => `<li class="service-list-item"><a href="/services/${o}/" class="service-list-link${o === slug ? " active" : ""}"><i class="fas fa-key"></i> ${X(C.servicePages[o].name)}</a></li>`).join("")}</ul>`;
    let m = tpl
      .replace(/(class="breadcrumb-current">\s*<span itemprop="name">)[\s\S]*?(<\/span>)/, (_, a, b) => a + X(s.name) + b)
      .replace(/(service-hero-badge-text">)[\s\S]*?(<\/span>)/, (_, a, b) => a + X(s.badge) + b)
      .replace(/(<h1 class="service-hero-title">)[\s\S]*?(<\/h1>)/, (_, a, b) => a + X(s.name) + b)
      .replace(/<img[^>]*wp-post-image[^>]*\/>/, () => heroImgTag(s))
      .replace(/(<div class="entry-content">)[\s\S]*?(<\/div>\s*<\/article>)/, (_, a, b) => a + "\n" + safeHtml(T(s.body)) + "\n" + b)
      .replace(/<!-- Why Choose Us Box -->[\s\S]*?(?=<\/div> <!-- End Left Column -->)/, () => whyBox(s) + howBox(s) + faqBox(s))
      .replace(/<ul class="service-list">[\s\S]*?<\/ul>/, () => sidebar)
      .replace(/<h3>All Services<\/h3>/, `<h3>${X(SERVICE_COMMON.sidebarListTitle)}</h3>`)
      .replace(/<h3>Request a Quote<\/h3>/, `<h3>${X(SERVICE_COMMON.sidebarFormTitle)}</h3>`)
      .replace(/<h3>Need Immediate Help\?<\/h3>/, `<h3>${X(SERVICE_COMMON.helpTitle)}</h3>`)
      .replace(/<p>Our technicians are standing by 24\/7\. <\/p>/, `<p>${X(SERVICE_COMMON.helpText)}</p>`)
      .replace(/<a href="tel:\+14134331135" class="btn-primary-call">/, `<a href="tel:${TEL}" class="btn-primary-call" data-track="phone_click" data-cta="service-hero">`)
      .replace(/<a href="tel:\+14134331135" class="btn-sidebar-call">/, `<a href="tel:${TEL}" class="btn-sidebar-call" data-track="phone_click" data-cta="service-sidebar">`);
    m = swapForms(m);
    const crumbs = [{ name: "Home", href: "/" }, { name: SERVICE_COMMON.archiveTitle, href: "/services/" }, { name: s.name, href: url }];
    const cur = { "residential-locksmith": "residential", "commercial-locksmith": "commercial", "automotive-locksmith": "automotive" }[slug] || "";
    emit(url, head({ title: s.metaTitle, desc: s.metaDesc, url, jsonld: [crumbsLd(crumbs), { "@context": "https://schema.org", "@type": "Service", name: s.name, serviceType: s.name, provider: { "@id": biz.url + "/#business" }, areaServed: [{ "@type": "State", name: "Massachusetts" }, { "@type": "State", name: "Connecticut" }] }, ...(s.faqs.length ? [faqLd(s.faqs)] : [])] }) + page({ cur, body: m, bodyClass: "single single-service" }), { title: s.name });
  }
  // archive
  const cards = serviceSlugs.map((slug) => { const s = C.servicePages[slug]; return `<article class="service-card service type-service status-publish has-post-thumbnail hentry"> <div class="service-card-inner"> <a href="/services/${slug}/" class="service-card-image" tabindex="-1" aria-hidden="true"> <img width="400" height="300" src="${esc(s.thumb || s.heroImage)}" class="attachment-service-locksmith-service size-service-locksmith-service wp-post-image" alt="${esc(s.name)}" loading="lazy" decoding="async" /> </a> <div class="service-card-content"> <h2 class="service-card-title"> <a href="/services/${slug}/">${X(s.name)}</a> </h2> <div class="service-card-excerpt"> ${X(s.excerpt)} </div> <a href="/services/${slug}/" class="service-card-link" aria-label="Read more about ${esc(s.name)}"> Read More <i class="fas fa-arrow-right" aria-hidden="true"></i> </a> </div> </div> </article>`; }).join("\n");
  const crumbs = [{ name: "Home", href: "/" }, { name: SERVICE_COMMON.archiveTitle, href: "/services/" }];
  const A = `<main id="primary" class="site-main service-archive-page" role="main">${pageHero(X(SERVICE_COMMON.archiveTitle), crumbs)} <div class="container"> <div class="services-grid services-directory"> ${cards} </div> </div> </main>`;
  const pg = C.pages["/services/"];
  emit("/services/", head({ title: pg.title, desc: pg.description, url: "/services/", jsonld: [crumbsLd(crumbs)] }) + page({ body: A, bodyClass: "archive post-type-archive" }), { title: SERVICE_COMMON.archiveTitle });
}

/* ================= AREAS ================= */
function areas() {
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }];
  const body = `<main id="primary" class="site-main homepage" role="main">${pageHero("Areas We Serve", crumbs)}
${homeCoverage({ sub: "Massachusetts &amp; Connecticut", title: "Popular Service Areas" })}
${townDirectory(towns, dirOpts({ title: "Find Your Town", desc: "We provide mobile locksmith service in every city and town in Massachusetts and Connecticut. Search for yours below.", showState: true }))}
${mapSection()}${emergencySection()}${gbpSection()}</main>`;
  const pg = C.pages["/areas/"];
  emit("/areas/", head({ title: pg.title, desc: pg.description, url: "/areas/", jsonld: [crumbsLd(crumbs)] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: "Areas We Serve" });
  statePage("MA"); statePage("CT");
  for (const t of towns) townPage(t);
}
function statePage(st) {
  const ma = st === "MA", name = ma ? "Massachusetts" : "Connecticut", url = `/areas/${name.toLowerCase()}/`, list = byState(st), feat = ma ? FEAT_MA : FEAT_CT;
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }, { name, href: url }];
  const faqs = [
    { q: `Which ${name} towns do you serve?`, a: `We provide mobile locksmith service in all ${list.length} ${ma ? "cities and towns" : "towns"} in ${name}. Find your town on this page, or call ${PHONE} to confirm availability for your address.` },
    { q: `How quickly can you reach me in ${name}?`, a: `We are based in the Springfield, MA area. Arrival time depends on distance, traffic and technician availability — communities near Springfield are usually fastest. Call for an estimated arrival time.` },
    faqData.items["247"], faqData.items.ownership,
  ];
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ crumbs, badge: esc(`Serving all ${list.length} ${name} ${ma ? "cities & towns" : "towns"}`), h1: esc(`24/7 Locksmith Services in ${name}`), sub: esc(`Locked out? Need a key replacement? ${biz.shortName} provides mobile residential, commercial and automotive locksmith help in every ${ma ? "city and town" : "town"} in ${name}, 24 hours a day.`), form: cf7Form() })}
${coverageSection([{ state: name, list: feat, more: { href: "#all-towns", label: `See all ${list.length} ${ma ? "cities &amp; towns" : "towns"}` } }], { sub: "Popular Areas", title: `Popular ${name} Service Areas` })}
${townDirectory(list, { sub: `ALL ${list.length} ${name.toUpperCase()} ${ma ? "CITIES &amp; TOWNS" : "TOWNS"}`, title: "Find Your Town", desc: `Every ${ma ? "city and town" : "town"} in ${name}, grouped by ${ma ? "county" : "planning region"}. Tap yours for local service details.` })}
${mapSection()}${servicesSection()}${emergencySection()}${faqSection(faqs, { title: esc(`${name} Locksmith FAQ`) })}</main>`;
  emit(url, head({ title: `24/7 Locksmith in ${name} | All ${list.length} ${ma ? "Cities & Towns" : "Towns"} | ${biz.shortName}`, desc: `Mobile residential, commercial and automotive locksmith service in every ${ma ? "city and town" : "town"} in ${name}, 24/7. Find your town or call ${PHONE}.`, url, jsonld: [crumbsLd(crumbs), faqLd(faqs)] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: name });
}

const NEEDS = ["Home and apartment lockouts", "Car lockouts and lost car keys", "Rekeying locks after a move", "Lock changes and deadbolt installs", "Business lock repair and master keys", "Keypad and smart lock installation", "Broken key extraction", "Safe opening and repair"];
const TOWN_IMGS = ["lockout-service", "Residencial", "automotive-locksmith", "lock-changing", "re-key", "key-pad-install", "commercial", "car-key-programming"];
const hashOf = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function distanceLine(t) {
  if (ISLAND_COUNTIES.includes(t.county)) return `${t.city} is an island community about ${t.dist} miles ${t.dir} of our Springfield-area base, so service needs to be arranged in advance — call us to plan your visit.`;
  if (t.dist <= 6) return `${t.city} is right next to our Springfield-area base, which makes it one of our fastest-response areas.`;
  if (t.dist <= 30) return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base, well within our regular service range.`;
  if (t.dist <= 70) return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base — call and we’ll give you an arrival estimate before we head out.`;
  return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base, so please call first to confirm availability and timing for your address.`;
}
function townPage(t) {
  const rich = t.st === "MA" ? locations.find((l) => l.active && l.stateCode === "MA" && l.slug === t.slug) : null;
  const ov = C.towns.overrides[tkey(t)] || {}, TW = C.towns;
  const url = t.url, place = `${t.city}, ${t.st}`, h = hashOf(t.st + t.slug);
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }, { name: t.state, href: `/areas/${t.state.toLowerCase()}/` }, { name: place, href: url }];
  const needs = ov.needs?.length ? ov.needs : rich ? rich.needs.slice(0, 4) : [0, 1, 2, 3].map((i) => NEEDS[(h + i * 3) % NEEDS.length]);
  const img = ov.image || `/assets/legacy/2024/11/${TOWN_IMGS[h % TOWN_IMGS.length]}-1024x683.webp`;
  const nearTxt = t.near.slice(0, 5).map((n) => n.t.city).join(", ");
  const intro = ov.intro || (rich ? rich.localDescription : `${t.city} is a ${t.kind} in ${t.county}, ${t.state}, in ${t.region}. ${biz.shortName} is a mobile locksmith — we come to your home, business or vehicle in ${t.city} for lockouts, rekeying, lock changes, car keys and security upgrades.`);
  const faqs = [
    ...(ov.faqs || []),
    ...(rich ? [rich.localFaq] : []),
    { q: `Do you provide locksmith service in ${place}?`, a: `Yes. ${biz.shortName} provides 24/7 mobile locksmith service in ${t.city}, ${t.state}. ${distanceLine(t)}` },
    { q: `What locksmith services are available in ${t.city}?`, a: `Home, car and business lockouts, lock rekeying, lock changes and repairs, deadbolt and keypad installation, car key replacement and programming, broken key extraction and safe service.` },
    { q: `Which towns near ${t.city} do you also serve?`, a: `We also serve nearby ${nearTxt} — and every other city and town in Massachusetts and Connecticut.` },
    faqData.items["247"], faqData.items.ownership,
  ];
  const facts = [["fas fa-map-marker-alt", t.state === "Connecticut" ? "Region" : "County", t.county.replace(" Planning Region", "")], ["fas fa-route", "From Springfield", t.dist <= 6 ? "Next door" : `~${t.dist} mi ${t.dir}`], ["fas fa-clock", "Availability", "24/7, every day"], ["fas fa-truck", "Service type", "Mobile — we come to you"]];
  const local = `<section class="about-section section-padding" id="about"><div class="container">
  ${sectionHeader(`${esc(t.city.toUpperCase())}, ${t.state.toUpperCase()}`, XT(TW.aboutTitle, t))}
  <div class="town-facts">${facts.map(([i, k, v]) => `<div class="town-fact"><i class="${i}" aria-hidden="true"></i><div><small>${k}</small><strong>${esc(v)}</strong></div></div>`).join("")}</div>
  <div class="about-content-grid">
    <div class="about-image-wrapper"><div class="about-image-container"><img width="1024" height="683" src="${esc(img)}" class="about-image" alt="Mobile locksmith service in ${esc(place)}" loading="lazy" decoding="async"><div class="about-badge"><div class="badge-content"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>24/7</span><span>Service</span></div></div></div></div>
    <div class="about-text-wrapper"><p class="about-description">Mobile Locksmith Service in ${esc(place)}</p><p class="about-extra-text">${esc(intro)}</p><p class="about-extra-text">${esc(distanceLine(t))}</p>
      <div class="about-features-grid">${needs.map((n) => `<div class="about-feature-item"><div class="feature-icon"><i class="fas fa-check" aria-hidden="true"></i></div><span class="feature-text">${esc(n)}</span></div>`).join("")}</div>
      <div class="about-cta"><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="town-about"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${esc(PHONE)}</span></a></div></div>
  </div></div></section>`;
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ crumbs, badge: XT(TW.heroBadge, t), h1: XT(ov.heroTitle || TW.heroTitle, t), sub: XT(ov.heroSub || TW.heroSub, t), form: cf7Form() })}
${servicesSection({ title: XT(TW.servicesTitle, t) })}
${local}
${emergencySection()}${whySection()}
${coverageSection([{ state: `Near ${esc(t.city)}`, list: t.near.map((n) => n.t), badge: (o) => `${t.near.find((n) => n.t === o).d} mi away` }], { sub: "Nearby Areas", title: XT(TW.nearbyTitle, t), id: "" })}
${mapSection({ focus: url, sub: "LOCAL MAP", title: `${esc(t.city)} &amp; Surrounding Towns`, desc: `${esc(t.city)} is highlighted &mdash; tap any dot to see another town we serve.` })}
${faqSection(faqs, { title: XT(TW.faqTitle, t) })}
</main>`;
  const title = ov.metaTitle || (rich ? rich.seoTitle : TT(TW.metaTitle, t));
  const desc = ov.metaDesc || (rich ? rich.metaDescription : TT(TW.metaDesc, t));
  emit(url, head({ title, desc, url, jsonld: [crumbsLd(crumbs), faqLd(faqs), { "@context": "https://schema.org", "@type": "Service", name: `Locksmith services in ${place}`, serviceType: "Locksmith", provider: { "@id": biz.url + "/#business" }, areaServed: { "@type": "City", name: place, containedInPlace: { "@type": "State", name: t.state } } }] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: place });
}

/* ================= AD LANDING PAGES ================= */
function lpPage(c) {
  const url = `/lp/${c.slug}/`;
  const base = towns.find((t) => t.st === "MA" && t.city === c.city); const near = base ? [base, ...base.near.slice(0, 7).map((n) => n.t)] : FEAT_MA;
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ h1: X(c.title), sub: X(c.sub), badge: X(c.eyebrow), features: c.bullets.slice(0, 3), formTitle: "Request Assistance", form: cf7Form() }).replace('href="#services" class="hero-btn hero-btn-secondary"><span>' + X(C.hero.secondaryLabel) + "</span>", 'href="#quote" class="hero-btn hero-btn-secondary lp-quote"><span>Request Assistance</span>')}
${whySection()}${howSection()}
${faqSection(c.faqs, { title: "Quick Answers" })}
${coverageSection([{ state: "Massachusetts", list: near }], { sub: "Coverage", title: `Serving ${esc(c.city)}, MA &amp; Nearby` })}
</main>`;
  emit(url, head({ title: c.metaTitle, desc: c.sub, url, robots: "noindex, follow", jsonld: [faqLd(c.faqs)] }) + page({ body, bodyClass: "page lp", lp: true }), { indexable: false, kind: "lp" });
}

/* ================= INFO PAGES ================= */
function infoPages() {
  // About
  let crumbs = [{ name: "Home", href: "/" }, { name: C.aboutPage.title, href: "/about/" }];
  const A = C.aboutPage;
  const aboutIntro = `<section class="about-section section-padding about-story"><div class="container">${sectionHeader(X(A.storyEyebrow), X(A.storyTitle))}
  <div class="about-content-grid"><div class="about-image-wrapper"><div class="about-image-container"><img width="1024" height="683" src="${esc(A.image)}" class="about-image" alt="${esc(A.imageAlt)}" loading="lazy" decoding="async"><div class="about-badge"><div class="badge-content"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>${X(C.about.badgeTop)}</span><span>${X(C.about.badgeBottom)}</span></div></div></div></div>
  <div class="about-text-wrapper"><p class="about-description">${X(A.lead)}</p><p class="about-extra-text">${X(A.text)}</p>
  <div class="about-features-grid">${A.features.map((t) => `<div class="about-feature-item"><div class="feature-icon"><i class="fas fa-check" aria-hidden="true"></i></div><span class="feature-text">${X(t)}</span></div>`).join("")}</div>
  <div class="about-cta"><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="about-page"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>${X(A.ctaLabel)}</span></a></div></div></div></div></section>`;
  const aboutWhy = whySection({ eyebrow: A.whyEyebrow, title: A.whyTitle, desc: A.whyDesc, items: A.whyItems, bg: null });
  emit("/about/", head({ title: A.metaTitle, desc: A.metaDesc, url: "/about/", jsonld: [crumbsLd(crumbs)] }) + page({ body: `<main id="primary" class="site-main homepage static-page" role="main">${pageHero(X(A.title), crumbs)}${aboutIntro}${servicesSection()}${aboutWhy}${statsSection()}${emergencySection()}${testimonialsSection()}${gbpSection()}</main>`, bodyClass: "page" }), { title: A.title });

  // Contact — original page shell + your form
  const CP = C.contactPage;
  crumbs = [{ name: "Home", href: "/" }, { name: CP.title, href: "/contact/" }];
  const contact = swapForms(fix(LEG("contact").main))
    .replace(/(<span aria-current="page">)Contact(<\/span>)/, (_, a, b) => a + X(CP.title) + b)
    .replace(/(<h1 class="page-hero-title">)Contact(<\/h1>)/, (_, a, b) => a + X(CP.title) + b)
    .replace(/(<div class="page-entry-content">)/, (_, a) => a + (CP.introHtml ? safeHtml(T(CP.introHtml)) : ""))
    .replace(/<\/main>\s*$/, `${gbpSection()}</main>`);
  emit("/contact/", head({ title: CP.metaTitle, desc: CP.metaDesc, url: "/contact/", jsonld: [crumbsLd(crumbs)] }) + page({ cur: "contact", body: contact, bodyClass: "page" }), { title: CP.title });

  // FAQ
  crumbs = [{ name: "Home", href: "/" }, { name: "FAQ", href: "/faq/" }];
  const all = [...C.faq.items, ...C.faq.extraItems];
  const fp = C.pages["/faq/"];
  emit("/faq/", head({ title: fp.title, desc: fp.description, url: "/faq/", jsonld: [crumbsLd(crumbs), faqLd(all)] }) + page({ body: `<main id="primary" class="site-main homepage static-page" role="main">${pageHero(X(C.faq.pageTitle), crumbs)}${faqSection(all, { title: X(C.faq.pageHeading) })}</main>`, bodyClass: "page" }), { title: "FAQ" });

  // Legal
  crumbs = [{ name: "Home", href: "/" }, { name: "Privacy Policy", href: "/privacy-policy/" }];
  emit("/privacy-policy/", head({ title: `Privacy Policy | ${biz.shortName}`, desc: "How we collect, use and protect your information, including SMS terms.", url: "/privacy-policy/" }) + page({ body: staticPage(crumbs, "Privacy Policy", safeHtml(T(C.legal.privacy))), bodyClass: "page" }), { title: "Privacy Policy" });
  crumbs = [{ name: "Home", href: "/" }, { name: "Terms of Service", href: "/terms-of-service/" }];
  emit("/terms-of-service/", head({ title: `Terms of Service | ${biz.shortName}`, desc: "Terms of use for this website and service requests.", url: "/terms-of-service/" }) + page({ body: staticPage(crumbs, "Terms of Service", safeHtml(T(C.legal.terms))), bodyClass: "page" }), { title: "Terms of Service" });

  // Thank-you & 404
  const callBlock = `<p><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="utility"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${esc(PHONE)}</span></a></p>`;
  emit("/thank-you/", head({ title: `Thank You | ${biz.shortName}`, desc: "Thank you for contacting us.", url: "/thank-you/", robots: "noindex, nofollow" }) + page({ body: staticPage([{ name: "Home", href: "/" }, { name: "Thank You", href: "/thank-you/" }], "Thank You", `<p>${X(C.utility.thankYouText)}</p>${callBlock}`), bodyClass: "page" }), { indexable: false });
  write("404.html", head({ title: `Page Not Found | ${biz.shortName}`, desc: "The page you are looking for could not be found.", url: "/404.html", robots: "noindex, nofollow" }) + page({ body: staticPage([{ name: "Home", href: "/" }, { name: "Page Not Found", href: "/404.html" }], "Page Not Found", `<p>${X(C.utility.notFoundText)} <a href="/">Back to the homepage</a> or call us 24/7.</p>${callBlock}`), bodyClass: "error404" }));
}

/* ================= RUN ================= */
home(); servicePages(); areas(); C.campaigns.filter((c) => c.enabled !== false).forEach(lpPage); infoPages();

// Remove generated pages that are no longer produced (a town, service page or ad page that was switched off or
// deleted in the dashboard) so they stop being served. areas/, services/ and lp/ contain only generated pages.
const nowUrls = new Set(routes.map((r) => r.url));
let removed = 0;
const sweep = (dir) => {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) { sweep(rel); try { fs.rmdirSync(path.join(ROOT, rel)); } catch {} }
    else if (e.name === "index.html" && !nowUrls.has("/" + dir + "/")) { fs.rmSync(path.join(ROOT, rel)); removed++; }
  }
};
for (const d of ["areas", "services", "lp"]) if (fs.existsSync(path.join(ROOT, d))) sweep(d);

const sm = routes.filter((r) => r.indexable).map((r) => `  <url><loc>${biz.url}${r.url}</loc></url>`).join("\n");
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sm}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\n\nSitemap: ${biz.url}/sitemap.xml\n`);
write("search.json", JSON.stringify(routes.filter((r) => r.indexable && r.title).map((r) => ({ t: r.title, u: r.url }))));
write("data/route-inventory.json", JSON.stringify(routes.map(({ title, ...r }) => r), null, 1));
if (process.env.VERCEL_GIT_COMMIT_SHA) write("version.json", JSON.stringify({ sha: process.env.VERCEL_GIT_COMMIT_SHA, built: new Date().toISOString() }));
console.log(`built ${routes.length} routes (${routes.filter((r) => r.indexable).length} in sitemap)${removed ? `, removed ${removed} stale page(s)` : ""}`);
