// XFT Att göra – testagenter för användbarhet och användarvänlighet.
// Agent 1 (flöden): går igenom varje arbetsflöde som olika personer, på tre skärmar och i tre lägen.
// Agent 2 (regler): granskar varje skärm efter varje steg mot fasta regler.
// Kör: cd tests && npm install && npx playwright install chromium && node ux-agent.js
// Resultat: tests/out/rapport.md och skärmbilder i tests/out/.
const { chromium, devices } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");

const ROOT = path.join(__dirname, ".."), OUT = path.join(__dirname, "out");
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const MOCK = fs.readFileSync(path.join(__dirname, "mock-supabase.js"), "utf8");
const QUICK = process.argv.includes("--snabb");

/* ---------- påhittad testdata (inga riktiga kunder) ---------- */
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const add = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) };
const TODAY = iso(new Date());
function seed() {
  const now = new Date().toISOString();
  const T = (id, o) => ({ col: "uppg", id, updated_at: now, data: { client: "", title: "", prio: 2, who: [], due: TODAY, dueText: "", desc: "", items: {}, done: false, archived: false, asks: {}, wait: { on: "", what: "", since: "", by: "", follow: "" }, order: 1, created: now, createdBy: "Natalie", updated: now, updatedBy: "Natalie", ...o } });
  const I = (...xs) => Object.fromEntries(xs.map((x, i) => ["i" + (i + 1), typeof x === "string" ? { text: x, done: false, order: i + 1 } : { order: i + 1, ...x }]));
  return {
    team: [{ email: "natalie@test.se", name: "Natalie" }, { email: "kevin@test.se", name: "Kevin" }, { email: "martin@test.se", name: "Martin" }, { email: "jakob@test.se", name: "Jakob" }, { email: "petrus@test.se", name: "Petrus" }],
    docs: [
      T("t1", { client: "Kund Alfa", title: "Godkänna manus före inspelningen", prio: 1, who: ["Natalie"], desc: "Material: https://drive.google.com/drive/folders/test", items: I({ text: "Genomför onboarding.", done: true, doneBy: "Natalie", doneAt: now }, "Lämna komplett brief till Petrus.", "Säkerställ godkännande från kunden."), hp: { type: "Inspelning", date: add(6), time: "", label: "Inspelning" } }),
      T("t2", { client: "Kund Beta", title: "Inhämta återstående feedback", prio: 2, who: ["Natalie"], items: I("Kontakta kunden och inhämta återstående feedback."), moves: 2, firstDue: add(-2) }),
      T("t3", { client: "Kund Gamma", title: "Boka feedbackmöte", prio: 2, who: ["Natalie"], items: I("Kontakta kunden och boka feedbackmöte.", "Leverera filmerna i 4:5.") }),
      T("t4", { client: "Kund Delta", title: "Besluta vem som ska filma", prio: 1, who: ["Natalie"], slot: "kvall", items: I("Ta beslut på ledningsmötet.") }),
      T("t5", { client: "Kund Epsilon", title: "Förbered inspelning", prio: 1, who: ["Kevin"], items: I("Boka utrustning.", "Bekräfta plats med filmaren.", "Skicka körschema.") }),
      T("t6", { client: "Kund Zeta", title: "Leverera slutfilmer", prio: 2, who: ["Kevin"], items: I("Ladda upp slutversioner."), hp: { type: "Leverans", date: add(3), time: "", label: "Leverans" } }),
      T("t7", { client: "Kund Eta", title: "Schemalägg inlägg", prio: 2, who: ["Martin"], items: I("Schemalägg inlägg på LinkedIn.") }),
      T("t8", { client: "Kund Theta", title: "Lägg in texthook", prio: 2, who: [], items: I("Lägg in texthook på reel 10.") }),
      T("t10", { client: "Kund Kappa", title: "Följ upp offert", who: ["Natalie"], items: I({ text: "Skicka offert till kunden.", done: true, doneBy: "Natalie", doneAt: now, note: "Skickad", follow: TODAY }) }),
      T("t11", { client: "Kund Lambda", title: "Godkännande av manus", who: ["Natalie"], wait: { on: "kund", what: "Godkännande av manus", since: now, by: "Natalie", follow: add(4) }, items: I("Skicka manus till kunden.") }),
      T("t9", { client: "Kund Iota", title: "Klar uppgift från igår", who: ["Natalie"], done: true, doneAt: new Date(Date.now() - 864e5).toISOString(), doneBy: "Natalie", doneNote: "Kunden godkände.", items: I({ text: "Skicka offert.", done: true, doneBy: "Natalie", doneAt: now }) }),
    ].concat([{ col: "spika", id: "s1", updated_at: now, data: { text: "Kund Alfa – datum för inspelning 2", done: false, order: 1 } }]).concat([{ col: "log", id: "l1", updated_at: now, data: { ref: "t1", type: "change", text: "skapade uppgiften", by: "Natalie", at: now, refTitle: "Kund Alfa" } }])
  };
}

/* ---------- liten webbserver ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".jpg": "image/jpeg", ".css": "text/css" };
const server = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html"; const p = path.join(ROOT, f); if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); return r.end() } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r) });

/* ---------- Agent 2: regler ---------- */
async function audit(page, where) {
  return page.evaluate((where) => {
    const M = document.getElementById("main"), MR = M && M.getBoundingClientRect();
    const out = [], vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!(r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05 && !e.closest("[hidden]"))) return false; if (M && M.contains(e) && (r.bottom <= MR.top + 2 || r.top >= MR.bottom - 2)) return false; return r.bottom > 0 && r.top < innerHeight };
    const W = innerWidth, label = e => ((e.innerText || "").trim() || [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ").trim() || e.getAttribute("aria-label") || e.className || e.tagName).replace(/\s+/g, " ").slice(0, 60) + (e.className ? " [" + String(e.className).slice(0, 30) + " i " + String(e.parentElement && e.parentElement.className).slice(0, 30) + "]" : " [" + e.tagName.toLowerCase() + " i " + String(e.parentElement && e.parentElement.className).slice(0, 30) + "]");
    const add = (regel, text) => out.push({ regel, text, where });
    if (document.documentElement.scrollWidth > W + 1) add("Scroll åt sidan", `Sidan är ${document.documentElement.scrollWidth}px bred men skärmen ${W}px`);
    // samma uppgift två gånger i samma yta
    for (const root of [document.getElementById("main"), document.getElementById("thread")]) {
      if (!root || !vis(root)) continue; const c = {};
      root.querySelectorAll("[data-tid]").forEach(e => { if (!vis(e) || e.closest(".side2")) return; const col = e.closest(".tcol"); const k = (col ? col.id + ":" : "") + e.dataset.tid; c[k] = (c[k] || 0) + 1 });
      Object.entries(c).filter(([, n]) => n > 1).forEach(([id]) => add("Dubblering", `Uppgift ${id} visas ${c[id]} gånger samtidigt (${where.split(" · ").slice(1).join(" · ")})`));
    }
    const forms = [...document.querySelectorAll(".nf,.ia,.sheet,#menu form")].filter(vis);
    if (forms.length > 1) add("Flera formulär", `${forms.length} formulär är öppna samtidigt`);
    // text, avklippt, utanför skärmen
    const texts = [...document.querySelectorAll("body *")].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1));
    texts.forEach(e => {
      const s = getComputedStyle(e), fs = parseFloat(s.fontSize), r = e.getBoundingClientRect();
      if (fs < 12) add("För liten text", `${fs}px: "${label(e)}"`);
      if ((s.textOverflow === "ellipsis" || s.overflow === "hidden") && e.scrollWidth > e.clientWidth + 2 && s.whiteSpace === "nowrap") add("Avklippt text", `"${label(e)}"`);
      if (r.right > W + 1 && !e.closest(".silk,.bgwrap")) add("Utanför skärmen", `"${label(e)}"`);
      const t = e.innerText || "";
      if (/\b\d{4}-\d\d-\d\d\b/.test(t)) add("Datumformat", `Tekniskt datum syns: "${label(e)}"`);
      if (/\b(undefined|null|NaN)\b|\[object/.test(t)) add("Trasig text", `"${label(e)}"`);
      // kontrast mot bakgrund (glas läggs ovanpå temats grundfärg)
      const base = document.body.classList.contains("m-ljus") ? [251, 239, 242] : [59, 11, 23];
      const rgba = c => (c.match(/[\d.]+/g) || []).map(Number);
      let bg = base.slice(), chain = [];
      for (let p = e; p && p !== document.documentElement && p !== document.body; p = p.parentElement) { const b = rgba(getComputedStyle(p).backgroundColor); if (b.length >= 3 && (b[3] ?? 1) > 0) chain.unshift(b) }
      chain.forEach(b => { const a = b[3] ?? 1; bg = bg.map((v, i) => v * (1 - a) + b[i] * a) });
      const fg = rgba(s.color), fa = fg[3] ?? 1, col = bg.map((v, i) => v * (1 - fa) + fg[i] * fa);
      const L = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }); return .2126 * r + .7152 * g + .0722 * b };
      const ratio = (Math.max(L(col), L(bg)) + .05) / (Math.min(L(col), L(bg)) + .05);
      const need = fs >= 18 || (fs >= 14 && +s.fontWeight >= 700) ? 3 : 4.5;
      if (ratio < need && !e.closest("input,textarea") && !e.matches("input,textarea")) add("Låg kontrast", `${ratio.toFixed(1)}:1 (krav ${need}:1): "${label(e)}"`);
    });
    // klickytor
    const covered = e => { const r = e.getBoundingClientRect(), x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1), top = document.elementFromPoint(x, y); return top && !e.contains(top) && !top.contains(e) };
    const clickables = [...document.querySelectorAll("button,a,label.chip,[data-open],[data-pick]")].filter(e => vis(e) && !covered(e));
    clickables.forEach(e => { const r = e.getBoundingClientRect(); if (r.height < 22 && !e.matches(".lk,.more2,a.lnk")) add("För liten klickyta", `${Math.round(r.height)}px hög: "${label(e)}"`) });
    for (let i = 0; i < clickables.length; i++) for (let j = i + 1; j < clickables.length; j++) {
      const a = clickables[i], b = clickables[j]; if (a.contains(b) || b.contains(a)) continue;
      const clip = (e, r) => { if (!(M && M.contains(e))) return r; return { left: Math.max(r.left, MR.left), right: Math.min(r.right, MR.right), top: Math.max(r.top, MR.top), bottom: Math.min(r.bottom, MR.bottom) } };
      const r = clip(a, a.getBoundingClientRect()), q = clip(b, b.getBoundingClientRect());
      const ox = Math.min(r.right, q.right) - Math.max(r.left, q.left), oy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      const layer = e => e.closest("#thread") ? 1 : e.closest("#menu") ? 2 : e.closest(".toast") ? 3 : 0;
      if (layer(a) !== layer(b)) continue;
      if (ox > 4 && oy > 4) add("Överlapp", `"${label(a)}" ligger över "${label(b)}"`);
    }
    // motstridiga knappar
    const db = JSON.parse(localStorage.mockdb || "{}").docs || [];
    document.querySelectorAll("[data-tid]").forEach(card => {
      if (!vis(card)) return; const d = (db.find(x => x.col === "uppg" && x.id === card.dataset.tid) || {}).data || {};
      const scope = card.closest("#thread") || card;
      const btns = [...scope.querySelectorAll("button")].filter(vis).map(b => b.innerText.trim());
      if (d.wait && d.wait.on && btns.includes("Väntar på kund")) add("Motstridigt", `"Väntar på kund" visas för en uppgift som redan väntar (${d.client})`);
      if (d.done && btns.includes("Klar")) add("Motstridigt", `"Klar" visas för en uppgift som redan är klar (${d.client})`);
    });
    // versaler, två saker på en rad, korta datum
    texts.forEach(e => {
      const t = (e.innerText || "").trim(), s = getComputedStyle(e);
      if (s.textTransform === "uppercase" && t.length > 3) add("Versaler", `"${label(e)}"`);
      else if (/\b[A-ZÅÄÖ]{4,}\b/.test(t.replace(/\bXFT\b|\bTO DO\b|\bSSD\b/g, ""))) add("Versaler", `"${label(e)}"`);
      if (/ · /.test(t) && t.length < 160) add("Två saker på en rad", `"${label(e)}"`);
      if (/\b\d{1,2}\/\d{1,2}\b/.test(t)) add("Kort datum", `"${label(e)}"`);
    });
    // amerikanska datumfält, fält utan rubrik, symbolknappar utan namn
    document.querySelectorAll("input,select,textarea").forEach(f => {
      if (!vis(f)) return;
      if (f.type === "date" && +getComputedStyle(f).opacity > 0.2) add("Datumfält i fel format", `Ett datumfält visas som mm/dd/åååå`);
      const lab = f.getAttribute("aria-label") || f.placeholder || (f.closest("label") && f.closest("label").innerText.trim()) || (f.closest(".frow") && f.closest(".frow").innerText.trim()) || (f.previousElementSibling && f.previousElementSibling.innerText);
      if (!lab && f.type !== "date") add("Fält utan rubrik", `${f.tagName.toLowerCase()}#${f.id}`);
      // skrivfält: hela texten ska synas, och fält för meningar ska ha plats för flera rader
      const fr = f.getBoundingClientRect(), nm = f.id ? "#" + f.id : (lab || f.className || "fält").toString().slice(0, 40);
      if (f.tagName === "INPUT" && /^(text|search|)$/.test(f.type) && f.value && f.scrollWidth > f.clientWidth + 2) add("Texten syns inte", `Fältet ${nm} rullar i sidled, början av texten är dold`);
      if (f.tagName === "TEXTAREA" && f.id !== "mT" && !f.closest(".paste")) {
        if (f.scrollHeight > f.clientHeight + 4 && f.clientHeight < innerHeight * 0.5) add("Texten syns inte", `Fältet ${nm} visar inte hela texten`);
        if (!f.classList.contains("one") && fr.height < 70) add("Skrivfältet är en smal rad", `Fältet ${nm} är ${Math.round(fr.height)}px högt`);
        if (fr.width < 240) add("Skrivfältet är för smalt", `Fältet ${nm} är ${Math.round(fr.width)}px brett`);
      }
    });
    clickables.forEach(e => { const t = (e.innerText || "").trim(); if (t && t.length <= 1 && !e.getAttribute("aria-label")) add("Knapp utan namn", `"${t}"`) });
    // sidhuvudet: logga och meny på samma rad
    const lg = document.querySelector(".top .logo"), av = document.getElementById("bMe");
    if (lg && av && vis(av) && Math.abs(lg.getBoundingClientRect().top - av.getBoundingClientRect().top) > 12) add("Sidhuvudet bryts", "Menyknappen hamnar på en egen rad under loggan");
    // aviseringen får inte täcka knappar, fält eller det man arbetar med
    const tst = document.getElementById("toast");
    if (tst && !tst.hidden && tst.offsetParent) { const tr = tst.getBoundingClientRect();
      [...document.querySelectorAll("#main button,#main input,#main select,#main textarea,#thread button,#thread input,#thread select,#thread textarea,.top button,label.chip,.datebtn,.datefld")].filter(e => vis(e) && !tst.contains(e)).forEach(e => { const r = e.getBoundingClientRect(); const ox = Math.min(r.right, tr.right) - Math.max(r.left, tr.left), oy = Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top); if (ox > 4 && oy > 4) add("Aviseringen täcker", `"${label(e)}"`) }); }
    // för många val på en gång
    const th = document.getElementById("thread");
    if (th && vis(th)) { const n = [...th.querySelectorAll("button,select,input,textarea,a")].filter(e => vis(e) && !covered(e)).length; if (n > 34) add("För många val", `Panelen visar ${n} knappar och fält samtidigt`) }
    // luft mellan kort
    const cards = [...document.querySelectorAll("#main .gcard")].filter(vis);
    for (let i = 1; i < cards.length; i++) { const a = cards[i - 1].getBoundingClientRect(), b = cards[i].getBoundingClientRect(); if (Math.abs(a.left - b.left) < 2 && b.top - a.bottom >= 0 && b.top - a.bottom < 5) add("För lite luft", `Kort ligger tätt: "${label(cards[i]).slice(0, 40)}"`) }
    const en = (document.body.innerText.match(/\b(Loading|Submit|Cancel|Save|Delete|Error)\b/g) || []);
    if (en.length) add("Engelska ord", en.join(", "));
    return out;
  }, where);
}

/* ---------- Agent 1: flöden ---------- */
const F = []; let shot = 0;
async function step(ctx, name, fn) {
  const { page } = ctx; const before = ctx.errs.length;
  try { await fn(page); await page.waitForTimeout(250) } catch (e) { F.push({ regel: "Flödet bröts", text: `${name}: ${String(e.message).split("\n")[0]}`, where: ctx.tag }) }
  ctx.errs.slice(before).forEach(m => F.push({ regel: "JavaScript-fel", text: `${name}: ${m}`, where: ctx.tag }));
  (await audit(page, ctx.tag + " · " + name)).forEach(x => F.push(x));
  if (!ctx.noShots) await page.screenshot({ path: path.join(OUT, `${String(++shot).padStart(3, "0")}-${ctx.tag}-${name}.png`.replace(/[^\w.\-åäöÅÄÖ]+/g, "_")) });
}
const db = page => page.evaluate(() => JSON.parse(localStorage.mockdb).docs);
const task = async (page, id) => ((await db(page)).find(x => x.id === id) || {}).data || {};
const expect = (cond, ctx, name, text) => { if (!cond) F.push({ regel: "Fel resultat", text: `${name}: ${text}`, where: ctx.tag }) };
async function login(ctx, who) { await ctx.page.evaluate(e => { localStorage.mocksess = JSON.stringify({ user: { id: "u-" + e, email: e } }) }, who); await ctx.page.reload(); await ctx.page.waitForTimeout(900) }

// Klickar varje knapp i en yta och kontrollerar att något synligt händer (agent 1, monkey-del)
async function deadClicks(ctx, scopeSel, name) {
  const { page } = ctx; const n = await page.locator(`${scopeSel} button:visible`).count();
  for (let i = 0; i < Math.min(n, 14); i++) {
    const b = page.locator(`${scopeSel} button:visible`).nth(i); if (!(await b.count())) break;
    const lab = (await b.innerText().catch(() => "")).trim(); if (!lab || /Logga ut|Ta bort|Ja, ta bort|Stäng/.test(lab)) continue;
    const snap = () => page.evaluate(() => document.body.innerText + "|" + document.querySelectorAll(".nf,.ia,.sheet,.toast:not([hidden])").length + "|" + (document.getElementById("thread").hidden ? 0 : 1) + "|" + document.querySelectorAll(".on").length);
    const a = await snap(); await b.click({ timeout: 2000 }).catch(() => { }); await page.waitForTimeout(250); const c = await snap();
    if (a === c) F.push({ regel: "Knappen gör ingenting", text: `${name}: "${lab}"`, where: ctx.tag });
    (await audit(page, `${ctx.tag} · ${name} efter "${lab}"`)).forEach(x => F.push(x));
    await page.keyboard.press("Escape"); await page.reload(); await page.waitForTimeout(700);
  }
}

const LONG = "Ringde kunden och gick igenom feedbacken punkt för punkt. De vill byta musik i film två, korta introt med tre sekunder och lägga till logga i slutet. Skickar ny version på fredag.";
async function runFlows(browser, view, theme) {
  const tag = `${view.name}-${theme}`;
  const context = await browser.newContext({ ...(view.device ? devices[view.device] : { viewport: view.size }), deviceScaleFactor: 1 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => { });
  await context.route("**/supabase-js@*/**", r => r.fulfill({ contentType: "application/javascript", body: MOCK }));
  await context.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: 'window.XFT_CONFIG={url:"https://test.supabase.co",key:"test"}' }));
  await context.route("**/fonts.googleapis.com/**", r => r.abort()); await context.route("**/fonts.gstatic.com/**", r => r.abort());
  const s = JSON.stringify(seed());
  await context.addInitScript(([s, theme]) => { if (!localStorage.mockdb) localStorage.mockdb = s; localStorage.setItem("xft-theme", JSON.stringify({ bg: 1, mode: theme })) }, [s, theme]);
  const page = await context.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()) });
  page.on("popup", p => p.close().catch(() => { }));
  const ctx = { page, errs, tag, noShots: theme !== "bild" && view.name !== "laptop" };
  await page.goto(base); await page.waitForTimeout(700);
  await step(ctx, "inloggning", async p => { if (!(await p.$("#lf"))) throw new Error("Inloggningen visas inte") });
  await login(ctx, "natalie@test.se");
  await step(ctx, "start", async p => { await p.waitForSelector(".nowc", { timeout: 3000 }) });
  if (theme === "bild" && view.name === "laptop") { await deadClicks(ctx, ".nowc", "Gör nu-kortet"); await p_open(ctx, "t3"); await deadClicks(ctx, "#thread", "Uppgiftspanelen"); await page.evaluate(x => { localStorage.mockdb = x }, s); await page.reload(); await page.waitForTimeout(700); }
  await step(ctx, "bocka av punkt", async p => { await p.click(".nowc .rw:not(.d) [data-tk]"); const n = await p.locator(".nf:visible").count(); if (n !== 1) throw new Error(`Anteckningsrutan visas ${n} gånger`) });
  await step(ctx, "skriv lång anteckning", async p => { await p.fill(".nf .nfi", LONG) });
  await step(ctx, "spara anteckning", async p => { await p.click(".nf [data-ns]") });
  await step(ctx, "väntar på kund öppen", async p => { await p.click(".nowc [data-ia^='vantar']"); await p.fill("#iaW", LONG) });
  await step(ctx, "väntar på kund sparad", async p => { await p.click("[data-ias^='vantar']") });
  const waited = (await db(page)).filter(x => x.data.wait && x.data.wait.on === "kund");
  expect(waited.length === 2, ctx, "väntar på kund", `${waited.length} uppgifter väntar, förväntat 2`);
  if (waited.find(x => x.id !== "t11")) { waited[0] = waited.find(x => x.id !== "t11"); await step(ctx, "öppna väntande uppgift", async p => { await p.evaluate(id => { document.querySelector(`[data-open="${id}"]`)?.click() }, waited[0].id) }); }
  await page.keyboard.press("Escape");
  await step(ctx, "flytta öppen", async p => { const b = p.locator(".nowc [data-ia^='flytta']"); if (!(await b.count())) return; await b.click() });
  await step(ctx, "flytta till imorgon", async p => { const b = p.locator(".ia [data-iam]"); if (!(await b.count())) return; await b.first().click() });
  await step(ctx, "kommentar öppen", async p => { const b = p.locator(".nowc [data-ia^='kommentera']"); if (!(await b.count())) return; await b.click(); await p.fill("#iaC", LONG); await p.click("[data-iat='Kevin']") });
  await step(ctx, "kommentar skickad", async p => { const b = p.locator("[data-ias^='kommentera']"); if (!(await b.count())) return; await b.click() });
  await step(ctx, "klar med lång text", async p => { const b = p.locator(".nowc [data-ia^='klar']"); if (!(await b.count())) return; await b.click(); await p.fill("#iaK", LONG) });
  await step(ctx, "klar avbruten", async p => { const x = p.locator("[data-iax]"); if (await x.count()) await x.first().click() });
  await step(ctx, "lägg till aktivitet öppen", async p => { await p.click("#bNew") });
  await page.keyboard.press("Escape");
  await step(ctx, "lägg till kvällsaktivitet", async p => { await p.click("#bNew"); await p.fill("#nT", "Förbered frågor till ledningsmötet"); await p.click("#nS2 [data-s='kvall']"); await p.click("#nS") });
  expect((await page.locator(".secl", { hasText: "I kväll" }).count()) === 1, ctx, "kvällsaktivitet", "Rubriken I kväll saknas");
  for (const v of ["team", "veckor", "historik"]) await step(ctx, "vy " + v, async p => { await p.click(`[data-v="${v}"]`) });
  await step(ctx, "klar uppgift i historik", async p => { await p.click(".hrow"); await p.waitForSelector("#thread .okline", { timeout: 2000 }) });
  await step(ctx, "skriv hur på klar punkt", async p => { const l = p.locator("#thread [data-ne]").first(); if (!(await l.count())) return; await l.click(); if (!(await p.locator("#thread .nf:visible").count())) throw new Error("Rutan för att skriva hur visas inte") });
  await page.keyboard.press("Escape");
  await step(ctx, "meny och tema", async p => { await p.click("#bMe"); await p.click("[data-tm='mork']"); await p.click("[data-tm='" + theme + "']") });
  await page.keyboard.press("Escape"); await page.mouse.click(5, 300);
  await step(ctx, "skapa dagens TO DO", async p => {
    await p.click("[data-v='start']"); await p.click("#bMorning"); await p.fill("#mT", "kund alfa: boka logistik inför inspelningen"); await p.click("#mP");
    const reply = { tasks: [{ dup: "", client: "Kund My", title: "Boka logistik inför inspelning", prio: 2, ansvarig: "Kevin", med: [], due: TODAY, dueText: "", slot: "", hp: { type: "Inspelning", date: add(5), time: "09.00", label: "Inspelning" }, desc: "", items: ["Boka transport och utrustning."] }], spika: [] };
    await p.fill("#mR", "```json\n" + JSON.stringify(reply) + "\n```"); await p.click("#mL"); await p.click("#mSave"); await p.waitForTimeout(600);
  });
  const my = (await db(page)).find(x => x.data.client === "Kund My");
  expect(my && my.data.who[0] === "Kevin" && my.data.hp, ctx, "skapa dagens TO DO", "Uppgiften sparades inte med rätt ansvarig och hållpunkt");
  await login(ctx, "kevin@test.se");
  await step(ctx, "kevin start", async p => { await p.waitForSelector(".st-h") });
  if ((await db(page)).some(x => x.data.asks && x.data.asks.Kevin === "Natalie")) expect((await page.locator("text=Natalie frågar").count()) > 0, ctx, "fråga till Kevin", "Frågan från Natalie syns inte i Kevins dag");
  await step(ctx, "kevin eskalerar", async p => { await p.click("[data-v='veckor']"); await p.evaluate(() => document.querySelector('[data-open="t5"]')?.click()); await p.waitForTimeout(300); await p.click("#escOpen"); await p.selectOption("#escR", "Omfattning"); await p.fill("#escT", LONG) });
  await step(ctx, "kevin skickar eskalering", async p => { await p.click("#escS") });
  await page.keyboard.press("Escape");
  await login(ctx, "natalie@test.se"); await page.click("[data-v='start']"); await page.waitForTimeout(300);
  await step(ctx, "natalie ser eskalering", async p => { if (!(await p.locator("text=Kevin har eskalerat").count())) throw new Error("Eskaleringen syns inte hos Natalie") });
  await login(ctx, "jakob@test.se");
  await step(ctx, "jakob utan uppgifter", async p => { await p.waitForSelector(".st-h") });
  await step(ctx, "jakob lägger till egen", async p => { await p.click("#eNew"); await p.fill("#nT", "Jakobs egen uppgift"); await p.click("#nS") });
  expect((await page.locator(".nowc", { hasText: "Jakobs egen uppgift" }).count()) === 1, ctx, "jakob lägger till egen", "Jakobs egna uppgift syns inte i Gör nu");
  // panelen: ändra allt
  await login(ctx, "natalie@test.se");
  const open_ = async id => { await page.click("[data-v='veckor']"); await page.evaluate(id => document.querySelector(`[data-open="${id}"]`)?.click(), id); await page.waitForTimeout(350) };
  await open_("t3");
  await step(ctx, "panel öppen", async p => { if (!(await p.$("#thread .hcard"))) throw new Error("Panelen öppnas inte") });
  await step(ctx, "byt ansvarig", async p => { await p.selectOption("#fO", "Kevin") });
  expect((await task(page, "t3")).who?.[0] === "Kevin", ctx, "byt ansvarig", "Ansvarig sparades inte");
  await step(ctx, "byt ordning", async p => { await p.selectOption("#fP", "1") });
  expect((await task(page, "t3")).prio === 1, ctx, "byt ordning", "Ordningen sparades inte");
  await step(ctx, "byt dag", async p => { await p.fill("#fD", add(2)) });
  expect((await task(page, "t3")).due === add(2), ctx, "byt dag", "Dagen sparades inte");
  await step(ctx, "sätt viktigt datum", async p => { await p.selectOption("#fH", "Leverans"); await p.waitForSelector("#fHD"); await p.fill("#fHD", add(8)) });
  expect((await task(page, "t3")).hp?.date === add(8), ctx, "sätt viktigt datum", "Det viktiga datumet sparades inte");
  await step(ctx, "byt namn på uppgiften", async p => { await p.fill("#fT", "Boka feedbackmöte med kunden"); await p.press("#fT", "Enter") });
  expect((await task(page, "t3")).title === "Boka feedbackmöte med kunden", ctx, "byt namn", "Nytt namn sparades inte");
  await step(ctx, "skriv lång punkt", async p => { await p.fill("#fN", LONG) });
  await step(ctx, "lägg till punkt", async p => { await p.press("#fN", "Enter") });
  await step(ctx, "ta bort punkt", async p => { const b = p.locator("#thread [data-dl]").last(); await b.click() });
  await step(ctx, "lägg till bakgrund", async p => { await p.click("#fXe"); await p.fill("#fX", LONG + " Läs mer: https://drive.google.com/x") });
  await step(ctx, "spara bakgrund", async p => { await p.click("#fXs") });
  expect(/drive/.test((await task(page, "t3")).desc || ""), ctx, "bakgrund", "Bakgrunden sparades inte");
  await step(ctx, "ta bort uppgift fråga", async p => { await p.click("#fDel"); if (!(await p.locator("#fDelY:visible").count())) throw new Error("Bekräftelsen visas inte") });
  await page.keyboard.press("Escape");
  await open_("t11");
  await step(ctx, "svar mottaget", async p => { await p.click("#wDone") });
  expect(!(await task(page, "t11")).wait?.on, ctx, "svar mottaget", "Uppgiften väntar fortfarande");
  await page.keyboard.press("Escape");
  // uppföljning
  await page.click("[data-v='start']"); await page.waitForTimeout(300);
  await step(ctx, "uppföljning i dagen", async p => { const r = p.locator('[data-pick^="t10|"],[data-pick*="t10"]'); if (!(await r.count()) && !(await p.locator(".fcard").count())) throw new Error("Uppföljningen syns inte i dagen"); if (await r.count()) await r.first().locator(".circ").click() });
  await step(ctx, "uppföljning klar", async p => { const f = p.locator("[data-ff] .ffi"); if (!(await f.count())) { const ok = p.locator("[data-fok]"); if (await ok.count()) await ok.first().click() } await p.fill("[data-ff] .ffi", LONG) });
  await step(ctx, "uppföljning sparad", async p => { await p.click("[data-ff] [data-fs]") });
  // två veckor och historik
  await step(ctx, "två veckor filter", async p => { await p.click("[data-v='veckor']"); await p.selectOption("#pfSel", "Kevin") });
  await step(ctx, "datum att spika", async p => { await p.fill("#sN", "Kund Beta – datum för leverans"); await p.press("#sN", "Enter"); await p.locator("[data-sk]").first().click() });
  await step(ctx, "historik sök", async p => { await p.click("[data-v='historik']"); await p.fill("#hQ", "Iota"); if (!(await p.locator(".hrow").count())) throw new Error("Sökningen hittar inte den klara uppgiften") });
  await step(ctx, "teamet visa person", async p => { await p.click("[data-v='start']"); const b = p.locator("[data-tf]").first(); if (await b.count()) await b.click() });
  await step(ctx, "kommande öppnar uppgift", async p => { await p.click("[data-v='start']"); const e = p.locator(".ev").first(); if (await e.count()) { await e.click(); if (!(await p.locator("#thread .hcard").count())) throw new Error("Klick på kommande öppnar inte uppgiften") } });
  await page.keyboard.press("Escape");
  await step(ctx, "byt lösenord", async p => { await p.click("#bMe"); await p.click("#mPw"); await p.fill("#pw1", "kort"); await p.fill("#pw2", "kort"); await p.click("#pwF [type=submit]"); if (!(await p.locator("#pwM .err").count())) throw new Error("För kort lösenord godtas") });
  await page.keyboard.press("Escape"); await page.mouse.click(5, 300);
  await step(ctx, "logga ut", async p => { await p.click("#bMe"); await p.click("#mOut"); await p.waitForSelector("#lf", { timeout: 3000 }) });
  await step(ctx, "fel lösenord", async p => { await p.fill("#lE", "natalie@test.se"); await p.fill("#lP", "fel"); await p.click("#lB"); await p.waitForTimeout(300); if (!(await p.textContent("#lX")).trim()) throw new Error("Inget felmeddelande vid fel lösenord") });
  // dagsavslut efter kl. 15
  await page.clock.setFixedTime(new Date(TODAY + "T16:30:00"));
  await login(ctx, "natalie@test.se");
  await step(ctx, "avsluta dagen", async p => { const b = p.locator("[data-eodall]"); if (!(await b.count())) throw new Error("Avsluta dagen visas inte efter kl. 15"); await b.click() });
  await context.close();
}
async function p_open(ctx, id) { await ctx.page.evaluate(id => { const e = document.querySelector(`[data-open="${id}"],[data-pick$="${id}"] .v,[data-tid="${id}"] .v`); e && e.click() }, id); await ctx.page.waitForTimeout(400) }

/* ---------- körning och rapport ---------- */
let base = "";
(async () => {
  await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const views = [{ name: "laptop", size: { width: 925, height: 470 } }, { name: "stor", size: { width: 1440, height: 900 } }, { name: "mobil", device: "iPhone 13" }];
  const themes = QUICK ? ["bild"] : ["bild", "mork", "ljus"];
  for (const v of views) for (const t of themes) await runFlows(browser, v, t);
  await browser.close(); server.close();
  // slå ihop likadana fynd
  const g = new Map(); F.forEach(f => { const k = f.regel + "|" + f.text.replace(/^[^:]+: /, ""); if (!g.has(k)) g.set(k, { ...f, n: 0, where: new Set() }); const x = g.get(k); x.n++; x.where.add(f.where.split(" · ")[0]) });
  const list = [...g.values()].sort((a, b) => a.regel.localeCompare(b.regel));
  const md = [`# Rapport från testagenterna`, ``, `${new Date().toLocaleString("sv-SE")}`, ``, list.length ? `**${list.length} problem hittades.**` : `**Inga problem hittades.**`, ``,
    ...list.map(f => `- **${f.regel}:** ${f.text}  \n  ${[...f.where].join(", ")}${f.n > 1 ? ` (${f.n} gånger)` : ""}`)].join("\n");
  fs.writeFileSync(path.join(OUT, "rapport.md"), md + "\n"); console.log(md);
  process.exit(list.length ? 1 : 0);
})();
