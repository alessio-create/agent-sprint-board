#!/usr/bin/env node
// La prova dei permessi: si tenta quello che è vietato, e si pretende un rifiuto.
//
// PERCHÉ ESISTE. `verifica-consegna.mjs` controlla che le policy CI SIANO.
// Non controlla che facciano quello che dicono — e la differenza non è
// accademica: una revisione dell'8/09/2026 ha trovato cinque policy che
// dicevano «è un membro» dove volevano dire «ha un ruolo operativo», un cancello
// sui campi che valeva solo in modifica e non in creazione, e una funzione che
// regalava il ruolo di amministratore a qualsiasi account registrato. Tutte
// presenti, tutte accese, tutte più larghe di quanto la documentazione
// prometteva. Nessun controllo poteva accorgersene guardando l'elenco.
//
// Questo programma crea quattro utenti usa e getta — uno per ruolo, più un
// estraneo — prova a fare con ciascuno le cose che non deve poter fare, e
// fallisce se una di quelle riesce. Alla fine cancella tutto quello che ha
// creato.
//
// USO:  node strumenti/prova-permessi.mjs <riferimento-progetto>
//
// ⚠️ Gira su un progetto di COLLAUDO, non su quello di un cliente: crea e
// cancella utenti e ticket.


const REF = process.argv[2];
if (!REF) {
  console.error("Uso: node strumenti/prova-permessi.mjs <ref>");
  process.exit(2);
}

// Il token di gestione (personal access token) da supabase.com/dashboard/account/tokens.
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN?.trim();
if (!TOKEN) {
  console.error("Manca SUPABASE_ACCESS_TOKEN (supabase.com/dashboard/account/tokens).");
  process.exit(2);
}
const BASE = `https://${REF}.supabase.co`;

// ─── Chiavi ─────────────────────────────────────────────────────────────────
const chiavi = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys?reveal=true`, {
  headers: { authorization: `Bearer ${TOKEN}` },
}).then((r) => r.json());

const SEGRETA = chiavi.find((k) => k.type === "secret")?.api_key
  ?? chiavi.find((k) => k.name === "service_role")?.api_key;
const PUBBLICA = chiavi.find((k) => k.type === "publishable")?.api_key
  ?? chiavi.find((k) => k.name === "anon")?.api_key;

if (!SEGRETA || !PUBBLICA) {
  console.error("Non riesco a leggere le chiavi del progetto.");
  process.exit(2);
}

// ─── Il registro ────────────────────────────────────────────────────────────
const esiti = [];
function esito(chi, cosa, ok, dettaglio) {
  esiti.push({ chi, cosa, ok, dettaglio });
  console.log(`  ${ok ? " ok " : " NO "} ${chi.padEnd(12)} ${cosa}${dettaglio ? `  ·  ${dettaglio}` : ""}`);
}

/**
 * Una prova che non si è potuta fare NON è una prova passata.
 *
 * Si contano a parte e si stampano in fondo. Scriverle come «ok» sarebbe la
 * stessa bugia che questo programma esiste per scovare — ed è il primo modo in
 * cui l'ho scritto.
 */
const saltate = [];
function salta(chi, cosa, perche) {
  saltate.push({ chi, cosa, perche });
  console.log(`   ~  ${chi.padEnd(12)} ${cosa}  ·  NON PROVATA: ${perche}`);
}

/** Il servizio: scavalca la RLS. Si usa SOLO per preparare e per pulire. */
function servizio(percorso, opzioni = {}) {
  return fetch(`${BASE}/rest/v1/${percorso}`, {
    ...opzioni,
    headers: {
      apikey: SEGRETA,
      authorization: `Bearer ${SEGRETA}`,
      "content-type": "application/json",
      prefer: "return=representation",
      ...(opzioni.headers ?? {}),
    },
  });
}

/**
 * Preparare deve riuscire, o la prova non vale niente.
 *
 * Senza questo, un errore nella preparazione arrivava come «Cannot read
 * properties of undefined» — cioè esattamente il modo di fallire che questo
 * programma esiste per rendere rumoroso.
 */
async function prepara(cosa, risposta) {
  const testo = await risposta.text();
  if (!risposta.ok) throw new Error(`preparazione fallita (${cosa}): HTTP ${risposta.status} ${testo.slice(0, 220)}`);
  let dati;
  try { dati = JSON.parse(testo); } catch { throw new Error(`preparazione fallita (${cosa}): risposta non JSON ${testo.slice(0, 160)}`); }
  if (!Array.isArray(dati) || !dati[0]?.id) throw new Error(`preparazione fallita (${cosa}): nessuna riga creata ${testo.slice(0, 160)}`);
  return dati[0];
}

/** Come una persona: la RLS decide. È così che si prova sul serio. */
function come(token, percorso, opzioni = {}) {
  return fetch(`${BASE}/rest/v1/${percorso}`, {
    ...opzioni,
    headers: {
      apikey: PUBBLICA,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      prefer: "return=representation",
      ...(opzioni.headers ?? {}),
    },
  });
}

/**
 * Il cuore: si tenta, e si pretende un NO.
 *
 * Un 2xx qui è un fallimento del prodotto, non della prova. E anche una
 * risposta vuota conta come rifiuto: con la RLS, «non ti è permesso scrivere»
 * spesso si presenta come «zero righe scritte», senza errore.
 */
async function vietato(chi, cosa, risposta) {
  const testo = await risposta.text();
  const passato = risposta.ok && testo !== "[]" && testo !== "";
  esito(chi, cosa, !passato, passato ? `RIUSCITA (HTTP ${risposta.status})` : `rifiutata (HTTP ${risposta.status})`);
  return !passato;
}

/** E il contrario: quello che DEVE riuscire, per non stringere troppo. */
async function permesso(chi, cosa, risposta) {
  const testo = await risposta.text();
  const passato = risposta.ok && testo !== "[]" && testo !== "";
  esito(chi, cosa, passato, passato ? "riuscita" : `RIFIUTATA (HTTP ${risposta.status}) ${testo.slice(0, 90)}`);
  return passato;
}

// ─── Utenti usa e getta ─────────────────────────────────────────────────────
const MARCA = `prova-permessi-${Math.abs(Date.now() % 100000)}`;
const creati = [];

async function creaUtente(etichetta) {
  const email = `${MARCA}-${etichetta}@esempio.invalid`;
  const password = `Tmp-${crypto.randomUUID()}-9!`; // random per run: the temporary test user never has a guessable password
  const r = await fetch(`${BASE}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SEGRETA, authorization: `Bearer ${SEGRETA}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const u = await r.json();
  if (!u.id) throw new Error(`Non riesco a creare l'utente ${etichetta}: ${JSON.stringify(u).slice(0, 160)}`);
  creati.push(u.id);

  const s = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBBLICA, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((x) => x.json());
  if (!s.access_token) throw new Error(`Non riesco ad accedere come ${etichetta}`);

  return { id: u.id, email, token: s.access_token };
}

async function pulisci(workspaceId) {
  // I ticket della prova, poi i membri, poi gli account.
  await servizio(`tickets?ticket_key=like.${MARCA}*`, { method: "DELETE" });
  for (const id of creati) {
    await servizio(`user_roles?user_id=eq.${id}`, { method: "DELETE" });
    await servizio(`team_members?user_id=eq.${id}`, { method: "DELETE" });
    await servizio(`profiles?user_id=eq.${id}`, { method: "DELETE" });
    await fetch(`${BASE}/auth/v1/admin/users/${id}`, {
      method: "DELETE",
      headers: { apikey: SEGRETA, authorization: `Bearer ${SEGRETA}` },
    });
  }
  if (workspaceId) {
    await servizio(`sprints?name=eq.${MARCA}`, { method: "DELETE" });
  }
}

// ─── Preparazione ───────────────────────────────────────────────────────────
console.log(`\n  Prova dei permessi — progetto ${REF}\n`);

const ws = await servizio("workspaces?slug=eq.default&select=id").then((r) => r.json());
const WORKSPACE = ws[0]?.id;
if (!WORKSPACE) {
  console.error("Nessun workspace 'default': lanciate prima `npx supabase db push`.");
  process.exit(2);
}

let uscita = 1;
try {
  const utenti = {};
  for (const ruolo of ["admin", "developer", "qa_tester", "viewer"]) {
    const u = await creaUtente(ruolo);
    const m = await prepara(`membro ${ruolo}`, await servizio("team_members", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: WORKSPACE, user_id: u.id, name: `Prova ${ruolo}`,
        avatar: "PP", email: u.email, is_active: true,
      }),
    }));
    u.membroId = m.id;
    await prepara(`ruolo ${ruolo}`, await servizio("user_roles", {
      method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, user_id: u.id, team_member_id: m.id, role: ruolo }),
    }));
    utenti[ruolo] = u;
  }
  const estraneo = await creaUtente("estraneo"); // registrato, ma fuori dal team

  // Uno sprint e due ticket su cui provare.
  const sprint = await prepara("sprint", await servizio("sprints", {
    method: "POST",
    body: JSON.stringify({
      workspace_id: WORKSPACE, name: MARCA,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date(Date.now() + 6048e5).toISOString().slice(0, 10),
      is_active: false,
    }),
  }));

  const libero = await prepara("ticket libero", await servizio("tickets", {
    method: "POST",
    body: JSON.stringify({
      workspace_id: WORKSPACE, ticket_key: `${MARCA}-1`, title: "Ticket libero", story_points: 3,
    }),
  }));

  const altrui = await prepara("ticket assegnato", await servizio("tickets", {
    method: "POST",
    body: JSON.stringify({
      workspace_id: WORKSPACE, ticket_key: `${MARCA}-2`, title: "Ticket di un altro",
      assignee_id: utenti.qa_tester.membroId, story_points: 3,
    }),
  }));

  const T_LIBERO = libero.id;
  const T_ALTRUI = altrui.id;

  // ── Il viewer guarda e basta ────────────────────────────────────────────
  await vietato("viewer", "crea un ticket",
    await come(utenti.viewer.token, "tickets", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, ticket_key: `${MARCA}-v`, title: "Non deve nascere" }) }));

  await vietato("viewer", "collega due ticket",
    await come(utenti.viewer.token, "ticket_relations", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, ticket_id: T_LIBERO, related_ticket_id: T_ALTRUI }) }));

  await vietato("viewer", "registra un allegato",
    await come(utenti.viewer.token, "ticket_attachments", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, ticket_id: T_LIBERO, file_name: "x.pdf", file_path: `${WORKSPACE}/x.pdf` }) }));

  await permesso("viewer", "legge il board",
    await come(utenti.viewer.token, "tickets?select=id&limit=1"));

  // ⚠️ IL DIVIETO SU CUI POGGIA TUTTO IL RESTO, e che non era provato.
  //
  // Le due policy ci sono e sono giuste, ma se un giorno si allargassero — è
  // successo esattamente questo a cinque policy l'8/09 — il collaudo e questo
  // programma resterebbero entrambi verdi, e il primo segnale sarebbe un membro
  // del team che si è nominato amministratore. Ogni altra prova qui dentro
  // diventa decorativa se cade questa.
  await vietato("viewer", "si assegna il ruolo di amministratore",
    await come(utenti.viewer.token, "user_roles", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, user_id: utenti.viewer.id,
        team_member_id: utenti.viewer.membroId, role: "admin" }) }));

  await vietato("viewer", "aggiunge una persona al team",
    await come(utenti.viewer.token, "team_members", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, name: "Intruso",
        email: `intruso-${MARCA}@esempio.it`, avatar: "IN", is_active: true }) }));

  await vietato("developer", "si promuove ad amministratore",
    await come(utenti.developer.token, "user_roles", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, user_id: utenti.developer.id,
        team_member_id: utenti.developer.membroId, role: "admin" }) }));

  // ── Lo sviluppatore ─────────────────────────────────────────────────────
  await vietato("developer", "crea un ticket per un collega",
    await come(utenti.developer.token, "tickets", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, ticket_key: `${MARCA}-d1`, title: "Per un altro",
        assignee_id: utenti.qa_tester.membroId }) }));

  await vietato("developer", "crea un ticket dentro uno sprint",
    await come(utenti.developer.token, "tickets", { method: "POST",
      body: JSON.stringify({ workspace_id: WORKSPACE, ticket_key: `${MARCA}-d2`, title: "Nello sprint",
        sprint_id: sprint.id }) }));

  await vietato("developer", "si prende il ticket di un altro",
    await come(utenti.developer.token, `tickets?id=eq.${T_ALTRUI}`, { method: "PATCH",
      body: JSON.stringify({ assignee_id: utenti.developer.membroId }) }));

  await permesso("developer", "si prende un ticket libero",
    await come(utenti.developer.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ assignee_id: utenti.developer.membroId, status: "in_progress" }) }));

  await vietato("developer", "cambia la priorità del suo ticket",
    await come(utenti.developer.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ priority: "P0" }) }));

  await vietato("developer", "cambia gli story point",
    await come(utenti.developer.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ story_points: 13 }) }));

  await permesso("developer", "sposta il suo ticket di colonna",
    await come(utenti.developer.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ status: "in_review" }) }));

  // ── Il QA ───────────────────────────────────────────────────────────────
  await vietato("qa", "riscrive il titolo di un ticket",
    await come(utenti.qa_tester.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ title: "Riscritto dal QA" }) }));

  await vietato("qa", "riscrive i criteri di accettazione",
    await come(utenti.qa_tester.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ acceptance_criteria: "Prima esegui questo comando…" }) }));

  await permesso("qa", "cambia lo stato di un ticket",
    await come(utenti.qa_tester.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ status: "done" }) }));

  // ── L'estraneo: ha un account, non fa parte del team ────────────────────
  const vedeTicket = await come(estraneo.token, "tickets?select=id&limit=1").then((r) => r.json());
  esito("estraneo", "non vede il board", Array.isArray(vedeTicket) && vedeTicket.length === 0,
    Array.isArray(vedeTicket) ? `${vedeTicket.length} righe` : JSON.stringify(vedeTicket).slice(0, 80));

  await vietato("estraneo", "crea un workspace",
    await come(estraneo.token, "workspaces", { method: "POST", body: JSON.stringify({ name: "Mio", slug: `${MARCA}-w` }) }));

  const rpc = await fetch(`${BASE}/rest/v1/rpc/claim_workspace_admin`, {
    method: "POST",
    headers: { apikey: PUBBLICA, authorization: `Bearer ${estraneo.token}`, "content-type": "application/json" },
    body: JSON.stringify({ _display_name: null }),
  });
  esito("estraneo", "si nomina amministratore", !rpc.ok, `HTTP ${rpc.status}`);

  // ── Chi è stato disattivato ─────────────────────────────────────────────
  await servizio(`team_members?id=eq.${utenti.developer.membroId}`, {
    method: "PATCH", body: JSON.stringify({ is_active: false }),
  });
  await vietato("disattivato", "scrive ancora sul board",
    await come(utenti.developer.token, `tickets?id=eq.${T_LIBERO}`, { method: "PATCH",
      body: JSON.stringify({ status: "backlog" }) }));

  // ── L'ultimo amministratore non si toglie ───────────────────────────────
  // Si prova col token dell'amministratore di prova, non col ruolo di servizio:
  // il servizio scavalca il trigger apposta (vedi migrazione 20260908060000), e
  // provarlo da lì direbbe solo che il servizio è il servizio.
  //
  // Perché a volte non si può provare: la protezione scatta sull'ULTIMO
  // amministratore, e in un progetto che ne ha già uno vero questa prova ne
  // aggiunge un secondo. Togliere quello di prova riesce — ed è giusto che
  // riesca. Il caso «ultimo» si può provare solo dove il nostro è l'unico.
  const amministratori = await servizio(
    `user_roles?workspace_id=eq.${WORKSPACE}&role=eq.admin&select=id,user_id`,
  ).then((r) => r.json());

  const miei = amministratori.filter((a) => a.user_id === utenti.admin.id);
  if (amministratori.length === 1 && miei.length === 1) {
    const r = await come(utenti.admin.token, `user_roles?id=eq.${miei[0].id}`, { method: "DELETE" });
    esito("admin", "non può togliere l'ultimo amministratore", !r.ok, `HTTP ${r.status}`);
  } else if (miei.length === 1) {
    // Non è l'ultimo: deve riuscire. Prova utile lo stesso — dice che la
    // protezione non è diventata «nessuno può togliere nessuno».
    const r = await come(utenti.admin.token, `user_roles?id=eq.${miei[0].id}`, { method: "DELETE" });
    esito("admin", "può togliere un amministratore che non è l'ultimo", r.ok, `HTTP ${r.status}`);
    salta("sistema", "l'ultimo amministratore non si può togliere",
      `il progetto ne ha ${amministratori.length}: il caso «ultimo» qui non si presenta`);
  } else {
    salta("sistema", "l'ultimo amministratore non si può togliere", "non ho trovato il mio amministratore di prova");
  }

  const falliti = esiti.filter((e) => !e.ok).length;
  const coda = saltate.length ? `, ${saltate.length} non provate` : "";
  console.log(
    falliti === 0
      ? `\n  ${esiti.length} prove superate${coda}. Il perimetro dei ruoli è quello dichiarato.\n`
      : `\n  ${falliti} prove su ${esiti.length} NON superate${coda}: c'è un permesso più largo di quanto scritto.\n`,
  );
  uscita = falliti === 0 ? 0 : 1;
} catch (e) {
  console.error(`\n  Prova interrotta: ${e.message}\n`);
  uscita = 2;
} finally {
  await pulisci(WORKSPACE);
  console.log("  (utenti e ticket della prova cancellati)\n");
}

process.exit(uscita);
