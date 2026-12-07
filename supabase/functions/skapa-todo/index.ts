// Skapa dagens TO DO med ett klick.
// Tar emot listan från verktyget, skickar den till Claude och strömmar tillbaka svaret.
// Claude-nyckeln ligger som hemlighet i Supabase (ANTHROPIC_API_KEY) och syns aldrig i webbläsaren.
// Bara inloggade personer i teamet som får skapa dagens TO DO (Natalie, Jakob och Martin) kan använda funktionen.
import Anthropic from "npm:@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";
const ALLOWED = ["Natalie", "Jakob", "Martin"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Vem anropar? Kontrolleras mot Supabase med personens egen inloggning.
async function whoIs(req: Request): Promise<string | null> {
  const base = Deno.env.get("SUPABASE_URL");
  const auth = req.headers.get("authorization") || "";
  const apikey = req.headers.get("apikey") || "";
  if (!base || !auth.startsWith("Bearer ") || !apikey) return null;
  const h = { Authorization: auth, apikey };
  const u = await fetch(`${base}/auth/v1/user`, { headers: h });
  if (!u.ok) return null;
  const email = String((await u.json()).email || "").toLowerCase();
  if (!email) return null;
  const t = await fetch(`${base}/rest/v1/team?select=name&email=eq.${encodeURIComponent(email)}`, { headers: h });
  if (!t.ok) return null;
  const rows = await t.json();
  return rows[0]?.name || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  const name = await whoIs(req);
  if (!name || !ALLOWED.includes(name)) return json(403, { error: "ej_behorig" });
  if (req.method === "GET") return json(200, { ready: !!key });
  if (!key) return json(501, { error: "ingen_nyckel" });

  let prompt = "";
  try { prompt = String((await req.json()).prompt || ""); } catch { /* tomt */ }
  if (!prompt || prompt.length > 200_000) return json(400, { error: "fel_indata" });

  const client = new Anthropic({ apiKey: key });
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      try {
        const stream = client.messages.stream({
          model: MODEL,
          max_tokens: 32000,
          messages: [{ role: "user", content: prompt }],
        });
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") ctrl.enqueue(enc.encode(ev.delta.text));
        }
        const msg = await stream.finalMessage();
        if (msg.stop_reason === "max_tokens") ctrl.enqueue(enc.encode("\n\u0000FEL:för_lång"));
        else if (msg.stop_reason === "refusal") ctrl.enqueue(enc.encode("\n\u0000FEL:nekad"));
      } catch (e) {
        const code = e instanceof Anthropic.AuthenticationError ? "nyckel_fel"
          : e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && e.status === 529) ? "upptagen"
          : e instanceof Anthropic.APIError && e.status === 402 ? "kredit_slut"
          : "okant";
        console.error(e);
        ctrl.enqueue(enc.encode("\n\u0000FEL:" + code));
      }
      ctrl.close();
    },
  });
  return new Response(body, { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } });
});
