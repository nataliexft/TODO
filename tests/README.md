# Testagenter

Granskar verktyget automatiskt vid varje ändring, innan någon i teamet behöver hitta felen.

- **Agent 1 – flöden:** går igenom alla arbetsflöden som Natalie, Kevin och Jakob, på tre skärmar (laptop 925×470, stor skärm, mobil) och i tre lägen (bild, mörkt, ljust). Den klickar också på varje knapp i uppgiftskortet och panelen och larmar om en knapp inte gör något synligt.
- **Agent 2 – regler:** efter varje steg mäts skärmen: ingen scroll åt sidan, samma uppgift aldrig två gånger, högst ett formulär öppet, ingen text under 12 px, ingen avklippt text, kontrast enligt WCAG, klickytor minst 22 px, inga överlapp, inga motstridiga knappar (t.ex. "Väntar på kund" på en uppgift som redan väntar), inga tekniska datum och inga engelska ord.
- **Agent 3 – design:** Claude granskar skärmbilderna mot teamets designregler och Sundströms fyra dörrar (utseende, språk, struktur, interaktion) vid varje bygge.

Kör lokalt:

```
cd tests
npm install
npx playwright install chromium
node ux-agent.js          # alla skärmar och lägen
node ux-agent.js --snabb  # bara bildläget
```

Resultatet hamnar i `tests/out/rapport.md` med skärmbilder (laptop i alla tre lägen, stor skärm och mobil i bildläget). All testdata är påhittad. Agent 2 kontrollerar också att hela texten syns i varje skrivfält, att aviseringar inte täcker knappar och att sidhuvudet inte bryts.
