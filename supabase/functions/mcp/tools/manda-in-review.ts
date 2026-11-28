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
  name: "manda_in_review",
  title: "Manda un ticket in revisione",
  description:
    "Porta il ticket in 'in revisione' e lascia un commento con quello che è stato fatto. Il commento " +
    "non è facoltativo: è come una persona del team capisce cosa sta guardando. Mettici il link della " +
    "pull request se c'è.",
  inputSchema: {
    id: z.string().uuid().optional().describe("Id del ticket."),
    sigla: z.string().optional().describe("Sigla del ticket, es. 'PROJ-12'."),
    nota: z
      .string()
      .min(3)
      .describe("Cosa è stato fatto, in poche righe. Includi il link della pull request se esiste."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ id, sigla, nota }, ctx) => {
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

      const t = ticket as { id: string; ticket_key: string; assignee_id: string | null };

      // Prima il commento, poi lo spostamento.
      //
      // L'ordine conta: se il commento fallisce ci si ferma, e il ticket resta
      // dov'era. Al contrario si otterrebbe un ticket in revisione senza una
      // riga che dica cosa c'è da rivedere — cioè esattamente la cosa che
      // questo strumento esiste per impedire.
      const { error: eCommento } = await supabase.from("comments").insert({
        workspace_id: workspace.id,
        ticket_id: t.id,
        author_id: membro,
        content: nota,
      });
      if (eCommento) return errore(`Non ho potuto scrivere il commento, quindi non ho spostato il ticket: ${eCommento.message}`);

      const { data, error } = await supabase
        .from("tickets")
        .update({ status: "in_review" })
        .eq("id", t.id)
        .select("id,ticket_key,title,status")
        .maybeSingle();
      if (error) return errore(error.message);

      await registraAttivita(supabase, workspace.id, t.id, membro, "ha mandato il ticket in revisione");

      return risposta({ ticket: data, commento: nota });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
