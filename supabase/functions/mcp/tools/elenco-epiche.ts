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
  name: "elenco_epiche",
  title: "Elenca le epiche",
  description:
    "Le epiche del board, con il trimestre di riferimento. Servono per capire a quale filone " +
    "appartiene un ticket prima di crearne uno nuovo.",
  inputSchema: {
    limite: z.number().int().min(1).max(100).default(50).describe("Quante al massimo."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limite }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      const { data, error } = await supabase
        .from("epics")
        .select("id,name,color,target_quarter,start_date,end_date")
        .eq("workspace_id", workspace.id)
        .order("sort_order", { ascending: true })
        .limit(limite ?? 50);
      if (error) return errore(error.message);
      return risposta({ quante: data?.length ?? 0, epiche: data ?? [] });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
