# Gemensamt för alla agenter

## Syfte
XFT Att göra är teamets enda att göra-verktyg (Natalie, Kevin, Martin, Jakob, Petrus).
Mål: noll glömda uppgifter, inget mellan stolarna, full historik. Natalie ska kunna fokusera på innehållet, aldrig på hur sidan fungerar.

## Natalies designregler (gäller alltid)
1. Ett ämne per rad. Olika saker får aldrig dela rad.
2. Allt svarar direkt. Inga kryptiska siffror eller förkortningar ("Du 6 · team 8", "V49").
3. Inget plottrigt: inga lådor i lådor, inga piller eller ringar, inga versala småetiketter, ingen avklippt text. Struktur med luft och rubriker.
4. Lugn, tydlig visuell hierarki: ögat vet var det ska börja. En huvudknapp per kort.
5. Samma uppgift eller formulär visas aldrig två gånger samtidigt.
6. Varje klick ger tydlig, synlig återkoppling.
7. Ingen sidledsskroll. Fungerar på hennes laptop (925×470) och på mobil.
8. Personer utan uppgifter visas inte med "0".
9. Svenska, klarspråk. "imorgon" skrivs ihop. Fullständiga meningar i knappar och meddelanden.
10. Färg får aldrig vara enda bäraren av betydelse (Diggs riktlinjer). Kontrast minst 4,5:1 för text.

## Roller
- Exakt en ansvarig per uppgift. Natalie: kund, onboarding, brief, kundnöjdhet, pris/omfattning/avtal, merförsäljning, ledning. Kevin: drift, planering, logistik, deadlines, leveranser. Martin får uppgifter bara när Natalie säger det. Jakob och Petrus lägger in egna.

## Underlag
- Skärmbilder: `tests/out/*.png`, namn `NNN-<vy>-<läge>-<steg>.png`.
  - `laptop` = 925×470 (Natalies skärm, viktigast), `stor` = 1440×900, `mobil` = iPhone 13.
  - `verklig-*` = verklighetstrogen data med 40+ uppgifter och alla fem personer.
- Regelrapport: `tests/out/rapport.md` (agenterna 1–6 med fasta regler).
- Koden: `index.html` (hela appen). Testerna: `tests/ux-agent.js`.
- Du får köra egna Playwright-försök i din egen mapp (kopiera uppsättningen i `tests/ux-agent.js`, testdata finns i `tests/verklig-data.js`). Ändra inga filer i repot.

## Rapportformat
Max 15 fynd, allvarligast först. För varje fynd:
- **Var:** filnamn och vy
- **Vad:** exakt vad som är fel, citera synlig text
- **Varför:** vilken regel eller princip
- **Åtgärd:** konkret ändring (gärna CSS-klass eller funktion i index.html)
- **Regel:** om fyndet kan bli en fast regel i ux-agent.js, beskriv kontrollen

Avsluta med upp till 5 saker som är bra och ska behållas. Upprepa inte fynd som redan är åtgärdade (läs rapport.md).

## Natalies arbetskrav (gäller varje vy, december 2026)
- Hon ska alltid veta exakt vad som ska göras (kund, uppgift, punkter), när (planerad dag och deadline), hur (punkterna), av vem (ansvarig) och vad status är.
- Varje punkt från hennes lista syns och kan bockas av direkt, utan att uppgiften öppnas.
- Deadline säger vad som ska vara klart ("Deadline onsdag 9 december: manus levereras till kunden").
- Stort arbete planeras före deadline, med beräknad tid. Ingen uppgift ligger efter sin deadline.
- Samma uppgift visas aldrig två gånger i samma vy. Rubrik och underrader får inte säga nästan samma sak.
- Uppgiften öppnas med ansvarig, dag, deadline och status först, sedan punkterna, sedan knapparna. Ändringsfälten ligger sist.
- Inga räknare som "10 uppgifter kvar". Inga ord som lämnar frågetecken (eskalera, spika, underlag, hållpunkt, uppföljning).
- Alltid en synlig väg tillbaka, även med telefonens bakåtknapp.
- Natalie ska aldrig själv hitta ett fel. Varje fynd blir en fast regel som först visas falla på den gamla versionen.
