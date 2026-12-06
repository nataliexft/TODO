// Verklighetstrogen testdata: påhittade företag och uppgifter, men samma mönster som en riktig arbetsdag.
// 40+ uppgifter, långa namn och anteckningar, alla fem personer och alla lägen samtidigt.
// Inga riktiga kunder eller personuppgifter.
module.exports = function seedReal(TODAY, add) {
  const now = new Date().toISOString(), ago = d => new Date(Date.now() - d * 864e5).toISOString();
  let n = 0; const docs = [];
  const I = (...xs) => Object.fromEntries(xs.map((x, i) => ["i" + (i + 1), typeof x === "string" ? { text: x, done: false, order: i + 1 } : { order: i + 1, ...x }]));
  const T = o => { const id = "r" + (++n); docs.push({ col: "uppg", id, updated_at: now, data: { client: "", title: "", prio: 2, who: [], due: TODAY, dueText: "", desc: "", items: {}, done: false, archived: false, asks: {}, wait: { on: "", what: "", since: "", by: "", follow: "" }, order: n, created: ago(3), createdBy: "Natalie", updated: now, updatedBy: "Natalie", ...o } }); return id };
  const D = (by, note) => ({ done: true, doneBy: by, doneAt: ago(0.1), ...(note ? { note } : {}) });
  // Natalie – idag
  T({ client: "Bageri Solgläntan", title: "Sammanställ all feedback från ledningsgruppen på manuset för vårkampanjen och skicka en reviderad version", prio: 1, who: ["Natalie"], desc: "Manus v3: https://docs.google.com/document/d/test-manus\nFeedback från vd kom via mejl i tisdags.", items: I({ text: "Läs igenom kommentarerna från vd och marknadschefen.", ...D("Natalie", "Två av tre har svarat, ekonomichefen återkommer imorgon.") }, "Skriv om introt så att erbjudandet syns inom de första tre sekunderna.", "Skicka reviderad version till kunden för godkännande."), hp: { type: "Inspelning", date: add(4), time: "08.30", label: "Inspelning" } });
  T({ client: "Advokatbyrån Lind & Partners", title: "Boka uppstartsmöte och skicka brief-formuläret", prio: 1, who: ["Natalie"], items: I("Ring kontaktpersonen och föreslå två tider nästa vecka.", "Skicka brief-formuläret efter samtalet.") });
  T({ client: "Fastighets AB Norrgården", title: "Gå igenom offert och omfattning inför förlängning av avtalet", prio: 2, who: ["Natalie"], items: I("Jämför årets leveranser med avtalet.", "Ta fram förslag på tre paket med olika omfattning.", "Boka genomgång med kunden.") });
  T({ client: "Café Gröna Rummet", title: "Följ upp kundnöjdhet efter första leveransen", prio: 2, who: ["Natalie"], items: I("Ring och fråga hur filmerna har tagits emot.") });
  T({ client: "Tandvårdshuset", title: "Ta fram förslag på merförsäljning: fyra korta filmer till sociala medier under hösten", prio: 3, who: ["Natalie"], items: I("Skissa tre idéer.", "Räkna på pris.") });
  T({ client: "Övrigt", title: "Förbered frågor till ledningsmötet", prio: 2, who: ["Natalie"], slot: "kvall", dueText: "kl. 19.00", items: I("Lista öppna beslut om bemanning.", "Ta med siffror för november.") });
  T({ client: "Hotell Strandviken", title: "Inhämta godkännande av klippet", prio: 2, who: ["Natalie"], moves: 3, firstDue: add(-3), items: I("Påminn kunden om godkännandet.") });
  T({ client: "Bilverkstaden i Ekbacken", title: "Skicka offert", who: ["Natalie"], items: I({ text: "Skicka offert till kunden.", ...D("Natalie", "Skickad med två alternativ."), follow: TODAY }) });
  T({ client: "Gymmet Puls", title: "Godkännande av slutversion", who: ["Natalie"], wait: { on: "kund", what: "Godkännande av slutversionen och besked om musiken i film två kan behållas", since: ago(2), by: "Natalie", follow: add(2) }, items: I("Skicka slutversion.") });
  T({ client: "Optikern på Torget", title: "Besked om inspelningsdag", who: ["Natalie"], wait: { on: "kund", what: "Besked om vilken dag de kan spela in", since: ago(4), by: "Natalie", follow: TODAY }, items: I("Föreslå datum.") });
  T({ client: "Bageri Solgläntan", title: "Stäm av budget för vårkampanjen", prio: 2, who: ["Natalie"], due: add(1), items: I("Gå igenom timmar mot offert.") });
  T({ client: "Fastighets AB Norrgården", title: "Presentera paketförslagen", prio: 2, who: ["Natalie"], due: add(6), items: I("Förbered presentation.") });
  // Kevin – idag
  const k1 = T({ client: "Bageri Solgläntan", title: "Planera inspelningsdagen: körschema, utrustning och bemanning", prio: 1, who: ["Kevin"], items: I("Boka ljus och extra objektiv.", "Bekräfta plats och parkering med kunden.", "Skicka körschema till Petrus och kunden."), hp: { type: "Inspelning", date: add(4), time: "08.30", label: "Inspelning" } });
  T({ client: "Hotell Strandviken", title: "Leverera version två av alla fyra filmer", prio: 1, who: ["Kevin"], items: I({ text: "Exportera i 9:16.", ...D("Kevin") }, "Exportera i 4:5.", "Ladda upp i kundens mapp."), hp: { type: "Leverans", date: add(2), time: "", label: "Leverans" } });
  const esc = T({ client: "Café Gröna Rummet", title: "Justera omfattning efter kundens önskemål", prio: 1, who: ["Kevin"], esc: { on: true, by: "Kevin", reason: "Omfattning", text: "Kunden vill lägga till två filmer utan att ändra priset. Behöver besked innan vi planerar.", at: ago(0.05) }, items: I("Vänta på besked från Natalie.") });
  T({ client: "Tandvårdshuset", title: "Färgkorrigera och lägg in undertexter", prio: 2, who: ["Kevin"], items: I("Färgkorrigera alla klipp.", "Lägg in undertexter på svenska.") });
  T({ client: "Gymmet Puls", title: "Beställ musiklicens", prio: 2, who: ["Kevin"], items: I("Beställ licens för spår 2.") });
  T({ client: "Advokatbyrån Lind & Partners", title: "Ta fram preliminär tidplan", prio: 3, who: ["Kevin"], items: I("Skissa tidplan för sex veckor.") });
  T({ client: "Optikern på Torget", title: "Material från kunden", who: ["Kevin"], wait: { on: "kund", what: "Logotyp i vektorformat och typsnitt", since: ago(1), by: "Kevin", follow: add(1) }, items: I("Be om material.") });
  T({ client: "Hotell Strandviken", title: "Arkivera råmaterial", prio: 3, who: ["Kevin"], due: add(3), items: I("Flytta råmaterial till arkivdisken.") });
  // Martin, Jakob, Petrus
  T({ client: "Bilverkstaden i Ekbacken", title: "Schemalägg inlägg för december på LinkedIn och Instagram", prio: 2, who: ["Martin"], items: I("Skriv texter.", "Schemalägg.") });
  T({ client: "Gymmet Puls", title: "Ta fram annonsförslag", prio: 2, who: ["Martin"], items: I("Tre varianter av annonstext.") });
  T({ client: "Café Gröna Rummet", title: "Rapport för november", prio: 3, who: ["Martin"], due: add(2), items: I("Sammanställ räckvidd och klick.") });
  T({ client: "Övrigt", title: "Uppdatera portfolion med höstens filmer", prio: 3, who: ["Jakob"], createdBy: "Jakob", items: I("Välj ut fem filmer.") });
  T({ client: "Tandvårdshuset", title: "Klipp teaser", prio: 2, who: ["Jakob"], createdBy: "Jakob", items: I("Klipp en teaser på 15 sekunder.") });
  T({ client: "Övrigt", title: "Service av kamerahus och objektiv", prio: 2, who: ["Petrus"], createdBy: "Petrus", items: I("Lämna in kamerahus B.") });
  T({ client: "Bageri Solgläntan", title: "Ljussättningsplan för bageriet", prio: 1, who: ["Petrus"], createdBy: "Petrus", items: I("Gör ljusskiss.") });
  // lagd av Jakob åt Natalie med + Ny uppgift
  T({ client: "Övrigt", title: "Boka lokal för julfika", prio: 2, who: ["Natalie"], createdBy: "Jakob", kind: "aktivitet", created: ago(1.5), items: I("Boka lokal för julfika.") });
  // dag efter sin deadline (ska dras tillbaka automatiskt)
  T({ client: "Kund Sen", title: "Skicka offert innan deadline", prio: 2, who: ["Natalie"], due: add(4), hp: { type: "Deadline", date: add(1), time: "", label: "Offert skickad" }, items: I("Skriv offerten.", "Skicka offerten till kunden.") });
  // utan ansvarig
  T({ client: "Hotell Strandviken", title: "Lägg in textskylt på film tre", prio: 2, who: [], items: I("Lägg in textskylt.") });
  T({ client: "Fastighets AB Norrgården", title: "Beställ drönarfilmning", prio: 2, who: [], due: add(1), items: I("Kontrollera tillstånd.") });
  // klart de senaste dagarna
  [["Bageri Solgläntan", "Skicka avtal", "Natalie", 0.2, "Signerat samma dag."], ["Hotell Strandviken", "Leverera version ett", "Kevin", 1, "Levererat i tid."], ["Gymmet Puls", "Boka inspelning", "Kevin", 1.2, ""], ["Café Gröna Rummet", "Onboarding", "Natalie", 2, "Kunden var mycket nöjd med upplägget."], ["Tandvårdshuset", "Inspelning dag ett", "Petrus", 3, ""], ["Bilverkstaden i Ekbacken", "Publicera inlägg", "Martin", 4, "Publicerat på tre kanaler."], ["Övrigt", "Städa redigeringsdatorn", "Jakob", 0.3, ""]]
    .forEach(([c, t, by, d, note]) => T({ client: c, title: t, who: [by], done: true, doneAt: ago(d), doneBy: by, doneNote: note, items: I({ text: t + ".", done: true, doneBy: by, doneAt: ago(d), note }) }));
  // en fråga från Kevin till Natalie
  docs.push({ col: "log", id: "rl1", updated_at: now, data: { ref: k1, type: "comment", text: "@Natalie Ska vi ha med en extra kamera på inspelningen, eller räcker det med en?", mentions: ["Natalie"], by: "Kevin", at: ago(0.02), refTitle: "Bageri Solgläntan" } });
  docs.find(d => d.id === k1).data.asks = { Natalie: "Kevin" };
  docs.push({ col: "log", id: "rl2", updated_at: now, data: { ref: esc, type: "change", text: "eskalerade till Natalie: omfattning", by: "Kevin", at: ago(0.05), refTitle: "Café Gröna Rummet" } });
  ["Bageri Solgläntan – datum för inspelning dag två", "Hotell Strandviken – leveransdatum för version tre", "Tandvårdshuset – datum för fotografering", "Gymmet Puls – lanseringsdatum"].forEach((t, i) => docs.push({ col: "spika", id: "rs" + i, updated_at: now, data: { text: t, done: i === 3, order: i + 1 } }));
  return { team: [{ email: "natalie@test.se", name: "Natalie" }, { email: "kevin@test.se", name: "Kevin" }, { email: "martin@test.se", name: "Martin" }, { email: "jakob@test.se", name: "Jakob" }, { email: "petrus@test.se", name: "Petrus" }], docs };
};
