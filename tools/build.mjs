#!/usr/bin/env node
// Static site generator (no dependencies):  node tools/build.mjs
// Design = the legacy Locksmith Express MK WordPress theme, reproduced exactly from data/legacy/*
// (mirrored by tools/mirror-legacy.mjs) and extended with city, state, area and ad landing pages.
import fs from "node:fs";
import path from "node:path";
import { biz, services, locations, faqData, campaigns, esc, write, ROOT } from "./lib.mjs";
import { towns, byState, groupByCounty, ISLAND_COUNTIES } from "./towns.mjs";

const LEG = (k) => JSON.parse(fs.readFileSync(path.join(ROOT, "data/legacy", k + ".json"), "utf8"));
const chrome = LEG("chrome");
const TEL = biz.phoneTel;
const PHONE = biz.phone;
const MA = locations.filter((l) => l.active && l.clientConfirmed && l.stateCode === "MA");
const cityUrl = (l) => `/areas/${l.state.toLowerCase()}/${l.slug}/`;
const TOWN = (st, slug) => towns.find((t) => t.st === st && t.slug === slug);
const FEAT_MA = MA.map((l) => TOWN("MA", l.slug)).filter(Boolean);
const FEAT_CT = ["enfield", "suffield", "somers", "windsor-locks", "east-windsor", "windsor", "east-granby", "granby", "stafford", "ellington", "hartford", "west-hartford", "manchester", "vernon", "simsbury", "bloomfield"].map((s) => TOWN("CT", s)).filter(Boolean);
const FEATURED = new Set([...FEAT_MA, ...FEAT_CT]);
const N_MA = byState("MA").length, N_CT = byState("CT").length;
const GBP = biz.googleReviewsUrl;
const routes = [];
const emit = (url, html, { indexable = true, kind = "page", file, title = "" } = {}) => {
  routes.push({ url, indexable, kind, title });
  write(file ?? path.join(url.replace(/^\//, ""), "index.html"), html);
};

/* ---------- one CSS bundle from the legacy theme (+ our small additions) ---------- */
const cssList = JSON.parse(fs.readFileSync(path.join(ROOT, "data/legacy/css.json"), "utf8")).filter((f) => f !== "all.min.css");
const bundle = [...cssList.map((f) => `/* ${f} */\n` + fs.readFileSync(path.join(ROOT, "css/legacy", f), "utf8")), "/* customizer */\n" + fs.readFileSync(path.join(ROOT, "css/legacy/customizer.css"), "utf8"), "/* site additions */\n" + fs.readFileSync(path.join(ROOT, "css/site.css"), "utf8")].join("\n\n");
write("css/theme.css", bundle);
const cssVer = Buffer.from(String(bundle.length)).toString("base64url").slice(0, 8);

/* ---------- text fixes applied to all legacy markup ---------- */
const fix = (h) => h
  .replace(/(?<!["'])tel:\+14134331135(?=\s*<\/a>)/g, PHONE)
  .replace(/Phone Numper/g, "Phone Number")
  .replace(/>westfield</g, ">Westfield<")
  .replace(/&#038;/g, "&amp;")
  .replace(/<img src="(\/assets\/legacy\/2026\/03\/[\w-]+_60dp_[\w-]+\.png)"/g, '<img src="$1" width="60" height="60"');

/* ---------- JSON-LD ---------- */
const localBusinessLd = () => ({
  "@context": "https://schema.org", "@type": "Locksmith", "@id": biz.url + "/#business", name: biz.name, alternateName: "Locksmith Express MK", url: biz.url,
  logo: biz.url + LOGO, image: biz.url + "/assets/legacy/2026/03/hero-Locksmith-Express-MK-1920x800.webp", telephone: "+1-413-433-1135", email: biz.email,
  description: "24/7 mobile locksmith serving every city and town in Massachusetts and Connecticut from our Springfield, MA base: lockouts, car keys, rekeying, lock changes, commercial and safe locksmith services.",
  openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "00:00", closes: "23:59" }],
  areaServed: [{ "@type": "State", name: "Massachusetts" }, { "@type": "State", name: "Connecticut" }],
  address: { "@type": "PostalAddress", addressLocality: "Springfield", addressRegion: "MA", addressCountry: "US" },
  sameAs: [GBP],
});
const crumbsLd = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: biz.url + it.href })) });
const faqLd = (items) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
const LOGO = "/assets/legacy/2026/03/cropped-cropped-logo-Locksmith-Express-mk.png";

/* ---------- <head> ---------- */
function head({ title, desc, url, robots = "index, follow, max-image-preview:large", jsonld = [], preload = "" }) {
  const t = biz.tracking;
  const gtag = t.ga4 || t.googleAds
    ? `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${t.ga4 ? `gtag('config','${t.ga4}');` : ""}${t.googleAds ? `gtag('config','${t.googleAds}');` : ""}addEventListener('load',function(){setTimeout(function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${t.ga4 || t.googleAds}';document.head.appendChild(s)},2000)})</script>`
    : "";
  const full = biz.url + url;
  return `<!doctype html>
<html lang="en-US">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta name="robots" content="${robots}">
  <link rel="canonical" href="${full}">
  <meta name="format-detection" content="telephone=yes">
  <meta name="theme-color" content="#2C3E50">
  <meta name="geo.region" content="US-MA">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Locksmith Express MK">
  <meta property="og:locale" content="en_US">
  <meta property="og:url" content="${full}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${biz.url}/assets/og-image.jpg">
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
</head>`;
}

/* ---------- header / footer (legacy markup) ---------- */
const NAV = { home: "/", residential: "/services/residential-locksmith/", commercial: "/services/commercial-locksmith/", automotive: "/services/automotive-locksmith/" };
function header(cur, { lp = false } = {}) {
  const topBar = `<div class="top-bar"><div class="container"><div class="top-bar-content">
  <div class="top-bar-left">
    <span class="top-bar-item tb-live"><span class="hero-live-dot" aria-hidden="true"></span><strong>24/7 Emergency Locksmith</strong></span>
    <span class="top-bar-item tb-areas"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><a href="/areas/">Serving every city &amp; town in Massachusetts &amp; Connecticut</a></span>
  </div>
  <div class="top-bar-right">
    <span class="top-bar-item phone"><i class="fas fa-phone" aria-hidden="true"></i><a href="tel:${TEL}" class="phone-link" data-track="phone_click" data-cta="topbar">${PHONE}</a></span>
    <span class="top-bar-item email"><i class="fas fa-envelope" aria-hidden="true"></i><a href="mailto:${biz.email}" class="email-link">${biz.email}</a></span>
  </div>
</div></div></div>`;
  let h = fix(chrome.header)
    .replace(/<div class="top-bar">[\s\S]*?(?=<div class="main-header">)/, topBar + "\n")
    .replace(/ current-menu-item current_page_item menu-item-home/, " menu-item-home")
    .replace(/ aria-current="page"/g, "")
    .replace(/href="\/" class="custom-logo-link"/, 'href="/" class="custom-logo-link" aria-label="Locksmith Express MK home"')
    .replace(/<a href="mailto:[^"]*" class="email-link">[^<]*<\/a>/, `<a href="mailto:${biz.email}" class="email-link">${biz.email}</a>`)
    .replace(/<a href="tel:\+14134331135" class="phone-link">/g, `<a href="tel:${TEL}" class="phone-link" data-track="phone_click" data-cta="topbar">`)
    .replace(/<a href="tel:\+14134331135" class="btn btn-primary">/, `<a href="tel:${TEL}" class="btn btn-primary" data-track="phone_click" data-cta="header">`);
  const areasMenu = `<li class="menu-item menu-item-has-children menu-item-areas"><a href="/areas/">Service Areas</a><ul class="sub-menu"><li class="menu-item menu-all"><a href="/areas/massachusetts/">All ${N_MA} Massachusetts towns &rarr;</a></li><li class="menu-item menu-all"><a href="/areas/connecticut/">All ${N_CT} Connecticut towns &rarr;</a></li>${FEAT_MA.map((t) => `<li class="menu-item"><a href="${t.url}">${esc(t.city)}, MA</a></li>`).join("")}${FEAT_CT.slice(0, 4).map((t) => `<li class="menu-item"><a href="${t.url}">${esc(t.city)}, CT</a></li>`).join("")}</ul></li>`;
  h = h.replace(/<\/ul>(\s*<\/div>\s*<\/nav>)/, `${areasMenu}</ul>$1`)
    .replace(/(class="btn btn-primary" data-track="phone_click" data-cta="header">)\s*Contact Us\s*/, `$1<i class="fas fa-phone-alt" aria-hidden="true"></i> <span>${PHONE}</span>`);
  if (cur === "areas") h = h.replace('menu-item-areas"', 'menu-item-areas current-menu-item"');
  if (cur === "contact") h = h.replace('menu-item-contact"', 'menu-item-contact current-menu-item"');
  if (cur && NAV[cur]) {
    const href = NAV[cur];
    h = h.replace(new RegExp(`(<li id="menu-item-\\d+" class="[^"]*)("><a href="${href.replace(/\//g, "\\/")}")`), `$1 current-menu-item$2 aria-current="page"`);
  }
  if (lp) h = h.replace(/<nav id="site-navigation"[\s\S]*?<\/nav><!-- #site-navigation -->/, "").replace(/<button class="header-search-toggle"[\s\S]*?<\/button>/, "");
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
</div>
<div class="floating-cta-wrap floating-cta-split" id="floatingCta">
  <a href="tel:${TEL}" class="floating-cta-btn" style="background:#FF6B35;color:#ffffff;" aria-label="Call Us Now" data-track="phone_click" data-cta="floating-bar"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call Now<span class="fc-long"> - 24/7</span></span></a>
  <a href="/contact/" class="floating-cta-btn floating-cta-quote" data-quote data-track="quote_cta" data-cta="floating-bar"><i class="fas fa-file-signature" aria-hidden="true"></i><span>Free Quote</span></a>
</div>`;
}
const FOOT_SERVICES = [["/services/lockout-service/", "Lockout Service"], ["/services/residential-locksmith/", "Residential Locksmith"], ["/services/commercial-locksmith/", "Commercial Locksmith"], ["/services/automotive-locksmith/", "Automotive Locksmith"], ["/services/car-key-programming/", "Car Key Programming"], ["/services/lock-rekey-service/", "Lock Rekey Service"], ["/services/lock-change-service/", "Lock Change Service"], ["/services/safe-locksmith/", "Safe Locksmith"]];
function footer({ lp = false } = {}) {
  const qb = fix(chrome.quickbar).replace(/<a href="mailto:[^"]*" class="email-link">[^<]*<\/a>/, `<a href="mailto:${biz.email}" class="email-link">${biz.email}</a>`);
  const ft = fix(chrome.footer)
    .replace(/<a href="mailto:[^"]*" class="email-link">[^<]*<\/a>/, `<a href="mailto:${biz.email}" class="email-link">${biz.email}</a>`)
    .replace(/ aria-current="page"/g, "")
    .replace(/&copy; \d{4}/, `&copy; ${new Date().getFullYear()}`)
    .replace(/footer-cols-2/, lp ? "footer-cols-2" : "footer-cols-4").replace(/footer-grid footer-grid-2/, lp ? "footer-grid footer-grid-2" : "footer-grid footer-grid-4")
    .replace(/(<div class="footer-col footer-col-contact">)/, lp ? "$1" : `<div class="footer-col footer-col-links"><h3 class="footer-widget-title"><span>Our Services</span></h3><ul class="footer-links">${FOOT_SERVICES.map(([u, n]) => `<li><a href="${u}">${n}</a></li>`).join("")}<li><a href="/services/">All services &rarr;</a></li></ul></div>
<div class="footer-col footer-col-links"><h3 class="footer-widget-title"><span>Service Areas</span></h3><ul class="footer-links">${FEAT_MA.slice(0, 5).map((t) => `<li><a href="${t.url}">${esc(t.city)}, MA</a></li>`).join("")}${FEAT_CT.slice(0, 3).map((t) => `<li><a href="${t.url}">${esc(t.city)}, CT</a></li>`).join("")}<li><a href="/areas/massachusetts/">All Massachusetts towns &rarr;</a></li><li><a href="/areas/connecticut/">All Connecticut towns &rarr;</a></li></ul></div>
$1`)
    .replace(/<div class="footer-bottom-right">\s*<\/div>/, `<div class="footer-bottom-right"><a href="/privacy-policy/">Privacy Policy</a><a href="/terms-of-service/">Terms of Service</a>${lp ? "" : '<a href="/areas/">Areas We Serve</a><a href="/faq/">FAQ</a><a href="/contact/">Contact</a>'}</div>`);
  const ft2 = ft.replace(/(<div class="footer-badge mb-3">[\s\S]*?<\/div>)/, `$1<a class="footer-gbp" href="${GBP}" target="_blank" rel="noopener" data-track="google_profile_click" data-cta="footer">${GOOGLE_G}<span><small>Find us on</small>Google</span></a>`);
  return (lp ? "" : qb) + ft2;
}
function page({ cur = "", body, bodyClass = "", lp = false }) {
  return `<body class="${bodyClass} wp-custom-logo ltr">
<div id="page" class="site">
<a class="skip-link screen-reader-text" href="#primary">Skip to content</a>
${header(cur, { lp })}
${body}
${footer({ lp })}
</div>
<script src="/js/site.js" defer></script>
<script src="https://api.255adv.com/js/external-tracking.js" data-tracking-id="tk_ca63af770b3a4822be157439b6ece8fc"></script>
</body>
</html>`;
}

/* ---------- quote form (Contact Form 7 markup so the theme styles it identically) ---------- */
let formN = 0;
function cf7Form({ service = "General Request", city = "", state = "", source = "", kind = "general", name = "Quote Request", btn = "Submit" } = {}) {
  const p = `f${++formN}`;
  const f = (label, nm, attrs, tag = "input") => `<p class="field"><label for="${p}-${nm}"> ${label}<br><span class="wpcf7-form-control-wrap">${tag === "textarea" ? `<textarea class="wpcf7-form-control wpcf7-textarea" id="${p}-${nm}" name="${nm}" ${attrs}></textarea>` : `<input class="wpcf7-form-control wpcf7-text" id="${p}-${nm}" name="${nm}" ${attrs}>`}</span></label><span class="err" id="${p}-${nm}-err" role="alert"></span></p>`;
  return `<div class="wpcf7 lead-wrap" id="quote-${p}">
<form class="wpcf7-form lead-form" data-form-name="${esc(name)}" data-city="${esc(city)}" data-state="${esc(state)}" data-source="${esc(source)}" novalidate>
${f("Name", "full_name", 'type="text" autocomplete="name" maxlength="80" required')}
${f("Email", "email", 'type="email" autocomplete="email" maxlength="120"')}
${f("Phone Number", "phone", 'type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required')}
${f("Zip Code", "zip", 'type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" required')}
${kind === "carkey" ? f("Vehicle Year", "vehicle_year", 'type="text" inputmode="numeric" maxlength="4"') + f("Vehicle Make", "vehicle_make", 'type="text" maxlength="40"') + f("Vehicle Model", "vehicle_model", 'type="text" maxlength="40"') : ""}
${f("How Can We Help?", "message", 'cols="40" rows="10" maxlength="2000"', "textarea")}
<input type="hidden" name="service" value="${esc(service)}">
<input class="hp" type="text" name="company_website" tabindex="-1" autocomplete="off" aria-hidden="true">
<p class="consent"><label><input type="checkbox" name="sms_consent" value="yes"><span>I agree to receive calls and text messages from Locksmith Express MK about my request. Msg &amp; data rates may apply. Reply STOP to opt out. <a href="/privacy-policy/">Privacy Policy</a></span></label></p>
<p><input class="wpcf7-form-control wpcf7-submit" type="submit" value="${esc(btn)}"></p>
<p class="form-status" role="status" aria-live="polite"></p>
</form>
<div class="form-success" role="status" aria-live="polite" hidden tabindex="-1"><i class="fas fa-check-circle" aria-hidden="true"></i><h4>Request received<span class="success-name"></span>!</h4><p>Thank you. Our team will contact you shortly. Locked out right now? Call us directly.</p><a class="hero-btn hero-btn-primary" href="tel:${TEL}" data-track="phone_click" data-cta="form-success"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${PHONE}</span></a></div>
</div>`;
}
const swapForms = (html, opts) => html.replace(/<div class="wpcf7 no-js"[\s\S]*?<\/form>\s*<\/div>/g, () => cf7Form(opts));

/* ---------- legacy homepage sections, reused across pages ---------- */
const HOME = fix(LEG("home").main);
const sec = (cls) => (HOME.match(new RegExp(`<section class="${cls}[^"]*"[\\s\\S]*?</section>`)) || [""])[0];
const SERVICES_SEC = sec("services-section");
const ABOUT_SEC = sec("about-section");
const WHY_SEC = sec("why-section");
const HOW_SEC = (HOME.match(/<section id="how-it-works"[\s\S]*?<\/section>/) || [""])[0];
const STATS_SEC = sec("s-stats-section").replace(/<span class="s-stat-counter" data-target="(\d+)">0<\/span>/g, '<span class="s-stat-counter" data-target="$1">$1</span>');
const TESTI_SEC = sec("testimonials-section");
const LEGACY_FAQS = [...HOME.matchAll(/<span>([^<]+)<\/span>\s*<i class="fas fa-chevron-down"[^>]*><\/i>\s*<\/button>\s*<div class="faq-answer" hidden>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => ({ q: m[1].trim(), a: m[2].trim() }));

const EMERGENCY = `<section class="emergency-band"><div class="container emergency-inner">
  <div class="emergency-icon"><i class="fas fa-key" aria-hidden="true"></i></div>
  <div class="emergency-text"><span class="emergency-kicker">24/7 Emergency Locksmith</span><h2>Locked out right now? We&rsquo;re on our way.</h2><p>Home, car or business &mdash; call and a technician will get you back inside fast, any hour of the day or night.</p></div>
  <div class="emergency-actions"><a href="tel:${TEL}" class="emergency-call" data-track="phone_click" data-cta="emergency-band"><i class="fas fa-phone-alt" aria-hidden="true"></i><span><small>Tap to call 24/7</small>${PHONE}</span></a><a href="/contact/" class="emergency-quote" data-quote data-track="quote_cta" data-cta="emergency-band">Get a Free Quote <i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>
</div></section>`;
function heroSection({ h1, sub, features = ["24/7 Availability", "Licensed &amp; Certified", "Fast Response"], form, formTitle = "Get a Free Quote", badge = "Technicians available 24/7 &middot; Massachusetts &amp; Connecticut", crumbs = null }) {
  return `<section class="hero-section" style="background-image: url(/assets/legacy/2026/03/hero-Locksmith-Express-MK-1920x800.webp);">
  <div class="hero-overlay" style="background: rgba(44, 62, 80, 0.85);"></div>
  <div class="container"><div class="hero-content">
    <div class="hero-text">
      ${crumbs ? `<nav class="hero-crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${c.href}">${esc(c.name)}</a>`)).join('<i class="fas fa-chevron-right" aria-hidden="true"></i>')}</nav>` : ""}
      <span class="hero-live"><span class="hero-live-dot" aria-hidden="true"></span>${badge}</span>
      <h1 class="hero-title">${h1}</h1>
      <p class="hero-subtitle">${sub}</p>
      <ul class="hero-features">${features.map((f) => `<li class="hero-feature"><i class="fas fa-check-circle" aria-hidden="true"></i><span>${f}</span></li>`).join("")}</ul>
      <div class="hero-cta-buttons">
        <a href="tel:${TEL}" class="hero-btn hero-btn-primary" data-track="phone_click" data-cta="hero"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${PHONE}</span></a>
        <a href="#services" class="hero-btn hero-btn-secondary"><span>Our Services</span><i class="fas fa-arrow-right" aria-hidden="true"></i></a>
      </div>
    </div>
    <div class="hero-form"><h2 class="form-title">${formTitle}</h2>${form}</div>
  </div></div>
  <div class="hero-shapes"><div class="hero-shape hero-shape-1"></div><div class="hero-shape hero-shape-2"></div><div class="hero-shape hero-shape-3"></div></div>
</section>`;
}
const sectionHeader = (sub, title, desc = "") => `<div class="section-header text-center"><span class="section-subtitle">${sub}</span><h2 class="section-title">${title}</h2>${desc ? `<p class="section-description">${desc}</p>` : ""}</div>`;
function faqSection(items, { sub = "FAQ", title = "Frequently Asked Questions" } = {}) {
  return `<section class="faq-section"><div class="container">${sectionHeader(sub, title)}<div class="faq-container">${items.map((f) => `<div class="faq-item"><button class="faq-question" aria-expanded="false"><span>${esc(f.q)}</span><i class="fas fa-chevron-down" aria-hidden="true"></i></button><div class="faq-answer" hidden><p>${esc(f.a)}</p></div></div>`).join("")}</div></div></section>`;
}
const GOOGLE_G = `<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
const townCard = (t, badge = "24/7 Available") => `<a class="location-card" href="${t.url}" style="background-color: rgba(255, 255, 255, 0.05);" data-track="location_page_click" data-city="${esc(t.city)}" data-state="${t.st}"><span class="location-name">${esc(t.city)}</span><span class="location-badge"><i class="fas fa-circle"></i> ${badge}</span></a>`;
function coverageSection(blocks, { sub = "Areas We Serve", title = "Service Coverage", extra = "", id = "coverage" } = {}) {
  return `<section class="service-coverage-section section-padding"${id ? ` id="${id}"` : ""}><div class="container">
  <div class="section-header text-center mb-5"><span class="subtitle">${sub}</span><h2 class="title h1">${title}</h2></div>
  <div class="coverage-grid states-count-${blocks.length}">${blocks.map((b) => `<div class="coverage-state-block"><h3 class="state-title text-center mb-4">${b.state}</h3>
  <div class="locations-grid">${b.list.map((t) => townCard(t, b.badge ? b.badge(t) : undefined)).join("")}</div>${b.more ? `<a class="coverage-more" href="${b.more.href}">${b.more.label} <i class="fas fa-arrow-right" aria-hidden="true"></i></a>` : ""}</div>`).join("")}</div>${extra}
  </div></section>`;
}
const TICKER = (() => { const items = [...FEAT_MA, ...FEAT_CT].map((t) => `<a href="${t.url}">${esc(t.city)}, ${t.st}</a>`).join('<i class="fas fa-key" aria-hidden="true"></i>'); return `<div class="town-ticker" aria-label="Towns we serve"><span class="tt-label"><i class="fas fa-map-marker-alt" aria-hidden="true"></i>Now serving</span><div class="tt-viewport"><div class="tt-track">${items}<i class="fas fa-key" aria-hidden="true"></i><span aria-hidden="true">${items.replace(/<a /g, '<a tabindex="-1" ')}</span><i class="fas fa-key" aria-hidden="true"></i></div></div><a class="tt-all" href="/areas/">All ${N_MA + N_CT} towns <i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>`; })();
const homeCoverage = (opts = {}) => coverageSection([{ state: "Massachusetts", list: FEAT_MA, more: { href: "/areas/massachusetts/", label: `View all ${N_MA} Massachusetts cities &amp; towns` } }, { state: "Connecticut", list: FEAT_CT, more: { href: "/areas/connecticut/", label: `View all ${N_CT} Connecticut towns` } }], opts);
// Map data: every town (Census 2023 internal points). Markers are service areas, not office locations.
write("assets/towns.json", JSON.stringify(towns.map((t) => ({ n: `${t.city}, ${t.st}`, u: t.url, c: [+t.c[0].toFixed(4), +t.c[1].toFixed(4)], f: FEATURED.has(t) ? 1 : 0 }))));
function mapSection({ focus = "", sub = "SERVICE AREA MAP", title = "Where We Work", desc = `Mobile locksmith service across all ${N_MA + N_CT} cities and towns in Massachusetts and Connecticut. Tap a dot to open that town&rsquo;s page.` } = {}) {
  return `<section class="service-map-section section-padding"${focus ? "" : ' id="service-map"'}><div class="container">
  ${sectionHeader(sub, title, desc)}
  <div class="svc-map-card"><span class="svc-map-badge">Service areas, not office locations</span>
  <div class="svc-map" id="svcMap" data-src="/assets/towns.json"${focus ? ` data-focus="${focus}"` : ""} role="region" aria-label="Map of Locksmith Express MK service areas">
    <noscript><p class="svc-map-fallback">We serve every city and town in Massachusetts and Connecticut. <a href="/areas/">See all service areas</a>.</p></noscript>
  </div></div>
  <p class="svc-map-note">Locksmith Express MK is a mobile, service-area business based in the Springfield area &mdash; call <a href="tel:${TEL}" data-track="phone_click" data-cta="map">${PHONE}</a> to confirm availability and an arrival estimate for your exact location.</p>
  </div></section>`;
}
function townDirectory(list, { sub, title, desc, showState = false, collapsed = false } = {}) {
  return `<section class="town-directory section-padding${collapsed ? " is-collapsed" : ""}" id="all-towns"><div class="container">
  ${sectionHeader(sub, title, desc)}
  <div class="town-finder"><i class="fas fa-search" aria-hidden="true"></i><input type="search" data-town-filter placeholder="Type your city or town&hellip;" aria-label="Find your city or town" autocomplete="off"><span class="town-count" data-town-count>${list.length} towns</span></div>
  <div class="county-grid">${groupByCounty(list).map(([county, ts]) => `<div class="county-card" data-county><h3>${esc(county)}${showState ? `, ${ts[0].st}` : ""} <span>${ts.length}</span></h3><ul>${ts.map((t) => `<li><a href="${t.url}">${esc(t.city)}</a></li>`).join("")}</ul></div>`).join("")}</div>
  ${collapsed ? `<div class="town-expand"><button type="button" class="town-expand-btn" data-town-expand aria-expanded="false"><span>Show all ${list.length} towns</span> <i class="fas fa-chevron-down" aria-hidden="true"></i></button></div>` : ""}
  <p class="town-empty" data-town-empty hidden>We couldn&rsquo;t find that town &mdash; call <a href="tel:${TEL}">${PHONE}</a> and we&rsquo;ll confirm coverage for your address.</p>
  </div></section>`;
}
const GBP_SEC = `<section class="gbp-section"><div class="container"><div class="gbp-card">
  <div class="gbp-logo">${GOOGLE_G}</div>
  <div class="gbp-text"><span class="section-subtitle">GOOGLE BUSINESS PROFILE</span><h2>Find Locksmith Express MK on Google</h2><p>See our profile, hours, photos and customer reviews on Google. If we&rsquo;ve helped you, a quick review helps your neighbors find a locksmith they can trust.</p></div>
  <div class="gbp-actions"><a class="gbp-btn" href="${GBP}" target="_blank" rel="noopener" data-track="google_profile_click" data-cta="gbp-section">${GOOGLE_G}<span>View us on Google</span></a><a class="gbp-btn gbp-btn-ghost" href="${GBP}" target="_blank" rel="noopener" data-track="google_review_click" data-cta="gbp-section"><i class="fas fa-star" aria-hidden="true"></i><span>Leave a Review</span></a></div>
</div></div></section>`;
function pageHero(title, crumbs) {
  return `<div class="page-hero-wrap page-hero-wrap--plain"><div class="container"><div class="page-hero-inner">
  <nav class="page-breadcrumb" aria-label="Breadcrumb"><a href="/"><i class="fas fa-home" aria-hidden="true"></i> Home</a>${crumbs.slice(1, -1).map((c) => ` <i class="fas fa-chevron-right" aria-hidden="true"></i> <a href="${c.href}">${esc(c.name)}</a>`).join("")} <i class="fas fa-chevron-right" aria-hidden="true"></i> <span aria-current="page">${esc(crumbs.at(-1).name)}</span></nav>
  <h1 class="page-hero-title">${title}</h1></div></div></div>`;
}
const staticPage = (crumbs, title, content) => `<main id="primary" class="site-main static-page" role="main">${pageHero(title, crumbs)}
<div class="page-body"><div class="container"><div class="page-layout"><article class="page-content-area"><div class="page-entry-content">${content}</div></article></div></div></div></main>`;

/* ================= HOME ================= */
function home() {
  let main = HOME
    .replace(/<div class="wpcf7 no-js"[\s\S]*?<\/form>\s*<\/div>/, cf7Form({ source: "/", name: "Homepage Quote" }))
    .replace(/<h3 class="form-title">/, '<h2 class="form-title">').replace(/(Get a Free Quote\s*)<\/h3>/, "$1</h2>")
    .replace(/<section class="blog-section[\s\S]*?<\/section>/, "")
    .replace(/(<div class="hero-text">)/, `$1\n${'<span class="hero-live"><span class="hero-live-dot" aria-hidden="true"></span>Technicians available 24/7 &middot; Massachusetts &amp; Connecticut</span>'}`)
    .replace(/<span>Get Free Quote<\/span>/, `<span>Call ${PHONE}</span>`)
    .replace(/<section class="testimonials-section">/, `${EMERGENCY}<section class="testimonials-section">`)
    .replace(/<section class="s-stats-section[\s\S]*?<\/section>/, STATS_SEC)
    .replace(/<a href="tel:\+14134331135" class="hero-btn hero-btn-primary">/, `<a href="tel:${TEL}" class="hero-btn hero-btn-primary" data-track="phone_click" data-cta="hero">`)
    .replace(/<a href="tel:\+14134331135" class="about-btn">/, `<a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="about">`);
  main = main.replace(/(<\/section>)(\s*<section class="services-section")/, `$1${TICKER}$2`).replace(/<section class="service-coverage-section[\s\S]*?<\/section>/, homeCoverage() + townDirectory(towns, { sub: `ALL ${N_MA + N_CT} CITIES &amp; TOWNS`, title: "Every City &amp; Town We Serve", desc: "Locksmith Express MK covers all of Massachusetts and Connecticut. Type your town to find your local locksmith page.", showState: true, collapsed: true }) + mapSection()).replace(/(<section class="testimonials-section">[\s\S]*?<\/section>)/, `$1${GBP_SEC}`);
  const html = head({ title: "24/7 Locksmith in Massachusetts & Connecticut | Springfield, MA | Locksmith Express MK", desc: "Locked out? Need a key replacement? Locksmith Express MK provides 24/7 mobile residential, commercial and automotive locksmith service across Massachusetts and Connecticut from our Springfield, MA base. Call (413) 433-1135.", url: "/", jsonld: [localBusinessLd(), { "@context": "https://schema.org", "@type": "WebSite", "@id": biz.url + "/#website", url: biz.url, name: "Locksmith Express MK" }, faqLd(LEGACY_FAQS)], preload: `<link rel="preload" as="image" href="/assets/legacy/2026/03/hero-Locksmith-Express-MK-1920x800.webp" fetchpriority="high">` });
  emit("/", html + page({ cur: "home", body: main, bodyClass: "home" }), { file: "index.html", title: "Home" });
}

/* ================= SERVICES ================= */
const SVC_META = Object.fromEntries(services.map((s) => [s.slug, s]));
const LEGACY_SERVICES = ["residential-locksmith", "commercial-locksmith", "automotive-locksmith", "safe-locksmith", "lockout-service", "lock-change-service", "keypad-installation", "lock-rekey-service", "car-key-programming", "chevrolet-gmc-cadillac-buick-locksmith", "ford-lincoln-locksmith", "honda-acura-locksmith", "hyundai-kia-locksmith", "jeep-dodge-chrysler-ram-locksmith", "mazda-mitsubishi-locksmith", "nissan-infiniti-locksmith"];
const decodeT = (s) => s.replace(/&amp;/g, "&").replace(/&#0?38;/g, "&");
function servicePages() {
  for (const slug of LEGACY_SERVICES) {
    const L = LEG(slug);
    const url = `/services/${slug}/`;
    const name = decodeT((L.main.match(/<h1 class="service-hero-title">\s*([\s\S]*?)\s*<\/h1>/) || [])[1] || slug).replace(/\s+/g, " ").trim();
    const nice = name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
    const main = swapForms(fix(L.main), { service: nice, source: url, name: `${nice} Quote` })
      .replace(/<a href="tel:\+14134331135" class="btn-primary-call">/, `<a href="tel:${TEL}" class="btn-primary-call" data-track="phone_click" data-cta="service-hero">`)
      .replace(/<a href="tel:\+14134331135" class="btn-sidebar-call">/, `<a href="tel:${TEL}" class="btn-sidebar-call" data-track="phone_click" data-cta="service-sidebar">`)
      .replace(/>SAFE LOCKSMITH</g, ">Safe Locksmith<");
    const m = SVC_META[slug];
    const faqs = [...main.matchAll(/<summary>\s*<span>([\s\S]*?)<\/span>[\s\S]*?<div class="faq-answer">\s*<p>([\s\S]*?)<\/p>/g)].map((x) => ({ q: decodeT(x[1].trim()), a: decodeT(x[2].replace(/<[^>]+>/g, "").trim()) }));
    const crumbs = [{ name: "Home", href: "/" }, { name: "Our Services", href: "/services/" }, { name: nice, href: url }];
    const title = m ? m.metaTitle : `${decodeT(L.title).replace(/\s*-\s*Locksmith Express MK$/, "")} | Locksmith Express MK`;
    const desc = m ? m.metaDesc : (L.desc || `${nice} from Locksmith Express MK — 24/7 mobile automotive locksmith service across Massachusetts and Connecticut. Call (413) 433-1135.`);
    const cur = { "residential-locksmith": "residential", "commercial-locksmith": "commercial", "automotive-locksmith": "automotive" }[slug] || "";
    emit(url, head({ title, desc, url, jsonld: [crumbsLd(crumbs), { "@context": "https://schema.org", "@type": "Service", name: nice, serviceType: nice, provider: { "@id": biz.url + "/#business" }, areaServed: [{ "@type": "State", name: "Massachusetts" }, { "@type": "State", name: "Connecticut" }] }, ...(faqs.length ? [faqLd(faqs)] : [])] }) + page({ cur, body: main, bodyClass: "single single-service" }), { title: nice });
  }
  // archive
  const more = (fix(LEG("services-2").main).match(/<article id="post-\d+" class="service-card[\s\S]*?<\/article>/g) || []).join("\n");
  const A = fix(LEG("services").main).replace(/<nav class="navigation pagination"[\s\S]*?<\/nav>/, "").replace(/(<article id="post-\d+" class="service-card[\s\S]*<\/article>)/, `$1\n${more}`).replace(/<main id="primary" class="site-main service-archive-page" role="main">/, `<main id="primary" class="site-main service-archive-page" role="main">${pageHero("Our Services", [{ name: "Home", href: "/" }, { name: "Our Services", href: "/services/" }])}`).replace(/>SAFE LOCKSMITH</g, ">Safe Locksmith<");
  const crumbs = [{ name: "Home", href: "/" }, { name: "Our Services", href: "/services/" }];
  emit("/services/", head({ title: "Locksmith Services | Residential, Commercial & Automotive | Locksmith Express MK", desc: "All locksmith services from Locksmith Express MK: residential, commercial, automotive, lockouts, lock change, rekeying, keypad, safe, car key programming and vehicle-brand key services.", url: "/services/", jsonld: [crumbsLd(crumbs)] }) + page({ body: A, bodyClass: "archive post-type-archive" }), { title: "Our Services" });
}

/* ================= AREAS ================= */
function areas() {
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }];
  const body = `<main id="primary" class="site-main homepage" role="main">${pageHero("Areas We Serve", crumbs)}
${homeCoverage({ sub: "Massachusetts &amp; Connecticut", title: "Popular Service Areas" })}
${townDirectory(towns, { sub: `ALL ${N_MA + N_CT} CITIES &amp; TOWNS`, title: "Find Your Town", desc: "We provide mobile locksmith service in every city and town in Massachusetts and Connecticut. Search for yours below.", showState: true })}
${mapSection()}${EMERGENCY}${GBP_SEC}</main>`;
  emit("/areas/", head({ title: "Areas We Serve | Every Town in MA & CT | Locksmith Express MK", desc: `Locksmith Express MK provides 24/7 mobile locksmith service in all ${N_MA} Massachusetts cities and towns and all ${N_CT} Connecticut towns. Find your town or call (413) 433-1135.`, url: "/areas/", jsonld: [crumbsLd(crumbs)] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: "Areas We Serve" });
  statePage("MA"); statePage("CT");
  for (const t of towns) townPage(t);
}

function statePage(st) {
  const ma = st === "MA", name = ma ? "Massachusetts" : "Connecticut", url = `/areas/${name.toLowerCase()}/`, list = byState(st), feat = ma ? FEAT_MA : FEAT_CT;
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }, { name, href: url }];
  const faqs = [
    { q: `Which ${name} towns do you serve?`, a: `We provide mobile locksmith service in all ${list.length} ${ma ? "cities and towns" : "towns"} in ${name}. Find your town on this page, or call (413) 433-1135 to confirm availability for your address.` },
    { q: `How quickly can you reach me in ${name}?`, a: `We are based in the Springfield, MA area. Arrival time depends on distance, traffic and technician availability — communities near Springfield are usually fastest. Call for an estimated arrival time.` },
    faqData.items["247"], faqData.items.ownership,
  ];
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ crumbs, badge: `Serving all ${list.length} ${name} ${ma ? "cities &amp; towns" : "towns"}`, h1: `24/7 Locksmith Services in ${name}`, sub: `Locked out? Need a key replacement? Locksmith Express MK provides mobile residential, commercial and automotive locksmith help in every ${ma ? "city and town" : "town"} in ${name}, 24 hours a day.`, form: cf7Form({ state: st, source: url, name: `${name} Quote` }) })}
${coverageSection([{ state: name, list: feat, more: { href: "#all-towns", label: `See all ${list.length} ${ma ? "cities &amp; towns" : "towns"}` } }], { sub: "Popular Areas", title: `Popular ${name} Service Areas` })}
${townDirectory(list, { sub: `ALL ${list.length} ${name.toUpperCase()} ${ma ? "CITIES &amp; TOWNS" : "TOWNS"}`, title: "Find Your Town", desc: `Every ${ma ? "city and town" : "town"} in ${name}, grouped by ${ma ? "county" : "planning region"}. Tap yours for local service details.` })}
${mapSection()}${SERVICES_SEC}${EMERGENCY}${faqSection(faqs, { title: `${name} Locksmith FAQ` })}</main>`;
  emit(url, head({ title: `24/7 Locksmith in ${name} | All ${list.length} ${ma ? "Cities & Towns" : "Towns"} | Locksmith Express MK`, desc: `Mobile residential, commercial and automotive locksmith service in every ${ma ? "city and town" : "town"} in ${name}, 24/7. Find your town or call (413) 433-1135.`, url, jsonld: [crumbsLd(crumbs), faqLd(faqs)] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: name });
}

const NEEDS = ["Home and apartment lockouts", "Car lockouts and lost car keys", "Rekeying locks after a move", "Lock changes and deadbolt installs", "Business lock repair and master keys", "Keypad and smart lock installation", "Broken key extraction", "Safe opening and repair"];
const TOWN_IMGS = ["lockout-service", "Residencial", "automotive-locksmith", "lock-changing", "re-key", "key-pad-install", "commercial", "car-key-programming"];
const hashOf = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function distanceLine(t) {
  if (ISLAND_COUNTIES.includes(t.county)) return `${t.city} is an island community about ${t.dist} miles ${t.dir} of our Springfield-area base, so service needs to be arranged in advance &mdash; call us to plan your visit.`;
  if (t.dist <= 6) return `${t.city} is right next to our Springfield-area base, which makes it one of our fastest-response areas.`;
  if (t.dist <= 30) return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base, well within our regular service range.`;
  if (t.dist <= 70) return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base &mdash; call and we&rsquo;ll give you an arrival estimate before we head out.`;
  return `${t.city} is about ${t.dist} miles ${t.dir} of our Springfield-area base, so please call first to confirm availability and timing for your address.`;
}
function townPage(t) {
  const rich = t.st === "MA" ? locations.find((l) => l.active && l.stateCode === "MA" && l.slug === t.slug) : null;
  const url = t.url, place = `${t.city}, ${t.st}`, h = hashOf(t.st + t.slug);
  const crumbs = [{ name: "Home", href: "/" }, { name: "Areas We Serve", href: "/areas/" }, { name: t.state, href: `/areas/${t.state.toLowerCase()}/` }, { name: place, href: url }];
  const needs = rich ? rich.needs.slice(0, 4) : [0, 1, 2, 3].map((i) => NEEDS[(h + i * 3) % NEEDS.length]);
  const img = TOWN_IMGS[h % TOWN_IMGS.length];
  const nearTxt = t.near.slice(0, 5).map((n) => n.t.city).join(", ");
  const intro = rich ? esc(rich.localDescription) : `${esc(t.city)} is a ${t.kind} in ${esc(t.county)}, ${t.state}, in ${esc(t.region)}. Locksmith Express MK is a mobile locksmith &mdash; we come to your home, business or vehicle in ${esc(t.city)} for lockouts, rekeying, lock changes, car keys and security upgrades.`;
  const faqs = [
    ...(rich ? [rich.localFaq] : []),
    { q: `Do you provide locksmith service in ${place}?`, a: `Yes. Locksmith Express MK provides 24/7 mobile locksmith service in ${t.city}, ${t.state}. ${distanceLine(t).replace(/&mdash;/g, "—").replace(/&rsquo;/g, "’")}` },
    { q: `What locksmith services are available in ${t.city}?`, a: `Home, car and business lockouts, lock rekeying, lock changes and repairs, deadbolt and keypad installation, car key replacement and programming, broken key extraction and safe service.` },
    { q: `Which towns near ${t.city} do you also serve?`, a: `We also serve nearby ${nearTxt} — and every other city and town in Massachusetts and Connecticut.` },
    faqData.items["247"], faqData.items.ownership,
  ];
  const facts = [["fas fa-map-marker-alt", t.state === "Connecticut" ? "Region" : "County", esc(t.county.replace(" Planning Region", ""))], ["fas fa-route", "From Springfield", t.dist <= 6 ? "Next door" : `~${t.dist} mi ${t.dir}`], ["fas fa-clock", "Availability", "24/7, every day"], ["fas fa-truck", "Service type", "Mobile &mdash; we come to you"]];
  const local = `<section class="about-section section-padding" id="about"><div class="container">
  ${sectionHeader(`${esc(t.city.toUpperCase())}, ${t.state.toUpperCase()}`, `Your Local Locksmith in ${esc(t.city)}`)}
  <div class="town-facts">${facts.map(([i, k, v]) => `<div class="town-fact"><i class="${i}" aria-hidden="true"></i><div><small>${k}</small><strong>${v}</strong></div></div>`).join("")}</div>
  <div class="about-content-grid">
    <div class="about-image-wrapper"><div class="about-image-container"><img width="1024" height="683" src="/assets/legacy/2024/11/${img}-1024x683.webp" class="about-image" alt="Mobile locksmith service in ${esc(place)}" loading="lazy" decoding="async"><div class="about-badge"><div class="badge-content"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>24/7</span><span>Service</span></div></div></div></div>
    <div class="about-text-wrapper"><p class="about-description">Mobile Locksmith Service in ${esc(place)}</p><p class="about-extra-text">${intro}</p><p class="about-extra-text">${distanceLine(t)}</p>
      <div class="about-features-grid">${needs.map((n) => `<div class="about-feature-item"><div class="feature-icon"><i class="fas fa-check" aria-hidden="true"></i></div><span class="feature-text">${esc(n)}</span></div>`).join("")}</div>
      <div class="about-cta"><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="town-about"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${PHONE}</span></a></div></div>
  </div></div></section>`;
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ crumbs, badge: `Technicians available 24/7 &middot; Serving ${esc(place)}`, h1: `Locksmith in ${esc(place)} &mdash; We&rsquo;ve Got You Covered!`, sub: `Locked out? Need a key replacement? Locksmith Express MK provides 24/7 mobile locksmith help for homes, businesses and vehicles in ${esc(t.city)}, ${t.state}.`, form: cf7Form({ city: t.city, state: t.st, source: url, name: `${t.city} Quote` }) })}
${SERVICES_SEC.replace(/<h2 class="section-title">[\s\S]*?<\/h2>/, `<h2 class="section-title">Locksmith Services in ${esc(place)}</h2>`)}
${local}
${EMERGENCY}${WHY_SEC}
${coverageSection([{ state: `Near ${esc(t.city)}`, list: t.near.map((n) => n.t), badge: (o) => `${t.near.find((n) => n.t === o).d} mi away` }], { sub: "Nearby Areas", title: `Also Serving Near ${esc(t.city)}`, id: "" })}
${mapSection({ focus: url, sub: "LOCAL MAP", title: `${esc(t.city)} &amp; Surrounding Towns`, desc: `${esc(t.city)} is highlighted &mdash; tap any dot to see another town we serve.` })}
${faqSection(faqs, { title: `${esc(t.city)} Locksmith FAQ` })}
</main>`;
  const title = rich ? rich.seoTitle : `Locksmith in ${place} | 24/7 Mobile Locksmith | Locksmith Express MK`;
  const desc = rich ? rich.metaDescription : `Need a locksmith in ${t.city}, ${t.state}? Locksmith Express MK provides 24/7 mobile lockouts, rekeying, lock changes, car keys and commercial locksmith service in ${t.city}. Call (413) 433-1135.`;
  emit(url, head({ title, desc, url, jsonld: [crumbsLd(crumbs), faqLd(faqs), { "@context": "https://schema.org", "@type": "Service", name: `Locksmith services in ${place}`, serviceType: "Locksmith", provider: { "@id": biz.url + "/#business" }, areaServed: { "@type": "City", name: place, containedInPlace: { "@type": "State", name: t.state } } }] }) + page({ cur: "areas", body, bodyClass: "page" }), { title: place });
}

/* ================= AD LANDING PAGES ================= */
function lpPage(c) {
  const url = `/lp/${c.slug}/`;
  const base = towns.find((t) => t.st === "MA" && t.city === c.city); const near = base ? [base, ...base.near.slice(0, 7).map((n) => n.t)] : FEAT_MA;
  const body = `<main id="primary" class="site-main homepage" role="main">
${heroSection({ h1: c.title, sub: c.sub, features: c.bullets.slice(0, 3), formTitle: "Request Assistance", form: cf7Form({ city: c.city, state: c.state, service: c.service, kind: c.formKind === "carkey" ? "carkey" : "general", source: url, name: c.title, btn: "Request Assistance" }) }).replace('href="#services" class="hero-btn hero-btn-secondary"><span>Our Services</span>', 'href="#quote" class="hero-btn hero-btn-secondary lp-quote"><span>Request Assistance</span>')}
${WHY_SEC}${HOW_SEC}
${faqSection(c.faqs, { title: "Quick Answers" })}
${coverageSection([{ state: "Massachusetts", list: near }], { sub: "Coverage", title: `Serving ${esc(c.city)}, MA &amp; Nearby` })}
</main>`;
  emit(url, head({ title: c.metaTitle, desc: c.sub, url, robots: "noindex, follow", jsonld: [faqLd(c.faqs)] }) + page({ body, bodyClass: "page lp", lp: true }), { indexable: false, kind: "lp" });
}

/* ================= INFO PAGES ================= */
function infoPages() {
  // About — legacy page shell, legacy copy
  let crumbs = [{ name: "Home", href: "/" }, { name: "About", href: "/about/" }];
  const aboutIntro = `<section class="about-section section-padding about-story"><div class="container">${sectionHeader("OUR STORY", "Helping You Stay Safe with Expert Locksmith Solutions")}
  <div class="about-content-grid"><div class="about-image-wrapper"><div class="about-image-container"><img width="1024" height="683" src="/assets/legacy/2024/11/key-duplicate-1024x683.webp" class="about-image" alt="Key duplication by Locksmith Express MK" loading="lazy" decoding="async"><div class="about-badge"><div class="badge-content"><i class="fas fa-shield-alt" aria-hidden="true"></i><span>Trusted</span><span>Service</span></div></div></div></div>
  <div class="about-text-wrapper"><p class="about-description">At Locksmith Express MK we offer a comprehensive range of locksmith services 24/7.</p><p class="about-extra-text">We provide tailored solutions with the latest locksmith mechanisms. Our priority is a quick response to your needs. We are here to alleviate your concerns and address any lock-related issues swiftly &mdash; our team of skilled locksmiths delivers a wide array of top-tier security services tailored to your home, business and vehicle.</p>
  <div class="about-features-grid">${["Fast Response", "Open 24/7", "Cost-Effective", "Upfront Pricing", "Top Technologies", "Quality Service"].map((t) => `<div class="about-feature-item"><div class="feature-icon"><i class="fas fa-check" aria-hidden="true"></i></div><span class="feature-text">${t}</span></div>`).join("")}</div>
  <div class="about-cta"><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="about-page"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Contact Us Now</span></a></div></div></div></div></section>`;
  const aboutWhy = `<section class="why-section section-padding" id="why-choose-us"><div class="why-overlay"></div><div class="container">${sectionHeader("EXPERIENCED LOCKSMITHS YOU CAN RELY ON", "Expert Locksmith Solutions, Whenever You Need", "Locksmith Express MK is committed to superior locksmith services for homes, businesses and vehicles.")}
  <div class="why-grid">${[["verified", "Trustworthy Experts", "Our team brings years of knowledge and expertise to each job, so you receive the ideal solution."], ["license", "Advanced Technology", "We use the latest technology and tools to deliver efficient, accurate and quick solutions."], ["24fps_select", "Always Available", "With 24/7 availability, our locksmiths are ready to help you anytime you need us."], ["call", "Customized Solutions", "We assess your locks and security requirements to suggest the best solution for you."]].map(([i, t, d]) => `<div class="why-card"><div class="why-icon"><img src="/assets/legacy/2026/03/${i}_60dp_FFFFFF_FILL0_wght400_GRAD0_opsz48${i === "license" ? "-1" : ""}.png" width="60" height="60" class="why-icon-image" alt="" loading="lazy" decoding="async"></div><h3 class="why-title">${t}</h3><p class="why-desc">${d}</p></div>`).join("")}</div></div></section>`;
  emit("/about/", head({ title: "About Locksmith Express MK | 24/7 Locksmith in Springfield, MA", desc: "Locksmith Express MK offers a comprehensive range of 24/7 residential, commercial and automotive locksmith services across Massachusetts and Connecticut.", url: "/about/", jsonld: [crumbsLd(crumbs)] }) + page({ body: `<main id="primary" class="site-main homepage static-page" role="main">${pageHero("About", crumbs)}${aboutIntro}${SERVICES_SEC}${aboutWhy}${STATS_SEC}${EMERGENCY}${TESTI_SEC}${GBP_SEC}</main>`, bodyClass: "page" }), { title: "About" });

  // Contact — legacy page with working form
  crumbs = [{ name: "Home", href: "/" }, { name: "Contact", href: "/contact/" }];
  const C = swapForms(fix(LEG("contact").main), { source: "/contact/", name: "Contact Page" }).replace(/<\/main>\s*$/, `${GBP_SEC}</main>`);
  emit("/contact/", head({ title: "Contact Locksmith Express MK | Call (413) 433-1135", desc: "Contact Locksmith Express MK for 24/7 mobile locksmith service anywhere in Massachusetts and Connecticut. Call (413) 433-1135 or request a quote online.", url: "/contact/", jsonld: [crumbsLd(crumbs)] }) + page({ cur: "contact", body: C, bodyClass: "page" }), { title: "Contact" });

  // FAQ
  crumbs = [{ name: "Home", href: "/" }, { name: "FAQ", href: "/faq/" }];
  const all = [...LEGACY_FAQS, ...faqData.home.map((k) => faqData.items[k])];
  emit("/faq/", head({ title: "Locksmith FAQ | Locksmith Express MK", desc: "Answers to common locksmith questions: rekeying, lock repair, master locks, high-security locks, car keys, availability and service areas.", url: "/faq/", jsonld: [crumbsLd(crumbs), faqLd(all)] }) + page({ body: `<main id="primary" class="site-main homepage static-page" role="main">${pageHero("Frequently Asked Questions", crumbs)}${faqSection(all, { title: "Common Locksmith Questions" })}</main>`, bodyClass: "page" }), { title: "FAQ" });

  // Legal
  crumbs = [{ name: "Home", href: "/" }, { name: "Privacy Policy", href: "/privacy-policy/" }];
  emit("/privacy-policy/", head({ title: "Privacy Policy | Locksmith Express MK", desc: "How Locksmith Express MK collects, uses and protects your information, including SMS terms.", url: "/privacy-policy/" }) + page({ body: staticPage(crumbs, "Privacy Policy", fs.readFileSync(path.join(ROOT, "data/legal-privacy.html"), "utf8")), bodyClass: "page" }), { title: "Privacy Policy" });
  crumbs = [{ name: "Home", href: "/" }, { name: "Terms of Service", href: "/terms-of-service/" }];
  emit("/terms-of-service/", head({ title: "Terms of Service | Locksmith Express MK", desc: "Terms of use for the Locksmith Express MK website and service requests.", url: "/terms-of-service/" }) + page({ body: staticPage(crumbs, "Terms of Service", `<p><em>Draft &mdash; requires client and legal review before launch.</em></p>
<h2>Using this website</h2><p>This website provides information about the mobile locksmith services offered by ${esc(biz.name)}. Submitting a form is a request to be contacted; it is not a booking or a guarantee of service availability, arrival time or price.</p>
<h2>Quotes and pricing</h2><p>Pricing depends on the service, location, hardware, vehicle and other job details. We discuss pricing with you before work is authorized.</p>
<h2>Proof of ownership or authorization</h2><p>For everyone's security, we may require proof of ownership or authorization before providing access-related locksmith services for a home, business, vehicle or safe.</p>
<h2>Service areas</h2><p>Service is available in the areas we confirm with you. Listing a town on this website does not guarantee availability at a specific address or time.</p>
<h2>Contact</h2><p>Questions? Call <a href="tel:${TEL}">${PHONE}</a> or email <a href="mailto:${biz.email}">${biz.email}</a>.</p>`), bodyClass: "page" }), { title: "Terms of Service" });

  // Thank-you & 404
  const callBlock = `<p><a href="tel:${TEL}" class="about-btn" data-track="phone_click" data-cta="utility"><i class="fas fa-phone-alt" aria-hidden="true"></i><span>Call ${PHONE}</span></a></p>`;
  emit("/thank-you/", head({ title: "Thank You | Locksmith Express MK", desc: "Thank you for contacting Locksmith Express MK.", url: "/thank-you/", robots: "noindex, nofollow" }) + page({ body: staticPage([{ name: "Home", href: "/" }, { name: "Thank You", href: "/thank-you/" }], "Thank You", `<p>Your request was received. Our team will contact you shortly. Need help right now?</p>${callBlock}`), bodyClass: "page" }), { indexable: false });
  write("404.html", head({ title: "Page Not Found | Locksmith Express MK", desc: "The page you are looking for could not be found.", url: "/404.html", robots: "noindex, nofollow" }) + page({ body: staticPage([{ name: "Home", href: "/" }, { name: "Page Not Found", href: "/404.html" }], "Page Not Found", `<p>That page does not exist, but we can still help you. <a href="/">Back to the homepage</a> or call us 24/7.</p>${callBlock}`), bodyClass: "error404" }));
}

/* ================= RUN ================= */
home(); servicePages(); areas(); campaigns.forEach(lpPage); infoPages();

const sm = routes.filter((r) => r.indexable).map((r) => `  <url><loc>${biz.url}${r.url}</loc></url>`).join("\n");
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sm}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${biz.url}/sitemap.xml\n`);
write("search.json", JSON.stringify(routes.filter((r) => r.indexable && r.title).map((r) => ({ t: r.title, u: r.url }))));
write("data/route-inventory.json", JSON.stringify(routes.map(({ title, ...r }) => r), null, 1));
console.log(`built ${routes.length} routes (${routes.filter((r) => r.indexable).length} in sitemap)`);
