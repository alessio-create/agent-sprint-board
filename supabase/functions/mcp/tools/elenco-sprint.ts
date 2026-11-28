import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  errore,
  risposta,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

export default defineTool({
  name: "elenco_sprint",
  title: "Elenca gli sprint",
  description: "Gli sprint del team, dal più recente. Quello in corso ha `is_active` a vero.",
  inputSchema: {
    solo_attivo: z.boolean().optional().describe("Solo lo sprint in corso."),
    limite: z.number().int().min(1).max(50).default(20).describe("Quanti al massimo."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ solo_attivo, limite }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      let q = supabase
        .from("sprints")
        .select("id,name,goal,start_date,end_date,is_active")
        .eq("workspace_id", workspace.id)
        .order("start_date", { ascending: false })
        .limit(limite ?? 20);
      if (solo_attivo) q = q.eq("is_active", true);

      const { data, error } = await q;
      if (error) return errore(error.message);
      return risposta({ quanti: data?.length ?? 0, sprint: data ?? [] });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
