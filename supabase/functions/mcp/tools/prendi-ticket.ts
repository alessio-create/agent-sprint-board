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

export default defineTool({
  name: "prendi_ticket",
  title: "Prendi in carico un ticket",
  description:
    "Assegna il ticket a chi sta chiamando e lo porta in 'in corso'. È il gesto con cui si dichiara al " +
    "team che quel lavoro è iniziato: farlo PRIMA di scrivere codice evita che due persone lavorino la " +
    "stessa cosa. Un ticket già assegnato a un altro non si può sottrarre.",
  inputSchema: {
    id: z.string().uuid().optional().describe("Id del ticket."),
    sigla: z.string().optional().describe("Sigla del ticket, es. 'PROJ-12'."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, sigla }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    if (!id && !sigla) return errore("Serve `id` oppure `sigla`.");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);
      const membro = await membroCorrente(supabase, workspace.id);

      let q = supabase
        .from("tickets")
        .select("id,ticket_key,title,status,assignee_id")
        .eq("workspace_id", workspace.id);
      q = id ? q.eq("id", id) : q.eq("ticket_key", sigla as string);

      const { data: ticket, error: eLettura } = await q.maybeSingle();
      if (eLettura) return errore(eLettura.message);
      if (!ticket) return errore(`Ticket non trovato: ${id ?? sigla}`);

      const t = ticket as { id: string; ticket_key: string; title: string; status: string; assignee_id: string | null };

      // Già mio e già in corso: non si tocca niente e non si scrive una riga di
      // diario per nulla. Un agente che riprova non deve sporcare la cronologia.
      if (t.assignee_id === membro && t.status === "in_progress") {
        return risposta({ ticket: t, nota: "Era già tuo e già in corso: non ho cambiato niente." });
      }

      if (t.assignee_id && t.assignee_id !== membro) {
        return errore(
          `Il ticket ${t.ticket_key} è già assegnato a un altro membro del team. ` +
            "Un ticket non si sottrae: parlatene, o prendetene un altro con `prossimo_ticket`.",
        );
      }

      const { data, error } = await supabase
        .from("tickets")
        .update({ assignee_id: membro, status: "in_progress" })
        .eq("id", t.id)
        .select("id,ticket_key,title,status,assignee_id")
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

      await registraAttivita(supabase, workspace.id, t.id, membro, "ha preso in carico il ticket");

      return risposta({ ticket: data });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
