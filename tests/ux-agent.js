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
const FONTCSS = fs.readFileSync(path.join(__dirname, "fonts", "plus-jakarta-sans.css"), "utf8");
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
    const out = [], vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!(r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05 && !e.closest("[hidden]") && !e.closest(".leaving"))) return false; if (M && M.contains(e) && (r.bottom <= MR.top + 2 || r.top >= MR.bottom - 2)) return false; return r.bottom > 0 && r.top < innerHeight };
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
      const layer = e => e.closest("#thread .th-h") ? 5 : e.closest("#thread .foot") ? 6 : e.closest("#thread") ? 1 : e.closest("#menu") ? 2 : e.closest(".toast") ? 3 : e.closest(".top") ? 4 : e.closest("#btabs") ? 7 : 0;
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
    if (innerWidth <= 760 && lg && av && vis(av) && Math.abs(lg.getBoundingClientRect().top - av.getBoundingClientRect().top) > 12) add("Sidhuvudet bryts", "Menyknappen hamnar på en egen rad under loggan");
    // aviseringen får inte täcka knappar, fält eller det man arbetar med
    const tst = document.getElementById("toast");
    if (tst && !tst.hidden && tst.offsetParent) { const tr = tst.getBoundingClientRect();
      [...document.querySelectorAll("#main button,#main input,#main select,#main textarea,#thread button,#thread input,#thread select,#thread textarea,.top button,#btabs button,label.chip,.datebtn,.datefld")].filter(e => vis(e) && !tst.contains(e)).forEach(e => { const r = e.getBoundingClientRect(); const ox = Math.min(r.right, tr.right) - Math.max(r.left, tr.left), oy = Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top); if (ox > 4 && oy > 4) add("Aviseringen täcker", `"${label(e)}"`) }); }
    // för många val på en gång
    const th = document.getElementById("thread");
    if (th && vis(th)) { const n = [...th.querySelectorAll("button,select,input,textarea,a")].filter(e => vis(e) && !covered(e)).length; if (n > 34) add("För många val", `Panelen visar ${n} knappar och fält samtidigt`) }
    // luft mellan kort
    const cards = [...document.querySelectorAll("#main .gcard")].filter(vis);
    for (let i = 1; i < cards.length; i++) { const a = cards[i - 1].getBoundingClientRect(), b = cards[i].getBoundingClientRect(); if (Math.abs(a.left - b.left) < 2 && b.top - a.bottom >= 0 && b.top - a.bottom < 5) add("För lite luft", `Kort ligger tätt: "${label(cards[i]).slice(0, 40)}"`) }
    const en = (document.body.innerText.match(/\b(Loading|Submit|Cancel|Save|Delete|Error)\b/g) || []);
    if (en.length) add("Engelska ord", en.join(", "));
    // ---- Agent 4: mobila interaktionsytor ----
    if (W < 600) {
      [...document.querySelectorAll("button,a,label.chip,select,.datefld,.datebtn")].filter(e => vis(e) && !covered(e) && !e.closest(".desc,.tx2,.dnn,.wq")).forEach(e => {
        const r = e.getBoundingClientRect(); if (r.height < 40 || (r.width < 40 && !e.matches("a"))) add("För liten tumyta", `${Math.round(r.width)}×${Math.round(r.height)}px: "${label(e)}"`) });
    }
    // ---- Agent 2/3: text som bryts ett ord per rad ----
    [...document.querySelectorAll("#main *,#thread *")].filter(e => vis(e) && e.children.length === 0 && (e.innerText || "").trim().split(/\s+/).length >= 4).forEach(e => { const r = e.getBoundingClientRect(), lh = parseFloat(getComputedStyle(e).lineHeight) || 20, words = e.innerText.trim().split(/\s+/).length, lines = Math.round(r.height / lh); if (r.width < 140 && lines >= Math.min(words, 4)) add("Ett ord per rad", `Texten ligger i en för smal kolumn och bryts nästan ett ord per rad: "${e.innerText.trim().slice(0, 50)}"`) });
    // ---- Agent 5: ord som lämnar frågetecken (jargong som har bytts ut) ----
    { const vt = [((document.getElementById("main") || {}).innerText || ""), (!document.getElementById("thread").hidden ? document.getElementById("thread").innerText : ""), (document.getElementById("side") || {}).innerText || "", (document.getElementById("btabs") || {}).innerText || ""].join("\n"); const m = vt.match(/\b(eskaler\w*|spika\w*|underlag\w*|hållpunkt\w*|uppföljning\w*|Hög belastning|Skjut upp)\b/i); if (m) add("Oklara ord", `Ordet "${m[0]}" säger inte vad det betyder. Använd det bestämda ordet i stället`) }
    // ---- Agent 5: samma text två gånger i samma kort (rubrik, deadline och punkt som säger samma sak) ----
    { const DW = /^(\d+|måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december|idag|imorgon|deadline|leverans|passerad|kl)$/; const tok = x => [...new Set(String(x || "").toLowerCase().replace(/[^a-zåäö0-9 ]/g, " ").split(/\s+/).filter(z => z.length > 2 && !DW.test(z)))];
      document.querySelectorAll("#main .gcard:not(.tcol):not(.pan), #main .trow, #main .lrow, #main .drc, #thread .th-b").forEach(card => { if (!vis(card)) return; const lines = [...card.querySelectorAll("div,span,b")].filter(e => vis(e) && !e.closest("button") && e.children.length === 0 && tok(e.innerText).length >= 3).map(e => e.innerText.trim()); for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const A = tok(lines[i]), B = new Set(tok(lines[j])); const n = A.filter(z => B.has(z)).length; if (n / Math.min(A.length, B.size) >= .8) { add("Upprepad text", `Samma sak står två gånger i samma kort: "${lines[i].slice(0, 50)}" och "${lines[j].slice(0, 50)}"`); return } } }) }
    // ---- Agent 5: siffror som stressar i stället för att säga något ----
    { const mt = (document.getElementById("main") || {}).innerText || ""; const m = mt.match(/\b\d+ (av \d+ punkter|uppgifter kvar|uppgift kvar|punkter klara|uppgifter klara)\b/); if (m) add("Siffror som stressar", `Räknare i stället för innehåll: "${m[0]}"`);
      [...document.querySelectorAll("#main button,#thread button")].filter(e => vis(e) && /\b\d+ (uppgift|punkt)/.test(e.innerText)).forEach(e => add("Siffror som stressar", `Knapp med siffra: "${e.innerText.trim().slice(0, 40)}"`)) }
    // ---- Agent 2: högst en vit huvudknapp i uppgiftspanelen ----
    { const T = document.getElementById("thread"); if (T && !T.hidden) { const w = [...T.querySelectorAll("button")].filter(b => vis(b) && /rgb\(255, 255, 255\)/.test(getComputedStyle(b).backgroundColor)); if (w.length > 1) add("Flera huvudknappar", `Uppgiften har ${w.length} vita huvudknappar: ${w.map(b => '"' + b.innerText.trim() + '"').join(", ")}`) } }
    // ---- Agent 1: samma uppgift två gånger på Start ----
    if (document.querySelector(".st-h")) { const seen = {}; document.querySelectorAll("#main .gcard[data-tid]").forEach(e => { const id = e.dataset.tid; if (seen[id]) add("Dubblering", `Samma uppgift visas två gånger på Start: "${(e.innerText || "").split("\n").slice(0, 2).join(" ").slice(0, 60)}"`); seen[id] = 1 }) }
    // ---- Agent 1/2: panelen visar vad, när, vem och status först, punkterna före ändringsfälten ----
    { const T = document.getElementById("thread"); if (T && !T.hidden && T.querySelector(".sumq")) { const sq = T.querySelector(".sumq").innerText; ["Ansvarig", "Status"].forEach(w => { if (!sq.includes(w)) add("Panelens ordning", `Överst i uppgiften saknas ${w}`) }); const pl = [...T.querySelectorAll(".lbl")].find(e => /^Punkter/.test(e.innerText)); const firstSel = [...T.querySelectorAll("select,input[type=date]")].find(e => vis(e)); if (pl && firstSel && (firstSel.compareDocumentPosition(pl) & Node.DOCUMENT_POSITION_FOLLOWING)) add("Panelens ordning", "Ändringsfälten ligger före punkterna i uppgiften") } }
    // ---- Agent 3: var är jag ----
    const tabsOn = [...document.querySelectorAll(".top .tab.on,#btabs .tab.on")].filter(vis);
    const appOn = document.getElementById("main") && vis(document.getElementById("main")) && !document.getElementById("lf");
    const panelFull = innerWidth <= 760 && !document.getElementById("thread").hidden;
    if (appOn && innerWidth <= 760 && !panelFull) { const bt = document.getElementById("btabs"); if (!bt || !vis(bt)) add("Menyn utom tumavstånd", "På mobilen ligger flikarna inte i menyraden längst ner"); else { const r = bt.getBoundingClientRect(); if (r.bottom > innerHeight + 1 || r.top < innerHeight * 0.75) add("Menyn utom tumavstånd", "Menyraden längst ner syns inte helt") } }
    if (appOn && !panelFull && document.querySelector(".top .tabs,#btabs .tab")) {
      const v = [...document.querySelectorAll(".top .tab.on,#btabs .tab.on")].find(vis);
      if (!v && !document.querySelector(".skapa")) add("Var är jag", "Ingen flik är markerad, man ser inte var man är");
      if (v && v.getAttribute("aria-current") !== "page") add("Var är jag", `Fliken "${v.innerText.trim()}" är inte märkt som aktuell sida för skärmläsare`);
      const top = document.querySelector(".top"); if (top) { const tr = top.getBoundingClientRect(); if (tr.bottom <= 0 || tr.top < -2) add("Menyn försvinner", "Sidhuvudet med menyn syns inte längre") }
    }
    // ---- Agent 2: visuell hierarki ----
    document.querySelectorAll(".gcard,.thread .th-b > div,.hcard").forEach(c => { if (!vis(c)) return;
      const prim = [...c.querySelectorAll("button")].filter(b => vis(b) && !b.closest(".ia .btns,.fbtn,.btns2,.delq") && /rgb\(255, 255, 255\)|rgb\(140, 29, 51\)/.test(getComputedStyle(b).backgroundColor) && getComputedStyle(b).backgroundColor !== "rgba(0, 0, 0, 0)");
      if (prim.length > 1) add("Flera huvudknappar", `${prim.length} lika framträdande knappar i samma kort: ${prim.map(b => '"' + b.innerText.trim() + '"').join(", ")}`) });
    const h1s = [...document.querySelectorAll("#main h1")].filter(vis); if (h1s.length > 1) add("Flera huvudrubriker", `${h1s.length} rubriker på högsta nivån i samma vy`);
    // ---- Agent 5: språk ----
    texts.forEach(e => { const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ");
      if (/\b1 (punkter|uppgifter|dagar|gånger|kommentarer|filmer)\b/.test(t) || /\b([02-9]|\d{2,}) (punkt|uppgift|dag|gång|kommentar)\b(?! (klar|kvar))/.test(t)) add("Böjning", `"${t.trim().slice(0, 70)}"`);
      if (/\b[A-ZÅÄÖ][a-zåäö]+ss (uppgifter|dag|uppgift)\b/.test(t)) add("Böjning", `Fel genitiv: "${t.trim().slice(0, 60)}"`);
      if (/\bi morgon\b/i.test(t)) add("Särskrivning", `"i morgon" ska vara "imorgon": "${t.trim().slice(0, 60)}"`);
      if (/\bi kväll\b/i.test(t)) add("Särskrivning", `"i kväll" ska vara "ikväll": "${t.trim().slice(0, 60)}"`);
      if (/\S {2,}\S/.test(t.trim())) add("Dubbla mellanslag", `"${t.trim().slice(0, 60)}"`);
    });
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
const openEdit = p => p.evaluate(() => { const d = document.getElementById("fEdit"); if (d && !d.open) d.open = true });
const task = async (page, id) => ((await db(page)).find(x => x.id === id) || {}).data || {};
const expect = (cond, ctx, name, text) => { if (!cond) F.push({ regel: "Fel resultat", text: `${name}: ${text}`, where: ctx.tag }) };
async function login(ctx, who) { await ctx.page.evaluate(e => { localStorage.mocksess = JSON.stringify({ user: { id: "u-" + e, email: e } }) }, who); await ctx.page.reload(); await ctx.page.waitForTimeout(900) }

// Klickar varje knapp i en yta och kontrollerar att något synligt händer (agent 1, monkey-del)
async function deadClicks(ctx, scopeSel, name, setup) {
  // Varje knapp och varje datumval i ytan ska göra något synligt. Ytan byggs upp på nytt före varje klick.
  const { page } = ctx; const sel = `${scopeSel} button:not([disabled]):visible, ${scopeSel} label:has(input[type=date]):visible`;
  const prep = async () => { await page.evaluate(() => { window.__picker = 0; HTMLInputElement.prototype.showPicker = function () { window.__picker++ } }); if (setup) { await setup(); await page.waitForTimeout(250) } };
  await prep(); const n = await page.locator(sel).count();
  for (let i = 0; i < Math.min(n, 16); i++) {
    if (i) await prep();
    const b = page.locator(sel).nth(i); if (!(await b.count())) break;
    const lab = (await b.innerText().catch(() => "")).trim().split("\n")[0]; if (!lab || /Logga ut|Ta bort|Stäng|Tillbaka/.test(lab)) { await page.reload(); await page.waitForTimeout(700); continue }
    const snap = () => page.evaluate(() => document.body.innerText + "|" + document.querySelectorAll(".nf,.ia,.sheet,.toast:not([hidden])").length + "|" + (document.getElementById("thread").hidden ? 0 : 1) + "|" + document.querySelectorAll(".on").length + "|" + document.querySelectorAll(".leaving").length + "|" + (document.getElementById("menu") || {}).hidden + "|" + window.__picker + "|" + scrollY + "|" + document.querySelectorAll("details[open]").length);
    const a = await snap(); await b.click({ timeout: 2000 }).catch(() => { }); await page.waitForTimeout(300); const c = await snap();
    if (a === c) F.push({ regel: "Knappen gör ingenting", text: `${name}: "${lab}"`, where: ctx.tag });
    (await audit(page, `${ctx.tag} · ${name} efter "${lab}"`)).forEach(x => F.push(x));
    await page.keyboard.press("Escape"); await page.reload(); await page.waitForTimeout(700);
  }
}

const LONG = "Ringde kunden och gick igenom feedbacken punkt för punkt. De vill byta musik i film två, korta introt med tre sekunder och lägga till logga i slutet. Skickar ny version på fredag.";
const LONGW = "Skickade version två med ny musik och kortare intro. Kunden återkommer med godkännande eller sista ändringar senast på fredag eftermiddag.";
async function runFlows(browser, view, theme) {
  const tag = `${view.name}-${theme}`;
  const context = await browser.newContext({ ...(view.device ? devices[view.device] : { viewport: view.size }), deviceScaleFactor: 1 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => { });
  await context.route("**/supabase-js@*/**", r => r.fulfill({ contentType: "application/javascript", body: MOCK }));
  await context.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: 'window.XFT_CONFIG={url:"https://test.supabase.co",key:"test"}' }));
  await context.route("**/fonts.googleapis.com/**", r => r.fulfill({ contentType: "text/css", body: FONTCSS })); await context.route("**/fonts.gstatic.com/**", r => { const f = path.join(__dirname, "fonts", r.request().url().split("/").pop()); fs.existsSync(f) ? r.fulfill({ contentType: "font/woff2", body: fs.readFileSync(f) }) : r.abort() });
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
  if (theme === "bild" && (view.name === "laptop" || view.name === "mobil")) {
    const go = v => async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(150); if (await page.locator("#thread:not([hidden])").count()) { await page.click("#tX").catch(() => { }); await page.waitForTimeout(150) } await page.click(`[data-v='${v}']`).catch(() => { }) };
    await deadClicks(ctx, ".nowc", "Gör nu-kortet", go("start"));
    await deadClicks(ctx, "#thread", "Uppgiftspanelen", async () => { await page.keyboard.press("Escape"); await p_open(ctx, "t3") });
    await deadClicks(ctx, ".nowc .ia", "Flytta i Gör nu-kortet", async () => { await go("start")(); const m = page.locator(".nowc [data-more]"); if (await m.count()) await m.click(); await page.click(".nowc [data-ia^='flytta']").catch(() => { }) });
    await deadClicks(ctx, "#thread .ia", "Flytta i uppgiften", async () => { await page.keyboard.press("Escape"); await p_open(ctx, "t3"); await page.click("#thread [data-act='flytta']").catch(() => { }) });
    for (const v of ["team", "veckor", "historik"]) await deadClicks(ctx, "#main", "Vyn " + v, go(v));
    await deadClicks(ctx, "#menu", "Menyn", async () => { await page.click("#bMe").catch(() => { }) });
    await page.evaluate(x => { localStorage.mockdb = x }, s); await page.reload(); await page.waitForTimeout(700); await go("start")();
  }
  await step(ctx, "bocka av punkt", async p => { await p.click(".nowc .rw:not(.d) [data-tk]"); await p.waitForTimeout(300); if (await p.locator(".nf:visible").count()) throw new Error("En avbockad punkt öppnar ett skrivfält i stället för att bara bli klar"); const u = p.locator("#tUndo"); if (await p.locator(".toast.ok:not([hidden])").count() && await u.count()) { await u.click(); await p.waitForTimeout(400) } });
  await step(ctx, "skriv lång anteckning", async p => { await p.evaluate(() => { const c = document.querySelector(".nowc [data-open]"); c && c.click() }); await p.waitForSelector("#thread", { state: "visible", timeout: 3000 }); if (!(await p.locator("#thread [data-ne]").count())) { const k = p.locator("#thread .rw:not(.d) [data-tk]").first(); if (await k.count()) { await k.click(); await p.waitForTimeout(400) } } await p.waitForSelector("#thread [data-ne]", { timeout: 3000 }); await p.click("#thread [data-ne]"); await p.fill(".nf .nfi", LONG) });
  await step(ctx, "spara anteckning", async p => { await p.click(".nf [data-ns]") });
  await step(ctx, "tillbaka till dagen", async p => { await p.waitForTimeout(300); const r = p.locator("#fReopen"); if (await r.count()) { await r.click(); await p.waitForTimeout(300) } await p.keyboard.press("Escape"); await p.waitForTimeout(200) });
  if (view.name === "mobil") await step(ctx, "gör nu på mobil har en huvudknapp", async p => { const n = await p.locator(".nowc .nacts button").count(); if (n > 2) throw new Error("Gör nu-kortet på mobilen visar " + n + " knappar, ska vara Klar och Fler val"); if (await p.locator(".side2").count()) throw new Error("Start på mobilen visar Teamet idag och Kommande två veckor, ska bara visa din dag"); await p.click(".nowc [data-more]"); if (!(await p.locator(".nowc [data-ia^='flytta']").count())) throw new Error("Fler val visar inte Flytta") });
  await step(ctx, "väntar på kund öppen", async p => { await p.click(".nowc [data-ia^='vantar']"); await p.fill("#iaW", LONGW) });
  await step(ctx, "väntar på kund sparad", async p => { await p.click("[data-ias^='vantar']") });
  const waited = (await db(page)).filter(x => x.data.wait && x.data.wait.on === "kund");
  expect(waited.length === 2, ctx, "väntar på kund", `${waited.length} uppgifter väntar, förväntat 2`);
  if (waited.find(x => x.id !== "t11")) { waited[0] = waited.find(x => x.id !== "t11"); await step(ctx, "öppna väntande uppgift", async p => { await p.evaluate(id => { document.querySelector(`[data-open="${id}"]`)?.click() }, waited[0].id) }); }
  await page.keyboard.press("Escape");
  await step(ctx, "flytta öppen", async p => { const b = p.locator(".nowc [data-ia^='flytta']"); if (!(await b.count())) return; await b.click() });
  await step(ctx, "välj dag öppnar kalendern", async p => { await p.evaluate(() => { window.__picker = 0; HTMLInputElement.prototype.showPicker = function () { window.__picker++ } }); const c = p.locator(".nowc .ia label.chip").first(); if (!(await c.count())) return; await c.click(); if (!(await p.evaluate(() => window.__picker))) throw new Error("Klick på Välj dag öppnar inte kalendern") });
  await step(ctx, "flytta till imorgon", async p => { const b = p.locator(".ia [data-iam]"); if (!(await b.count())) return; await b.first().click() });
  await step(ctx, "kommentar öppen", async p => { const b = p.locator(".nowc [data-ia^='kommentera']"); if (!(await b.count())) return; await b.click(); await p.fill("#iaC", LONG); await p.click("[data-iat='Kevin']") });
  await step(ctx, "kommentar skickad", async p => { const b = p.locator("[data-ias^='kommentera']"); if (!(await b.count())) return; await b.click() });
  await step(ctx, "avbockad punkt glider ur kortet", async p => { await p.keyboard.press("Escape"); await p.click("[data-v='start']").catch(() => { }); await p.waitForTimeout(250); const sel = ".nowc .rw:not(.d) [data-tk], .rowpts .rw:not(.d) [data-tk]"; const card = await p.evaluate(s => { const b = [...document.querySelectorAll(s)].find(x => { const c = x.closest(".gcard"); return c && c.querySelectorAll(".rw:not(.d) [data-tk]").length > 1 }); if (!b) return null; b.setAttribute("data-glidetest", "1"); return { tid: b.closest(".gcard").dataset.tid, txt: b.closest(".rw").innerText.trim().slice(0, 40) } }, sel); if (!card) return; await p.click("[data-glidetest]"); for (let f = 0; f < 9; f++) { await p.waitForTimeout(90); const back = await p.evaluate(c => { const g = document.querySelector(`.gcard[data-tid="${c.tid}"]`); return g ? [...g.querySelectorAll(".rw")].some(r => !r.classList.contains("d") && r.innerText.trim().startsWith(c.txt)) : false }, card); if (back) throw new Error("Punkten som bockades av hoppar tillbaka oavbockad under svepningen") } await p.waitForTimeout(400); const r = await p.evaluate(c => { const g = document.querySelector(`.gcard[data-tid="${c.tid}"]`); const t = document.getElementById("toast"); return { still: g ? g.innerText.includes(c.txt) : false, toast: t ? t.innerText : "" } }, card); if (r.still) throw new Error("Punkten som bockades av ligger kvar i kortet i stället för att glida ut"); if (!/Punkten är klar|Hela uppgiften är klar/.test(r.toast)) throw new Error("Ingen bekräftelse syns när en punkt bockas av"); const cover = await p.evaluate(() => { const t = document.getElementById("toast"); if (!t || t.hidden) return ""; const a = t.getBoundingClientRect(); const hit = [...document.querySelectorAll("#main [data-tk], #main [data-circ]")].find(b => { const r = b.getBoundingClientRect(); return r.width && r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom }); return hit ? (hit.getAttribute("aria-label") || "") : "" }); if (cover) throw new Error("Bekräftelsen täcker en kryssruta: " + cover.slice(0, 50)) });
  await step(ctx, "flera öppna punkter: ingen vit Klar som stänger allt", async p => { const bad = await p.evaluate(() => [...document.querySelectorAll(".nowc")].some(c => c.querySelectorAll(".rw:not(.d) [data-tk]").length > 1 && [...c.querySelectorAll("button.w")].some(b => /^Klar$/.test(b.innerText.trim())))); if (bad) throw new Error("Kortet har flera öppna punkter men en vit Klar-knapp som gör hela uppgiften klar") });
  await step(ctx, "klar direkt med belöning", async p => { const b = p.locator(".nowc [data-done]"); if (!(await b.count())) return; const id = await b.getAttribute("data-done"); await b.click(); await p.waitForTimeout(700); const t = (await db(p)).find(x => x.id === id); if (!t || !t.data.done) throw new Error("Klar gör inte uppgiften klar direkt"); if (!(await p.locator(".toast.ok .tick").count())) throw new Error("Ingen belöning syns när uppgiften blir klar"); if (await p.locator("#thread:not([hidden])").count()) throw new Error("Klar öppnar uppgiften i stället för att göra den klar") });
  await step(ctx, "ångra klar", async p => { const u = p.locator("#tUndo"); if (await u.count()) { await u.click(); await p.waitForTimeout(400) } });
  await step(ctx, "cirkel gör klar direkt", async p => { const c = p.locator(".srow .circ[data-circ]").first(); if (!(await c.count())) return; const id = await c.evaluate(e => e.closest(".gcard").dataset.tid); await c.click(); await p.waitForTimeout(700); const t = (await db(p)).find(x => x.id === id); if (!t || !t.data.done) throw new Error("Cirkeln gör inte uppgiften klar"); if (await p.locator("#thread:not([hidden])").count()) throw new Error("Cirkeln öppnar uppgiften i stället för att göra den klar"); const u = p.locator("#tUndo"); if (await u.count()) { await u.click(); await p.waitForTimeout(400) } });
  await step(ctx, "lägg till aktivitet öppen", async p => { await p.click("#bNew") });
  await page.keyboard.press("Escape");
  await step(ctx, "lägg till kvällsaktivitet", async p => { await p.click("#bNew"); await p.fill("#nT", "Förbered frågor till ledningsmötet"); await p.click("#nS2 [data-s='kvall']"); await p.click("#nS") });
  expect((await page.locator(".secl", { hasText: "Ikväll" }).count()) === 1, ctx, "kvällsaktivitet", "Rubriken Ikväll saknas");
  for (const v of ["team", "veckor", "historik"]) await step(ctx, "vy " + v, async p => { await p.click(`[data-v="${v}"]`) });
  await step(ctx, "klar uppgift i historik", async p => { await p.click(".hrow"); await p.waitForSelector("#thread .okline", { timeout: 2000 }) });
  await step(ctx, "skriv hur på klar punkt", async p => { const l = p.locator("#thread [data-ne]").first(); if (!(await l.count())) return; await l.click(); if (!(await p.locator("#thread .nf:visible").count())) throw new Error("Rutan för att skriva hur visas inte") });
  await page.keyboard.press("Escape");
  await step(ctx, "meny och tema", async p => { await p.click("#bMe"); for (const m of ["mork", theme]) { const b = p.locator(`[data-tm='${m}']:not([disabled])`); if (await b.count()) await b.click() } });
  await page.keyboard.press("Escape"); await page.mouse.click(5, 300);
  const reply = { tasks: [{ dup: "", client: "Kund My", title: "Boka logistik inför inspelning", prio: 2, ansvarig: "Kevin", med: [], due: TODAY, dueText: "", slot: "", hp: { type: "Inspelning", date: add(5), time: "09.00", label: "Inspelning" }, desc: "", items: ["Boka transport och utrustning."] }], spika: [] };
  // Med Claude-nyckel (laptop och stor skärm): ett klick ska räcka. Utan nyckel (mobil): kopiera och klistra in, med tydliga steg.
  const aiOn = view.name !== "mobil";
  await page.route("**/functions/v1/skapa-todo", async r => { if (r.request().method() === "GET") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ready: aiOn }) }); await new Promise(z => setTimeout(z, 400)); r.fulfill({ contentType: "text/plain", body: "```json\n" + JSON.stringify(reply) + "\n```" }) });
  await step(ctx, "martin och jakob får punkter utan namn", async p => { const r = await p.evaluate(() => { const o = me; const out = {}; for (const n of ["Martin", "Jakob"]) { me = n; out[n] = buildPrompt("Kund: ring kunden") } me = o; return out }); for (const n of ["Martin", "Jakob"]) if (!r[n].includes("ansvarig = " + n + " (den som skriver listan)")) throw new Error("När " + n + " skriver listan går punkter utan namn inte till " + n) });
  await step(ctx, "claude strukturerar punkterna", async p => { const t = await p.evaluate(() => typeof buildPrompt === "function" ? buildPrompt("Kund: ring kunden och skicka offerten") : ""); if (!/kopiera aldrig raderna rakt av/.test(t) || !/En punkt = en handling/.test(t)) throw new Error("Instruktionen till Claude säger inte att varje rad ska delas upp i en handling per punkt"); if (/Varje punkt ska vara användarens egen rad, ordagrant/.test(t)) throw new Error("Instruktionen till Claude säger fortfarande att raderna ska kopieras ordagrant") });
  await step(ctx, "skapa dagens TO DO", async p => {
    await p.click("[data-v='start']"); await p.click("#bMorning"); await p.waitForTimeout(300); await p.fill("#mT", "kund alfa: boka logistik inför inspelningen");
    if (aiOn) {
      if ((await p.textContent("#mP")).trim() !== "Skapa uppgifterna") throw new Error("Knappen säger inte Skapa uppgifterna fast Claude-nyckeln finns");
      await p.click("#mP"); await p.waitForTimeout(100); if (!(await p.locator("#mP[disabled]").count())) throw new Error("Ingen synlig återkoppling medan Claude arbetar");
      await p.waitForSelector("#mSave", { timeout: 5000 }).catch(() => { throw new Error("Med ett klick på Skapa uppgifterna kommer inga uppgifter fram") });
    } else {
      await p.click("#mP"); await p.waitForSelector(".paste .steps", { timeout: 3000 }).catch(() => { }); if ((await p.locator(".paste .steps li").count()) !== 3) throw new Error("Stegen för vad man gör i Claude syns inte efter Kopiera till Claude (status: " + (await p.textContent("#mS")) + ")");
      await p.fill("#mR", "```json\n" + JSON.stringify(reply) + "\n```"); await p.dispatchEvent("#mR", "paste"); await p.waitForTimeout(300); if (!(await p.locator("#mSave").count())) throw new Error("Svaret från Claude läses inte in direkt när det klistras in");
    }
    await p.click("#mSave"); await p.waitForTimeout(600);
  });
  const my = (await db(page)).find(x => x.data.client === "Kund My");
  expect(my && my.data.who[0] === "Kevin" && my.data.hp, ctx, "skapa dagens TO DO", "Uppgiften sparades inte med rätt ansvarig och hållpunkt");
  await login(ctx, "kevin@test.se");
  await step(ctx, "kevin start", async p => { await p.waitForSelector(".st-h"); if (await p.locator("#bMorning").count()) throw new Error("Kevin ser Skapa dagens TO DO, men bara Natalie och Jakob ska göra det") });
  if ((await db(page)).some(x => x.data.asks && x.data.asks.Kevin === "Natalie")) expect((await page.locator("text=Natalie frågar").count()) > 0, ctx, "fråga till Kevin", "Frågan från Natalie syns inte i Kevins dag");
  await step(ctx, "kevin eskalerar", async p => { await p.click("[data-v='veckor']"); await p.evaluate(() => document.querySelector('[data-open="t5"]')?.click()); await p.waitForTimeout(300); await p.click("#escOpen"); await p.selectOption("#escR", "Omfattning"); await p.fill("#escT", LONG) });
  await step(ctx, "kevin skickar eskalering", async p => { await p.click("#escS") });
  await page.keyboard.press("Escape");
  await login(ctx, "natalie@test.se"); await page.click("[data-v='start']"); await page.waitForTimeout(300);
  await step(ctx, "natalie ser eskalering", async p => { if (!(await p.locator("text=Kevin behöver ditt beslut").count())) throw new Error("Eskaleringen syns inte hos Natalie") });
  await login(ctx, "jakob@test.se");
  await step(ctx, "jakob utan uppgifter", async p => { await p.waitForSelector(".st-h"); if (!(await p.locator("#bMorning").count())) throw new Error("Jakob ser inte Skapa dagens TO DO") });
  await step(ctx, "jakob lägger till egen", async p => { await p.click("#eNew"); await p.fill("#nT", "Jakobs egen uppgift"); await p.click("#nS") });
  expect((await page.locator(".nowc", { hasText: "Jakobs egen uppgift" }).count()) === 1, ctx, "jakob lägger till egen", "Jakobs egna uppgift syns inte i Gör nu");
  await step(ctx, "jakob skapar dagens TO DO", async p => {
    const rj = { tasks: [{ dup: "", client: "Kund Ny", title: "Klipp teaser till kund Ny", prio: 2, ansvarig: "Jakob", med: [], due: TODAY, dueText: "", slot: "", hp: null, desc: "", items: ["Klipp en teaser på 15 sekunder."] }, { dup: "", client: "Kund Roll", title: "Boka studio", prio: 2, ansvarig: "Kevin", med: [], due: TODAY, dueText: "", slot: "", hp: null, desc: "", items: ["Boka studio för fredag."] }], spika: [] };
    await p.unroute("**/functions/v1/skapa-todo").catch(() => { }); await p.route("**/functions/v1/skapa-todo", r => r.request().method() === "GET" ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ ready: aiOn }) }) : r.fulfill({ contentType: "text/plain", body: "```json\n" + JSON.stringify(rj) + "\n```" }));
    await p.click("#bMorning"); await p.waitForTimeout(300); await p.fill("#mT", "kund ny: jag klipper teaser\nkund roll: boka studio för fredag"); await p.click("#mP");
    if (!aiOn) { await p.waitForSelector("#mR", { timeout: 3000 }); await p.fill("#mR", "```json\n" + JSON.stringify(rj) + "\n```"); await p.dispatchEvent("#mR", "paste") }
    await p.waitForSelector("#mSave", { timeout: 5000 }); await p.click("#mSave"); await p.waitForTimeout(600);
    const t = (await db(p)).find(x => x.data.client === "Kund Ny"); if (!t || t.data.who[0] !== "Jakob" || t.data.createdBy !== "Jakob") throw new Error("Listan som Jakob skapade sparades inte med Jakob som ansvarig och skapare"); const r2 = (await db(p)).find(x => x.data.client === "Kund Roll"); if (!r2 || r2.data.who[0] !== "Jakob") throw new Error("En uppgift utan namn i Jakobs lista hamnade hos " + (r2 ? r2.data.who[0] : "ingen") + " i stället för hos Jakob");
  });
  // panelen: ändra allt
  await login(ctx, "natalie@test.se");
  const open_ = async id => { await page.click("[data-v='veckor']"); await page.evaluate(id => document.querySelector(`[data-open="${id}"]`)?.click(), id); await page.waitForTimeout(350) };
  await open_("t3");
  await step(ctx, "panel öppen", async p => { if (!(await p.$("#thread .hcard"))) throw new Error("Panelen öppnas inte") });
  await step(ctx, "byt ansvarig", async p => { await openEdit(p); await p.waitForTimeout(100); await p.selectOption("#fO", "Kevin") });
  expect((await task(page, "t3")).who?.[0] === "Kevin", ctx, "byt ansvarig", "Ansvarig sparades inte");
  await step(ctx, "byt ordning", async p => { await openEdit(p); await p.waitForTimeout(100); await p.selectOption("#fP", "1") });
  expect((await task(page, "t3")).prio === 1, ctx, "byt ordning", "Ordningen sparades inte");
  await step(ctx, "byt dag", async p => { await openEdit(p); await p.waitForTimeout(100); await p.fill("#fD", add(2)) });
  expect((await task(page, "t3")).due === add(2), ctx, "byt dag", "Dagen sparades inte");
  await step(ctx, "sätt viktigt datum", async p => { await openEdit(p); await p.waitForTimeout(100); await p.selectOption("#fH", "Leverans"); await p.waitForSelector("#fHD"); await p.fill("#fHD", add(8)) });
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
  await step(ctx, "dag för dag per person", async p => { await p.click("[data-v='veckor']"); await p.selectOption("#pfSel", ""); await p.waitForTimeout(200); const n = await p.locator(".day .pwho").count(); if (!n) throw new Error("Dag för dag grupperar inte per person när Alla i teamet är valt") });
  await step(ctx, "historik sök", async p => { await p.click("[data-v='historik']"); await p.fill("#hQ", "Iota"); if (!(await p.locator(".hrow").count())) throw new Error("Sökningen hittar inte den klara uppgiften") });
  await step(ctx, "teamet visa person", async p => { await p.click("[data-v='start']"); const b = p.locator("[data-tf]").first(); if (await b.count()) await b.click() });
  await step(ctx, "kommande öppnar uppgift", async p => { await p.click("[data-v='start']"); const e = p.locator(".ev").first(); if (await e.count()) { await e.click(); if (!(await p.locator("#thread .hcard").count())) throw new Error("Klick på kommande öppnar inte uppgiften") } });
  await page.keyboard.press("Escape");
  await step(ctx, "byt lösenord", async p => { await p.click("#bMe"); await p.click("#mPw"); await p.fill("#pw1", "kort"); await p.fill("#pw2", "kort"); await p.click("#pwF [type=submit]"); if (!(await p.locator("#pwM .err").count())) throw new Error("För kort lösenord godtas") });
  await page.keyboard.press("Escape"); await page.mouse.click(5, 300);
  await step(ctx, "menyn får plats", async p => { await p.click("#bMe"); const bad = await p.evaluate(() => { const m = document.getElementById("menu"), r = m.getBoundingClientRect(); return r.bottom > innerHeight + 1 && m.scrollHeight <= m.clientHeight + 1 }); await p.keyboard.press("Escape"); if (bad) throw new Error("Menyn är högre än skärmen och går inte att scrolla – Logga ut går inte att nå") });
  await step(ctx, "logga ut", async p => { await p.click("#bMe"); await p.click("#mOut"); await p.waitForSelector("#lf", { timeout: 3000 }) });
  await step(ctx, "fel lösenord", async p => { await p.fill("#lE", "natalie@test.se"); await p.fill("#lP", "fel"); await p.click("#lB"); await p.waitForTimeout(300); if (!(await p.textContent("#lX")).trim()) throw new Error("Inget felmeddelande vid fel lösenord") });
  // dagsavslut efter kl. 15
  await page.clock.setFixedTime(new Date(TODAY + "T16:30:00"));
  await login(ctx, "natalie@test.se");
  await step(ctx, "avsluta dagen", async p => { const b = p.locator("[data-eodall]"); if (!(await b.count())) throw new Error("Avsluta dagen visas inte efter kl. 15"); await b.click() });
  await context.close();
}
async function p_open(ctx, id) { await ctx.page.evaluate(id => { const e = document.querySelector(`[data-open="${id}"],[data-pick$="${id}"] .v,[data-tid="${id}"] .v`); e && e.click() }, id); await ctx.page.waitForTimeout(400) }

/* ---------- Agent 6: tillförlitlighet – inget får försvinna eller hamna mellan stolarna ---------- */
const seedReal = require("./verklig-data.js");
async function newCtx(browser, data, size) {
  const context = await browser.newContext({ viewport: size || { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await context.route("**/supabase-js@*/**", r => r.fulfill({ contentType: "application/javascript", body: MOCK }));
  await context.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: 'window.XFT_CONFIG={url:"https://test.supabase.co",key:"test"}' }));
  await context.route("**/fonts.googleapis.com/**", r => r.fulfill({ contentType: "text/css", body: FONTCSS })); await context.route("**/fonts.gstatic.com/**", r => { const f = path.join(__dirname, "fonts", r.request().url().split("/").pop()); fs.existsSync(f) ? r.fulfill({ contentType: "font/woff2", body: fs.readFileSync(f) }) : r.abort() });
  await context.addInitScript(s => { if (!localStorage.mockdb) localStorage.mockdb = s }, JSON.stringify(data));
  return context;
}
async function as(page, email) { await page.evaluate(e => sessionStorage.mocksess = JSON.stringify({ user: { id: "u-" + e, email: e } }), email); await page.reload(); await page.waitForTimeout(900) }
async function runReliability(browser) {
  const tag = "tillförlitlighet", fail = (t) => F.push({ regel: "Tillförlitlighet", text: t, where: tag });
  const context = await newCtx(browser, seedReal(TODAY, add));
  const N = await context.newPage(), K = await context.newPage(); const errs = [];
  [N, K].forEach(p => p.on("pageerror", e => errs.push(e.message)));
  await N.goto(base); await K.goto(base); await as(N, "natalie@test.se"); await as(K, "kevin@test.se");
  const dbx = () => N.evaluate(() => JSON.parse(localStorage.mockdb).docs);
  const tk = async id => ((await dbx()).find(x => x.id === id) || {}).data || {};
  const waitFor = async (page, fn, arg, ms = 4000) => { try { await page.waitForFunction(fn, arg, { timeout: ms }); return true } catch (e) { return false } };
  let st = "";
  try {
    // 1. Realtid: Natalie ger Kevin en uppgift, den syns hos Kevin utan att han laddar om
    st = "1. Realtid: Natalie ger Kevin en uppgift, den syns ho";
    await N.evaluate(() => document.querySelector('[data-v="veckor"]').click()); await N.waitForTimeout(300);
    await N.evaluate(() => { const e = [...document.querySelectorAll("[data-open]")].find(x => /Boka uppstartsmöte/.test(x.innerText)); e && e.click() }); await N.waitForTimeout(400);
    await openEdit(N); await N.waitForTimeout(100); await N.selectOption("#fO", "Kevin"); await N.waitForTimeout(300);
    if (!(await waitFor(K, () => { const c = document.querySelector("#main .cols2 > div:first-child"); return c && /Boka uppstartsmöte/.test(c.innerText) }))) fail("En uppgift som Natalie ger Kevin syns inte hos Kevin utan att han laddar om sidan");
    // 2. Realtid åt andra hållet: Kevin bockar av en punkt, Natalie ser det
    st = "2. Realtid åt andra hållet: Kevin bockar av en punkt,";
    await K.evaluate(() => document.querySelector('[data-v="veckor"]').click()); await K.waitForTimeout(300);
    await K.evaluate(() => { const e = [...document.querySelectorAll("[data-open]")].find(x => /Färgkorrigera/.test(x.innerText)); e && e.click() }); await K.waitForTimeout(400);
    await K.click("#thread .rw:not(.d) [data-tk]"); await K.waitForTimeout(400);
    const tid = await K.evaluate(() => document.querySelector("#thread .hcard").dataset.tid);
    if (!Object.values((await tk(tid)).items || {}).some(i => i.done && i.doneBy === "Kevin")) fail("Kevins avbockning sparades inte");
    // 3. Samtidiga ändringar på samma uppgift: båda ska finnas kvar
    st = "3. Samtidiga ändringar på samma uppgift: båda ska fin";
    await N.evaluate(() => document.querySelector('[data-v="veckor"]').click()); await N.waitForTimeout(300);
    await N.evaluate(id => { const e = document.querySelector(`[data-open="${id}"]`); e && e.click() }, tid); await N.waitForTimeout(400);
    await N.fill("#fT", "Färgkorrigera alla klipp och lägg in undertexter"); await N.press("#fT", "Enter"); await N.waitForTimeout(300);
    await K.fill("#fN", "Exportera en version med bränd text"); await K.press("#fN", "Enter"); await K.waitForTimeout(400);
    const t3 = await tk(tid);
    if (t3.title !== "Färgkorrigera alla klipp och lägg in undertexter") fail("Natalies namnbyte försvann när Kevin ändrade samma uppgift samtidigt");
    if (!Object.values(t3.items || {}).some(i => /bränd text/.test(i.text))) fail("Kevins nya punkt försvann när Natalie ändrade samma uppgift samtidigt");
    if (!Object.values(t3.items || {}).some(i => i.done)) fail("Kevins avbockning försvann vid samtidig ändring");
    // 4. Fråga mellan personer kommer fram
    st = "4. Fråga mellan personer kommer fram";
    await K.keyboard.press("Escape"); await K.waitForTimeout(200); await K.evaluate(() => document.querySelector('[data-v="start"]').click()); await K.waitForTimeout(300);
    const asked = await K.evaluate(() => { const b = document.querySelector('.nowc [data-ia^="kommentera"]'); if (!b) return false; b.click(); return true });
    if (asked) { await K.waitForTimeout(200); await K.fill("#iaC", "Kan du ringa kunden om parkeringen?"); const tg = K.locator("[data-iat='Natalie']"); if (await tg.count()) await tg.click(); await K.click("[data-ias^='kommentera']"); await K.waitForTimeout(500);
      await N.keyboard.press("Escape"); await N.evaluate(() => document.querySelector('[data-v="start"]').click()); await N.waitForTimeout(300);
      if (!(await waitFor(N, () => { const c = document.querySelector("#main .cols2 > div:first-child"); return c && /Kevin frågar/.test(c.innerText) && /parkeringen/.test(c.innerText) }))) fail("Kevins fråga till Natalie syns inte i Natalies dag") }
    // 5. Ingenting mellan stolarna: varje öppen uppgift ska synas i Två veckor (Alla)
    st = "5. Ingenting mellan stolarna: varje öppen uppgift ska";
    await N.evaluate(() => { document.querySelector('[data-v="veckor"]').click() }); await N.waitForTimeout(400); await N.selectOption("#pfSel", ""); await N.waitForTimeout(300);
    const shown = new Set(await N.evaluate(() => [...document.querySelectorAll("#main [data-open]")].map(e => e.dataset.open)));
    const openT = (await dbx()).filter(d => d.col === "uppg" && !d.data.done && !d.data.archived);
    openT.filter(d => !shown.has(d.id)).forEach(d => fail(`Uppgiften "${d.data.client} – ${d.data.title}" syns inte i Två veckor, den kan glömmas bort`));
    // 6. Uppgifter utan ansvarig syns för Natalie
    st = "6. Uppgifter utan ansvarig syns för Natalie";
    await N.evaluate(() => document.querySelector('[data-v="start"]').click()); await N.waitForTimeout(300);
    const orph = openT.filter(d => !(d.data.who || [])[0] && (d.data.due || TODAY) <= TODAY);
    for (const d of orph) if (!(await N.evaluate(t => document.getElementById("main").innerText.includes(t), d.data.title))) fail(`Uppgiften "${d.data.title}" saknar ansvarig men syns inte för Natalie`);
    // 7. Historik: varje klar uppgift finns i Historik, och ändringar loggas
    st = "7. Historik: varje klar uppgift finns i Historik, och";
    await N.evaluate(() => document.querySelector('[data-v="historik"]').click()); await N.waitForTimeout(400);
    const hist = new Set(await N.evaluate(() => [...document.querySelectorAll("#main .hrow[data-open]")].map(e => e.dataset.open)));
    (await dbx()).filter(d => d.col === "uppg" && d.data.done).forEach(d => { if (!hist.has(d.id)) fail(`Klara uppgiften "${d.data.title}" saknas i Historik`) });
    const logs = (await dbx()).filter(d => d.col === "log");
    if (!logs.some(l => /ändrade ansvarig till Kevin/.test(l.data.text))) fail("Byte av ansvarig loggades inte i historiken");
    if (!logs.some(l => /bockade av/.test(l.data.text) && l.data.by === "Kevin")) fail("Kevins avbockning loggades inte");
    // 8. Ångra: borttagen punkt kommer tillbaka
    st = "8. Ångra: borttagen punkt kommer tillbaka";
    await N.evaluate(id => { document.querySelector('[data-v="veckor"]').click() }); await N.waitForTimeout(300);
    await N.evaluate(id => { const e = document.querySelector(`[data-open="${id}"]`); e && e.click() }, tid); await N.waitForTimeout(400);
    const before = Object.keys((await tk(tid)).items || {}).length;
    await N.click("#thread [data-dl]"); await N.waitForTimeout(300); const u = N.locator("#tUndo"); if (await u.count()) { await u.click(); await N.waitForTimeout(400) }
    if (Object.keys((await tk(tid)).items || {}).length !== before) fail("Ångra efter borttagen punkt fick inte tillbaka punkten");
    // 9. Flytt till nästa dag: ofärdig uppgift från igår hamnar idag, klar uppgift flyttas inte
    st = "9. Flytt till nästa dag: ofärdig uppgift från igår ha";
    await N.evaluate(([d]) => { const s = JSON.parse(localStorage.mockdb); s.docs.push({ col: "uppg", id: "old1", updated_at: new Date().toISOString(), data: { client: "Övrigt", title: "Ofärdig från igår", who: ["Natalie"], due: d, prio: 2, items: { i1: { text: "Gör klart", done: false, order: 1 } }, done: false, asks: {}, wait: {} } }); s.docs.push({ col: "uppg", id: "old2", updated_at: new Date().toISOString(), data: { client: "Övrigt", title: "Klar igår", who: ["Natalie"], due: d, prio: 2, items: {}, done: true, doneAt: new Date().toISOString(), asks: {}, wait: {} } }); localStorage.mockdb = JSON.stringify(s) }, [add(-1)]);
    await N.reload(); await N.waitForTimeout(1200);
    const o1 = await tk("old1"), o2 = await tk("old2");
    { const wdN = new Date(TODAY + "T12:00").getDay(), WD = wdN === 6 ? add(2) : wdN === 0 ? add(1) : TODAY; if (o1.due !== WD) fail("En ofärdig uppgift från igår flyttades inte till " + (WD === TODAY ? "idag" : "nästa arbetsdag")) }
    if (!(o1.moves >= 1)) fail("Flytten till idag räknades inte");
    if (o2.due !== add(-1)) fail("En klar uppgift flyttades fast den var klar");
    // 10. Ta bort uppgift: borta överallt och loggad
    st = "10. Ta bort uppgift: borta överallt och loggad";
    await N.evaluate(() => document.querySelector('[data-v="veckor"]').click()); await N.waitForTimeout(300);
    await N.evaluate(() => { const e = [...document.querySelectorAll("[data-open]")].find(x => /Arkivera råmaterial/.test(x.innerText)); e && e.click() }); await N.waitForTimeout(400);
    await N.click("#fDel"); await N.click("#fDelY"); await N.waitForTimeout(500);
    if ((await dbx()).some(d => d.col === "uppg" && /Arkivera råmaterial/.test(d.data.title || "") && !d.data.archived)) fail("Borttagen uppgift är inte arkiverad i databasen (historiken ska finnas kvar men uppgiften ska vara borta)");
    if (!(await dbx()).some(d => d.col === "log" && /tog bort uppgiften/.test(d.data.text || ""))) fail("Borttagningen loggades inte");
    if (await K.evaluate(() => /Arkivera råmaterial/.test(document.getElementById("main").innerText))) { await K.waitForTimeout(1500); if (await K.evaluate(() => /Arkivera råmaterial/.test(document.getElementById("main").innerText))) fail("Borttagen uppgift syns fortfarande hos Kevin") }
  } catch (e) { fail(`Testet bröts vid steg ${st}: ` + String(e.message).split("\n")[0]) }
  errs.forEach(m => F.push({ regel: "JavaScript-fel", text: m, where: tag }));
  await context.close();
}

/* ---------- verklighetstrogen data: alla personer, alla vyer ---------- */
async function runReal(browser, view, theme) {
  const tag = `verklig-${view.name}-${theme}`;
  const data = seedReal(TODAY, add);
  const context = await browser.newContext({ ...(view.device ? devices[view.device] : { viewport: view.size }), deviceScaleFactor: 1 });
  await context.route("**/supabase-js@*/**", r => r.fulfill({ contentType: "application/javascript", body: MOCK }));
  await context.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: 'window.XFT_CONFIG={url:"https://test.supabase.co",key:"test"}' }));
  await context.route("**/fonts.googleapis.com/**", r => r.fulfill({ contentType: "text/css", body: FONTCSS })); await context.route("**/fonts.gstatic.com/**", r => { const f = path.join(__dirname, "fonts", r.request().url().split("/").pop()); fs.existsSync(f) ? r.fulfill({ contentType: "font/woff2", body: fs.readFileSync(f) }) : r.abort() });
  await context.addInitScript(([s, theme]) => { if (!localStorage.mockdb) localStorage.mockdb = s; localStorage.setItem("xft-theme", JSON.stringify({ bg: 1, mode: theme })) }, [JSON.stringify(data), theme]);
  const page = await context.newPage(); const errs = []; page.on("pageerror", e => errs.push(e.message));
  const ctx = { page, errs, tag, noShots: false };
  await page.goto(base); await page.waitForTimeout(600);
  for (const who of ["natalie", "kevin", "martin", "jakob", "petrus"]) {
    await login(ctx, who + "@test.se");
    await step(ctx, `${who} start`, async p => { await p.waitForSelector("#main", { timeout: 3000 }) });
    if (["natalie", "jakob", "martin"].includes(who)) expect((await page.locator("#bMorning").count()) > 0, ctx, who + " skapar dagens TO DO", who + " ser inte Skapa dagens TO DO");
    if (who === "natalie") { await page.waitForSelector(".st-h", { timeout: 3000 }).catch(() => { }); await page.waitForTimeout(300) } if (who === "natalie") expect((await page.locator("#main", { hasText: "Tillagd av Jakob" }).count()) > 0, ctx, "uppgift från Jakob", "En uppgift som Jakob lagt in åt Natalie visar inte att den kommer från Jakob");
    await step(ctx, `${who} start nederst`, async p => { await p.evaluate(() => { const m = document.getElementById("main"); m.scrollTop = m.scrollHeight; window.scrollTo(0, document.body.scrollHeight) }) });
    if (who === "natalie" || who === "kevin") {
      for (const v of ["team", "veckor", "historik"]) await step(ctx, `${who} ${v}`, async p => { await p.click(`[data-v='${v}']`); await p.evaluate(() => { document.getElementById("main").scrollTop = 0 }) });
      await step(ctx, `${who} två veckor nederst`, async p => { await p.click("[data-v='veckor']"); await p.evaluate(() => { const m = document.getElementById("main"); m.scrollTop = m.scrollHeight; window.scrollTo(0, document.body.scrollHeight) }) });
      await step(ctx, `${who} öppnar uppgift`, async p => { await p.evaluate(() => document.querySelector("#main [data-open]").click()); await p.waitForTimeout(300) });
      await step(ctx, `${who} panel nederst`, async p => { await p.evaluate(() => { const t = document.getElementById("thread"); t.scrollTop = t.scrollHeight; t.querySelectorAll(".th-b").forEach(b => b.scrollTop = b.scrollHeight) }) });
      await page.keyboard.press("Escape"); await page.click("[data-v='start']").catch(() => { });
    }
  }
  if (view.name === "mobil" || view.name === "liten" || view.name === "laptop") {
    await login(ctx, "natalie@test.se");
    // Tillbaka: tryck på en rad i Sedan, panelen ska ha en synlig väg tillbaka, och telefonens bakåtknapp ska stänga den
    await step(ctx, "rad öppnar uppgift med tillbaka", async p => { await p.click("[data-v='start']"); const r = p.locator(".srow[data-pick]").first(); await r.click(); await p.waitForTimeout(300); if (await p.locator("#thread").isHidden()) throw new Error("Tryck på en uppgift öppnar den inte");
      const x = p.locator("#tX"); const bx = await x.boundingBox(); if (!bx || bx.y < 0 || bx.y > 200) throw new Error("Ingen synlig väg tillbaka högst upp när en uppgift är öppen");
      await p.goBack(); await p.waitForTimeout(400); if (!(await p.locator("#thread").isHidden())) throw new Error("Telefonens bakåtknapp stänger inte uppgiften") });
    // En verklig lista med flera kunder, datum och deadlines
    const TOMW = (() => { let d = add(1); while ([0, 6].includes(new Date(d + "T12:00").getDay())) { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + 1); d = iso(x) } return d })();
    const R = { tasks: [
      { dup: "", client: "Quickvend", title: "Manus för sex reels klara och godkända av kunden", prio: 2, ansvarig: "Natalie", med: [], due: add(4), dueText: "", slot: "", hp: { type: "Deadline", date: add(4), time: "", label: "Manus godkända av kunden" }, desc: "", items: ["Skapa manus för sex konverterande reels.", "Få godkännande eller feedback på manus från kund.", "Förbered och koordinera förberedelser."] },
      { dup: "r1", client: "Bageri Solgläntan", title: "Manus till två filmer levererade och godkända till måndag morgon", prio: 2, ansvarig: "Natalie", med: [], due: add(2), dueText: "", slot: "", hp: { type: "Deadline", date: add(2), time: "", label: "Manus godkända" }, desc: "Deadline: måndag morgon.", items: ["Leverera manus till två filmer.", "Få godkänt eller åtgärda feedback på manusen.", "Säkerställ att info om dubbla format, och att film 1 i 4:5-format levereras både med och utan undertext, står tydligt i manus till filmare."] },
      { dup: "", client: "Kitchens Test", title: "Ring Fernanda och boka in filmdag", prio: 1, ansvarig: "Martin", med: [], due: TODAY, dueText: "", slot: "", hp: { type: "Deadline", date: TODAY, time: "", label: "Filmdag bokad med Fernanda" }, estimate: "", desc: "", items: ["Ring Fernanda och boka in filmdag."] },
      { dup: "", client: "Kund Före", title: "Leverera slutversion till kunden", prio: 2, ansvarig: "Natalie", med: [], due: TOMW, dueText: "", slot: "", hp: { type: "Deadline", date: TOMW, time: "", label: "Slutversion levererad" }, desc: "", items: ["Exportera och ladda upp slutversionen."] },
      { dup: "", client: "Konsultlösning Test", title: "Konsultlösning Test", prio: 2, ansvarig: "Natalie", med: [], due: TOMW, dueText: "", slot: "", hp: { type: "Möte", date: TOMW, time: "", label: "Ledningsmöte" }, desc: "", items: ["Kan vi lösa fasta uppdrag med högre pris till kunder som vill ha en viss person? Exempel tre kunder som har frågat efter samma person. Kan vi erbjuda ett högre arvode?", "Vad gäller för arvode kring konsultuppdrag med samma person?", "Vilket arvode gäller vid fler än sex filmer? Ska vi ge mer per extra film?"] },
      { dup: "", client: "Kund Idag", title: "Skriv sex manus", prio: 2, ansvarig: "Natalie", med: [], due: TODAY, dueText: "kl. 09.00", slot: "", hp: { type: "Deadline", date: TODAY, time: "17.00", label: "Manus levereras till kunden" }, estimate: "ca 5 timmar", desc: "", items: ["Skriv manus för film ett till tre.", "Skriv manus för film fyra till sex.", "Skicka alla manus till kunden."] },
      { dup: "", client: "Andreas – konsult", title: "Förbered Andreas arbetsprov med uppstart och manus", prio: 1, ansvarig: "Natalie", med: [], due: TODAY, dueText: "", slot: "", hp: null, desc: "", items: ["Ha en uppstart med Andreas och informera om att han ska styra hela inspelningen.", "Informera Andreas och Kevin att alla scener ska läggas in i Drive-mappen."] }
    ], spika: [] };
    await page.route("**/functions/v1/skapa-todo", r => r.request().method() === "GET" ? r.fulfill({ contentType: "application/json", body: '{"ready":false}' }) : r.fulfill({ status: 501, contentType: "application/json", body: '{"error":"ingen_nyckel"}' }));
    await step(ctx, "verklig lista granskas", async p => { await p.click("#bMorning"); await p.waitForTimeout(300); await p.fill("#mT", "QUICKVEND – Natalie\nSkapa manus för 6 konverterande REELS – deadline " + add(4)); await p.click("#mP"); await p.waitForSelector("#mR", { timeout: 3000 }); await p.fill("#mR", "```json\n" + JSON.stringify(R) + "\n```"); await p.dispatchEvent("#mR", "paste"); await p.waitForSelector("#mSave", { timeout: 3000 }); await p.evaluate(() => document.getElementById("mO").scrollIntoView()) });
    await step(ctx, "verklig lista granskas nederst", async p => { await p.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const m = document.getElementById("main"); m.scrollTop = m.scrollHeight }) });
    await step(ctx, "verklig lista sparas", async p => { await p.click("#mSave"); await p.waitForTimeout(800) });
    const toToday = async p => { const b = p.locator(`[data-sday="${TODAY}"]`); if (await b.count() && !(await b.isDisabled())) { await b.click(); await p.waitForTimeout(250) } };
    const dayOf = async (p, client) => { const t = (await db(p)).find(x => x.data && x.data.client === client && !x.data.done && !x.data.archived); const d = t && t.data.due; await p.click("[data-v='start']").catch(() => { }); await p.waitForTimeout(200); const b = p.locator(`[data-sday="${d}"]`); if (d && await b.count() && !(await b.isDisabled())) { await b.click(); await p.waitForTimeout(300) } return d };
    const allDays = async (p, fn) => { await p.click("[data-v='start']"); await p.waitForTimeout(200); const ds = await p.evaluate(() => [...document.querySelectorAll("[data-sday]")].map(b => b.dataset.sday)); let out = ""; for (const d of ds) { const b = p.locator(`[data-sday="${d}"]`); if (!(await b.isDisabled())) { await b.click(); await p.waitForTimeout(250) } out += "\n" + await p.evaluate(fn) } await toToday(p); return out };
    await step(ctx, "uppgifter med deadline ligger på sin dag", async p => { await p.click("[data-v='start']"); await p.waitForTimeout(300);
      const today = await p.evaluate(() => { const out = []; let sec = ""; document.querySelectorAll("#main .secl,#main .upday,#main .gcard").forEach(e => { if (e.classList.contains("secl")) sec = e.innerText.trim(); else if (e.classList.contains("gcard")) out.push(sec + "|" + e.innerText) }); return out });
      if (today.some(x => /^(Gör nu|Resten av dagen)\|/.test(x) && /Quickvend/.test(x))) throw new Error("En uppgift med deadline om fyra dagar ligger bland det som ska göras idag");
      const d = await dayOf(p, "Quickvend"); const on = await p.evaluate(() => [...document.querySelectorAll("#main .gcard")].some(e => /Quickvend/.test(e.innerText))); await toToday(p);
      if (!d || d === TODAY || !on) throw new Error("En uppgift med deadline om fyra dagar syns inte när man väljer dess dag i dagraden") });
    await step(ctx, "inga dubbla punkter efter sammanslagning", async p => { const DW = /^(\d+|måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december|idag|imorgon)$/; const w = x => [...new Set(String(x || "").toLowerCase().replace(/[^a-zåäö0-9 ]/g, " ").split(/\s+/).filter(z => z && !DW.test(z)))]; const sim = (a, b) => { const A = w(a), B = new Set(w(b)); if (A.length < 3 || B.size < 3) return false; const n = A.filter(z => B.has(z)).length; return n / Math.min(A.length, B.size) >= .9 }; for (const d of (await db(p)).filter(x => x.col === "uppg" && !x.data.done && !x.data.archived)) { const it = Object.values(d.data.items || {}).filter(i => i && !i.done); for (let i = 0; i < it.length; i++) for (let j = i + 1; j < it.length; j++) if (sim(it[i].text, it[j].text)) throw new Error(d.data.client + " har nästan samma punkt två gånger: \"" + it[i].text.slice(0, 50) + "\"") } });
    await step(ctx, "varje punkt syns utan att öppna uppgiften", async p => { const txt = (await allDays(p, () => document.getElementById("main").innerText)).replace(/\s+/g, " "); const miss = R.tasks.filter(t => t.ansvarig === "Natalie").flatMap(t => t.items).filter(i => !txt.includes(i.replace(/[.\s]+$/, "").replace(/\s+/g, " "))); if (miss.length) throw new Error(miss.length + " punkter från listan syns inte på Start utan att man öppnar uppgiften, t.ex. \"" + miss[0] + "\"") });
    await step(ctx, "deadline syns på kortet", async p => { await dayOf(p, "Quickvend"); const ok = await p.evaluate(() => [...document.querySelectorAll("#main .gcard")].some(e => /Quickvend/.test(e.innerText) && /Deadline/.test(e.innerText))); await toToday(p); if (!ok) throw new Error("Kortet för en uppgift med deadline visar inte deadline") });
    await step(ctx, "ingen uppgift ligger efter sin deadline", async p => { const bad = (await db(p)).filter(x => x.col === "uppg" && !x.data.done && !x.data.archived && x.data.hp && ["Deadline", "Leverans"].includes(x.data.hp.type) && x.data.due > x.data.hp.date); if (bad.length) throw new Error("Uppgiften " + bad[0].data.client + " ligger på en dag efter sin deadline") });
    await step(ctx, "deadline idag med stort arbete ligger först och säger vad", async p => { await p.click("[data-v='start']"); await p.waitForTimeout(300); const r = await p.evaluate(() => { const cards = [...document.querySelectorAll("#main .gcard[data-tid]")]; const i = cards.findIndex(e => /Kund Idag/.test(e.innerText)); return { i, txt: i >= 0 ? cards[i].innerText : "", firstTask: cards.findIndex(e => !/behöver ditt beslut|Saknar ansvarig|frågar/.test(e.innerText)) } });
      if (r.i < 0) throw new Error("Uppgiften med deadline idag syns inte");
      if (r.i > r.firstTask + 0) throw new Error("Stort arbete med deadline idag ligger inte först bland dagens uppgifter");
      if (/Deadline idag/.test(r.txt)) throw new Error("Kortet skriver ut deadline idag fast uppgiften redan ligger idag");
      if (!/Arbetet och deadline är idag/.test(r.txt)) throw new Error("Stort arbete med deadline idag saknar varningen att börja med den");
      if (!/Beräknad tid: ca 5 timmar/.test(r.txt)) throw new Error("Beräknad tid syns inte på kortet") });
    await step(ctx, "stort arbete planeras före deadline", async p => { const q = (await db(p)).find(x => x.data.client === "Quickvend"); if (!q || !(q.data.due < q.data.hp.date)) throw new Error("Uppgiften med flera punkter och deadline om fyra dagar ligger på deadline-dagen i stället för före") });
    await step(ctx, "flytta går inte förbi deadline", async p => { await dayOf(p, "Kund Sen"); await p.evaluate(() => { const e = [...document.querySelectorAll("#main .gcard[data-tid]")].find(x => /Kund Sen/.test(x.innerText)); e && e.querySelector("[data-open],.v,.k").click() }); await p.waitForSelector("#fD", { state: "attached", timeout: 3000 }); await openEdit(p); await p.waitForTimeout(100); const before = (await db(p)).find(x => x.data.client === "Kund Sen").data.due; await p.fill("#fD", add(9)); await p.waitForTimeout(400); const after = (await db(p)).find(x => x.data.client === "Kund Sen").data.due; await p.keyboard.press("Escape"); if (after !== before) throw new Error("Uppgiften kunde flyttas till en dag efter sin deadline") });
    await step(ctx, "flytta när deadline har passerat", async p => { await p.evaluate(() => { const db = JSON.parse(localStorage.mockdb); const t = db.docs.find(x => x.data && x.data.client === "Kund Sen"); t.data.hp.date = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10); localStorage.mockdb = JSON.stringify(db) }); await p.reload(); await p.waitForTimeout(1200); await dayOf(p, "Kund Sen"); const id = (await db(p)).find(x => x.data.client === "Kund Sen").id; await p.evaluate(id => { const e = document.querySelector(`.gcard[data-tid="${id}"] [data-open],.gcard[data-tid="${id}"] .k`); e && e.click() }, id); await p.waitForSelector("#thread [data-act='flytta']", { timeout: 3000 }); await p.click("#thread [data-act='flytta']"); await p.waitForTimeout(200); const ch = p.locator("#thread [data-iam]").first(); if (!(await ch.count())) throw new Error("Flytta erbjuder ingen dag när deadline har passerat"); await ch.click(); await p.waitForTimeout(500); const t = (await db(p)).find(x => x.id === id); if (!(t.data.due > TODAY)) throw new Error("Uppgiften flyttades inte när deadline hade passerat"); if (t.data.hp.date !== t.data.due) throw new Error("Deadline följde inte med när uppgiften flyttades efter passerad deadline"); await p.keyboard.press("Escape") });
    await step(ctx, "påminnelse dagen före deadline", async p => { await p.keyboard.press("Escape"); await dayOf(p, "Kund Före"); const ok = await p.evaluate(() => { let day = "", hit = ""; document.querySelectorAll("#main .secl,#main .gcard").forEach(e => { if (e.classList.contains("secl")) day = e.innerText; else if (/Kund Före/.test(e.innerText)) hit = day + "|" + e.innerText }); return hit }); await toToday(p); if (!ok) throw new Error("Uppgiften med deadline nästa arbetsdag syns inte när man väljer dess dag i dagraden"); if (/Deadline/.test(ok.split("|")[1] || "") ) throw new Error("Kortet skriver ut deadline fast uppgiften redan ligger på deadline-dagen") });
    await step(ctx, "kort med långa frågor är lätta att läsa", async p => { await dayOf(p, "Konsultlösning Test"); const r = await p.evaluate(() => { const c = [...document.querySelectorAll("#main .gcard")].find(e => /Konsultlösning Test/.test(e.innerText)); return c ? { n: (c.innerText.match(/Konsultlösning Test/g) || []).length, sub: c.querySelectorAll(".psub").length, txt: c.innerText } : null }); await toToday(p);
      if (!r) throw new Error("Uppgiften med frågor till ledningsmötet syns inte på sin dag");
      if (r.n > 1) throw new Error("Kundnamnet står två gånger i kortet när rubriken är samma som kunden");
      if (!r.sub) throw new Error("Långa frågor visas som en enda textmassa, utan huvudfråga och förklaring under");
      if (!/Tas upp på ledningsmötet/.test(r.txt)) throw new Error("Kortet säger inte att frågorna tas upp på ledningsmötet") });
    await step(ctx, "en dag i taget på Start", async p => { await p.click("[data-v='start']"); await p.waitForTimeout(200); const r = await p.evaluate(() => ({ strip: document.querySelectorAll("[data-sday]").length, txt: document.getElementById("main").innerText })); if (r.strip < 2) throw new Error("Start saknar raden där man väljer dag"); if (/Kommande dagar/.test(r.txt)) throw new Error("Start visar fortfarande alla kommande dagar i en lång lista") });
    await step(ctx, "datumfraser skrivs inte ut", async p => { const t = await allDays(p, () => { const c = document.getElementById("main").cloneNode(true); c.querySelectorAll(".m").forEach(e => e.remove()); document.body.appendChild(c); const x = c.innerText; c.remove(); return x }); const m = t.match(/(deadline|senast)\s+(idag|imorgon|på|måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|\d)/i); if (m) throw new Error("Datumfrasen \"" + m[0] + "\" står kvar i texten. Den ska bara styra vilken dag uppgiften ligger på") });
    await step(ctx, "gör idag från kommande dagar", async p => { await dayOf(p, "Quickvend"); await p.evaluate(() => { const e = [...document.querySelectorAll("#main .srow.up")].find(x => /Quickvend/.test(x.innerText)); e && e.click() }); await p.waitForSelector("#tToday", { timeout: 3000 }); await p.click("#tToday"); await p.waitForTimeout(400); const t = (await db(p)).find(x => x.data.client === "Quickvend"); if (!t || t.data.due !== TODAY) throw new Error("Gör idag flyttar inte uppgiften till idag"); await p.keyboard.press("Escape") });
    await step(ctx, "kommande dagar nederst", async p => { await p.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const m = document.getElementById("main"); m.scrollTop = m.scrollHeight }) });
  }
  await step(ctx, "meny", async p => { await p.click("#bMe") });
  await context.close();
}

/* ---------- körning och rapport ---------- */
const ROLL = {
  "1 · Användarvänlighet (UX)": ["Flödet bröts", "Fel resultat", "Knappen gör ingenting", "Flera formulär", "Motstridigt", "Dubblering", "För många val", "Panelens ordning"],
  "2 · Visuell upplevelse (UI)": ["Låg kontrast", "För liten text", "Överlapp", "Avklippt text", "För lite luft", "Versaler", "Aviseringen täcker", "Flera huvudknappar", "Flera huvudrubriker", "Texten syns inte", "Skrivfältet är en smal rad", "Skrivfältet är för smalt", "Datumfält i fel format", "Ett ord per rad"],
  "3 · Responsivitet och navigering": ["Scroll åt sidan", "Utanför skärmen", "Sidhuvudet bryts", "Var är jag", "Menyn försvinner", "Menyn utom tumavstånd", "Ingen väg tillbaka"],
  "4 · Mobila ytor och menystruktur": ["För liten klickyta", "För liten tumyta", "Knapp utan namn", "Fält utan rubrik"],
  "5 · Språk och innehåll": ["Engelska ord", "Datumformat", "Kort datum", "Två saker på en rad", "Trasig text", "Böjning", "Särskrivning", "Dubbla mellanslag", "Siffror som stressar", "Oklara ord", "Upprepad text"],
  "6 · Tillförlitlighet": ["Tillförlitlighet", "JavaScript-fel"],
};
const rollOf = r => Object.keys(ROLL).find(k => ROLL[k].includes(r)) || "Övrigt";
let base = "";
(async () => {
  await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const views = [{ name: "laptop", size: { width: 925, height: 470 } }, { name: "stor", size: { width: 1440, height: 900 } }, { name: "mobil", device: "iPhone 13" }];
  const themes = QUICK ? ["bild"] : ["bild", "mork", "ljus"];
  const ONLY = (process.argv.find(a => a.startsWith("--bara=")) || "").slice(7);
  if (!ONLY) for (const v of views) for (const t of themes) await runFlows(browser, v, t);
  if (!ONLY || ONLY === "tillit") await runReliability(browser);
  if (ONLY === "tillit") { views.length = 0 }
  if (views.length) views.push({ name: "liten", device: "Galaxy S8" });
  for (const v of views) for (const t of (v.name === "laptop" && !QUICK ? themes : ["bild"])) await runReal(browser, v, t);
  await browser.close(); server.close();
  // slå ihop likadana fynd
  const g = new Map(); F.forEach(f => { const k = f.regel + "|" + f.text.replace(/^[^:]+: /, ""); if (!g.has(k)) g.set(k, { ...f, n: 0, where: new Set() }); const x = g.get(k); x.n++; x.where.add(f.where.split(" · ")[0]) });
  const list = [...g.values()].sort((a, b) => a.regel.localeCompare(b.regel));
  const md = [`# Rapport från testagenterna`, ``, `${new Date().toLocaleString("sv-SE")}`, ``, list.length ? `**${list.length} problem hittades.**` : `**Inga problem hittades.**`, ``,
    ...[...Object.keys(ROLL), "Övrigt"].flatMap(r => { const l = list.filter(f => rollOf(f.regel) === r); return [`## Agent ${r}`, l.length ? "" : "Inga problem.", ...l.map(f => `- **${f.regel}:** ${f.text}  \n  ${[...f.where].join(", ")}${f.n > 1 ? ` (${f.n} gånger)` : ""}`), ""] })].join("\n");
  fs.writeFileSync(path.join(OUT, "fynd.json"), JSON.stringify(F, null, 1));
  fs.writeFileSync(path.join(OUT, "rapport.md"), md + "\n"); console.log(md);
  process.exit(list.length ? 1 : 0);
})();
