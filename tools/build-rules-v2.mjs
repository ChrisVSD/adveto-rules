// Compact rules for Vetoly 1.7.0+: writes rules-v2.json and rules-v2-extra.json.
// The old build-rules.mjs stays as is, for users who still run 1.6.9.
import fs from "node:fs/promises";

const EASY = ["easylist/easylist", "easylist/easyprivacy", "easylist/fanboy-annoyance", "easylist/fanboy-social"]
  .map(n => `https://easylist.to/${n}.txt`).concat("https://secure.fanboy.co.nz/fanboy-cookiemonster.txt");
const HOSTS = "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts";
const POPUPS = "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/popupads.txt";
const ALL = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "object",
  "xmlhttprequest", "ping", "media", "websocket", "other"];
const TYPES = { script: "script", image: "image", stylesheet: "stylesheet", object: "object", font: "font",
  media: "media", websocket: "websocket", ping: "ping", other: "other", xmlhttprequest: "xmlhttprequest",
  xhr: "xmlhttprequest", subdocument: "sub_frame", frame: "sub_frame", popup: "main_frame", document: "main_frame" };
const DOMAIN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

// Returns null for anything that cannot be expressed exactly. Never widen a filter.
export function parse(line, rank) {
  line = line.trim();
  if (!line || /^[!\[#]/.test(line) || /#[@?$%]?#/.test(line)) return null;
  const hosts = line.match(/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([^\s#]+)/);
  if (hosts) line = `||${hosts[1]}^`;
  const allow = line.startsWith("@@");
  if (allow) line = line.slice(2);
  const cut = line.lastIndexOf("$");
  let pattern = cut > 0 ? line.slice(0, cut) : line;
  const options = cut > 0 ? line.slice(cut + 1).split(",") : [];
  if (pattern.startsWith("/") && pattern.endsWith("/")) return null;

  const condition = {}, types = new Set(), excluded = new Set();
  let priority = allow ? 2 : rank, document = false;
  for (const option of options) {
    const not = option.startsWith("~"), name = not ? option.slice(1) : option;
    if (TYPES[name]) { (not ? excluded : types).add(TYPES[name]); document ||= name === "document"; }
    else if (name === "third-party" || name === "3p") condition.domainType = not ? "firstParty" : "thirdParty";
    else if (name === "first-party" || name === "1p") condition.domainType = not ? "thirdParty" : "firstParty";
    else if (name === "important") priority = 4;
    else if (name === "match-case") condition.isUrlFilterCaseSensitive = true;
    else if (name.startsWith("domain=")) {
      const include = [], exclude = [];
      let wanted = 0;
      for (const item of name.slice(7).split("|")) {
        const no = item.startsWith("~"), domain = no ? item.slice(1) : item;
        if (!no) wanted++;
        if (DOMAIN.test(domain) && /^[\x00-\x7f]+$/.test(domain)) (no ? exclude : include).push(domain);
        else if (no) return null;
      }
      if (wanted && !include.length) return null;
      if (include.length) condition.initiatorDomains = include;
      if (exclude.length) condition.excludedInitiatorDomains = exclude;
    } else return null; // csp, redirect, removeparam, generichide, elemhide, badfilter, ...
  }
  if (!pattern || pattern.startsWith("||*") || !/^[\x21-\x7e]+$/.test(pattern)) return null;
  if (/^\|*\**\^?\|*$/.test(pattern) && !condition.initiatorDomains) return null;

  if (types.size) condition.resourceTypes = [...types];
  else if (excluded.size) condition.excludedResourceTypes = [...new Set([...excluded, "main_frame"])];
  let type = allow ? "allow" : "block";
  if (allow && document) { type = "allowAllRequests"; condition.resourceTypes = ["main_frame", "sub_frame"]; }

  const domain = pattern.toLowerCase().match(/^\|\|([^\/^*|]+)\^$/)?.[1];
  if (domain && DOMAIN.test(domain)) condition.requestDomains = [domain];
  else condition.urlFilter = pattern;
  return { priority, action: { type }, condition };
}

export function build(sources) {
  const groups = new Map(), singles = new Map();
  for (const { text, rank = 1, popups = false } of sources) {
    for (const line of text.split(/\r?\n/)) {
      const rule = parse(line, rank);
      if (!rule) continue;
      const c = rule.condition;
      // Popup/ad-server domain lists must also block the popup page itself.
      if (popups && !c.resourceTypes) c.resourceTypes = [...ALL];
      if (c.requestDomains && !c.initiatorDomains && !c.excludedInitiatorDomains) {
        const domain = c.requestDomains[0];
        const key = JSON.stringify({ ...rule, condition: { ...c, requestDomains: undefined } });
        if (!groups.has(key)) groups.set(key, { rule, domains: new Set() });
        groups.get(key).domains.add(domain);
      } else singles.set(JSON.stringify(rule), rule);
    }
  }
  const grouped = [...groups.values()].map(({ rule, domains }) =>
    ({ ...rule, condition: { ...rule.condition, requestDomains: [...domains].sort() } }));
  // Grouped domains first, then popup rules, then exceptions, then the rest.
  const weight = r => r.condition.resourceTypes?.includes("main_frame") ? 0 : r.action.type !== "block" ? 1 : 2;
  const rest = [...singles.values()].sort((a, b) => b.priority - a.priority && weight(a) - weight(b) || weight(a) - weight(b));
  return grouped.concat(rest).map((rule, i) => ({ id: i + 1, ...rule }));
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

export async function write(sources) {
  const rules = build(sources);
  if (rules.length < 5000) throw new Error(`Only ${rules.length} rules, refusing to publish`);
  await fs.writeFile("rules-v2.json", JSON.stringify(rules.slice(0, 29900)));
  await fs.writeFile("rules-v2-extra.json", JSON.stringify(rules.slice(29900, 59800)));
  console.log(`v2: ${rules.length} rules (${Math.max(0, rules.length - 59800)} over budget)`);
}

if (process.argv[1]?.endsWith("build-rules-v2.mjs") && !process.env.NO_MAIN) {
  const sources = [{ text: await fs.readFile("priority-hosts.txt", "utf8"), rank: 3, popups: true },
    { text: await download(POPUPS), popups: true }, { text: await download(HOSTS) }];
  for (const url of EASY) sources.push({ text: await download(url) });
  await write(sources);
}
