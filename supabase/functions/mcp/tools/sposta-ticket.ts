import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  membroCorrente,
  registraAttivita,
  errore,
  risposta,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

const ETICHETTE: Record<string, string> = {
  backlog: "Backlog",
  todo: "Da fare",
  in_progress: "In corso",
  in_review: "In revisione",
  done: "Fatto",
};

export default defineTool({
  name: "sposta_ticket",
  title: "Sposta un ticket di colonna",
  description:
    "Cambia lo stato del ticket. Per i due passaggi più frequenti ci sono strumenti dedicati che fanno " +
    "anche il resto: `prendi_ticket` per iniziare e `manda_in_review` per consegnare.",
  inputSchema: {
    id: z.string().uuid().optional().describe("Id del ticket."),
    sigla: z.string().optional().describe("Sigla del ticket, es. 'PROJ-12'."),
    stato: z
      .enum(["backlog", "todo", "in_progress", "in_review", "done"])
      .describe("Colonna di destinazione."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, sigla, stato }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    if (!id && !sigla) return errore("Serve `id` oppure `sigla`.");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);
      const membro = await membroCorrente(supabase, workspace.id);

      let q = supabase
        .from("tickets")
        .select("id,ticket_key,title,status")
        .eq("workspace_id", workspace.id);
      q = id ? q.eq("id", id) : q.eq("ticket_key", sigla as string);

      const { data: ticket, error: eLettura } = await q.maybeSingle();
      if (eLettura) return errore(eLettura.message);
      if (!ticket) return errore(`Ticket non trovato: ${id ?? sigla}`);

      const t = ticket as { id: string; ticket_key: string; status: string };
      if (t.status === stato) {
        return risposta({ ticket: t, nota: `Era già in "${ETICHETTE[stato]}": non ho cambiato niente.` });
      }

      // `completed_at` segue lo stato, in tutte e due le direzioni. Se restasse
      // scritto su un ticket riaperto, il cycle time e la velocity si
      // gonfierebbero in silenzio: due grafici sbagliati e nessun errore.
      const { data, error } = await supabase
        .from("tickets")
        .update({
          status: stato,
          completed_at: stato === "done" ? new Date().toISOString() : null,
        })
        .eq("id", t.id)
        .select("id,ticket_key,title,status,completed_at")
        .maybeSingle();
      if (error) return errore(error.message);

      // ⚠️ Zero righe aggiornate NON è un errore, per PostgREST.
      //
      // Quando la policy di UPDATE non è soddisfatta, non arriva nessun errore:
      // arriva una lista vuota, quindi `error` è null e `data` è null. Il
      // codice andava avanti e dichiarava lo spostamento: l'agente credeva di
      // aver preso il ticket e si metteva a scrivere codice, mentre sul board
      // non si era mosso niente. Un rifiuto va detto.
      if (!data) {
        return errore(
          "Il ticket non è stato aggiornato: il vostro ruolo non lo consente più, " +
            "oppure il ticket è cambiato mentre lo modificavo. Rileggetelo con `dettaglio_ticket`.",
        );
      }

      await registraAttivita(
        supabase,
        workspace.id,
        t.id,
        membro,
        `ha spostato il ticket in ${ETICHETTE[stato] ?? stato}`,
      );

      return risposta({ ticket: data, da: ETICHETTE[t.status] ?? t.status, a: ETICHETTE[stato] });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
