# XFT Att göra

Teamets gemensamma TO DO för Natalie, Martin, Jakob och Kevin.

- `index.html` – själva verktyget
- `config.js` – kopplingen till Supabase (adress + publik nyckel)
- `supabase/setup.sql` – databasen; körs en gång i Supabase SQL Editor
- `netlify.toml` – inställningar för Netlify (inget byggsteg)

## Så fungerar det

- **Inloggning:** e-post och lösenord. Bara de fyra mejladresserna i tabellen `team` kommer in.
- **Lägg till aktivitet:** alla fyra. Hamnar direkt på valt datum.
- **Skapa dagens TO DO:** Natalie och Martin. Listan kopieras till Claude, svaret klistras tillbaka. Ingen API-nyckel behövs.
- **Historik:** allt sparas i Supabase och syns live hos alla.

## Lägga till eller byta en person

1. Supabase → Authentication → Users → Add user → Create new user (kryssa i Auto Confirm User).
2. Supabase → SQL Editor:
   `insert into team (email, name) values (lower('mejl@exempel.se'), 'Kevin') on conflict (email) do update set name = excluded.name;`
