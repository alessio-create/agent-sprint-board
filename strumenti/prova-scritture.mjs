#!/usr/bin/env node
// La prova delle scritture: si scrive, si RICARICA dal database, e si pretende
// di ritrovare quello che si è scritto.
//
// PERCHÉ ESISTE. Il referto dell'8/09/2026 ha trovato sei cose che mostravano
// una conferma verde senza salvare niente: la retrospettiva che il team scriveva
// insieme a fine sprint, i giorni di capacity, le notifiche, le sottoattività,
// le impostazioni dello sprint, e tre azioni sui membri che erano codice morto
// pronto a fare danni. Nessun controllo poteva accorgersene: il codice
// aggiornava lo stato locale, il messaggio diceva «salvato», e la bugia si
// scopriva solo ricaricando la pagina — cioè quasi mai, e quasi mai da noi.
//
// Da qui in poi ogni cosa che si salva ha una prova che la ricarica. Se
// aggiungete un campo che si scrive, aggiungete anche la riga qui dentro.
//
// USO:  node strumenti/prova-scritture.mjs <riferimento-progetto>
//
// ⚠️ Gira su un progetto di COLLAUDO: crea e cancella utenti, ticket e sprint.


const REF = process.argv[2];
if (!REF) {
  console.error("Uso: node strumenti/prova-scritture.mjs <ref>");
  process.exit(2);
}

// Il token di gestione (personal access token) da supabase.com/dashboard/account/tokens.
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN?.trim();
if (!TOKEN) {
  console.error("Manca SUPABASE_ACCESS_TOKEN (supabase.com/dashboard/account/tokens).");
  process.exit(2);
}
const BASE = `https://${REF}.supabase.co`;

const chiavi = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys?reveal=true`, {
  headers: { authorization: `Bearer ${TOKEN}` },
}).then((r) => r.json());
const SEGRETA = chiavi.find((k) => k.type === "secret")?.api_key;
const PUBBLICA = chiavi.find((k) => k.type === "publishable")?.api_key;
if (!SEGRETA || !PUBBLICA) {
  console.error("Non riesco a leggere le chiavi del progetto.");
  process.exit(2);
}

const esiti = [];
function esito(cosa, ok, dettaglio) {
  esiti.push({ cosa, ok });
  console.log(`  ${ok ? " ok " : " NO "} ${cosa}${dettaglio ? `  ·  ${dettaglio}` : ""}`);
}

const servizio = (p, o = {}) =>
  fetch(`${BASE}/rest/v1/${p}`, {
    ...o,
    headers: { apikey: SEGRETA, authorization: `Bearer ${SEGRETA}`, "content-type": "application/json", prefer: "return=representation", ...(o.headers ?? {}) },
  });

let TOKEN_UTENTE = null;
const come = (p, o = {}) =>
  fetch(`${BASE}/rest/v1/${p}`, {
    ...o,
    headers: { apikey: PUBBLICA, authorization: `Bearer ${TOKEN_UTENTE}`, "content-type": "application/json", prefer: "return=representation", ...(o.headers ?? {}) },
  });

async function prepara(cosa, risposta) {
  const testo = await risposta.text();
  if (!risposta.ok) throw new Error(`preparazione fallita (${cosa}): HTTP ${risposta.status} ${testo.slice(0, 200)}`);
  const dati = JSON.parse(testo);
  if (!Array.isArray(dati) || !dati[0]) throw new Error(`preparazione fallita (${cosa}): nessuna riga`);
  return dati[0];
}

/**
 * Il cuore: si scrive, si RILEGGE, e si confronta.
 *
 * Non basta che la scrittura risponda 2xx — nessuna delle sei cose rotte
 * rispondeva con un errore: semplicemente non scrivevano. L'unica prova che
 * vale è tornare a chiedere al database.
 */
async function scriviERileggi(cosa, scrittura, rilettura, atteso) {
  const r = await scrittura();
  if (!r.ok) {
    esito(cosa, false, `la scrittura è stata rifiutata (HTTP ${r.status}) ${(await r.text()).slice(0, 90)}`);
    return false;
  }
  const letto = await rilettura();
  const combacia = atteso(letto);
  esito(cosa, combacia, combacia ? "riletto dal database" : `riletto: ${JSON.stringify(letto).slice(0, 110)}`);
  return combacia;
}

const MARCA = `prova-scritture-${Math.abs(Date.now() % 100000)}`;
const creati = [];
let uscita = 1;

console.log(`\n  Prova delle scritture — progetto ${REF}\n`);

const ws = await servizio("workspaces?slug=eq.default&select=id").then((r) => r.json());
const WORKSPACE = ws[0]?.id;
if (!WORKSPACE) {
  console.error("Nessun workspace 'default': lanciate prima `npx supabase db push`.");
  process.exit(2);
}

try {
  // ── Un utente con un ruolo operativo ──────────────────────────────────────
  const email = `${MARCA}@esempio.invalid`;
  const password = `Tmp-${crypto.randomUUID()}-9!`; // random per run: the temporary test user never has a guessable password
  const u = await fetch(`${BASE}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SEGRETA, authorization: `Bearer ${SEGRETA}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  }).then((r) => r.json());
  if (!u.id) throw new Error(`non riesco a creare l'utente: ${JSON.stringify(u).slice(0, 150)}`);
  creati.push(u.id);

  const membro = await prepara("membro", await servizio("team_members", {
    method: "POST",
    body: JSON.stringify({ workspace_id: WORKSPACE, user_id: u.id, name: "Prova scritture", avatar: "PS", email, is_active: true, available_days: 10 }),
  }));
  await prepara("ruolo", await servizio("user_roles", {
    method: "POST",
    body: JSON.stringify({ workspace_id: WORKSPACE, user_id: u.id, team_member_id: membro.id, role: "admin" }),
  }));

  TOKEN_UTENTE = (await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBBLICA, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json())).access_token;
  if (!TOKEN_UTENTE) throw new Error("non riesco ad accedere come utente di prova");

  const sprint = await prepara("sprint", await servizio("sprints", {
    method: "POST",
    body: JSON.stringify({
      workspace_id: WORKSPACE, name: MARCA,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date(Date.now() + 6048e5).toISOString().slice(0, 10),
      is_active: false, committed_points: 21,
    }),
  }));
  const ticket = await prepara("ticket", await servizio("tickets", {
    method: "POST",
    body: JSON.stringify({ workspace_id: WORKSPACE, ticket_key: `${MARCA}-1`, title: "Ticket di prova" }),
  }));

  // ── 1. La retrospettiva ───────────────────────────────────────────────────
  await scriviERileggi(
    "la retrospettiva si salva",
    () => come("sprint_retros", {
      method: "POST",
      headers: { prefer: "return=representation,resolution=merge-duplicates" },
      body: JSON.stringify({
        workspace_id: WORKSPACE, sprint_id: sprint.id,
        went_well: "Il collaudo trova le cose", didnt_go_well: "Le trova tardi", action_items: "Scriverlo prima",
      }),
    }),
    () => come(`sprint_retros?sprint_id=eq.${sprint.id}&select=went_well,action_items`).then((r) => r.json()),
    (letto) => letto?.[0]?.went_well === "Il collaudo trova le cose" && letto?.[0]?.action_items === "Scriverlo prima",
  );

  // ── 2. I giorni di capacity ───────────────────────────────────────────────
  await scriviERileggi(
    "i giorni disponibili si salvano",
    () => come(`team_members?id=eq.${membro.id}`, { method: "PATCH", body: JSON.stringify({ available_days: 7 }) }),
    () => come(`team_members?id=eq.${membro.id}&select=available_days`).then((r) => r.json()),
    (letto) => letto?.[0]?.available_days === 7,
  );

  // ── 3. Le notifiche ───────────────────────────────────────────────────────
  const notifica = await come("notifications", {
    method: "POST",
    body: JSON.stringify({
      workspace_id: WORKSPACE, recipient_member_id: membro.id, type: "assigned",
      title: "Ticket assegnato", description: "Prova", ticket_id: ticket.id,
    }),
  });
  if (notifica.ok) {
    const creata = (await notifica.json())[0];
    esito("la notifica si crea", !!creata?.id, creata?.id ? "creata" : "nessuna riga");
    await scriviERileggi(
      "la notifica si segna come letta",
      () => come(`notifications?id=eq.${creata.id}`, { method: "PATCH", body: JSON.stringify({ read: true }) }),
      () => come(`notifications?id=eq.${creata.id}&select=read`).then((r) => r.json()),
      (letto) => letto?.[0]?.read === true,
    );
  } else {
    esito("la notifica si crea", false, `HTTP ${notifica.status} ${(await notifica.text()).slice(0, 100)}`);
  }

  // ── 4. Le sottoattività ───────────────────────────────────────────────────
  const sotto = await come("subtasks", {
    method: "POST",
    body: JSON.stringify({ workspace_id: WORKSPACE, ticket_id: ticket.id, title: "Da spuntare", completed: false }),
  });
  if (sotto.ok) {
    const creata = (await sotto.json())[0];
    esito("la sottoattività si crea", !!creata?.id, creata?.id ? "creata" : "nessuna riga");
    await scriviERileggi(
      "la spunta della sottoattività si salva",
      () => come(`subtasks?id=eq.${creata.id}`, { method: "PATCH", body: JSON.stringify({ completed: true }) }),
      () => come(`subtasks?id=eq.${creata.id}&select=completed`).then((r) => r.json()),
      (letto) => letto?.[0]?.completed === true,
    );
  } else {
    esito("la sottoattività si crea", false, `HTTP ${sotto.status} ${(await sotto.text()).slice(0, 100)}`);
  }

  // ── 5. Le impostazioni dello sprint ───────────────────────────────────────
  const impostazioniPrima = (await servizio(`workspace_settings?workspace_id=eq.${WORKSPACE}&select=sprint_duration_weeks,story_point_scale`).then((r) => r.json()))[0];
  await scriviERileggi(
    "le impostazioni dello sprint si salvano",
    () => come(`workspace_settings?workspace_id=eq.${WORKSPACE}`, {
      method: "PATCH", body: JSON.stringify({ sprint_duration_weeks: 3, story_point_scale: "linear" }),
    }),
    () => come(`workspace_settings?workspace_id=eq.${WORKSPACE}&select=sprint_duration_weeks,story_point_scale`).then((r) => r.json()),
    (letto) => letto?.[0]?.sprint_duration_weeks === 3 && letto?.[0]?.story_point_scale === "linear",
  );
  await servizio(`workspace_settings?workspace_id=eq.${WORKSPACE}`, {
    method: "PATCH", body: JSON.stringify(impostazioniPrima ?? { sprint_duration_weeks: 2, story_point_scale: "fibonacci" }),
  });

  // ── 6. I punti impegnati, fotografati ─────────────────────────────────────
  const foto = await come(`sprints?id=eq.${sprint.id}&select=committed_points`).then((r) => r.json());
  esito("i punti impegnati si conservano sullo sprint", foto?.[0]?.committed_points === 21,
    `committed_points = ${foto?.[0]?.committed_points}`);

  // ── 7. Disattivare conserva quello che la persona ha scritto ──────────────
  const commento = await prepara("commento", await servizio("comments", {
    method: "POST",
    body: JSON.stringify({ workspace_id: WORKSPACE, ticket_id: ticket.id, author_id: membro.id, content: "Resto qui" }),
  }));
  await servizio(`team_members?id=eq.${membro.id}`, { method: "PATCH", body: JSON.stringify({ is_active: false }) });
  const dopo = await servizio(`comments?id=eq.${commento.id}&select=author_id,content`).then((r) => r.json());
  esito(
    "disattivare una persona non cancella quello che ha scritto",
    dopo?.[0]?.author_id === membro.id,
    dopo?.[0]?.author_id === membro.id ? "il commento conserva l'autore" : "l'attribuzione è andata persa",
  );

  const falliti = esiti.filter((e) => !e.ok).length;
  console.log(
    falliti === 0
      ? `\n  ${esiti.length} prove, tutte superate. Quello che l'applicazione dice di salvare, si ritrova.\n`
      : `\n  ${falliti} prove su ${esiti.length} NON superate: qualcosa mostra una conferma e non salva.\n`,
  );
  uscita = falliti === 0 ? 0 : 1;
} catch (e) {
  console.error(`\n  Prova interrotta: ${e.message}\n`);
  uscita = 2;
} finally {
  await servizio(`comments?content=eq.Resto qui`, { method: "DELETE" });
  await servizio(`tickets?ticket_key=like.${MARCA}*`, { method: "DELETE" });
  await servizio(`sprints?name=eq.${MARCA}`, { method: "DELETE" });
  for (const id of creati) {
    await servizio(`user_roles?user_id=eq.${id}`, { method: "DELETE" });
    await servizio(`team_members?user_id=eq.${id}`, { method: "DELETE" });
    await servizio(`profiles?user_id=eq.${id}`, { method: "DELETE" });
    await fetch(`${BASE}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: { apikey: SEGRETA, authorization: `Bearer ${SEGRETA}` } });
  }
  console.log("  (utenti, ticket e sprint della prova cancellati)\n");
}

process.exit(uscita);
