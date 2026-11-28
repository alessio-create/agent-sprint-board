import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  membroCorrente,
  sprintAttivo,
  errore,
  rispostaConTestoDiTerzi,
  agenteAbilitato,
  nonAbilitato,
} from "../supabase.ts";

export default defineTool({
  name: "prossimo_ticket",
  title: "Su cosa lavoro adesso",
  description:
    "Il ticket da prendere in mano adesso. Guarda prima quelli già assegnati a chi chiama e rimasti " +
    "aperti, poi quelli liberi dello sprint in corso, in ordine di priorità. Non cambia niente: per " +
    "prenderlo davvero serve `prendi_ticket`.",
  inputSchema: {
    tipo: z.enum(["bug", "feature", "task"]).optional().describe("Restringi a un tipo di lavoro."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ tipo }, ctx) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);
      const membro = await membroCorrente(supabase, workspace.id);
      const sprint = await sprintAttivo(supabase, workspace.id);

      const campi =
        "id,ticket_key,title,description,acceptance_criteria,status,type,priority,story_points," +
        "epic:epics(id,name),assegnatario:team_members(id,name)";

      const base = () => {
        let q = supabase
          .from("tickets")
          .select(campi)
          .eq("workspace_id", workspace.id)
          .order("priority", { ascending: true })
          .order("created_at", { ascending: true })
          .limit(1);
        if (tipo) q = q.eq("type", tipo);
        // Fuori dallo sprint in corso non si pesca: il backlog non è la coda
        // di lavoro, è il magazzino. Se non c'è sprint, si dice.
        if (sprint) q = q.eq("sprint_id", sprint.id);
        return q;
      };

      if (!sprint) {
        return rispostaConTestoDiTerzi({
          ticket: null,
          motivo:
            "Nessuno sprint in corso: non c'è una coda di lavoro. Un amministratore deve avviare uno " +
            "sprint dalla pianificazione.",
        });
      }

      // 1. Quello che ho già in mano e non ho finito. Si riprende da lì, non
      //    si comincia una cosa nuova lasciandone una a metà.
      const miei = await base().eq("assignee_id", membro).in("status", ["in_progress", "todo"]);
      if (miei.error) return errore(miei.error.message);
      if (miei.data?.length) {
        return rispostaConTestoDiTerzi({ ticket: miei.data[0], provenienza: "gia_assegnato_a_te" });
      }

      // 2. Altrimenti il primo libero, pronto per essere lavorato.
      const liberi = await base().is("assignee_id", null).in("status", ["todo", "backlog"]);
      if (liberi.error) return errore(liberi.error.message);
      if (liberi.data?.length) {
        return rispostaConTestoDiTerzi({ ticket: liberi.data[0], provenienza: "libero_nello_sprint" });
      }

      return rispostaConTestoDiTerzi({
        ticket: null,
        sprint: { id: sprint.id, nome: sprint.name },
        motivo:
          "Nello sprint in corso non ci sono ticket liberi né ticket aperti assegnati a te. " +
          "Può voler dire che lo sprint è finito, o che il lavoro è tutto in revisione.",
      });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
