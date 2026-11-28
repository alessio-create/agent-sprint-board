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
  name: "elenco_ticket",
  title: "Elenca i ticket",
  description:
    "Elenca i ticket del board, filtrabili per stato, tipo, priorità, epica, sprint o assegnatario. " +
    "Per sapere su cosa lavorare adesso conviene invece `prossimo_ticket`.",
  inputSchema: {
    stato: z
      .enum(["backlog", "todo", "in_progress", "in_review", "done"])
      .optional()
      .describe("Filtra per colonna del board."),
    tipo: z.enum(["bug", "feature", "task"]).optional().describe("Filtra per tipo."),
    priorita: z.enum(["P0", "P1", "P2"]).optional().describe("P0 è la più urgente."),
    epica_id: z.string().uuid().optional().describe("Filtra per epica."),
    sprint_id: z.string().uuid().optional().describe("Filtra per sprint."),
    solo_miei: z.boolean().optional().describe("Solo i ticket assegnati a chi sta chiamando."),
    limite: z.number().int().min(1).max(100).default(25).describe("Quanti al massimo."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ stato, tipo, priorita, epica_id, sprint_id, solo_miei, limite }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      let q = supabase
        .from("tickets")
        .select(
          "id,ticket_key,title,status,type,priority,story_points,created_at,completed_at," +
            "epic:epics(id,name),sprint:sprints(id,name),assegnatario:team_members(id,name)",
        )
        .eq("workspace_id", workspace.id)
        // P0 prima, poi i più vecchi: è l'ordine in cui un team li guarda.
        .order("priority", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(limite ?? 25);

      if (stato) q = q.eq("status", stato);
      if (tipo) q = q.eq("type", tipo);
      if (priorita) q = q.eq("priority", priorita);
      if (epica_id) q = q.eq("epic_id", epica_id);
      if (sprint_id) q = q.eq("sprint_id", sprint_id);

      if (solo_miei) {
        const { data: mio, error: eMio } = await supabase.rpc("current_member_id", {
          _workspace_id: workspace.id,
        });
        if (eMio) return errore(eMio.message);
        if (!mio) return errore("Questo account non risulta fra i membri attivi del team.");
        q = q.eq("assignee_id", mio as string);
      }

      const { data, error } = await q;
      if (error) return errore(error.message);
      return rispostaConTestoDiTerzi({ workspace: workspace.name, quanti: data?.length ?? 0, ticket: data ?? [] });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
