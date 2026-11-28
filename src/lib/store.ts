import { create } from "zustand";
import { Ticket, TicketStatus, Sprint, TeamMember, Epic, Comment, Notification, SprintRetro, TicketLabel, UATTestPlan, UATTestCase, UATTestCaseStatus, COLUMNS } from "./types";

// Il nome italiano della colonna. Prima si rigirava il valore del database
// (`in_progress` -> "in progress"): compariva inglese nei messaggi e nel
// diario del ticket, dentro un prodotto per il resto tutto in italiano.
const nomeColonna = (stato: TicketStatus) => COLUMNS.find((c) => c.key === stato)?.label ?? stato;
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const db: any = supabase;

/**
 * Un salvataggio fallito deve RIPORTARE INDIETRO lo schermo.
 *
 * Tutte le azioni qui sotto aggiornano prima lo stato locale e poi scrivono sul
 * database: è quello che fa sembrare l'interfaccia istantanea. Ma finché non
 * c'era il ripristino, quando la RLS o il trigger dei permessi rifiutavano una
 * scrittura — per esempio uno sviluppatore che sposta un ticket non suo — la
 * card restava spostata, il messaggio di successo restava a schermo, e l'unico
 * segnale era un avviso rosso in inglese col testo grezzo di Postgres. Il board
 * continuava a mostrare una cosa che non era successa fino al ricarico.
 */
const reportError = (label: string, error: any, ripristina?: () => void) => {
  console.error(`[store] ${label} fallita:`, error);
  ripristina?.();
  toast.error(`Non è stato possibile salvare: ${error?.message || label}`);
};

interface AppState {
  workspaceId: string | null;
  currentMemberId: string | null;
  tickets: Ticket[];
  sprints: Sprint[];
  members: TeamMember[];
  epics: Epic[];
  activeSprint: Sprint | null;
  notifications: Notification[];
  retros: SprintRetro[];
  uatPlans: UATTestPlan[];
  loading: boolean;
  // Vero quando chi guarda non appartiene a nessun team: la lettura torna
  // vuota per policy, e senza questo flag «vuoto» e «non sei dei nostri»
  // arrivavano a schermo identici.
  fuoriSquadra: boolean;

  setWorkspaceId: (id: string | null) => void;
  setCurrentMemberId: (id: string | null) => void;

  moveTicket: (ticketId: string, newStatus: TicketStatus) => void;
  updateTicket: (ticketId: string, updates: Partial<Ticket>) => void;
  addTicket: (ticket: Ticket) => void;
  deleteTicket: (ticketId: string) => void;
  assignToSprint: (ticketId: string, sprintId: string | null) => void;
  addComment: (ticketId: string, comment: Comment) => void;
  toggleSubtask: (ticketId: string, subtaskId: string) => void;
  addSubtask: (ticketId: string, titolo: string) => void;
  removeSubtask: (ticketId: string, subtaskId: string) => void;
  completeSprint: (sprintId: string) => void;
  startSprint: (sprintId: string) => void;
  createSprint: (sprint: Sprint) => void;
  updateSprint: (sprintId: string, updates: Partial<Sprint>) => void;
  deleteSprint: (sprintId: string) => void;
  addEpic: (epic: Epic) => void;
  updateEpic: (epicId: string, updates: Partial<Epic>) => void;
  deleteEpic: (epicId: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  saveRetro: (retro: SprintRetro) => void;
  toggleLabel: (ticketId: string, label: TicketLabel) => void;
  addUATTestPlan: (plan: UATTestPlan) => void;
  updateUATTestPlan: (planId: string, updates: Partial<UATTestPlan>) => void;
  deleteUATTestPlan: (planId: string) => void;
  updateTestCase: (planId: string, caseId: string, updates: Partial<UATTestCase>) => void;
  signOffUATPlan: (planId: string, memberId: string) => void;
}

// ---------- persistence helpers ----------
const ticketToDb = (t: Partial<Ticket>) => {
  const row: any = {};
  if (t.id !== undefined) row.id = t.id;
  if (t.ticketId !== undefined) row.ticket_key = t.ticketId;
  if (t.title !== undefined) row.title = t.title;
  if (t.description !== undefined) row.description = t.description;
  if (t.acceptanceCriteria !== undefined) row.acceptance_criteria = t.acceptanceCriteria || null;
  if (t.status !== undefined) row.status = t.status;
  if (t.type !== undefined) row.type = t.type;
  if (t.priority !== undefined) row.priority = t.priority;
  if (t.storyPoints !== undefined) row.story_points = t.storyPoints;
  if (t.assigneeId !== undefined) row.assignee_id = t.assigneeId;
  if (t.epicId !== undefined) row.epic_id = t.epicId || null;
  if (t.sprintId !== undefined) row.sprint_id = t.sprintId;
  if (t.completedAt !== undefined) row.completed_at = t.completedAt || null;
  return row;
};

const syncTicketLabels = (workspaceId: string, ticketId: string, prev: TicketLabel[], next: TicketLabel[]) => {
  const prevSet = new Set(prev);
  const nextSet = new Set(next);
  const toAdd = next.filter((l) => !prevSet.has(l));
  const toRemove = prev.filter((l) => !nextSet.has(l));
  if (toAdd.length > 0) {
    db.from("ticket_labels").insert(toAdd.map((label) => ({ workspace_id: workspaceId, ticket_id: ticketId, label })))
      .then(({ error }: any) => error && reportError("addLabels", error));
  }
  if (toRemove.length > 0) {
    db.from("ticket_labels").delete().eq("ticket_id", ticketId).in("label", toRemove)
      .then(({ error }: any) => error && reportError("removeLabels", error));
  }
};

const epicToDb = (e: Partial<Epic>) => {
  const row: any = {};
  if (e.id !== undefined) row.id = e.id;
  if (e.name !== undefined) row.name = e.name;
  if (e.color !== undefined) row.color = e.color;
  if (e.targetQuarter !== undefined) row.target_quarter = e.targetQuarter || null;
  if (e.startDate !== undefined) row.start_date = e.startDate || null;
  if (e.endDate !== undefined) row.end_date = e.endDate || null;
  return row;
};

const sprintToDb = (s: Partial<Sprint>) => {
  const row: any = {};
  if (s.id !== undefined) row.id = s.id;
  if (s.name !== undefined) row.name = s.name;
  if (s.startDate !== undefined) row.start_date = s.startDate;
  if (s.endDate !== undefined) row.end_date = s.endDate;
  if (s.isActive !== undefined) row.is_active = s.isActive;
  if (s.goal !== undefined) row.goal = s.goal || null;
  return row;
};

const uatCaseToDb = (tc: Partial<UATTestCase>) => {
  const row: any = {};
  if (tc.id !== undefined) row.id = tc.id;
  if (tc.title !== undefined) row.title = tc.title;
  if (tc.description !== undefined) row.description = tc.description;
  if (tc.expectedResult !== undefined) row.expected_result = tc.expectedResult;
  if (tc.status !== undefined) row.status = tc.status;
  if (tc.testerId !== undefined) row.tester_id = tc.testerId;
  if (tc.notes !== undefined) row.notes = tc.notes;
  if (tc.executedAt !== undefined) row.executed_at = tc.executedAt;
  if (tc.linkedTicketId !== undefined) row.linked_ticket_id = tc.linkedTicketId;
  return row;
};

// Fire-and-forget: record an activity entry both in the store and in the DB.
// The row is attributed to the current member so the UI can render the actor's name.
const logActivity = (
  set: any,
  get: () => AppState,
  ticketId: string,
  action: string,
) => {
  const workspaceId = get().workspaceId;
  const memberId = get().currentMemberId;
  if (!workspaceId || !memberId) return;
  const entry = { id: crypto.randomUUID(), action, userId: memberId, createdAt: new Date().toISOString() };
  set((state: AppState) => ({
    tickets: state.tickets.map((t) =>
      t.id === ticketId ? { ...t, activity: [...(t.activity || []), entry] } : t
    ),
  }));
  db.from("activity_entries").insert({
    id: entry.id, workspace_id: workspaceId, ticket_id: ticketId,
    actor_id: memberId, action,
  }).then(({ error }: any) => error && reportError("logActivity", error));
};


export const useStore = create<AppState>((set, get) => ({
  workspaceId: null,
  fuoriSquadra: false,
  currentMemberId: null,
  tickets: [],
  sprints: [],
  members: [],
  epics: [],
  activeSprint: null,
  notifications: [],
  retros: [],
  uatPlans: [],
  loading: false,

  setWorkspaceId: (id) => set({ workspaceId: id }),
  setCurrentMemberId: (id) => set({ currentMemberId: id }),


  moveTicket: (ticketId, newStatus) => {
    const ticket = get().tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status === newStatus) return;
    const statoPrima = ticket.status;
    const completatoPrima = ticket.completedAt;
    const completedAt = newStatus === "done" ? new Date().toISOString() : ticket.completedAt;
    set({
      tickets: get().tickets.map((t) =>
        t.id === ticketId ? { ...t, status: newStatus, completedAt } : t
      ),
    });
    toast.success(`Ticket spostato in ${nomeColonna(newStatus)}`);
    db.from("tickets").update({ status: newStatus, completed_at: completedAt ?? null }).eq("id", ticketId)
      .then(({ error }: any) => error && reportError("spostamento del ticket", error, () =>
        set((state: AppState) => ({
          tickets: state.tickets.map((t) =>
            t.id === ticketId ? { ...t, status: statoPrima, completedAt: completatoPrima } : t
          ),
        }))
      ));
    logActivity(set, get, ticketId, `ha spostato il ticket in ${nomeColonna(newStatus)}`);
  },

  updateTicket: (ticketId, updates) => {
    const prev = get().tickets.find((t) => t.id === ticketId);
    set((state) => ({
      tickets: state.tickets.map((t) => (t.id === ticketId ? { ...t, ...updates } : t)),
    }));
    const row = ticketToDb(updates);
    if (Object.keys(row).length > 0) {
      // ⚠️ L'ULTIMA SCRITTURA NON DEVE CANCELLARE LA PRIMA IN SILENZIO.
      //
      // I dati dell'applicazione sono una fotografia. Il product owner apre un
      // ticket la mattina e lascia la scheda aperta; nel pomeriggio uno
      // sviluppatore ne riscrive la descrizione; il PO tocca due parole nella
      // SUA bozza e salva. Prima, la descrizione del pomeriggio spariva
      // sostituita da quella della mattina più due parole, con un bel messaggio
      // verde, e il testo perduto non era recuperabile da nessuna parte: il
      // diario registra «ha aggiornato il ticket», non il contenuto di prima.
      //
      // `eq("updated_at", …)` chiede al database di scrivere SOLO se nessuno
      // l'ha toccato da quando l'abbiamo letto. Zero righe = qualcun altro è
      // arrivato prima, e allora si dice.
      let q = db.from("tickets").update(row).eq("id", ticketId);
      if (prev?.updatedAt) q = q.eq("updated_at", prev.updatedAt);
      q.select("id,updated_at").then(({ data, error }: any) => {
        const ripristina = () =>
          prev && set((state: AppState) => ({
            tickets: state.tickets.map((t) => (t.id === ticketId ? prev : t)),
          }));
        if (error) { reportError("modifica del ticket", error, ripristina); return; }
        if (prev?.updatedAt && (!data || data.length === 0)) {
          ripristina();
          toast.error("Qualcun altro ha modificato questo ticket nel frattempo: ricaricate la pagina e riprovate.");
          return;
        }
        // Il database aggiorna `updated_at` da solo: senza rileggerlo, il
        // salvataggio successivo userebbe un valore vecchio e finirebbe per
        // credere a un conflitto che non c'è.
        const nuovo = data?.[0]?.updated_at;
        if (nuovo) {
          set((state: AppState) => ({
            tickets: state.tickets.map((t) => (t.id === ticketId ? { ...t, updatedAt: nuovo } : t)),
          }));
        }
        logActivity(set, get, ticketId, "ha aggiornato il ticket");
      });
    }
    if (updates.labels && prev) {
      const workspaceId = get().workspaceId;
      if (workspaceId) syncTicketLabels(workspaceId, ticketId, prev.labels || [], updates.labels);
    }
  },

  addTicket: (ticket) => {
    set((state) => ({ tickets: [...state.tickets, ticket] }));
    toast.success("Ticket creato");
    const workspaceId = get().workspaceId;
    if (!workspaceId) { reportError("addTicket", new Error("Team non caricato")); return; }
    const row = { ...ticketToDb(ticket), workspace_id: workspaceId };
    db.from("tickets").insert(row)
      .then(({ error }: any) => error && reportError("addTicket", error));
    if (ticket.labels && ticket.labels.length > 0) {
      syncTicketLabels(workspaceId, ticket.id, [], ticket.labels);
    }
    logActivity(set, get, ticket.id, "ha creato il ticket");
  },


  deleteTicket: (ticketId) => {
    set((state) => ({ tickets: state.tickets.filter((t) => t.id !== ticketId) }));
    toast.success("Ticket deleted");
    db.from("tickets").delete().eq("id", ticketId)
      .then(({ error }: any) => error && reportError("deleteTicket", error));
  },

  assignToSprint: (ticketId, sprintId) => {
    set((state) => ({
      tickets: state.tickets.map((t) => (t.id === ticketId ? { ...t, sprintId } : t)),
    }));
    db.from("tickets").update({ sprint_id: sprintId }).eq("id", ticketId)
      .then(({ error }: any) => error && reportError("assignToSprint", error));
    logActivity(set, get, ticketId, sprintId ? "ha messo il ticket nello sprint" : "ha tolto il ticket dallo sprint");
  },

  addComment: (ticketId, comment) => {
    set((state) => ({
      tickets: state.tickets.map((t) =>
        t.id === ticketId ? { ...t, comments: [...(t.comments || []), comment] } : t
      ),
    }));
    const workspaceId = get().workspaceId;
    if (!workspaceId) { reportError("addComment", new Error("Team non caricato")); return; }
    db.from("comments").insert({
      id: comment.id, workspace_id: workspaceId, ticket_id: ticketId,
      author_id: comment.authorId, content: comment.content,
    }).then(({ error }: any) => error && reportError("addComment", error));
    logActivity(set, get, ticketId, "ha commentato");
  },



  // Le sottoattività adesso si salvano. Prima la spunta viveva solo in memoria —
  // e per giunta non si poteva nemmeno vedere, perché il caricamento le metteva
  // a vuoto per ogni ticket. Lo strumento MCP invece le leggeva davvero: un
  // agente poteva riferire «3 sottoattività, 1 fatta» su un ticket il cui
  // pannello non ne mostrava nessuna.
  toggleSubtask: (ticketId, subtaskId) => {
    const ticket = get().tickets.find((t) => t.id === ticketId);
    const sottoattivita = ticket?.subtasks?.find((st) => st.id === subtaskId);
    if (!sottoattivita) return;
    const nuovo = !sottoattivita.completed;
    set((state) => ({
      tickets: state.tickets.map((t) =>
        t.id === ticketId
          ? { ...t, subtasks: (t.subtasks || []).map((st) => st.id === subtaskId ? { ...st, completed: nuovo } : st) }
          : t
      ),
    }));
    db.from("subtasks").update({ completed: nuovo }).eq("id", subtaskId)
      .then(({ error }: any) => error && reportError("spunta della sottoattività", error, () =>
        set((state: AppState) => ({
          tickets: state.tickets.map((t) =>
            t.id === ticketId
              ? { ...t, subtasks: (t.subtasks || []).map((st) => st.id === subtaskId ? { ...st, completed: !nuovo } : st) }
              : t
          ),
        }))
      ));
  },

  addSubtask: (ticketId, titolo) => {
    const workspaceId = get().workspaceId;
    if (!workspaceId || !titolo.trim()) return;
    const ticket = get().tickets.find((t) => t.id === ticketId);
    const id = crypto.randomUUID();
    const nuova = { id, title: titolo.trim(), completed: false };
    set((state) => ({
      tickets: state.tickets.map((t) =>
        t.id === ticketId ? { ...t, subtasks: [...(t.subtasks || []), nuova] } : t
      ),
    }));
    db.from("subtasks").insert({
      id, workspace_id: workspaceId, ticket_id: ticketId,
      title: nuova.title, completed: false, sort_order: ticket?.subtasks?.length ?? 0,
    }).then(({ error }: any) => error && reportError("creazione della sottoattività", error, () =>
      set((state: AppState) => ({
        tickets: state.tickets.map((t) =>
          t.id === ticketId ? { ...t, subtasks: (t.subtasks || []).filter((st) => st.id !== id) } : t
        ),
      }))
    ));
  },

  removeSubtask: (ticketId, subtaskId) => {
    const ticket = get().tickets.find((t) => t.id === ticketId);
    const precedenti = ticket?.subtasks ?? [];
    set((state) => ({
      tickets: state.tickets.map((t) =>
        t.id === ticketId ? { ...t, subtasks: precedenti.filter((st) => st.id !== subtaskId) } : t
      ),
    }));
    db.from("subtasks").delete().eq("id", subtaskId)
      .then(({ error }: any) => error && reportError("cancellazione della sottoattività", error, () =>
        set((state: AppState) => ({
          tickets: state.tickets.map((t) => (t.id === ticketId ? { ...t, subtasks: precedenti } : t)),
        }))
      ));
  },

  completeSprint: (sprintId) => {
    const state = get();
    const updatedSprints = state.sprints.map((s) => s.id === sprintId ? { ...s, isActive: false } : s);
    const updatedTickets = state.tickets.map((t) =>
      t.sprintId === sprintId && t.status !== "done"
        ? { ...t, sprintId: null, status: "backlog" as TicketStatus }
        : t
    );
    const sprint = state.sprints.find((s) => s.id === sprintId);
    set({ sprints: updatedSprints, tickets: updatedTickets, activeSprint: null });
    toast.success("Sprint chiuso. I ticket non finiti sono tornati nel backlog.");
    db.from("sprints").update({ is_active: false }).eq("id", sprintId)
      .then(({ error }: any) => error && reportError("chiusura dello sprint", error));
    db.from("tickets").update({ sprint_id: null, status: "backlog" })
      .eq("sprint_id", sprintId).neq("status", "done")
      .then(({ error }: any) => error && reportError("rientro dei ticket nel backlog", error));

    // La notifica adesso arriva a TUTTI, e sopravvive al ricarico.
    //
    // Prima era una riga sola messa nello stato locale, con la descrizione per
    // giunta in inglese, e spariva alla prima ricarica della pagina. La tabella
    // `notifications` non veniva mai scritta né letta: la campanella mostrava
    // solo memoria volatile.
    const workspaceId = state.workspaceId;
    if (workspaceId && state.members.length) {
      db.from("notifications").insert(
        state.members.map((m) => ({
          workspace_id: workspaceId,
          recipient_member_id: m.id,
          type: "sprint_completed",
          title: "Sprint chiuso",
          description: `${sprint?.name || "Lo sprint"} è stato chiuso. I ticket non finiti sono tornati nel backlog.`,
        })),
      ).then(({ error }: any) => error && reportError("avviso di chiusura sprint", error));
    }
  },

  startSprint: (sprintId) => {
    const workspaceId = get().workspaceId;

    // I punti impegnati si FOTOGRAFANO adesso, e restano.
    //
    // Il grafico della velocity li ricalcolava dai ticket ancora legati allo
    // sprint. Ma chiudere uno sprint stacca i ticket non finiti, quindi in ogni
    // sprint chiuso restavano solo quelli fatti: «impegnati» e «completati»
    // uscivano sempre uguali, e il grafico raccontava che il team centra
    // l'impegno ogni volta.
    const puntiImpegnati = get()
      .tickets.filter((t) => t.sprintId === sprintId)
      .reduce((somma, t) => somma + (t.storyPoints ?? 0), 0);

    set((state) => {
      const updatedSprints = state.sprints.map((s) =>
        s.id === sprintId ? { ...s, isActive: true, committedPoints: puntiImpegnati } : { ...s, isActive: false },
      );
      return { sprints: updatedSprints, activeSprint: updatedSprints.find((s) => s.id === sprintId) || null };
    });
    if (!workspaceId) return;
    (async () => {
      const { error: e1 } = await db.from("sprints").update({ is_active: false }).eq("workspace_id", workspaceId);
      if (e1) return reportError("chiusura degli altri sprint", e1);
      const { error: e2 } = await db
        .from("sprints")
        .update({ is_active: true, committed_points: puntiImpegnati })
        .eq("id", sprintId);
      if (e2) reportError("avvio dello sprint", e2);
    })();
  },

  createSprint: (sprint) => {
    set((state) => ({ sprints: [...state.sprints, sprint] }));
    toast.success(`Sprint ${sprint.name} creato`);
    const workspaceId = get().workspaceId;
    if (!workspaceId) { reportError("createSprint", new Error("Team non caricato")); return; }
    db.from("sprints").insert({ ...sprintToDb(sprint), workspace_id: workspaceId })
      .then(({ error }: any) => error && reportError("createSprint", error));
  },

  updateSprint: (sprintId, updates) => {
    set((state) => ({
      sprints: state.sprints.map((s) => (s.id === sprintId ? { ...s, ...updates } : s)),
      activeSprint: state.activeSprint?.id === sprintId ? { ...state.activeSprint, ...updates } : state.activeSprint,
    }));
    const row = sprintToDb(updates);
    if (Object.keys(row).length === 0) return;
    db.from("sprints").update(row).eq("id", sprintId)
      .then(({ error }: any) => error && reportError("updateSprint", error));
  },

  deleteSprint: (sprintId) => {
    set((state) => ({
      sprints: state.sprints.filter((s) => s.id !== sprintId),
      tickets: state.tickets.map((t) => t.sprintId === sprintId ? { ...t, sprintId: null } : t),
      activeSprint: state.activeSprint?.id === sprintId ? null : state.activeSprint,
    }));
    toast.success("Sprint deleted");
    db.from("tickets").update({ sprint_id: null }).eq("sprint_id", sprintId)
      .then(({ error }: any) => error && reportError("deleteSprint:tickets", error));
    db.from("sprints").delete().eq("id", sprintId)
      .then(({ error }: any) => error && reportError("deleteSprint", error));
  },

  addEpic: (epic) => {
    set((state) => ({ epics: [...state.epics, epic] }));
    toast.success(`Epica "${epic.name}" creata`);
    const workspaceId = get().workspaceId;
    if (!workspaceId) { reportError("addEpic", new Error("Team non caricato")); return; }
    db.from("epics").insert({ ...epicToDb(epic), workspace_id: workspaceId })
      .then(({ error }: any) => error && reportError("addEpic", error));
  },

  updateEpic: (epicId, updates) => {
    set((state) => ({
      epics: state.epics.map((e) => (e.id === epicId ? { ...e, ...updates } : e)),
    }));
    const row = epicToDb(updates);
    if (Object.keys(row).length === 0) return;
    db.from("epics").update(row).eq("id", epicId)
      .then(({ error }: any) => error && reportError("updateEpic", error));
  },

  deleteEpic: (epicId) => {
    set((state) => ({ epics: state.epics.filter((e) => e.id !== epicId) }));
    toast.success("Epica eliminata");
    db.from("epics").delete().eq("id", epicId)
      .then(({ error }: any) => error && reportError("deleteEpic", error));
  },

  // `addMember`, `updateMember`, `removeMember` e `addNotification` sono state
  // TOLTE. Aggiornavano lo stato locale e mostravano un messaggio di successo
  // senza scrivere una riga sul database. Erano già codice morto — le
  // Impostazioni fanno le loro scritture per conto proprio, e correttamente —
  // ma restavano un'arma carica per il prossimo che avesse messo un bottone
  // «aggiungi al volo».

  markNotificationRead: (id) => {
    const prima = get().notifications;
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    db.from("notifications").update({ read: true }).eq("id", id)
      .then(({ error }: any) => error && reportError("notifica letta", error, () => set({ notifications: prima })));
  },

  markAllNotificationsRead: () => {
    const memberId = get().currentMemberId;
    const prima = get().notifications;
    if (!memberId) return;
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    }));
    db.from("notifications").update({ read: true })
      .eq("recipient_member_id", memberId).eq("read", false)
      .then(({ error }: any) => error && reportError("notifiche lette", error, () => set({ notifications: prima })));
  },

  // La retrospettiva adesso si salva.
  //
  // Prima: il team la scriveva insieme a fine sprint, cliccava «Salva la
  // retrospettiva», riceveva la conferma verde — e il testo non arrivava mai al
  // database. Nemmeno riletto: era irrecuperabile già nella stessa sessione.
  // La tabella `sprint_retros` esisteva, con tutte le sue policy, e non veniva
  // mai toccata.
  saveRetro: (retro) => {
    const workspaceId = get().workspaceId;
    if (!workspaceId) return;
    const prima = get().retros;
    set((state) => ({ retros: [...state.retros.filter((r) => r.sprintId !== retro.sprintId), retro] }));
    db.from("sprint_retros").upsert({
      workspace_id: workspaceId,
      sprint_id: retro.sprintId,
      went_well: retro.wentWell,
      didnt_go_well: retro.didntGoWell,
      action_items: retro.actionItems,
    }, { onConflict: "sprint_id" })
      .then(({ error }: any) => {
        if (error) reportError("salvataggio della retrospettiva", error, () => set({ retros: prima }));
        else toast.success("Retrospettiva salvata");
      });
  },

  toggleLabel: (ticketId, label) => {
    const ticket = get().tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const has = (ticket.labels || []).includes(label);
    const nextLabels = has ? ticket.labels.filter((l) => l !== label) : [...(ticket.labels || []), label];
    set((state) => ({
      tickets: state.tickets.map((t) => (t.id === ticketId ? { ...t, labels: nextLabels } : t)),
    }));
    const workspaceId = get().workspaceId;
    if (workspaceId) syncTicketLabels(workspaceId, ticketId, ticket.labels || [], nextLabels);
  },

  addUATTestPlan: (plan) => {
    set((state) => ({ uatPlans: [...state.uatPlans, plan] }));
    toast.success("Piano di collaudo creato");
    const workspaceId = get().workspaceId;
    if (!workspaceId) { reportError("addUATTestPlan", new Error("Team non caricato")); return; }
    (async () => {
      const { error: e1 } = await db.from("uat_test_plans").insert({
        id: plan.id, workspace_id: workspaceId, name: plan.name,
        description: plan.description, sprint_id: plan.sprintId, epic_id: plan.epicId,
        status: plan.status,
      });
      if (e1) return reportError("addUATTestPlan", e1);
      if (plan.testCases.length > 0) {
        const rows = plan.testCases.map((tc, idx) => ({
          ...uatCaseToDb(tc), workspace_id: workspaceId, plan_id: plan.id, sort_order: idx,
        }));
        const { error: e2 } = await db.from("uat_test_cases").insert(rows);
        if (e2) reportError("addUATTestPlan:cases", e2);
      }
    })();
  },

  updateUATTestPlan: (planId, updates) => {
    set((state) => ({
      uatPlans: state.uatPlans.map((p) => (p.id === planId ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p)),
    }));
    const row: any = {};
    if (updates.name !== undefined) row.name = updates.name;
    if (updates.description !== undefined) row.description = updates.description;
    if (updates.sprintId !== undefined) row.sprint_id = updates.sprintId;
    if (updates.epicId !== undefined) row.epic_id = updates.epicId;
    if (updates.status !== undefined) row.status = updates.status;
    if (Object.keys(row).length === 0) return;
    db.from("uat_test_plans").update(row).eq("id", planId)
      .then(({ error }: any) => error && reportError("updateUATTestPlan", error));
  },

  deleteUATTestPlan: (planId) => {
    set((state) => ({ uatPlans: state.uatPlans.filter((p) => p.id !== planId) }));
    toast.success("Piano di collaudo eliminato");
    db.from("uat_test_plans").delete().eq("id", planId)
      .then(({ error }: any) => error && reportError("deleteUATTestPlan", error));
  },

  updateTestCase: (planId, caseId, updates) => {
    set((state) => ({
      uatPlans: state.uatPlans.map((p) =>
        p.id === planId
          ? { ...p, updatedAt: new Date().toISOString(),
              testCases: p.testCases.map((tc) => (tc.id === caseId ? { ...tc, ...updates } : tc)) }
          : p
      ),
    }));
    const row = uatCaseToDb(updates);
    if (Object.keys(row).length === 0) return;
    db.from("uat_test_cases").update(row).eq("id", caseId)
      .then(({ error }: any) => error && reportError("updateTestCase", error));
  },

  signOffUATPlan: (planId, memberId) => {
    const signedOffAt = new Date().toISOString();
    set((state) => ({
      uatPlans: state.uatPlans.map((p) =>
        p.id === planId
          ? { ...p, status: "signed_off", signedOffBy: memberId, signedOffAt, updatedAt: signedOffAt }
          : p
      ),
    }));
    db.from("uat_test_plans").update({ status: "signed_off", signed_off_by: memberId, signed_off_at: signedOffAt }).eq("id", planId)
      .then(({ error }: any) => error && reportError("signOffUATPlan", error));
  },
}));
