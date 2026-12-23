// Compact rules for Vetoly 1.7.0+: writes rules-v2.json and rules-v2-extra.json.
// The old build-rules.mjs stays as is, for users who still run 1.6.9.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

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

// Regional lists: [GitHub repository, files to read].
const REGIONAL = [
  ["easylist/easylistgermany", /^easylistgermany\/.*\.txt$/], ["easylist/listefr", /^liste_fr\.txt$/],
  ["easylist/easylistitaly", /^easylistitaly\/.*\.txt$/], ["easylist/easylistspanish", /^easylistspanish\/.*\.txt$/],
  ["easylist/easylistportuguese", /^easylistportuguese\/.*\.txt$/], ["easylist/easylistdutch", /^easylistdutch\/.*\.txt$/],
  ["easylist/ruadlist", /^advblock\/.*\.txt$/], ["easylist/listear", /^Liste_AR\.txt$/],
  ["easylist/easylistchina", /^easylistchina\.txt$/], ["easylist/easylisthebrew", /^EasyListHebrew\.txt$/],
  ["k2jp/abp-japanese-filters", /^abpjf\.txt$/], ["ABPindo/indonesianadblockrules", /^src\/advert.*\.txt$/],
  ["List-KR/List-KR", /^filterslists\/.*filters-share\/.*\.txt$/], ["abpvn/abpvn", /^filter\/abpvn[^\/]*\.txt$/],
  ["kargig/greek-adblockplus-filter", /^void-gr-filters\.txt$/]
];
export const EXTRA = `||gazzetta.gr/sites/default/files/promos/
##a[rel~="sponsored"]:has(img)`;
const PROCEDURAL = /^\+js|^\^|:-abp-|:has-text|:style\(|:upward|:matches|:xpath|:contains|:remove|:min-text|:others|:watch-attr|[{};]/;

export async function regional() {
  const texts = [];
  for (const [repo, wanted] of REGIONAL) {
    try {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "list-"));
      const response = await fetch(`https://codeload.github.com/${repo}/tar.gz/HEAD`, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await fs.writeFile(`${dir}.tgz`, Buffer.from(await response.arrayBuffer()));
      execFileSync("tar", ["xzf", `${dir}.tgz`, "-C", dir, "--strip-components=1"]);
      const files = (await fs.readdir(dir, { recursive: true })).filter(name => wanted.test(name)).sort();
      let text = "";
      for (const name of files) text += await fs.readFile(path.join(dir, name), "utf8") + "\n";
      console.log(`${repo}: ${files.length} files, ${text.split("\n").length} lines`);
      if (files.length) texts.push(text);
    } catch (error) {
      console.warn(`Skipping ${repo}: ${error.message}`);
    }
  }
  return texts;
}

// Sites whose own traffic must never be blocked by a regional list.
const POPULAR = ("google.com youtube.com googlevideo.com ytimg.com gstatic.com googleapis.com googleusercontent.com ggpht.com " +
  "facebook.com fbcdn.net instagram.com whatsapp.com twitter.com x.com amazon.com amazon.de amazon.fr amazon.it amazon.es amazon.co.uk " +
  "microsoft.com live.com office.com microsoftonline.com bing.com apple.com icloud.com github.com githubusercontent.com " +
  "wikipedia.org wikimedia.org netflix.com linkedin.com reddit.com cloudflare.com paypal.com spotify.com twitch.tv zoom.us " +
  "yahoo.com ebay.com tiktok.com vimeo.com dropbox.com slack.com discord.com stackoverflow.com yandex.ru vk.com mail.ru ok.ru " +
  "baidu.com qq.com taobao.com alipay.com naver.com daum.net line.me rakuten.co.jp").split(" ");
const within = (host, domain) => host === domain || host.endsWith(`.${domain}`);

// Services that large parts of the web depend on. A regional list may block third-party
// requests to them from its own sites, but never the service's own traffic.
const CRITICAL = ["google.com", "youtube.com", "googlevideo.com", "ytimg.com", "gstatic.com", "googleapis.com",
  "googleusercontent.com", "ggpht.com", "google.gr", "facebook.com", "fbcdn.net", "instagram.com", "whatsapp.com",
  "twitter.com", "x.com", "twimg.com", "microsoft.com", "live.com", "office.com", "office365.com", "bing.com", "msn.com",
  "microsoftonline.com", "apple.com", "icloud.com", "amazon.com", "amazonaws.com", "cloudfront.net", "cloudflare.com",
  "github.com", "githubusercontent.com", "wikipedia.org", "wikimedia.org", "netflix.com", "linkedin.com", "reddit.com",
  "twitch.tv", "yahoo.com", "paypal.com", "zoom.us", "spotify.com", "tiktok.com", "vimeo.com", "dropbox.com",
  "discord.com", "slack.com", "stripe.com", "recaptcha.net", "jsdelivr.net", "cdnjs.com", "unpkg.com", "akamaihd.net"];
const related = (a, b) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
const isCritical = host => CRITICAL.some(domain => host === domain || host.endsWith(`.${domain}`));
const hostOf = rule => {
  const c = rule.condition;
  return (c.requestDomains?.[0] || c.urlFilter?.match(/^\|\|([^\/^*|?]+)/)?.[1] || "").toLowerCase();
};

// Regional rules are accepted only when they cannot affect a site they were not written for.
export function safeRegional(rule) {
  const c = rule.condition;
  if (rule.action.type !== "block") return Boolean(c.initiatorDomains);
  const host = hostOf(rule);
  if (!c.initiatorDomains && !(c.requestDomains || c.urlFilter?.startsWith("||"))) return false;
  if (host && (isCritical(host) || POPULAR.some(domain => within(host, domain)))) {
    // On a platform's own domain a regional list may only block it as a third party on a named site.
    if (!c.initiatorDomains) return false;
    if (c.initiatorDomains.some(site => related(host, site))) return false;
  }
  return true;
}

// Regional lists are written for their own sites, so only take what cannot affect the rest of the web.
export function scoped(text) {
  return text.split(/\r?\n/).filter(line => {
    const rule = parse(line, 1);
    return rule ? safeRegional(rule) : false;
  }).join("\n");
}

// Existing rules are kept unchanged. Only site-specific hiding rules are added,
// so pages on other sites get no extra work and no new risk of breakage.
export function cosmetics(existing, texts) {
  const seen = new Set(), result = [];
  const add = (domains, selector, exception) => {
    const key = `${domains}|${selector}|${exception}`;
    if (!seen.has(key)) { seen.add(key); result.push({ domains, selector, exception }); }
  };
  for (const rule of existing) add(rule.domains, rule.selector, rule.exception);
  for (const text of texts) {
    for (const line of text.split(/\r?\n/)) {
      const match = line.trim().match(/^([^\s#\/|]*)(#@#|##)(.+)$/);
      if (!match) continue;
      const [, sites, separator, selector] = match;
      if (PROCEDURAL.test(selector) || selector.length > 1000) continue;
      const list = sites.split(",").filter(Boolean);
      if (list.some(site => site.startsWith("~"))) continue;
      const domains = list.filter(site => DOMAIN.test(site));
      if (domains.length) add(domains, selector, separator === "#@#");
    }
  }
  add([], 'a[rel~="sponsored"]:has(img)', false);
  return result;
}

export async function write(sources, regionalTexts, existingCosmetic) {
  const base = build(sources.concat({ text: EXTRA }));
  const known = new Set(base.map(({ id, ...rule }) => JSON.stringify(rule)));
  const added = build(regionalTexts.map(text => ({ text: scoped(text) })))
    .filter(({ id, ...rule }) => !known.has(JSON.stringify(rule)));
  // Base rules come first, so regional ones can never push them out.
  const rules = base.concat(added).map((rule, i) => ({ ...rule, id: i + 1 }));
  const hiding = cosmetics(existingCosmetic, sources.map(source => source.text).concat(regionalTexts));
  await fs.writeFile("cosmetic-v2.json", JSON.stringify(hiding));
  console.log(`hiding rules: ${existingCosmetic.length} before, ${hiding.length} now; base network ${base.length}`);
  if (rules.length < 5000) throw new Error(`Only ${rules.length} rules, refusing to publish`);
  await fs.writeFile("rules-v2.json", JSON.stringify(rules.slice(0, 29900)));
  await fs.writeFile("rules-v2-extra.json", JSON.stringify(rules.slice(29900, 59800)));
  console.log(`v2: ${rules.length} rules (${Math.max(0, rules.length - 59800)} over budget)`);
}

if (process.argv[1]?.endsWith("build-rules-v2.mjs") && !process.env.NO_MAIN) {
  const sources = [{ text: await fs.readFile("priority-hosts.txt", "utf8"), rank: 3, popups: true },
    { text: await download(POPUPS), popups: true }, { text: await download(HOSTS) }];
  for (const url of EASY) sources.push({ text: await download(url) });
  await write(sources, await regional(), JSON.parse(await fs.readFile("cosmetic-rules.json", "utf8")));
}
