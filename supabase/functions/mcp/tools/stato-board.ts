import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  sprintAttivo,
  errore,
  rispostaConTestoDiTerzi,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

const COLONNE = [
  { chiave: "backlog", etichetta: "Backlog" },
  { chiave: "todo", etichetta: "Da fare" },
  { chiave: "in_progress", etichetta: "In corso" },
  { chiave: "in_review", etichetta: "In revisione" },
  { chiave: "done", etichetta: "Fatto" },
] as const;

export default defineTool({
  name: "stato_board",
  title: "Guarda il board",
  description:
    "Il board a colonne dello sprint in corso, con i ticket dentro ognuna e chi ci sta lavorando. " +
    "È la fotografia da cui partire prima di toccare qualcosa.",
  inputSchema: {
    sprint_id: z.string().uuid().optional().describe("Sprint da guardare. Vuoto = quello in corso."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ sprint_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      // ⚠️ Con uno `sprint_id` passato, questo strumento si FABBRICAVA l'oggetto
      // sprint senza andarlo a leggere: un id inesistente produceva cinque
      // colonne vuote e un nome di sprint vuoto, e nessuno diceva niente.
      let sprint: { id: string; name: string; start_date: string; end_date: string } | null;
      if (sprint_id) {
        const { data, error } = await supabase
          .from("sprints")
          .select("id,name,start_date,end_date")
          .eq("id", sprint_id)
          .maybeSingle();
        if (error) return errore(error.message);
        if (!data) return errore(`Sprint non trovato: ${sprint_id}. Vedi \`elenco_sprint\`.`);
        sprint = data as { id: string; name: string; start_date: string; end_date: string };
      } else {
        sprint = await sprintAttivo(supabase, workspace.id);
      }

      let q = supabase
        .from("tickets")
        .select("id,ticket_key,title,status,type,priority,story_points,assegnatario:team_members(id,name)")
        .eq("workspace_id", workspace.id)
        .order("priority", { ascending: true })
        .order("created_at", { ascending: true });

      // Senza sprint in corso il board mostra il backlog: è quello che si vede
      // anche nell'applicazione, non una schermata vuota.
      q = sprint ? q.eq("sprint_id", sprint.id) : q.is("sprint_id", null);

      const { data, error } = await q;
      if (error) return errore(error.message);

      const righe = (data ?? []) as Array<{ status: string }>;
      const colonne = COLONNE.map((c) => ({
        stato: c.chiave,
        etichetta: c.etichetta,
        ticket: righe.filter((r) => r.status === c.chiave),
      }));

      return rispostaConTestoDiTerzi({
        sprint: sprint ? { id: sprint.id, nome: sprint.name } : null,
        senza_sprint: !sprint,
        colonne,
      });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
