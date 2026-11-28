import { defineTool } from "../define.ts";
import { z } from "npm:zod@^3.25.76";
import {
  supabaseForUser,
  risolviWorkspace,
  errore,
  risposta,
  agenteAbilitato,
  nonAbilitato,
  membroCorrente,
  registraAttivita,
} from "../supabase.ts";

/**
 * La sigla leggibile del ticket, es. "AUTH-104".
 *
 * Il prefisso viene dall'epica; il numero è il più alto già usato con quel
 * prefisso, più uno. L'applicazione lo calcolava invece come «quanti ticket ha
 * questa epica, più 101»: basta cancellare un ticket perché il conteggio torni
 * indietro e la sigla successiva sia già presa — e l'inserimento fallisce sul
 * vincolo di unicità, con un messaggio che parla di chiavi e non di ticket.
 */
async function prossimaSigla(
  supabase: ReturnType<typeof supabaseForUser>,
  workspaceId: string,
  nomeEpica: string | null,
): Promise<string> {
  const prefisso = nomeEpica
    ? nomeEpica.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "TICK"
    : "TICK";

  const { data, error } = await supabase
    .from("tickets")
    .select("ticket_key")
    .eq("workspace_id", workspaceId)
    .like("ticket_key", `${prefisso}-%`);
  if (error) throw new Error(error.message);

  let massimo = 100;
  for (const riga of (data ?? []) as Array<{ ticket_key: string }>) {
    const numero = Number(riga.ticket_key.slice(prefisso.length + 1));
    if (Number.isFinite(numero) && numero > massimo) massimo = numero;
  }
  return `${prefisso}-${massimo + 1}`;
}

export default defineTool({
  name: "crea_ticket",
  title: "Crea un ticket",
  description:
    "Apre un ticket nuovo. Serve per il lavoro che salta fuori mentre se ne fa un altro: un bug " +
    "trovato per strada, un pezzo che si scopre mancante. Nasce nel backlog salvo indicazione diversa.",
  inputSchema: {
    titolo: z.string().min(3).describe("Titolo del ticket, una riga."),
    descrizione: z.string().optional().describe("Cosa c'è da fare e perché."),
    criteri_accettazione: z.string().optional().describe("Quando si può dire che è fatto."),
    tipo: z.enum(["bug", "feature", "task"]).default("task").describe("Tipo di lavoro."),
    priorita: z.enum(["P0", "P1", "P2"]).default("P1").describe("P0 è la più urgente."),
    punti: z.number().int().min(0).max(21).default(3).describe("Story point."),
    epica_id: z.string().uuid().optional().describe("Epica di appartenenza (vedi `elenco_epiche`)."),
    sprint_id: z.string().uuid().optional().describe("Sprint in cui metterlo. Vuoto = backlog."),
    stato: z
      .enum(["backlog", "todo", "in_progress", "in_review", "done"])
      .default("backlog")
      .describe("Colonna di partenza."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (
    { titolo, descrizione, criteri_accettazione, tipo, priorita, punti, epica_id, sprint_id, stato },
    ctx,
  ) => {
    if (!ctx.isAuthenticated()) return errore("Non autenticato");
    try {
      const supabase = supabaseForUser(ctx);
      if (!(await agenteAbilitato(supabase))) return nonAbilitato();
      const workspace = await risolviWorkspace(supabase);

      let nomeEpica: string | null = null;
      if (epica_id) {
        const { data, error } = await supabase
          .from("epics")
          .select("id,name")
          .eq("id", epica_id)
          .maybeSingle();
        if (error) return errore(error.message);
        if (!data) return errore(`Epica non trovata: ${epica_id}. Vedi \`elenco_epiche\`.`);
        nomeEpica = (data as { name: string }).name;
      }

      const sigla = await prossimaSigla(supabase, workspace.id, nomeEpica);

      const { data, error } = await supabase
        .from("tickets")
        .insert({
          workspace_id: workspace.id,
          ticket_key: sigla,
          title: titolo,
          description: descrizione ?? "",
          acceptance_criteria: criteri_accettazione ?? null,
          type: tipo ?? "task",
          priority: priorita ?? "P1",
          story_points: punti ?? 3,
          status: stato ?? "backlog",
          epic_id: epica_id ?? null,
          sprint_id: sprint_id ?? null,
        })
        .select("id,ticket_key,title,status,type,priority,story_points")
        .maybeSingle();
      if (error) return errore(error.message);
      if (!data) return errore("Il ticket non è stato creato: il vostro ruolo non lo consente.");

      // Fra le regole di costruzione degli strumenti: «chi scrive, lascia
      // traccia». Questo strumento non la rispettava: un ticket aperto
      // dall'agente compariva sul board senza una riga di diario, e la tabella
      // `tickets` non ha una colonna con l'autore — quindi «questo ticket
      // l'ha aperto l'agente di Marco» non stava scritto da nessuna parte.
      const membro = await membroCorrente(supabase, workspace.id);
      await registraAttivita(supabase, workspace.id, (data as { id: string }).id, membro, "ha aperto il ticket");

      return risposta({ ticket: data });
    } catch (err) {
      return errore(err instanceof Error ? err.message : String(err));
    }
  },
});
