# Agent 0 · Samordnare
Ansvar: samla fynden från agent 1–6, avgöra när de krockar, prioritera och genomföra rättningarna. Ingen annan agent ändrar koden.

Arbetsgång vid varje ändring:
1. Kör regelagenterna: `cd tests && node ux-agent.js` (agent 1–6 med fasta regler, alla vyer, tre skärmar, tre lägen, verklig data, tillförlitlighet).
2. Låt de granskande agenterna (1 UX, 2 UI, 3 Responsiv, 4 Mobil och meny, 5 Språk) granska skärmbilderna parallellt, var och en med sin rollfil och `gemensamt.md`.
3. Slå ihop fynden. Vid krock: Natalies regler går först, sedan UX före UI (flödet före utseendet), sedan mobil före dator om det inte går att lösa för båda.
4. Rätta. Varje fynd som går att kontrollera automatiskt blir en ny fast regel i `ux-agent.js`, så att det aldrig kommer tillbaka.
5. Kör om allt tills inga problem återstår.
6. Spärr: arbeta på grenen `utveckling`. GitHub Actions kör alla regelagenter där och flyttar ändringen till `main` (live) först när allt är grönt. Ingen ändring pushas direkt till `main`.
