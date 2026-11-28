import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  errore,
  rispostaConTestoDiTerzi,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

export default defineTool({
  name: "dettaglio_ticket",
  title: "Apri un ticket per intero",
  description:
    "Tutto quello che serve per lavorare un ticket: descrizione, criteri di accettazione, sottoattività, " +
    "etichette, commenti e diario. Si può indicare l'id oppure la sigla (es. 'PROJ-12').",
  inputSchema: {
    id: z.string().optional().describe("Id del ticket."),
    sigla: z.string().optional().describe("Sigla leggibile del ticket, es. 'PROJ-12'."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, sigla }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    if (!id && !sigla) return errore("Serve `id` oppure `sigla`.");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      let q = supabase
        .from("tickets")
        .select(
          "id,ticket_key,title,description,acceptance_criteria,status,type,priority,story_points," +
            "created_at,completed_at,updated_at," +
            "epic:epics(id,name),sprint:sprints(id,name,start_date,end_date)," +
            "assegnatario:team_members(id,name,email)",
        )
        .eq("workspace_id", workspace.id);
      q = id ? q.eq("id", id) : q.eq("ticket_key", sigla as string);

      const { data: ticket, error } = await q.maybeSingle();
      if (error) return errore(error.message);
      if (!ticket) return errore(`Ticket non trovato: ${id ?? sigla}`);

      const t = ticket as { id: string };

      // Tre letture separate invece di un join solo: sono tre elenchi con
      // ordinamenti diversi, e un join li moltiplicherebbe fra loro.
      const [sottoattivita, etichette, commenti, diario] = await Promise.all([
        supabase.from("subtasks").select("id,title,completed").eq("ticket_id", t.id).order("sort_order"),
        supabase.from("ticket_labels").select("label").eq("ticket_id", t.id),
        supabase
          .from("comments")
          .select("id,content,created_at,autore:team_members(id,name)")
          .eq("ticket_id", t.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("activity_entries")
          .select("id,action,created_at,autore:team_members(id,name)")
          .eq("ticket_id", t.id)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      // ⚠️ Guardare l'errore di TUTTE E QUATTRO, non solo della prima lettura.
      //
      // Con `.data ?? []` una query fallita — timeout, 5xx di PostgREST, policy
      // che nega — diventava un elenco vuoto dentro una risposta di SUCCESSO.
      // L'agente leggeva «su questo ticket non c'è nessun commento» invece di
      // «non ho potuto leggere i commenti», e si metteva a scrivere codice
      // ignorando le precisazioni che una persona aveva lasciato lì. Cinque
      // righe più su, lo stesso strumento tratta l'errore del ticket come un
      // errore: la differenza era solo dove capitava.
      const guasto = [sottoattivita, etichette, commenti, diario].find((r) => r.error);
      if (guasto?.error) {
        return errore(
          `Il ticket l'ho letto, ma non tutto il resto: ${guasto.error.message}. ` +
            "Non riferite «non ci sono commenti»: non lo sappiamo.",
        );
      }

      return rispostaConTestoDiTerzi({
        ticket,
        sottoattivita: sottoattivita.data ?? [],
        etichette: (etichette.data ?? []).map((r: { label: string }) => r.label),
        commenti: commenti.data ?? [],
        diario: diario.data ?? [],
      });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
