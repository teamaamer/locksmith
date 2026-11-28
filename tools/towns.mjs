// Every Massachusetts (351) and Connecticut (169) municipality, from the U.S. Census 2023 Gazetteer
// (data/sources/census-2023-cousubs-ma-ct.tsv). Adds county/region, distance from our Springfield base and nearest towns.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib.mjs";

const MA_COUNTY = { "001": "Barnstable County", "003": "Berkshire County", "005": "Bristol County", "007": "Dukes County", "009": "Essex County", "011": "Franklin County", "013": "Hampden County", "015": "Hampshire County", "017": "Middlesex County", "019": "Nantucket County", "021": "Norfolk County", "023": "Plymouth County", "025": "Suffolk County", "027": "Worcester County" };
const MA_REGION = { "001": "Cape Cod", "003": "the Berkshires", "005": "Southeastern Massachusetts", "007": "Martha's Vineyard", "009": "the North Shore and Merrimack Valley", "011": "Franklin County and the upper Pioneer Valley", "013": "the Springfield area and Pioneer Valley", "015": "the Pioneer Valley", "017": "Middlesex County and the western suburbs of Boston", "019": "Nantucket Island", "021": "Norfolk County south of Boston", "023": "the South Shore", "025": "Boston and Suffolk County", "027": "Central Massachusetts" };
const CT_REGION = { "110": ["Capitol Planning Region", "the Greater Hartford area"], "120": ["Greater Bridgeport Planning Region", "Greater Bridgeport"], "130": ["Lower Connecticut River Valley Planning Region", "the lower Connecticut River Valley"], "140": ["Naugatuck Valley Planning Region", "the Naugatuck Valley"], "150": ["Northeastern Connecticut Planning Region", "Northeastern Connecticut's Quiet Corner"], "160": ["Northwest Hills Planning Region", "the Northwest Hills"], "170": ["South Central Connecticut Planning Region", "the New Haven area"], "180": ["Southeastern Connecticut Planning Region", "Southeastern Connecticut"], "190": ["Western Connecticut Planning Region", "Western Connecticut"] };
export const BASE = [42.1015, -72.5898]; // Springfield, MA
export const ISLAND_COUNTIES = ["Dukes County", "Nantucket County"];

const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
export function miles(a, b) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function compass(a, b) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(deg / 45) % 8];
}
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const rows = fs.readFileSync(path.join(ROOT, "data/sources/census-2023-cousubs-ma-ct.tsv"), "utf8").trim().split("\n").slice(1).map((l) => l.split("\t").map((x) => x.trim()));
export const towns = rows
  .filter((r) => !/not defined/i.test(r[3]))
  .map(([st, geoid, , name, , , , sqmi, , lat, lon]) => {
    const city = name.replace(/ (Town city|city|town)$/, "");
    const code = geoid.slice(2, 5);
    const c = [+lat, +lon];
    const ma = st === "MA";
    return {
      city, st, state: ma ? "Massachusetts" : "Connecticut", slug: slugify(city),
      county: ma ? MA_COUNTY[code] : CT_REGION[code][0], region: ma ? MA_REGION[code] : CT_REGION[code][1],
      kind: / city$/.test(name) ? "city" : "town", sqmi: +sqmi, c,
      dist: Math.round(miles(BASE, c)), dir: compass(BASE, c),
    };
  })
  .sort((a, b) => a.city.localeCompare(b.city));
for (const t of towns) {
  t.url = `/areas/${t.state.toLowerCase()}/${t.slug}/`;
  t.near = towns.filter((o) => o !== t).map((o) => [miles(t.c, o.c), o]).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([d, o]) => ({ t: o, d: Math.round(d) }));
}
export const byState = (st) => towns.filter((t) => t.st === st);
export const groupByCounty = (list) => Object.entries(list.reduce((m, t) => ((m[t.county] ||= []).push(t), m), {})).sort((a, b) => a[0].localeCompare(b[0]));
