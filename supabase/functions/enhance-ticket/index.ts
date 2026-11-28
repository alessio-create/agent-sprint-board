// Riscrive la descrizione o i criteri di accettazione di un ticket.
//
// Girava sul gateway AI del fornitore del template, con una chiave sua: ogni
// cliente consegnato avrebbe ereditato quella dipendenza. Ora parla
// direttamente all'API di Claude con la chiave del cliente.
//
// SPENTA SENZA CHIAVE, di proposito. Senza `ANTHROPIC_API_KEY` la funzione
// risponde 501 e l'applicazione nasconde il bottone: nessun tasto che gira a
// vuoto, nessun errore da capire. Si accende dopo, insieme al cliente, quando
// ha una sua chiave.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const CAMPI_AMMESSI = ["description", "acceptanceCriteria"] as const;
const LUNGHEZZA_MASSIMA = 10_000;

// Il modello si può cambiare senza toccare il codice: è un segreto come gli
// altri. Il valore predefinito è quello veloce ed economico, che per riscrivere
// tre righe di ticket è già più che sufficiente.
const MODELLO = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-4-5-20251001";

// Quanto deve passare fra due riscritture della stessa persona.
//
// ponytail: memoria dell'isolate, non del database. Una funzione edge può
// girare in più istanze contemporaneamente, quindi non è una garanzia: è un
// freno. Se un giorno servisse davvero un limite, va su una tabella con
// `last_call_at` per utente.
const ATTESA_MINIMA_MS = 3000;
const ultimeChiamate = new Map<string, number>();

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json({ error: "Non autorizzato" }, 401);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );

  const token = authHeader.replace("Bearer ", "");
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return json({ error: "Non autorizzato" }, 401);
  }

  // Deve essere un membro attivo del team CON UN RUOLO OPERATIVO.
  //
  // Prima bastava l'appartenenza. Un `viewer` — che non può toccare un solo
  // ticket — poteva chiamare questo endpoint in ciclo con corpi da diecimila
  // caratteri e bruciare la chiave Anthropic del cliente. Il controllo era
  // «fai parte del team», non «hai un motivo per usarlo».
  const adminClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: member, error: memberError } = await adminClient
    .from("team_members")
    .select("id, workspace_id")
    .eq("user_id", userData.user.id)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (memberError || !member) {
    return json({ error: "Serve far parte del team" }, 403);
  }

  const { data: ruoli } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("workspace_id", (member as { workspace_id: string }).workspace_id)
    .eq("team_member_id", (member as { id: string }).id);

  const RUOLI_OPERATIVI = ["admin", "product_owner", "developer", "qa_tester"];
  const puoScrivere = (ruoli ?? []).some((r: { role: string }) => RUOLI_OPERATIVI.includes(r.role));
  if (!puoScrivere) {
    return json({ error: "Chi ha accesso in sola lettura non può usare la riscrittura AI" }, 403);
  }

  // Una distanza minima fra due chiamate della stessa persona.
  //
  // Non è un vero limite di frequenza — per quello servirebbe un contatore
  // persistente — ma trasforma un ciclo automatico da fattura a fastidio, che è
  // la differenza che conta quando la chiave la paga il cliente.
  const adesso = Date.now();
  const ultima = ultimeChiamate.get(userData.user.id) ?? 0;
  if (adesso - ultima < ATTESA_MINIMA_MS) {
    return json({ error: "Troppe richieste ravvicinate. Riprovate fra qualche secondo." }, 429);
  }
  ultimeChiamate.set(userData.user.id, adesso);

  // La chiave si controlla PRIMA di guardare il corpo della richiesta.
  //
  // Due motivi. Il primo: se la funzione non è configurata, non ha senso
  // validare argomenti che non useremo. Il secondo, che è quello vero:
  // l'applicazione ha bisogno di sapere se la riscrittura esiste PRIMA di
  // mostrare il bottone, e lo chiede mandando un corpo vuoto. Se la validazione
  // venisse prima, la risposta sarebbe 400 sia con la chiave sia senza, e non
  // si potrebbe distinguere «non configurato» da «richiesta sbagliata».
  const chiave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chiave) {
    // 501, non 500: non è un guasto, è una funzione non configurata.
    return json(
      {
        error: "non_configurato",
        messaggio: "La riscrittura AI non è configurata. Un amministratore deve impostare ANTHROPIC_API_KEY.",
      },
      501,
    );
  }

  try {
    const { text, field, context } = await req.json().catch(() => ({}));

    // Corpo vuoto = era solo la domanda «esisti?». Ci si è già risposto sopra.
    if (text === undefined && field === undefined) {
      return json({ configurato: true });
    }

    if (!text || typeof text !== "string" || !text.trim() || text.length > LUNGHEZZA_MASSIMA) {
      return json({ error: "Testo mancante o troppo lungo" }, 400);
    }

    if (typeof field !== "string" || !CAMPI_AMMESSI.includes(field as (typeof CAMPI_AMMESSI)[number])) {
      return json({ error: "Campo non valido" }, 400);
    }

    const contesto =
      typeof context === "string" && context.trim() && context.length <= LUNGHEZZA_MASSIMA
        ? context.trim()
        : "";

    const istruzioni =
      field === "acceptanceCriteria"
        ? "Sei un product manager esperto. Scrivi criteri di accettazione chiari, strutturati e " +
          "verificabili per un ticket di sprint. Usa il formato Dato/Quando/Allora oppure un elenco " +
          "puntato conciso. Rispondi SOLO col testo dei criteri: nessun titolo, nessuna intestazione " +
          "tipo «Criteri di accettazione:», nessuna premessa e nessuna spiegazione. " +
          "Scrivi nella stessa lingua del testo che ricevi."
        : "Sei un product manager esperto. Riscrivi la descrizione di questo ticket perché sia chiara, " +
          "azionabile e ben strutturata. Linguaggio conciso, con il contesto e il comportamento atteso. " +
          "Rispondi SOLO con la descrizione riscritta, in prosa. NON mettere un titolo o il nome del " +
          "ticket. NON includere criteri di accettazione, blocchi Dato/Quando/Allora o casi di test: " +
          "quelli stanno in un campo a parte. Scrivi nella stessa lingua del testo che ricevi.";

    const contenuto =
      field === "acceptanceCriteria" && contesto
        ? `Descrizione del ticket:\n${contesto}\n\nCriteri di accettazione esistenti (possono essere vuoti — se lo sono, ricavali dalla descrizione qui sopra):\n${text}`
        : text;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": chiave,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODELLO,
        max_tokens: 2000,
        system: istruzioni,
        messages: [{ role: "user", content: contenuto }],
      }),
    });

    if (!response.ok) {
      const status = response.status;
      if (status === 429) {
        return json({ error: "Troppe richieste in poco tempo. Riprovate fra un momento." }, 429);
      }
      if (status === 401 || status === 403) {
        return json({ error: "La chiave ANTHROPIC_API_KEY non è valida o non ha credito." }, 502);
      }
      const testo = await response.text();
      console.error("Errore API Claude:", status, testo);
      return json({ error: "La riscrittura non è riuscita" }, 502);
    }

    const data = await response.json();
    // La risposta è un elenco di blocchi: si prendono quelli di testo. Se per
    // qualsiasi motivo non ce ne sono, si restituisce il testo di partenza —
    // meglio niente che un campo svuotato.
    const enhanced =
      (Array.isArray(data.content)
        ? data.content
            .filter((b: { type?: string }) => b?.type === "text")
            .map((b: { text?: string }) => b.text ?? "")
            .join("")
            .trim()
        : "") || text;

    return json({ enhanced });
  } catch (e) {
    console.error("errore in enhance-ticket:", e);
    return json({ error: "La riscrittura non è riuscita. Riprovate." }, 500);
  }
});
