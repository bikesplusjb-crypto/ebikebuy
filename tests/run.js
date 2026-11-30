/* ==========================================================
   Site checks — run with:  node tests/run.js
   No dependencies. Exits non-zero if anything fails.
   ========================================================== */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const D = require("../js/diagnose-data.js");

let failed = 0;
const fail = msg => { failed++; console.log("  FAIL  " + msg); };
const ok = msg => console.log("  ok    " + msg);
const warn = msg => console.log("  WARN  " + msg);

/* ---------- 1. diagnose flows are well formed ---------- */
console.log("Diagnose flows");
const flowIds = Object.keys(D.flows);

D.start.options.forEach(o => {
  if (!D.flows[o.flow]) fail(`start option "${o.label}" points at missing flow "${o.flow}"`);
});

function checkStep(where, s) {
  if (s.result) {
    if (!["danger", "stop", "check"].includes(s.level)) fail(`${where}: bad level "${s.level}"`);
    if (!["Likely", "Possible", "Needs a mechanic"].includes(s.confidence)) fail(`${where}: bad confidence "${s.confidence}"`);
    if (!s.title || !s.why) fail(`${where}: result needs a title and a why`);
    (s.links || []).forEach(l => {
      if (l.flow && !D.flows[l.flow]) fail(`${where}: link to missing flow "${l.flow}"`);
      if (!l.flow && !l.href) fail(`${where}: link "${l.label}" has no target`);
    });
  } else {
    if (!s.q || !Array.isArray(s.options) || s.options.length < 2) fail(`${where}: a question needs text and at least two options`);
  }
}

Object.entries(D.shared).forEach(([id, s]) => checkStep("shared/" + id, s));

flowIds.forEach(fid => {
  const f = D.flows[fid];
  if (!f.steps[f.first]) fail(`${fid}: first step "${f.first}" is missing`);
  Object.entries(f.steps).forEach(([id, s]) => {
    if (D.shared[id]) fail(`${fid}/${id}: clashes with a shared step id`);
    checkStep(`${fid}/${id}`, s);
    (s.options || []).forEach(o => {
      const n = o.next === "@flow" ? f.first : o.next;
      if (!f.steps[n] && !D.shared[n]) fail(`${fid}/${id}: option "${o.label}" points at missing step "${o.next}"`);
    });
  });

  // every step reachable from the battery check; every path ends in a result
  const seen = new Set();
  const walk = (id, depth) => {
    if (depth > 30) return fail(`${fid}: path too deep at "${id}" (loop?)`);
    const s = D.shared[id] || f.steps[id];
    if (!s) return; // already reported as a missing step above
    seen.add(id);
    if (s.result) return;
    s.options.forEach(o => walk(o.next === "@flow" ? f.first : o.next, depth + 1));
  };
  walk("battery-check", 0);
  Object.keys(f.steps).forEach(id => { if (!seen.has(id)) fail(`${fid}/${id}: can't be reached`); });
  if (!seen.has("battery-danger")) fail(`${fid}: battery-danger result not reachable`);
});
if (D.shared["battery-check"].options.find(o => o.label === "Yes").next !== "battery-danger")
  fail("battery check: Yes must lead to battery-danger");
if (!D.shared["battery-danger"].call911) fail("battery-danger must show the Call 911 button");
if (!failed) ok(`${flowIds.length} flows, all steps reachable, every path ends in a result, battery check first`);

/* ---------- 2. no unsafe advice anywhere ---------- */
console.log("Unsafe-advice phrases");
const BANNED = [
  /bypass(ing)? the (bms|battery)/i,
  /disable (the )?(bms|battery protection)/i,
  /(remove|unlock|raise|increase) the speed limit/i,
  /de-?restrict/i,
  /open (up )?the battery( pack| case)? (and|to)/i,
  /rebuild (the|your) battery/i,
  /any charger (will|works)/i
];
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith(".html"))
  .concat(...["error-codes", "learn"].map(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith(".html")).map(f => d + "/" + f)));
const texts = pages.map(f => [f, fs.readFileSync(path.join(ROOT, f), "utf8")])
  .concat(["js/diagnose-data.js", "data/error-codes.json", "data/learn.json"].map(f => [f, fs.readFileSync(path.join(ROOT, f), "utf8")]));
let unsafe = 0;
texts.forEach(([f, t]) => BANNED.forEach(re => {
  const m = t.match(re);
  if (m) { unsafe++; fail(`${f}: unsafe phrase "${m[0]}"`); }
}));
if (!unsafe) ok(`${texts.length} files clean`);

/* ---------- 3. every internal link points at a real page ---------- */
console.log("Internal links");
let broken = 0;
texts.forEach(([f, t]) => {
  for (const m of t.matchAll(/href[=:]\s*"((?:\.\.\/)?(?:[a-z0-9-]+\/)?[a-z0-9-]+\.html)(#[^"]*)?"/g)) {
    // pages resolve links from their own folder; data files are used by pages at the site root
    const base = f.endsWith(".html") ? path.dirname(f) : "";
    const target = path.join(ROOT, base, m[1]);
    if (!fs.existsSync(target)) { broken++; fail(`${f}: link to missing ${m[1]}`); }
  }
});
for (const m of fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8").matchAll(/ebikebuy\.com\/((?:[a-z0-9-]+\/)?[a-z0-9-]+\.html)/g)) {
  if (!fs.existsSync(path.join(ROOT, m[1]))) { broken++; fail(`sitemap: ${m[1]} doesn't exist`); }
}
if (!broken) ok("all .html links and sitemap entries resolve");
let wrongCur = 0;
texts.forEach(([f, t]) => {
  const bar = (t.match(/<nav class="helpbar"[\s\S]*?<\/nav>/) || [""])[0];
  const cur = (bar.match(/href="([^"]+)" aria-current="page"/) || [])[1];
  if (cur && !f.startsWith("error-codes/") && path.basename(cur) !== path.basename(f)) { wrongCur++; fail(`${f}: help bar marks ${cur} as the current page`); }
});
if (!wrongCur) ok("help bar marks the right page as current");

/* ---------- 4. error-code data ---------- */
console.log("Error codes");
const EC = JSON.parse(fs.readFileSync(path.join(ROOT, "data/error-codes.json"), "utf8"));
const seenCodes = new Set();
let ecBad = 0;
EC.codes.forEach(c => {
  const id = `${c.system}/${c.code}`;
  const bad = m => { ecBad++; fail(`${id}: ${m}`); };
  if (!EC.systems[c.system]) bad("unknown system");
  if (seenCodes.has(id)) bad("listed twice");
  seenCodes.add(id);
  const sys = EC.systems[c.system] || {};
  let host = ""; try { host = new URL(c.source_url).hostname; } catch (e) {}
  if (!/^https:/.test(c.source_url || "") || !(sys.source_domains || []).some(d => host === d || host.endsWith("." + d)))
    bad(`needs a source URL on the maker's own site (${(sys.source_domains || []).join(", ")})`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.verified_on || "")) bad("needs a verified_on date (YYYY-MM-DD)");
  if (!["help-center", "manual"].includes(c.source_type)) bad("source_type must be help-center or manual");
  if (!["check", "dealer"].includes(c.severity)) bad("severity must be check or dealer");
  if (!c.title || !c.maker_says || !c.plain || !(c.maker_fix || []).length) bad("needs title, maker_says, maker_fix and plain");
});
if (!ecBad) ok(`${EC.codes.length} codes, each with a maker source and date, no duplicates`);
const { execFileSync } = require("child_process");
try { execFileSync("node", [path.join(ROOT, "tools/build-codes.js"), "--check"], { stdio: "pipe" }); ok("error-code pages match the data"); }
catch (e) { fail("error-code pages are out of date: run node tools/build-codes.js (" + String(e.stdout).trim() + ")"); }
const sm = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
const missingSm = fs.readdirSync(path.join(ROOT, "error-codes")).filter(f => f.endsWith(".html") && !sm.includes("error-codes/" + f));
if (missingSm.length) fail(`sitemap is missing ${missingSm.length} error-code page(s); run node tools/build-codes.js`); else ok("every error-code page is in the sitemap");

/* ---------- 5. recalls ---------- */
console.log("Recalls");
const RC = JSON.parse(fs.readFileSync(path.join(ROOT, "data/recalls.json"), "utf8"));
let rcBad = 0;
RC.items.concat(RC.notices).forEach((r, i) => {
  const bad = m => { rcBad++; fail(`recall ${r.brand || r.title} (${r.date}): ${m}`); };
  let host = ""; try { host = new URL(r.url).hostname; } catch (e) {}
  if (!/^https:/.test(r.url || "") || !(host === "cpsc.gov" || host.endsWith(".cpsc.gov"))) bad("needs a cpsc.gov URL");
  if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(r.date || "")) bad("date must be YYYY, YYYY-MM or YYYY-MM-DD");
  if (r.type && !["recall", "warning"].includes(r.type)) bad("type must be recall or warning");
});
if (!/^\d{4}-\d{2}-\d{2}$/.test(RC.checked_on || "")) fail("recalls: checked_on date missing");
if (!rcBad) ok(`${RC.items.length} recalls and warnings, each linked to cpsc.gov`);
try { execFileSync("node", [path.join(ROOT, "tools/build-recalls.js"), "--check"], { stdio: "pipe" }); ok("recalls page matches the data"); }
catch (e) { fail("recalls.html is out of date: run node tools/build-recalls.js"); }

/* ---------- 6. learn ---------- */
console.log("Learn");
const LN = JSON.parse(fs.readFileSync(path.join(ROOT, "data/learn.json"), "utf8"));
const slugs = new Set(LN.articles.map(a => a.slug));
let lnBad = 0;
LN.articles.forEach(a => {
  const bad = m => { lnBad++; fail(`learn/${a.slug}: ${m}`); };
  if (!/^[a-z0-9-]+$/.test(a.slug)) bad("slug must be lowercase letters, numbers and dashes");
  if (!a.title || !a.what || !a.does || !a.category) bad("needs title, what, does and category");
  (a.related || []).forEach(s => { if (!slugs.has(s)) bad(`related article "${s}" doesn't exist`); });
  if (a.diagnose && !D.flows[a.diagnose]) bad(`diagnose flow "${a.diagnose}" doesn't exist`);
  if (!(a.keywords || []).length) bad("needs search keywords");
});
if (slugs.size !== LN.articles.length) fail("learn: duplicate slugs");
if (!lnBad) ok(`${LN.articles.length} articles, related links and diagnose links all valid`);
try { execFileSync("node", [path.join(ROOT, "tools/build-learn.js"), "--check"], { stdio: "pipe" }); ok("learn pages and sitemap match the data"); }
catch (e) { fail("learn pages are out of date: run node tools/build-learn.js (" + String(e.stdout).trim() + ")"); }

/* ---------- 7. My garage data ---------- */
console.log("My garage");
{
  const G = require("../js/garage-store.js");
  const mem = {}; const storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  let gBad = 0; const check = (c, m) => { if (!c) { gBad++; fail("garage: " + m); } };
  let d = G.load(storage);
  check(d.bikes.length === 0, "a new phone starts empty");
  const id = G.addBike(d, { brand: "Rad", model: "RadWagon 4", system: "nonsense", serial: "ABC123" });
  check(d.bikes.length === 1 && d.bikes[0].name === "Rad RadWagon 4", "bike gets a name from brand and model");
  check(d.bikes[0].system === "unknown", "unknown motor systems are stored as unknown");
  check(G.addLog(d, { bikeId: id, date: "2026-10-01", work: "New rear tire" }), "service entry saves");
  check(G.addLog(d, { bikeId: "nope", date: "2026-10-01", work: "x" }) === null, "entry for a missing bike is refused");
  check(G.addLog(d, { bikeId: id, date: "10/01/2026", work: "x" }) === null, "entry with a bad date is refused");
  check(G.addReminder(d, id, "Lube chain", "2026-10-10") && G.addReminder(d, id, "Shop check", "2027-04-01"), "reminders save");
  check(G.due(d, "2026-10-23").map(r => r.what).join() === "Lube chain", "only reminders on or before today are due");
  check(G.addDiagnosis(d, { bikeId: id, date: "2026-10-23", title: "A brake lever may be cutting the motor", path: "no-assist/battery-check" }), "saved check stores");
  check(G.save(storage, d), "saves to storage");
  const back = G.load(storage);
  check(back.bikes.length === 1 && back.log.length === 1 && back.reminders.length === 2 && back.diagnoses.length === 1, "everything survives a reload");
  check(G.linksFor(back.bikes[0]).recalls === "recalls.html?q=Rad", "bike links to its brand's recalls");
  check(G.linksFor({ system: "bosch" }).codes === "error-codes/bosch.html", "bike links to its error codes");
  const restored = G.importText(G.exportText(back));
  check(JSON.stringify(restored) === JSON.stringify(back), "a backup file restores exactly");
  check(G.importText('{"bikes":[{"id":"x","name":"<img src=x onerror=alert(1)>","system":"bosch","evil":"y"}],"log":[{"bikeId":"zz","date":"2026-01-01","work":"orphan"}]}').log.length === 0, "imported entries for missing bikes are dropped");
  check(!("evil" in G.importText('{"bikes":[{"id":"x","evil":"y"}]}').bikes[0]), "unknown fields are dropped on import");
  let threw = false; try { G.importText("not json"); } catch (e) { threw = true; }
  check(threw, "a file that isn't a backup is rejected");
  G.removeBike(back, id);
  check(back.bikes.length === 0 && back.log.length === 0 && back.reminders.length === 0 && back.diagnoses[0].bikeId === "", "removing a bike removes its log and reminders but keeps saved checks");
  storage.setItem(G.KEY, "{broken");
  check(G.load(storage).bikes.length === 0, "corrupt saved data loads as an empty garage instead of crashing");
  if (!gBad) ok("bikes, service log, reminders, saved checks, backup and import all behave");
}

/* ---------- 8. shop app (shop/) ---------- */
console.log("Shop app");
{
  const S = require("../shop/logic.js");
  let sBad = 0; const check = (c, m) => { if (!c) { sBad++; fail("shop: " + m); } };
  // money: whole cents, same rounding as the database
  check(S.toCents("24.99") === 2499 && S.toCents("$1,024.5") === 102450 && Number.isNaN(S.toCents("12.345")) && Number.isNaN(S.toCents("abc")), "prices parse to whole cents and reject bad input");
  check(S.lineCents("1.5", "19.99") === 2999, "1.5 x $19.99 rounds half up to $29.99");
  check(S.lineCents("3", "0.10") === 30 && S.lineCents("0.33", "3.00") === 99, "line amounts don't drift");
  const t = S.totals([{ qty: 2, unit_price: "24.99", taxable: true }, { qty: 1, unit_price: "45.00", taxable: false }], "0.065");
  check(t.subtotal === 9498 && t.taxable === 4998 && t.tax === 325 && t.total === 9823, "estimate 2 x 24.99 + 45 labor at 6.5% = $98.23 (matches 003_rls_tests.sql)");
  check(S.totals([], "0.07").total === 0, "an empty estimate totals $0.00");
  check(S.totals([{ qty: 1, unit_price: "0.07", taxable: true }], "0.0700").tax === 0 && S.totals([{ qty: 1, unit_price: "7.15", taxable: true }], "0.0700").tax === 50, "tax rounds to the nearest cent, half up");
  check(S.percentToRate("6.5") === "0.0650" && S.percentToRate("7") === "0.0700" && S.percentToRate("abc") === null && S.percentToRate("150") === null, "tax percent converts to a rate");
  check(S.fmt(9823) === "$98.23" && S.fmt(123456789) === "$1,234,567.89" && S.fmt(5) === "$0.05", "money displays correctly");
  // workflow: logic.js must match the database's allowed moves exactly
  const sqlText = fs.readFileSync(path.join(ROOT, "shop/sql/002_build28.sql"), "utf8");
  const block = (sqlText.match(/insert into public\.ticket_status_transitions[\s\S]*?on conflict do nothing;/) || [""])[0];
  const fromSql = [...block.matchAll(/\('([a-z_]+)','([a-z_]+)'\)/g)].map(m => m[1] + ">" + m[2]).sort();
  const fromJs = Object.entries(S.TRANSITIONS).flatMap(([f, tos]) => tos.map(x => f + ">" + x)).sort();
  check(fromSql.length > 10 && JSON.stringify(fromSql) === JSON.stringify(fromJs), "status moves in shop/logic.js match the database exactly");
  check(!S.canMove("checked_in", "completed") && !S.canMove("completed", "in_progress") && S.canMove("ready_pickup", "completed"), "a ticket can't skip ahead or reopen once completed");
  check(S.STATUSES.every(s => S.TRANSITIONS[s.key]) && Object.keys(S.TRANSITIONS).length === S.STATUSES.length, "every status has a rule");
  // stock: only not-yet-deducted parts are offered for deduction
  const usage = [{ id: 1, consumed_at: null }, { id: 2, consumed_at: "2026-11-30T10:00:00Z" }];
  check(S.pendingDeductions(usage).map(u => u.id).join() === "1" && S.pendingDeductions(S.pendingDeductions(usage).map(u => ({ ...u, consumed_at: "x" }))).length === 0, "already-deducted parts are never offered again");
  check(/inventory_movements_one_consume_per_usage[\s\S]*where reason = 'consume'/.test(sqlText), "the database blocks a second deduction of the same part");
  check(S.isLowStock({ qty_on_hand: 2, low_stock_threshold: 3 }) && !S.isLowStock({ qty_on_hand: 5, low_stock_threshold: 3 }) && !S.isLowStock({ qty_on_hand: 0, low_stock_threshold: 0 }), "low-stock rule");
  // scanner
  const data = { bikes: [{ id: "b1", passport_code: "EBP-1A2B3C4D5E", serial_number: "SN 77" }], tickets: [{ id: "t1", ticket_number: 12 }] };
  check(S.resolveScan("EBP-1A2B3C4D5E\r", data).kind === "bike", "a scanned passport code (with Enter) finds the bike");
  check(S.resolveScan("https://ebikebuy.com/p/ebp-1a2b3c4d5e", data).kind === "bike", "a passport code inside a link still works");
  check(S.resolveScan("#12", data).kind === "ticket" && S.resolveScan("12", data).kind === "ticket", "ticket numbers resolve");
  check(S.resolveScan("sn77", data).kind === "bike", "serial numbers resolve, ignoring spaces and case");
  check(S.resolveScan("EBP-FFFFFFFFFF", data).kind === "none" && S.resolveScan("", data).kind === "none" && S.resolveScan("T-99", data).kind === "none", "unknown scans get a friendly 'not found'");
  // search
  const sd = { customers: [{ id: "c1", name: "Pat Rider", phone: "(772) 555-0199" }], bikes: [{ id: "b1", brand: "Lectric", model: "XP 3.0", name: "Lectric XP 3.0", serial_number: "LXP3-99" }],
    tickets: [{ id: "t1", ticket_number: 7, customer_id: "c1", bike_id: "b1", complaint: "Brakes" }, { id: "t2", ticket_number: 8, customer_id: "x", bike_id: "y", complaint: "Flat" }] };
  check(["#7", "7", "0199", "pat", "lectric xp", "LXP3"].every(q => S.searchTickets(q, sd).map(x => x.id).join() === "t1"), "search by ticket, phone digits, name, bike and serial");
  check(S.searchTickets("", sd).length === 2 && S.searchTickets("zzz", sd).length === 0, "empty search shows all, no match shows none");
  // CSV
  const csv = S.toCSV([{ a: 'Say "hi", ok', b: "=HYPERLINK(1)" }], [{ label: "A", key: "a" }, { label: "B", key: "b" }]);
  check(csv === 'A,B\r\n"Say ""hi"", ok",\'=HYPERLINK(1)\r\n', "CSV quotes text and stops formulas running in Excel");
  // no secrets in the browser files
  const shopFiles = ["shop/index.html", "shop/app.js", "shop/logic.js", "shop/config.js"].map(f => [f, fs.readFileSync(path.join(ROOT, f), "utf8")]);
  shopFiles.forEach(([f, txt]) => {
    if (/service_role|sb_secret_/i.test(txt.replace(/\/\/.*$/gm, "").replace(/never[^\n]*/gi, ""))) { sBad++; fail(`shop: ${f} mentions a service_role / secret key`); }
    (txt.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g) || []).forEach(j => {
      try { if (JSON.parse(Buffer.from(j.split(".")[1], "base64").toString()).role !== "anon") { sBad++; fail(`shop: ${f} contains a key that isn't the public anon key`); } } catch (e) {}
    });
  });
  check(/noindex/.test(shopFiles[0][1]), "shop page is kept out of search engines");
  check(!/\bdelete\s+on\s+public\.(repair_tickets|approval_events|inventory_movements|ticket_activity_log)\s+to\s+authenticated/i.test(sqlText), "tickets, approvals, stock history and activity can't be deleted");
  if (!sBad) ok("money, status rules, stock guard, scanner, search, CSV and no secret keys");
}

/* ---------- 9. reminders (don't fail) ---------- */
if (!D.reviewed || /pending/i.test(D.reviewed)) warn("diagnose flows not yet signed off by a mechanic (DIAGNOSE.reviewed)");

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
