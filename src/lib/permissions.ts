import { PlatformRole, PLATFORM_ROLE_LABELS } from "@/lib/types";

export type AppPage = "board" | "backlog" | "planning" | "analytics" | "epics" | "roadmap" | "uat" | "documentation" | "agente" | "settings";
// ⚠️ «View» e «Sola lettura» erano due valori diversi che volevano dire la
// stessa identica cosa — guardo, non tocco — e nel codice non li distingueva
// niente: questa tabella si mostra e basta. Due etichette per un caso solo
// facevano credere al lettore che ci fosse una differenza da capire.
export type AccessLevel = "Pieno" | "Limitato" | "Sola lettura" | "No";
export type PermissionAction =
  | "create_ticket"
  | "edit_ticket"
  | "move_ticket"
  | "assign_ticket"
  | "move_ticket_to_sprint"
  | "delete_ticket"
  | "complete_sprint"
  | "create_sprint"
  | "start_sprint"
  | "delete_sprint"
  | "edit_capacity"
  | "create_epic"
  | "edit_epic"
  | "delete_epic"
  | "create_uat_plan"
  | "edit_uat_plan"
  | "update_test_case"
  | "sign_off_uat"
  | "delete_uat_plan"
  | "manage_members"
  | "assign_platform_role"
  | "comment_ticket";

export const roleDescriptions: Record<PlatformRole, string> = {
  admin: "Governa tutto: impostazioni, persone del team, ruoli, ticket, sprint, epiche, roadmap, analisi e collaudo UAT.",
  product_owner: "Decide cosa si fa: backlog, priorità, perimetro dello sprint, epiche, roadmap, criteri di accettazione e approvazione del collaudo.",
  developer: "Porta a casa il lavoro: aggiorna i ticket che ha in carico, li sposta di colonna, commenta, apre ticket tecnici e guarda la pianificazione.",
  qa_tester: "Governa il collaudo: piani UAT, esiti dei test, segnalazione dei bug.",
  viewer: "Guarda e basta: avanzamento, roadmap, board, backlog, analisi e UAT, senza poter modificare.",
};

export const pageAccessMap: Record<AppPage, Record<PlatformRole, AccessLevel>> = {
  board: { admin: "Pieno", product_owner: "Pieno", developer: "Limitato", qa_tester: "Limitato", viewer: "Sola lettura" },
  backlog: { admin: "Pieno", product_owner: "Pieno", developer: "Limitato", qa_tester: "Limitato", viewer: "Sola lettura" },
  planning: { admin: "Pieno", product_owner: "Pieno", developer: "Limitato", qa_tester: "Sola lettura", viewer: "Sola lettura" },
  analytics: { admin: "Pieno", product_owner: "Sola lettura", developer: "Sola lettura", qa_tester: "Sola lettura", viewer: "Sola lettura" },
  epics: { admin: "Pieno", product_owner: "Pieno", developer: "Sola lettura", qa_tester: "Sola lettura", viewer: "Sola lettura" },
  roadmap: { admin: "Pieno", product_owner: "Pieno", developer: "Sola lettura", qa_tester: "Sola lettura", viewer: "Sola lettura" },
  uat: { admin: "Pieno", product_owner: "Sola lettura", developer: "Sola lettura", qa_tester: "Pieno", viewer: "Sola lettura" },
  documentation: { admin: "Sola lettura", product_owner: "Sola lettura", developer: "Sola lettura", qa_tester: "Sola lettura", viewer: "Sola lettura" },
  // ⚠️ APERTA A TUTTI, e non è una svista.
  //
  // Questo prodotto esiste perché un agente di codice lavori il board. Fino
  // all'8/09/2026 l'interruttore che accende quel collegamento stava dentro le
  // Impostazioni, che developer, QA e viewer NON possono aprire: cioè le uniche
  // persone che un agente lo usano davvero non potevano accenderlo. E il
  // messaggio che l'agente restituiva li mandava proprio lì.
  //
  // Nessun permesso si allarga: la policy `agente_proprio` su
  // `agente_collegamento` limita comunque ognuno alla propria riga.
  agente: { admin: "Pieno", product_owner: "Pieno", developer: "Pieno", qa_tester: "Pieno", viewer: "Pieno" },
  settings: { admin: "Pieno", product_owner: "Limitato", developer: "No", qa_tester: "No", viewer: "No" },
};

export const pageLabels: Record<AppPage, string> = {
  board: "Board",
  backlog: "Backlog",
  planning: "Pianificazione",
  analytics: "Analisi",
  epics: "Epiche",
  roadmap: "Roadmap",
  uat: "Collaudo UAT",
  documentation: "Guida",
  agente: "Agente di codice",
  settings: "Impostazioni",
};

export const routePageMap: Record<string, AppPage> = {
  "/dashboard": "board",
  "/dashboard/backlog": "backlog",
  "/dashboard/planning": "planning",
  "/dashboard/analytics": "analytics",
  "/dashboard/epics": "epics",
  "/dashboard/roadmap": "roadmap",
  "/dashboard/uat": "uat",
  "/dashboard/documentation": "documentation",
  "/dashboard/agente": "agente",
  "/dashboard/settings": "settings",
};

export const actionPermissionRows: { action: string; permissions: Record<PlatformRole, string> }[] = [
  { action: "Vedere board, backlog, roadmap, analisi e UAT", permissions: { admin: "Sì", product_owner: "Sì", developer: "Sì", qa_tester: "Sì", viewer: "Sì" } },
  { action: "Gestire il team e assegnare i ruoli", permissions: { admin: "Sì", product_owner: "No", developer: "No", qa_tester: "No", viewer: "No" } },
  { action: "Creare, avviare, chiudere ed eliminare gli sprint", permissions: { admin: "Sì", product_owner: "Sì", developer: "No", qa_tester: "No", viewer: "No" } },
  { action: "Far entrare e uscire i ticket da uno sprint", permissions: { admin: "Sì", product_owner: "Sì", developer: "No", qa_tester: "No", viewer: "No" } },
  { action: "Creare ticket", permissions: { admin: "Sì", product_owner: "Sì", developer: "Sì", qa_tester: "Solo bug", viewer: "No" } },
  { action: "Modificare campi, priorità, epica e sprint", permissions: { admin: "Sì", product_owner: "Sì", developer: "Limitato", qa_tester: "Solo collaudo", viewer: "No" } },
  { action: "Spostare un ticket di colonna", permissions: { admin: "Sì", product_owner: "Sì", developer: "Assegnati", qa_tester: "In collaudo", viewer: "No" } },
  { action: "Eliminare ticket", permissions: { admin: "Sì", product_owner: "Sì", developer: "No", qa_tester: "No", viewer: "No" } },
  { action: "Creare, modificare ed eliminare le epiche", permissions: { admin: "Sì", product_owner: "Sì", developer: "No", qa_tester: "No", viewer: "No" } },
  { action: "Creare e gestire i piani UAT", permissions: { admin: "Sì", product_owner: "Vede e approva", developer: "Sola lettura", qa_tester: "Sì", viewer: "No" } },
  { action: "Aggiornare l'esito dei test e le note", permissions: { admin: "Sì", product_owner: "No", developer: "No", qa_tester: "Sì", viewer: "No" } },
  { action: "Commentare un ticket", permissions: { admin: "Sì", product_owner: "Sì", developer: "Sì", qa_tester: "Sì", viewer: "No" } },
];

const actionPermissions: Record<PermissionAction, PlatformRole[]> = {
  create_ticket: ["admin", "product_owner", "developer", "qa_tester"],
  edit_ticket: ["admin", "product_owner", "developer", "qa_tester"],
  move_ticket: ["admin", "product_owner", "developer", "qa_tester"],
  assign_ticket: ["admin", "product_owner", "developer"],
  move_ticket_to_sprint: ["admin", "product_owner"],
  delete_ticket: ["admin", "product_owner"],
  complete_sprint: ["admin", "product_owner"],
  create_sprint: ["admin", "product_owner"],
  start_sprint: ["admin", "product_owner"],
  delete_sprint: ["admin", "product_owner"],
  edit_capacity: ["admin", "product_owner"],
  create_epic: ["admin", "product_owner"],
  edit_epic: ["admin", "product_owner"],
  delete_epic: ["admin", "product_owner"],
  create_uat_plan: ["admin", "qa_tester"],
  edit_uat_plan: ["admin", "qa_tester"],
  update_test_case: ["admin", "qa_tester"],
  sign_off_uat: ["admin", "product_owner"],
  delete_uat_plan: ["admin", "product_owner", "qa_tester"],
  manage_members: ["admin"],
  assign_platform_role: ["admin"],
  comment_ticket: ["admin", "product_owner", "developer", "qa_tester"],
};

export function canAccessPage(role: PlatformRole, page: AppPage) {
  return pageAccessMap[page][role] !== "No";
}

export function can(role: PlatformRole, action: PermissionAction) {
  return actionPermissions[action].includes(role);
}

export function getRoleLabel(role: PlatformRole) {
  return PLATFORM_ROLE_LABELS[role];
}
