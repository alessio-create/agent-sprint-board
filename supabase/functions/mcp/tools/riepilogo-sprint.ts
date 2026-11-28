import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  sprintAttivo,
  errore,
  risposta,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

const COLONNE = ["backlog", "todo", "in_progress", "in_review", "done"] as const;

export default defineTool({
  name: "riepilogo_sprint",
  title: "Com'è messo lo sprint",
  description:
    "Il punto della situazione: ticket e story point per colonna, quanti ne restano, quanti giorni " +
    "mancano alla fine. Senza `sprint_id` guarda lo sprint in corso.",
  inputSchema: {
    sprint_id: z.string().uuid().optional().describe("Sprint da riassumere. Vuoto = quello in corso."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ sprint_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      let sprint: { id: string; name: string; start_date: string; end_date: string } | null;
      if (sprint_id) {
        const { data, error } = await supabase
          .from("sprints")
          .select("id,name,start_date,end_date")
          .eq("id", sprint_id)
          .maybeSingle();
        if (error) return errore(error.message);
        // ⚠️ Un id che non esiste NON è «nessuno sprint in corso».
        //
        // Cadendo nel ramo qui sotto, l'agente riferiva a una persona «nessuno
        // sprint in corso» mentre lo sprint c'era eccome: una frase falsa sul
        // board, indistinguibile dal caso vero, prodotta da uno sprint
        // cancellato o da un id ricopiato male.
        if (!data) return errore(`Sprint non trovato: ${sprint_id}. Vedi \`elenco_sprint\`.`);
        sprint = data as typeof sprint;
      } else {
        sprint = await sprintAttivo(supabase, workspace.id);
      }

      if (!sprint) {
        // Non è un errore: un team fra due sprint è una situazione normale, e
        // dirlo così permette all'agente di proporre la cosa giusta.
        return risposta({
          sprint: null,
          messaggio: "Nessuno sprint in corso. I ticket senza sprint stanno nel backlog.",
        });
      }

      const { data: ticket, error } = await supabase
        .from("tickets")
        .select("status,story_points")
        .eq("workspace_id", workspace.id)
        .eq("sprint_id", sprint.id);
      if (error) return errore(error.message);

      const righe = (ticket ?? []) as Array<{ status: string; story_points: number }>;
      const perColonna = COLONNE.map((stato) => {
        const dentro = righe.filter((r) => r.status === stato);
        return {
          stato,
          ticket: dentro.length,
          punti: dentro.reduce((somma, r) => somma + (r.story_points ?? 0), 0),
        };
      });

      const puntiTotali = righe.reduce((somma, r) => somma + (r.story_points ?? 0), 0);
      const puntiFatti = righe
        .filter((r) => r.status === "done")
        .reduce((somma, r) => somma + (r.story_points ?? 0), 0);

      // Giorni di calendario, non lavorativi: non sappiamo i festivi del team,
      // e inventarseli farebbe sembrare preciso un numero che non lo è.
      const oggi = new Date();
      const fine = new Date(sprint.end_date);
      const giorniAllaFine = Math.ceil((fine.getTime() - oggi.getTime()) / 86_400_000);

      return risposta({
        sprint: { id: sprint.id, nome: sprint.name, inizio: sprint.start_date, fine: sprint.end_date },
        giorni_alla_fine: giorniAllaFine,
        ticket_totali: righe.length,
        punti_totali: puntiTotali,
        punti_completati: puntiFatti,
        punti_rimanenti: puntiTotali - puntiFatti,
        per_colonna: perColonna,
      });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
