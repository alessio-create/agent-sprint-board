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
  name: "commenta_ticket",
  title: "Scrivi un commento",
  description:
    "Lascia un commento sul ticket, firmato da chi sta chiamando. Serve per dire cosa si è capito, " +
    "cosa manca o dove ci si è bloccati: il board è la memoria condivisa col resto del team.",
  inputSchema: {
    id: z.string().uuid().optional().describe("Id del ticket."),
    sigla: z.string().optional().describe("Sigla del ticket, es. 'PROJ-12'."),
    testo: z.string().min(1).describe("Il commento."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ id, sigla, testo }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    if (!id && !sigla) return errore("Serve `id` oppure `sigla`.");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);
      const membro = await membroCorrente(supabase, workspace.id);

      let q = supabase.from("tickets").select("id,ticket_key").eq("workspace_id", workspace.id);
      q = id ? q.eq("id", id) : q.eq("ticket_key", sigla as string);

      const { data: ticket, error: eLettura } = await q.maybeSingle();
      if (eLettura) return errore(eLettura.message);
      if (!ticket) return errore(`Ticket non trovato: ${id ?? sigla}`);

      const t = ticket as { id: string; ticket_key: string };

      const { data, error } = await supabase
        .from("comments")
        .insert({ workspace_id: workspace.id, ticket_id: t.id, author_id: membro, content: testo })
        .select("id,content,created_at")
        .maybeSingle();
      if (error) return errore(error.message);
      if (!data) return errore("Il commento non è stato scritto: il vostro ruolo non lo consente.");

      await registraAttivita(supabase, workspace.id, t.id, membro, "ha commentato");

      return risposta({ ticket: t.ticket_key, commento: data });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
