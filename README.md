# XFT Att göra

Teamets gemensamma TO DO för Natalie, Kevin, Martin, Jakob och Petrus.

- `index.html` – själva verktyget
- `config.js` – kopplingen till Supabase (adress + publik nyckel)
- `supabase/setup.sql` – databasen; körs en gång i Supabase SQL Editor
- `netlify.toml` – inställningar för Netlify (inget byggsteg)

## Så fungerar det

- **Inloggning:** e-post och lösenord. Bara mejladresserna i tabellen `team` kommer in. Lösenord byts i menyn under initialerna.
- **Lägg till aktivitet:** alla. Hamnar direkt på valt datum, med en ansvarig.
- **Ansvarig:** exakt en per uppgift. Utan angiven person väljer Claude utifrån rollerna (Natalie eller Kevin). Martin, Jakob och Petrus väljs bara när de nämns.
- **Tema:** bild, mörkt eller ljust läge och fyra bakgrunder, i menyn under initialerna.
- **Skapa dagens TO DO:** Natalie och Martin. Listan kopieras till Claude, svaret klistras tillbaka. Ingen API-nyckel behövs.
- **Historik:** allt sparas i Supabase och syns live hos alla.

## Lägga till eller byta en person

1. Supabase → Authentication → Users → Add user → Create new user (kryssa i Auto Confirm User).
2. Supabase → SQL Editor:
   `insert into team (email, name) values (lower('mejl@exempel.se'), 'Kevin') on conflict (email) do update set name = excluded.name;`
