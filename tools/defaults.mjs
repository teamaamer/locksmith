// Builds data/defaults.json: every editable piece of copy/image/setting on the site, extracted from the
// original design (data/legacy/*) and the generator's built-in text. The dashboard edits data/content.json,
// which is merged over these defaults — so nothing is ever lost and any field can be reset.
import fs from "node:fs";
import path from "node:path";
import { ROOT, biz, services, faqData, campaigns, locations } from "./lib.mjs";
import { decode, plain } from "./content.mjs";

const L = (k) => JSON.parse(fs.readFileSync(path.join(ROOT, "data/legacy", k + ".json"), "utf8"));
const take = (re, s, i = 1) => (s.match(re) || [])[i] ?? "";
const all = (re, s) => [...s.matchAll(re)];
const section = (html, cls) => take(new RegExp(`<section[^>]*class="${cls}[^"]*"[\\s\\S]*?</section>`), html, 0);

const SERVICE_SLUGS = ["residential-locksmith", "commercial-locksmith", "automotive-locksmith", "safe-locksmith", "lockout-service", "lock-change-service", "keypad-installation", "lock-rekey-service", "car-key-programming", "chevrolet-gmc-cadillac-buick-locksmith", "ford-lincoln-locksmith", "honda-acura-locksmith", "hyundai-kia-locksmith", "jeep-dodge-chrysler-ram-locksmith", "mazda-mitsubishi-locksmith", "nissan-infiniti-locksmith"];
const niceName = (n) => (n === n.toUpperCase() ? n.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : n);

export function buildDefaults() {
  const home = L("home").main;
  /* ---- homepage sections from the original markup ---- */
  const svcSec = section(home, "services-section");
  const cards = svcSec.split('<div class="service-card"').slice(1).map((b) => ({
    slug: take(/href="\/services\/([^/"]+)\//, b),
    title: plain(take(/<h3 class="service-title">\s*<a[^>]*>([\s\S]*?)<\/a>/, b)),
    excerpt: plain(take(/<div class="service-excerpt">\s*<p>([\s\S]*?)<\/p>/, b)),
    image: take(/<img[^>]*src="([^"]+)"/, b),
  }));
  const aboutSec = section(home, "about-section");
  const whySec = section(home, "why-section");
  const howSec = take(/<section id="how-it-works"[\s\S]*?<\/section>/, home, 0);
  const statSec = section(home, "s-stats-section");
  const testiSec = section(home, "testimonials-section");
  const faqSec = section(home, "faq-section");
  const head3 = (s) => ({ eyebrow: plain(take(/section-subtitle">([\s\S]*?)<\/span>/, s)), title: plain(take(/<h2 class="section-title">([\s\S]*?)<\/h2>/, s)), desc: plain(take(/<p class="section-description">([\s\S]*?)<\/p>/, s)) });

  /* ---- service pages from the original markup ---- */
  const archive = L("services").main + "\n" + L("services-2").main;
  const arch = {};
  for (const a of all(/<article id="post-\d+" class="service-card[\s\S]*?<\/article>/g, archive)) {
    const b = a[0], slug = take(/href="\/services\/([^/"]+)\//, b);
    arch[slug] = { thumb: take(/<img[^>]*src="([^"]+)"/, b), excerpt: plain(take(/service-card-excerpt">([\s\S]*?)<\/div>/, b)) };
  }
  const svcMeta = Object.fromEntries(services.map((s) => [s.slug, s]));
  const servicePages = {};
  const order = [...Object.keys(arch), ...SERVICE_SLUGS.filter((x) => !(x in arch))];
  for (const slug of order) {
    const j = L(slug), m = j.main;
    const himg = take(/<img[^>]*wp-post-image[^>]*>/, m, 0);
    const name = niceName(plain(take(/<h1 class="service-hero-title">([\s\S]*?)<\/h1>/, m)));
    const box = (a, b) => take(new RegExp(`<!-- ${a} -->([\\s\\S]*?)(?=<!-- ${b} -->|</div> <!-- End Left Column -->)`), m);
    const whyBox = box("Why Choose Us Box", "How It Works Box"), howBox = box("How It Works Box", "FAQs Box"), faqBox = box("FAQs Box", "ZZZ");
    servicePages[slug] = {
      enabled: true, name, badge: plain(take(/service-hero-badge-text">([\s\S]*?)<\/span>/, m)),
      heroImage: take(/\ssrc="([^"]+)"/, himg), heroAlt: decode(take(/\salt="([^"]*)"/, himg)),
      excerpt: arch[slug]?.excerpt ?? "", thumb: arch[slug]?.thumb ?? take(/\ssrc="([^"]+)"/, himg),
      body: take(/<div class="entry-content">([\s\S]*?)<\/div>\s*<\/article>/, m).trim(),
      whyTitle: plain(take(/service-box-title">([\s\S]*?)<\/h3>/, whyBox)),
      why: all(/<div class="why-trust-item">[\s\S]*?<h4>([\s\S]*?)<\/h4>\s*<p>([\s\S]*?)<\/p>/g, whyBox).map((x) => ({ title: plain(x[1]), text: plain(x[2]) })),
      howTitle: plain(take(/service-box-title[^"]*">([\s\S]*?)<\/h3>/, howBox)),
      how: all(/<div class="how-works-step">[\s\S]*?<h4>([\s\S]*?)<\/h4>\s*<p>([\s\S]*?)<\/p>/g, howBox).map((x) => ({ title: plain(x[1]), text: plain(x[2]) })),
      faqTitle: plain(take(/service-box-title">([\s\S]*?)<\/h3>/, faqBox)),
      faqs: all(/<summary>\s*<span>([\s\S]*?)<\/span>[\s\S]*?<div class="faq-answer">\s*<p>([\s\S]*?)<\/p>/g, faqBox).map((x) => ({ q: plain(x[1]), a: plain(x[2]) })),
      metaTitle: svcMeta[slug]?.metaTitle ?? `${plain(j.title).replace(/\s*-\s*Locksmith Express MK$/, "")} | Locksmith Express MK`,
      metaDesc: svcMeta[slug]?.metaDesc ?? (j.desc || `${name} from Locksmith Express MK — 24/7 mobile automotive locksmith service across Massachusetts and Connecticut. Call (413) 433-1135.`),
    };
  }

  const maSlugs = locations.filter((l) => l.active && l.clientConfirmed && l.stateCode === "MA").map((l) => l.slug);
  const dayHours = "Mon - Sun: 24/7 Available";

  return {
    site: {
      name: biz.name, shortName: biz.shortName, phone: biz.phone, email: biz.email, hours: dayHours, hoursNote: "Emergency: Always Open",
      logo: "/assets/legacy/2026/03/cropped-cropped-logo-Locksmith-Express-mk.png", ogImage: "/assets/og-image.jpg",
      gbpUrl: biz.googleReviewsUrl, facebook: "", instagram: "", youtube: "", tiktok: "",
      formId: "Pu5Xz1CX7yHzdmMQc0ys", formTitle: "Get a Free Quote",
      ga4: biz.tracking?.ga4 ?? "", googleAds: biz.tracking?.googleAds ?? "", metaPixel: biz.tracking?.metaPixel ?? "", trackerId: "tk_ca63af770b3a4822be157439b6ece8fc",
      customHead: "", customBodyEnd: "",
    },
    topbar: { liveText: "24/7 Emergency Locksmith", areasText: "Serving every city & town in Massachusetts & Connecticut", showEmail: true },
    nav: { items: [{ label: "Home", url: "/" }, { label: "Residential Locksmith", url: "/services/residential-locksmith/" }, { label: "Commercial Locksmith", url: "/services/commercial-locksmith/" }, { label: "Automotive Locksmith", url: "/services/automotive-locksmith/" }], areasLabel: "Service Areas", ctaMode: "phone", ctaLabel: "Contact Us" },
    floatingBar: { enabled: true, callLabel: "Call Now", callSuffix: " - 24/7", quoteLabel: "Free Quote", quoteUrl: "/contact/" },
    hero: {
      image: "/assets/legacy/2026/03/hero-Locksmith-Express-MK-1920x800.webp", overlayColor: "#2C3E50", overlayOpacity: 0.85,
      badge: "Technicians available 24/7 · Massachusetts & Connecticut",
      title: plain(take(/<h1 class="hero-title">([\s\S]*?)<\/h1>/, home)), subtitle: plain(take(/<p class="hero-subtitle">([\s\S]*?)<\/p>/, home)),
      features: all(/<li class="hero-feature">[\s\S]*?<span>([\s\S]*?)<\/span>/g, home).map((x) => plain(x[1])),
      callLabel: "Call {phone}", secondaryLabel: "Our Services", formTitle: "Get a Free Quote",
    },
    ticker: { enabled: true, label: "Now serving", allLabel: "All {total} towns" },
    services: { ...head3(svcSec), cards },
    coverage: { eyebrow: "Areas We Serve", title: "Service Coverage", maMore: "View all {ma} Massachusetts cities & towns", ctMore: "View all {ct} Connecticut towns" },
    directory: { eyebrow: "ALL {total} CITIES & TOWNS", title: "Every City & Town We Serve", desc: "Locksmith Express MK covers all of Massachusetts and Connecticut. Type your town to find your local locksmith page.", placeholder: "Type your city or town…" },
    map: { eyebrow: "SERVICE AREA MAP", title: "Where We Work", desc: "Mobile locksmith service across all {total} cities and towns in Massachusetts and Connecticut. Tap a dot to open that town’s page.", badge: "Service areas, not office locations", note: "Locksmith Express MK is a mobile, service-area business based in the Springfield area — call {phone} to confirm availability and an arrival estimate for your exact location." },
    about: {
      ...head3(aboutSec), eyebrow: plain(take(/section-subtitle">([\s\S]*?)<\/span>/, aboutSec)),
      image: take(/class="about-image"|<img[^>]*src="([^"]+)"[^>]*class="about-image"/, aboutSec) || take(/<img[^>]*src="([^"]+)"[^>]*about-image/, aboutSec), imageAlt: decode(take(/<img[^>]*class="about-image"[^>]*alt="([^"]*)"/, aboutSec)),
      badgeTop: "Trusted", badgeBottom: "Service", lead: plain(take(/about-description">([\s\S]*?)<\/p>/, aboutSec)), text: plain(take(/about-extra-text">([\s\S]*?)<\/p>/, aboutSec)),
      features: all(/<div class="about-feature-item">[\s\S]*?<img src="([^"]+)"[\s\S]*?feature-text">([\s\S]*?)<\/span>/g, aboutSec).map((x) => ({ icon: x[1], label: plain(x[2]) })),
      ctaLabel: "Contact Us Now",
    },
    why: {
      ...head3(whySec), bgImage: "/assets/legacy/2024/11/lock-key.webp",
      items: all(/<div class="why-card">[\s\S]*?<img src="([^"]+)"[\s\S]*?why-title">([\s\S]*?)<\/h4>\s*<p class="why-desc">([\s\S]*?)<\/p>/g, whySec).map((x) => ({ icon: x[1], title: plain(x[2]), text: plain(x[3]) })),
    },
    how: {
      ...head3(howSec), image: take(/how-featured-image[\s\S]*?|<img[^>]*src="([^"]+)"[^>]*how-featured-image/, howSec) || take(/<img[^>]*src="([^"]+)"[^>]*how-featured-image/, howSec),
      steps: all(/how-step-title">([\s\S]*?)<\/h3>\s*<p class="how-step-desc">([\s\S]*?)<\/p>/g, howSec).map((x) => ({ title: plain(x[1]), text: plain(x[2]) })),
    },
    stats: {
      items: all(/<div class="s-stat-card">[\s\S]*?<img src="([^"]+)"[\s\S]*?data-target="(\d+)">[\s\S]*?s-stat-suffix">([\s\S]*?)<\/span>[\s\S]*?s-stat-label">([\s\S]*?)<\/h3>/g, statSec).map((x) => ({ icon: x[1], number: +x[2], suffix: plain(x[3]), label: plain(x[4]) })),
    },
    emergency: { enabled: true, kicker: "24/7 Emergency Locksmith", title: "Locked out right now? We’re on our way.", text: "Home, car or business — call and a technician will get you back inside fast, any hour of the day or night.", callHint: "Tap to call 24/7", quoteLabel: "Get a Free Quote" },
    testimonials: {
      eyebrow: "TESTIMONIALS", title: "What Our Clients Say!",
      items: all(/<div class="testimonial-card">[\s\S]*?testimonial-content">([\s\S]*?)<\/div>[\s\S]*?testimonial-name">([\s\S]*?)<\/cite>[\s\S]*?testimonial-position">([\s\S]*?)<\/span>/g, testiSec).map((x) => ({ text: plain(x[1]), name: plain(x[2]), location: plain(x[3]), rating: 5 })),
    },
    gbp: { enabled: true, eyebrow: "GOOGLE BUSINESS PROFILE", title: "Find Locksmith Express MK on Google", text: "See our profile, hours, photos and customer reviews on Google. If we’ve helped you, a quick review helps your neighbors find a locksmith they can trust.", viewLabel: "View us on Google", reviewLabel: "Leave a Review" },
    faq: {
      eyebrow: "FAQ", title: "Frequently Asked Questions",
      items: all(/faq-question"[^>]*>\s*<span>([\s\S]*?)<\/span>[\s\S]*?<div class="faq-answer" hidden>\s*<p>([\s\S]*?)<\/p>/g, faqSec).map((x) => ({ q: plain(x[1]), a: plain(x[2]) })),
      pageTitle: "Frequently Asked Questions", pageHeading: "Common Locksmith Questions",
      extraItems: faqData.home.map((k) => ({ q: faqData.items[k].q, a: faqData.items[k].a })),
    },
    quickBar: { emailLabel: "Email Support", phoneLabel: "Customer Support", background: "linear-gradient(135deg, #dd8c11, #ddbc89)" },
    footer: {
      about: "Professional locksmith services available 24/7. Licensed, bonded, and insured for your peace of mind.", badge: "24/7 Available", gbpLabel: "Find us on",
      contactTitle: "Contact Us", servicesTitle: "Our Services", areasTitle: "Service Areas", copyright: "All Rights Reserved.",
      services: [["lockout-service", "Lockout Service"], ["residential-locksmith", "Residential Locksmith"], ["commercial-locksmith", "Commercial Locksmith"], ["automotive-locksmith", "Automotive Locksmith"], ["car-key-programming", "Car Key Programming"], ["lock-rekey-service", "Lock Rekey Service"], ["lock-change-service", "Lock Change Service"], ["safe-locksmith", "Safe Locksmith"]].map(([s, label]) => ({ label, url: `/services/${s}/` })),
      links: [{ label: "Privacy Policy", url: "/privacy-policy/" }, { label: "Terms of Service", url: "/terms-of-service/" }, { label: "Areas We Serve", url: "/areas/" }, { label: "FAQ", url: "/faq/" }, { label: "Contact", url: "/contact/" }],
    },
    serviceCommon: { archiveTitle: "Our Services", sidebarListTitle: "All Services", sidebarFormTitle: "Request a Quote", helpTitle: "Need Immediate Help?", helpText: "Our technicians are standing by 24/7." },
    servicePages,
    aboutPage: {
      title: "About", storyEyebrow: "OUR STORY", storyTitle: "Helping You Stay Safe with Expert Locksmith Solutions", image: "/assets/legacy/2024/11/key-duplicate-1024x683.webp", imageAlt: "Key duplication by Locksmith Express MK",
      lead: "At Locksmith Express MK we offer a comprehensive range of locksmith services 24/7.",
      text: "We provide tailored solutions with the latest locksmith mechanisms. Our priority is a quick response to your needs. We are here to alleviate your concerns and address any lock-related issues swiftly — our team of skilled locksmiths delivers a wide array of top-tier security services tailored to your home, business and vehicle.",
      features: ["Fast Response", "Open 24/7", "Cost-Effective", "Upfront Pricing", "Top Technologies", "Quality Service"], ctaLabel: "Contact Us Now",
      whyEyebrow: "EXPERIENCED LOCKSMITHS YOU CAN RELY ON", whyTitle: "Expert Locksmith Solutions, Whenever You Need", whyDesc: "Locksmith Express MK is committed to superior locksmith services for homes, businesses and vehicles.",
      whyItems: [["/assets/legacy/2026/03/verified_60dp_FFFFFF_FILL0_wght400_GRAD0_opsz48.png", "Trustworthy Experts", "Our team brings years of knowledge and expertise to each job, so you receive the ideal solution."], ["/assets/legacy/2026/03/license_60dp_FFFFFF_FILL0_wght400_GRAD0_opsz48-1.png", "Advanced Technology", "We use the latest technology and tools to deliver efficient, accurate and quick solutions."], ["/assets/legacy/2026/03/24fps_select_60dp_FFFFFF_FILL0_wght400_GRAD0_opsz48.png", "Always Available", "With 24/7 availability, our locksmiths are ready to help you anytime you need us."], ["/assets/legacy/2026/03/call_60dp_FFFFFF_FILL0_wght400_GRAD0_opsz48.png", "Customized Solutions", "We assess your locks and security requirements to suggest the best solution for you."]].map(([icon, title, text]) => ({ icon, title, text })),
      metaTitle: "About Locksmith Express MK | 24/7 Locksmith in Springfield, MA", metaDesc: "Locksmith Express MK offers a comprehensive range of 24/7 residential, commercial and automotive locksmith services across Massachusetts and Connecticut.",
    },
    contactPage: { title: "Contact", introHtml: "", metaTitle: "Contact Locksmith Express MK | Call (413) 433-1135", metaDesc: "Contact Locksmith Express MK for 24/7 mobile locksmith service anywhere in Massachusetts and Connecticut. Call (413) 433-1135 or request a quote online." },
    pages: {
      "/": { title: "24/7 Locksmith in Massachusetts & Connecticut | Springfield, MA | Locksmith Express MK", description: "Locked out? Need a key replacement? Locksmith Express MK provides 24/7 mobile residential, commercial and automotive locksmith service across Massachusetts and Connecticut from our Springfield, MA base. Call (413) 433-1135." },
      "/services/": { title: "Locksmith Services | Residential, Commercial & Automotive | Locksmith Express MK", description: "All locksmith services from Locksmith Express MK: residential, commercial, automotive, lockouts, lock change, rekeying, keypad, safe, car key programming and vehicle-brand key services." },
      "/areas/": { title: "Areas We Serve | Every Town in MA & CT | Locksmith Express MK", description: "Locksmith Express MK provides 24/7 mobile locksmith service in all 351 Massachusetts cities and towns and all 169 Connecticut towns. Find your town or call (413) 433-1135." },
      "/faq/": { title: "Locksmith FAQ | Locksmith Express MK", description: "Answers to common locksmith questions: rekeying, lock repair, master locks, high-security locks, car keys, availability and service areas." },
    },
    legal: {
      privacy: fs.readFileSync(path.join(ROOT, "data/legal-privacy.html"), "utf8"),
      terms: `<p><em>Draft — requires client and legal review before launch.</em></p>
<h2>Using this website</h2><p>This website provides information about the mobile locksmith services offered by Locksmith Express MK 24/7. Submitting a form is a request to be contacted; it is not a booking or a guarantee of service availability, arrival time or price.</p>
<h2>Quotes and pricing</h2><p>Pricing depends on the service, location, hardware, vehicle and other job details. We discuss pricing with you before work is authorized.</p>
<h2>Proof of ownership or authorization</h2><p>For everyone's security, we may require proof of ownership or authorization before providing access-related locksmith services for a home, business, vehicle or safe.</p>
<h2>Service areas</h2><p>Service is available in the areas we confirm with you. Listing a town on this website does not guarantee availability at a specific address or time.</p>
<h2>Contact</h2><p>Questions? Call <a href="tel:+14134331135">(413) 433-1135</a> or email <a href="mailto:info@locksmithexpressmk.com">info@locksmithexpressmk.com</a>.</p>`,
    },
    utility: { thankYouText: "Your request was received. Our team will contact you shortly. Need help right now?", notFoundText: "That page does not exist, but we can still help you." },
    towns: {
      featuredMA: maSlugs, featuredCT: ["enfield", "suffield", "somers", "windsor-locks", "east-windsor", "windsor", "east-granby", "granby", "stafford", "ellington", "hartford", "west-hartford", "manchester", "vernon", "simsbury", "bloomfield"],
      disabled: [], overrides: {},
      heroBadge: "Technicians available 24/7 · Serving {town}", heroTitle: "Locksmith in {town} — We’ve Got You Covered!",
      heroSub: "Locked out? Need a key replacement? Locksmith Express MK provides 24/7 mobile locksmith help for homes, businesses and vehicles in {city}, {stateName}.",
      servicesTitle: "Locksmith Services in {town}", aboutTitle: "Your Local Locksmith in {city}", faqTitle: "{city} Locksmith FAQ", nearbyTitle: "Also Serving Near {city}",
      metaTitle: "Locksmith in {town} | 24/7 Mobile Locksmith | Locksmith Express MK",
      metaDesc: "Need a locksmith in {city}, {stateName}? Locksmith Express MK provides 24/7 mobile lockouts, rekeying, lock changes, car keys and commercial locksmith service in {city}. Call {phone}.",
    },
    campaigns: campaigns.map((c) => ({ ...c, enabled: true, faqs: c.faqs.map((k) => ({ q: faqData.items[k].q, a: faqData.items[k].a })) })),
  };
}

export function writeDefaults() {
  fs.writeFileSync(path.join(ROOT, "data/defaults.json"), JSON.stringify(buildDefaults(), null, 1));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) { writeDefaults(); console.log("wrote data/defaults.json"); }
