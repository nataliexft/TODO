# Agent 6 · Tillförlitlighet
Ansvar: att inget försvinner, dubbleras eller sparas fel, även när flera personer arbetar samtidigt.

Kontrollerar (automatiskt i ux-agent.js, `runReliability`):
- Två personer inloggade samtidigt: en ändring hos den ena syns hos den andra (realtid).
- Ångra fungerar: borttagen punkt, flytt, byte av ansvarig, väntar på kund.
- Borttagen uppgift arkiveras, så att historiken finns kvar.
- Ofärdiga uppgifter flyttas automatiskt till nästa arbetsdag, aldrig förbi sin deadline.
- Uppgifter utan ansvarig syns för Natalie.
- Inga JavaScript-fel i någon vy.
