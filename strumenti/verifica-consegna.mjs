#!/usr/bin/env node
// Il collaudo di consegna: dice se questa installazione è pronta per il cliente.
//
// PERCHÉ ESISTE. Vestire un cliente nuovo richiede una ventina di passaggi
// sparsi fra il repo, il database, le impostazioni di autenticazione, i
// segreti e le funzioni. Il problema non è che siano tanti: è che quasi tutti
// FALLISCONO IN SILENZIO. Il server OAuth spento non dà errore, dà un 404 che
// il client MCP traduce in un messaggio opaco. Il workspace predefinito che
// non esiste non rompe niente: l'applicazione mostra solo un board vuoto per
// sempre, perché con la RLS accesa «non c'è» e «non hai accesso» rispondono
// la stessa cosa.
//
// Una lista scritta in un documento non li avrebbe intercettati, perché una
// lista la si legge la prima volta e poi la si ricorda a memoria, male. Questo
// invece è un programma: o passa, o dice esattamente cosa manca e come si
// aggiusta.
//
// USO:  node strumenti/verifica-consegna.mjs <riferimento-progetto>
//       (il riferimento è la parte prima di .supabase.co)
//
// Il token di gestione si legge da SUPABASE_ACCESS_TOKEN. Serve solo quello:
// tutto il resto lo scopre da sé.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REF = process.argv[2] || leggiRefDalRepo();

// ⚠️ `fileURLToPath`, non `.pathname`.
//
// `new URL(...).pathname` restituisce un percorso PERCENTO-CODIFICATO: un repo
// in `C:\Progetti Nuovi\board` diventava
// `C:\Progetti%20Nuovi\board`. Ogni lettura falliva in silenzio
// (il `leggi()` qui sotto inghiotte l'errore e torna null), e TRE controlli di
// vestizione su sei passavano leggendo il nulla — compreso «nessuna traccia del
// template», perché una cartella che non esiste non contiene niente.
const RADICE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

if (!REF) {
  console.error("Serve il riferimento del progetto: node strumenti/verifica-consegna.mjs <ref>");
  process.exit(2);
}

const TOKEN = leggiToken();
const API = `https://api.supabase.com/v1/projects/${REF}`;
const PUBBLICO = `https://${REF}.supabase.co`;

// ─── Il registro degli esiti ────────────────────────────────────────────────
const esiti = [];
// `rimedio` si stampa SOLO quando il controllo fallisce: un referto che
// suggerisce come aggiustare venti cose già a posto non lo legge nessuno.
// `nota` è per il caso diverso — il controllo passa, ma c'è qualcosa da sapere
// comunque (la conferma email spenta va bene per una prova e non per un
// cliente vero).
function esito(sezione, nome, ok, dettaglio, rimedio, nota) {
  esiti.push({ sezione, nome, ok, dettaglio, rimedio, nota });
}

function leggiToken() {
  const t = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!t) {
    console.error("Manca SUPABASE_ACCESS_TOKEN.");
    console.error("Si prende da supabase.com/dashboard/account/tokens.");
    process.exit(2);
  }
  return t;
}

function leggiRefDalRepo() {
  // Ricaduta comoda: se non lo passate, lo prende dal .env del repo.
  try {
    const env = fs.readFileSync(path.join(process.cwd(), ".env"), "utf8");
    const m = env.match(/VITE_SUPABASE_URL\s*=\s*https:\/\/([a-z0-9]+)\.supabase\.co/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function gestione(percorso, opzioni = {}) {
  const r = await fetch(`${API}${percorso}`, {
    ...opzioni,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", ...(opzioni.headers || {}) },
  });
  if (!r.ok) throw new Error(`${percorso} -> ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Legge un file del repo. Torna null se non c'e': chi chiama decide cosa
// significa. Sta a livello di modulo perche la usano due sezioni diverse —
// stava dentro una sola, e il controllo sugli accessi offerti la chiamava da
// fuori: sarebbe esploso al primo lancio.
const leggi = (p) => { try { return fs.readFileSync(path.join(RADICE, p), "utf8"); } catch { return null; } };

const sql = (query) => gestione("/database/query", { method: "POST", body: JSON.stringify({ query }) });

// ─── 1. Il database ─────────────────────────────────────────────────────────
const TABELLE_ATTESE = [
  "workspaces", "profiles", "team_members", "user_roles",
  "epics", "sprints", "tickets", "subtasks", "comments", "activity_entries",
  "ticket_labels", "ticket_relations", "ticket_attachments",
  "sprint_capacity", "sprint_retros", "uat_test_plans", "uat_test_cases",
  "notifications", "workspace_settings", "agente_collegamento",
];

const FUNZIONI_ATTESE = [
  ["has_workspace_access", "la usano quasi TUTTE le policy in lettura: senza, il board è vuoto per tutti"],
  ["has_role", "distingue i ruoli dentro le policy"],
  ["has_any_role", "la variante con più ruoli: la usano le policy di scrittura"],
  ["current_member_id", "chi sono io come membro: firma commenti e assegnazioni"],
  ["current_email", "l'indirizzo verificato, per agganciare gli invitati"],
  ["gestisci_nuovo_utente", "crea il profilo di chi si registra"],
  ["valuta_titolare", "promuove ad amministratore SOLO il titolare dichiarato"],
  ["al_conferma_email", "è alla conferma che si valuta la promozione, non alla registrazione"],
  ["protezione_ultimo_amministratore", "impedisce di svuotare la poltrona e restare tutti fuori"],
  ["claim_workspace_admin", "la via di recupero, se il trigger non è bastato"],
  ["claim_invited_memberships", "aggancia l'invitato al suo account al primo accesso"],
  ["default_workspace_needs_admin", "dice alle Impostazioni se offrire la nomina"],
  ["validate_ticket_update_permissions", "il cancello sui CAMPI, in creazione e in modifica"],
  ["validate_uat_plan_update_permissions", "solo admin e product owner approvano un piano UAT"],
  ["update_updated_at_column", "regge 14 trigger: senza, ogni data di ultima modifica smette di muoversi"],
  ["agente_visto", "l'interruttore per-persona del collegamento dell'agente"],
];

async function verificaDatabase() {
  const S = "Database";

  const tabelle = await sql(`
    select c.relname as nome, c.relrowsecurity as rls,
           (select count(*) from pg_policy p where p.polrelid = c.oid) as policy
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname;`);

  const presenti = new Set(tabelle.map((t) => t.nome));
  const mancanti = TABELLE_ATTESE.filter((t) => !presenti.has(t));
  esito(S, `le ${TABELLE_ATTESE.length} tabelle`, mancanti.length === 0,
    mancanti.length ? `mancano: ${mancanti.join(", ")}` : `tutte presenti (${presenti.size} in totale)`,
    "npx supabase db push");

  // ⚠️ `tabelle.length > 0` non è pedanteria, è il difetto che questi due
  // controlli avevano: filtrare un elenco VUOTO dà sempre un elenco vuoto,
  // quindi su un database dove `db push` non è mai stato lanciato passavano
  // tutti e due, stampando «nessuna tabella scoperta» e «tutte hanno almeno una
  // policy». Falliva un controllo solo, e il referto sembrava dire che c'era un
  // problema quando ce n'erano venti.
  const senzaRls = tabelle.filter((t) => !t.rls).map((t) => t.nome);
  esito(S, "RLS accesa ovunque", tabelle.length > 0 && senzaRls.length === 0,
    tabelle.length === 0 ? "NESSUNA tabella letta: il database è vuoto o non accessibile"
      : senzaRls.length ? `spenta su: ${senzaRls.join(", ")}` : `nessuna tabella scoperta (${tabelle.length} lette)`,
    "alter table public.<tabella> enable row level security;");

  // Una tabella con la RLS accesa e ZERO policy non dà errore: risponde vuoto.
  // È il difetto peggiore che possa avere questo prodotto, perché somiglia a
  // «non ci sono ancora dati».
  const mute = tabelle.filter((t) => t.rls && Number(t.policy) === 0).map((t) => t.nome);
  esito(S, "nessuna tabella muta", tabelle.length > 0 && mute.length === 0,
    tabelle.length === 0 ? "NESSUNA tabella letta: non c'è niente da controllare"
      : mute.length ? `RLS accesa ma nessuna policy: ${mute.join(", ")} — rispondono vuoto senza errore` : "tutte hanno almeno una policy",
    "npx supabase db push");

  const funzioni = await sql(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public';`);
  const nomiF = new Set(funzioni.map((f) => f.proname));
  for (const [nome, aCosaServe] of FUNZIONI_ATTESE) {
    esito(S, `funzione ${nome}`, nomiF.has(nome), nomiF.has(nome) ? aCosaServe : `ASSENTE — ${aCosaServe}`,
      "npx supabase db push  (i tipi generati descrivono le tabelle, NON le funzioni: qui il compilatore non aiuta)");
  }

  const trigger = await sql(`select tgname from pg_trigger where not tgisinternal and tgname in ('al_nuovo_utente','alla_conferma_email','ultimo_amministratore','validate_ticket_update_permissions','validate_uat_plan_update_permissions');`);
  const nomiT = new Set(trigger.map((t) => t.tgname));
  esito(S, "il profilo nasce con l'utente", nomiT.has("al_nuovo_utente"),
    nomiT.has("al_nuovo_utente") ? "trigger al_nuovo_utente presente" : "ASSENTE: chi si registra non ha profilo",
    "npx supabase db push");
  esito(S, "il titolare diventa amministratore alla conferma", nomiT.has("alla_conferma_email"),
    nomiT.has("alla_conferma_email") ? "presente" : "ASSENTE: nessuno diventa amministratore, oppure — se è tornato il vecchio trigger — lo diventa il primo che si registra, chiunque sia",
    "npx supabase db push");
  esito(S, "la poltrona non si svuota", nomiT.has("ultimo_amministratore"),
    nomiT.has("ultimo_amministratore") ? "presente" : "ASSENTE: l'ultimo amministratore può togliersi e chiudere fuori tutti",
    "npx supabase db push");
  esito(S, "i permessi sui campi del ticket", nomiT.has("validate_ticket_update_permissions"),
    nomiT.has("validate_ticket_update_permissions") ? "presente" : "ASSENTE: uno sviluppatore può riassegnare e ripianificare qualsiasi ticket",
    "npx supabase db push");
  esito(S, "l'approvazione dei piani UAT", nomiT.has("validate_uat_plan_update_permissions"),
    nomiT.has("validate_uat_plan_update_permissions") ? "presente" : "ASSENTE: chiunque può firmare un collaudo",
    "npx supabase db push");

  // Un ruolo che sopravvive a chi l'aveva mura il board per sempre: sia il
  // trigger sia la via di recupero si fermano perché «un amministratore c'è»,
  // e quell'amministratore è un account cancellato. Nessun errore, e le
  // Impostazioni non si aprono più per nessuno. Trovato l'8/09/2026: lo
  // produceva `prova-permessi` cancellando il suo amministratore di prova, e in
  // mano a un cliente lo produce la prima persona che lascia lo studio.
  const legami = await sql(`
    select c.relname as tabella,
           exists (
             select 1 from pg_constraint k
             where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey)
           ) as vincolato
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname in ('user_roles', 'profiles', 'team_members', 'agente_collegamento')
    order by c.relname;`);
  const sciolte = legami.filter((l) => !l.vincolato).map((l) => l.tabella);
  esito(S, "ruoli e profili non sopravvivono a chi li aveva",
    legami.length === 4 && sciolte.length === 0,
    legami.length !== 4 ? `lette ${legami.length} tabelle su 4: il database è incompleto`
      : sciolte.length ? `senza vincolo su auth.users: ${sciolte.join(", ")} — cancellare un utente ci lascia righe fantasma`
      : "tutte e quattro legate ad auth.users",
    "npx supabase db push  (migrazione 20260908090000_niente_ruoli_fantasma)");

  const fantasmi = await sql(`
    select count(*)::int as n from public.user_roles r
    where r.user_id is not null
      and not exists (select 1 from auth.users u where u.id = r.user_id);`);
  esito(S, "nessun ruolo senza persona", Number(fantasmi[0].n) === 0,
    Number(fantasmi[0].n) === 0 ? "nessuno"
      : `${fantasmi[0].n}: il board può essere già murato — nessuno diventerà amministratore, e il messaggio dirà che ce n'è già uno`,
    "npx supabase db push  (la migrazione le cancella, poi il vincolo impedisce che tornino)");

  // Senza la riga del workspace, `claim_workspace_admin` non trova niente e
  // l'applicazione mostra un board vuoto a chiunque, per sempre.
  const ws = await sql(`select count(*)::int as n from public.workspaces where slug = 'default';`);
  esito(S, "il workspace predefinito esiste", Number(ws[0].n) === 1,
    Number(ws[0].n) === 1 ? "presente" : `${ws[0].n} righe con slug 'default': senza, l'applicazione resta vuota e non lo dice`,
    "npx supabase db push  (migrazione 20260908010000_workspace_predefinito)");

  // Senza questo indirizzo NESSUNO diventa amministratore — ed è il difetto
  // giusto. Prima la porta era «il primo che si registra», con la registrazione
  // aperta: fra il momento in cui il board va online e il momento in cui arriva
  // il titolare, chiunque poteva prenderselo o murarlo.
  const titolare = await sql(`select coalesce(nullif(trim(email_titolare), ''), '') as email from public.workspace_settings limit 1;`);
  const emailTitolare = titolare[0]?.email ?? "";
  esito(S, "il titolare è dichiarato", emailTitolare !== "",
    emailTitolare || "(vuoto): nessuno potrà diventare amministratore",
    `update public.workspace_settings set email_titolare = '<email del titolare>';  — vedi README, Quick start`);

  const admin = await sql(`select count(*)::int as n from public.user_roles where role = 'admin';`);
  esito(S, "esiste un amministratore", Number(admin[0].n) > 0,
    Number(admin[0].n) > 0 ? `${admin[0].n} amministratore/i` : "nessuno: Impostazioni e gestione del team resteranno chiuse",
    "fate registrare il titolare con l'indirizzo dichiarato sopra, e fategli confermare l'email");

  const bucket = await sql(`select id, public from storage.buckets where id = 'ticket-attachments';`);
  esito(S, "il deposito degli allegati", bucket.length === 1 && bucket[0].public === false,
    bucket.length === 0 ? "assente: gli allegati dei ticket non si possono caricare" : `presente, pubblico: ${bucket[0].public}`,
    "npx supabase db push  — e deve restare PRIVATO");

  // Contate SUL NOSTRO bucket, non su `storage.objects` in generale: se il
  // cliente aggiungesse tre policy per un suo deposito, il conteggio sarebbe
  // soddisfatto mentre le nostre mancano.
  const policyStorage = await sql(`
    select count(*)::int as n from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%ticket-attachments%';`);
  esito(S, "le regole sugli allegati", Number(policyStorage[0].n) >= 3,
    `${policyStorage[0].n} policy che nominano ticket-attachments`,
    "npx supabase db push  — senza, nessuno carica né vede gli allegati");

  // ⚠️ Contarle non basta, ed è un difetto che questo controllo ha avuto.
  //
  // La migrazione 050 riscrive proprio queste policy, perché prima un `viewer`
  // poteva caricare e CANCELLARE qualsiasi allegato, anche di altri: si passa da
  // `has_workspace_access` (sei nel team) a `has_any_role` (hai un ruolo che
  // lavora). Ma le policy vecchie nominano lo stesso bucket, quindi il
  // conteggio qui sopra è identico prima e dopo — e su un database dove quella
  // migrazione non è mai stata applicata il referto diceva verde su un deposito
  // che chiunque può svuotare.
  //
  // Quindi non si conta: si guarda cosa c'è scritto dentro.
  const strette = await sql(`
    select count(*)::int as n from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'DELETE')
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%ticket-attachments%'
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%has_any_role%';`);
  esito(S, "gli allegati non li tocca chi guarda e basta", Number(strette[0].n) >= 2,
    Number(strette[0].n) >= 2
      ? "caricamento e cancellazione chiesti a un ruolo che lavora"
      : `solo ${strette[0].n} policy su 2 controllano il RUOLO: con le regole vecchie un viewer carica e cancella gli allegati di chiunque`,
    "npx supabase db push  (migrazione 20260908050000_primo_titolare_e_perimetro)");
}

// ─── 2. L'autenticazione ────────────────────────────────────────────────────
async function verificaAuth() {
  const S = "Accesso";
  const c = await gestione("/config/auth");

  // Senza queste tre, il collegamento dell'agente fallisce MUTO: la scoperta
  // OAuth risponde 404 e il client mostra un errore che non nomina la causa.
  esito(S, "server OAuth acceso", c.oauth_server_enabled === true,
    String(c.oauth_server_enabled), 'PATCH /config/auth {"oauth_server_enabled": true}');
  esito(S, "registrazione dinamica dei client", c.oauth_server_allow_dynamic_registration === true,
    String(c.oauth_server_allow_dynamic_registration), 'PATCH /config/auth {"oauth_server_allow_dynamic_registration": true}');
  esito(S, "pagina di consenso", c.oauth_server_authorization_path === "/oauth/consenso",
    c.oauth_server_authorization_path || "(vuoto)",
    'PATCH /config/auth {"oauth_server_authorization_path": "/oauth/consenso"} — deve combaciare con la rotta in src/App.tsx');

  // ⚠️ Il `!sito ||` che c'era qui era una scappatoia: con `site_url` vuoto —
  // cioè col passo del dominio saltato del tutto — passavano ENTRAMBI i
  // controlli, uno stampando «(vuoto)» come se fosse un dominio. Ed è proprio
  // la riga che la tabella dei guasti promette che il collaudo intercetta.
  const lista = c.uri_allow_list || "";
  const sito = (c.site_url || "").replace(/\/$/, "");
  const coperto = !!sito && lista.split(",").some((u) => u.trim().replace(/\/\*+$/, "").replace(/\/$/, "") === sito);
  esito(S, "l'indirizzo del sito è fra i rimandi autorizzati", coperto,
    !sito ? "site_url è VUOTO: il passo del dominio non è stato fatto"
      : coperto ? lista : `«${sito}» non è in «${lista}»: i link di conferma e di reimpostazione porteranno altrove`,
    "Authentication → URL Configuration → Redirect URLs");

  const locale = /localhost|127\.0\.0\.1/.test(c.site_url || "");
  esito(S, "indirizzo del sito", !!sito && !locale, c.site_url || "(vuoto)",
    !sito ? "non è impostato: i link di conferma non porteranno da nessuna parte"
      : "è ancora localhost: su un'installazione vera va messo il dominio del cliente");

  // Impostare `site_url` costa un curl; PUBBLICARE il board è tutto un altro
  // passo, e fino all'8/09/2026 la procedura non ce l'aveva proprio: finiva su
  // `npm run dev`. Il risultato era un'installazione che superava ogni
  // controllo mentre il cliente non aveva niente da aprire, e il link di
  // conferma dell'email portava su un indirizzo che non risponde — cosa che si
  // scopre solo quando è il TITOLARE a non riuscire a entrare.
  // Qui non si guarda un'impostazione: si va a bussare.
  //
  // ⚠️ Non basta un 200. Il board è un'applicazione a pagina singola: il
  // rewrite in `vercel.json` fa rispondere 200 a QUALSIASI percorso, e un
  // indirizzo sbagliato ma vivo — il sito vetrina del cliente, un dominio
  // parcheggiato — risponderebbe 200 lo stesso. Quindi si guarda anche cosa
  // torna: deve essere la nostra pagina, non una pagina.
  let stato = 0, corpo = "", motivo = "";
  if (sito && !locale) {
    try {
      const r = await fetch(sito, { redirect: "follow", signal: AbortSignal.timeout(15000) });
      stato = r.status;
      corpo = r.ok ? (await r.text()).slice(0, 4000) : "";
    } catch (e) {
      motivo = e?.message || String(e);
    }
  }
  const nostra = /<div id="root">/.test(corpo);
  esito(S, "il board risponde a quell'indirizzo", stato >= 200 && stato < 300 && nostra,
    !sito || locale ? "non c'è un indirizzo pubblico da provare"
      : motivo ? `${sito} non risponde: ${motivo}`
      : !stato || stato >= 300 ? `${sito} → ${stato}`
      : nostra ? `${sito} → ${stato}`
      : `${sito} → ${stato}, ma quello che serve NON è questo board`,
    // Due guasti diversi, due rimedi diversi: «non c'è niente lì» si aggiusta
    // pubblicando, «c'è un altro sito» si aggiusta cambiando l'indirizzo.
    stato >= 200 && stato < 300 && !nostra
      ? "quell'indirizzo serve qualcos'altro: i link di conferma porterebbero sul sito sbagliato — controllate site_url"
      : "il board non è pubblicato là: passo 05b (npx vercel --prod), poi rimettete site_url sull'indirizzo che stampa");

  // ⚠️ UN MODO DI ENTRARE CHE IL PROGETTO NON HA ACCESO È UN BOTTONE FINTO.
  //
  // Lo starter arrivava con «Continua con Google» in cima alla pagina di
  // accesso e a quella di registrazione. Nessun documento diceva di attivare il
  // fornitore Google su Supabase, e attivarlo vuol dire un progetto Google
  // Cloud per ogni cliente: quindi su OGNI installazione consegnata quel
  // bottone rispondeva «Unsupported provider», in inglese. Un bottone che non
  // può funzionare, nella prima schermata che si vede — ed è esattamente la
  // cosa che la regola del prodotto vieta.
  //
  // Tolto l'8/09/2026. Questo controllo serve al prossimo che lo rimette: si
  // guarda cosa il CODICE offre, e si chiede al progetto se è acceso.
  const sorgentiAuth = ["src/pages/LoginPage.tsx", "src/pages/SignupPage.tsx", "src/lib/auth-context.tsx"]
    .map((f) => leggi(f) || "").join("\n");
  const offerti = [...sorgentiAuth.matchAll(/provider:\s*["']([a-z]+)["']/g)].map((m) => m[1]);
  const spenti = [...new Set(offerti)].filter((p) => c[`external_${p}_enabled`] !== true);
  esito(S, "nessun accesso offerto e non acceso", spenti.length === 0,
    offerti.length === 0 ? "si entra solo con email e password"
      : spenti.length ? `il codice offre ${spenti.join(", ")}, ma sul progetto non è attivo: quel bottone risponderà «Unsupported provider»`
      : `attivi e offerti: ${[...new Set(offerti)].join(", ")}`,
    "o attivate il fornitore nel pannello Supabase e scrivetelo nel README, o togliete il bottone");

  // Non è un difetto in sé: è una scelta, e va fatta sapendo cosa comporta.
  esito(S, "conferma via email", true,
    c.mailer_autoconfirm ? "spenta: si entra subito" : "accesa", "",
    c.mailer_autoconfirm
      ? "va bene per una prova, NON per un cliente vero: riaccendetela e configurate un mittente SMTP suo"
      : "ricordate il mittente SMTP del cliente: quello incluso in Supabase manda poche mail all'ora e finisce nello spam");
}

// ─── 3. Segreti e funzioni ──────────────────────────────────────────────────
async function verificaFunzioni() {
  const S = "Funzioni";
  const segreti = await gestione("/secrets");
  const nomi = new Set(segreti.map((s) => s.name));

  esito(S, "NOME_PRODOTTO", nomi.has("NOME_PRODOTTO"),
    nomi.has("NOME_PRODOTTO") ? "presente" : "assente: l'agente si presenta col nome dello starter",
    'npx supabase secrets set NOME_PRODOTTO="<nome del cliente>"');

  esito(S, "ANTHROPIC_API_KEY", true,
    nomi.has("ANTHROPIC_API_KEY") ? "impostata" : "non impostata", "",
    nomi.has("ANTHROPIC_API_KEY")
      ? "la riscrittura AI dei ticket è ACCESA e consuma la chiave del cliente"
      : "la riscrittura AI dei ticket è spenta, ed è il difetto giusto di partenza");

  const funzioni = await gestione("/functions");
  const perSlug = Object.fromEntries(funzioni.map((f) => [f.slug, f]));
  for (const slug of ["mcp", "enhance-ticket"]) {
    const f = perSlug[slug];
    esito(S, `funzione ${slug}`, !!f && f.status === "ACTIVE",
      f ? f.status : "non pubblicata", `npx supabase functions deploy ${slug} --project-ref ${REF}`);
  }

  // La riga che costa un'ora a chi la incontra la prima volta: col guardiano
  // acceso, la scoperta OAuth — che per definizione arriva senza token — viene
  // respinta PRIMA che la funzione parta, e nei log non resta niente perché
  // non è mai stata eseguita.
  const f = perSlug["mcp"];
  esito(S, "mcp risponde senza token", !!f && f.verify_jwt === false,
    f ? `verify_jwt = ${f.verify_jwt}` : "assente",
    "in supabase/config.toml: [functions.mcp] verify_jwt = false, poi ripubblicare");
}

// ─── 4. Le porte, viste da fuori ────────────────────────────────────────────
async function verificaPorte() {
  const S = "Porte";
  const scoperta = await fetch(`${PUBBLICO}/functions/v1/mcp/.well-known/oauth-protected-resource`).catch(() => null);
  esito(S, "scoperta MCP", scoperta?.status === 200, `HTTP ${scoperta?.status ?? "nessuna risposta"}`,
    "se è 401 il guardiano sta respingendo prima della funzione: vedi verify_jwt");

  // La 401 deve portare con sé l'indirizzo dove chiedere il permesso. Senza
  // quell'intestazione un client riceve un no e non sa da che parte cominciare.
  const senzaToken = await fetch(`${PUBBLICO}/functions/v1/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }).catch(() => null);
  const intestazione = senzaToken?.headers.get("www-authenticate") || "";
  esito(S, "mcp rifiuta chi non è autenticato", senzaToken?.status === 401,
    `HTTP ${senzaToken?.status ?? "nessuna risposta"}`, "");
  esito(S, "la 401 dice dove chiedere il permesso", intestazione.includes("resource_metadata"),
    intestazione || "(intestazione www-authenticate assente)",
    "senza `resource_metadata` un client MCP non sa a quale server OAuth rivolgersi");
}

// ─── 5. Il repo ─────────────────────────────────────────────────────────────
function verificaRepo() {
  const S = "Repo";

  const env = leggi(".env") || "";
  esito(S, ".env punta a questo progetto", env.includes(REF),
    env.includes(REF) ? "sì" : "no: l'app parla con un altro database", `VITE_SUPABASE_URL=${PUBBLICO}`);

  // ⚠️ Il difetto che questo controllo esiste per non far tornare.
  //
  // Il prodotto si vende perché un agente di codice lavora il board. Fino
  // all'8/09/2026 l'interruttore che accende quel collegamento stava dentro le
  // Impostazioni — negate a developer, QA e viewer. Cioè: le uniche persone che
  // un agente lo usano davvero non potevano accenderlo, e il messaggio che
  // l'agente restituiva le mandava proprio su quella pagina.
  //
  // Nessun collaudo se ne accorgeva, perché la consegna prova la catena col
  // titolare, che è amministratore. Passava al 100% dei collaudi e si rompeva
  // al primo sviluppatore vero.
  const perms = leggi(path.join("src", "lib", "permissions.ts")) || "";
  const riga = perms.match(/^\s*agente:\s*\{([^}]*)\}/m);
  const negati = riga ? [...riga[1].matchAll(/(\w+):\s*"No"/g)].map((m) => m[1]) : null;
  esito(S, "l'agente lo accende chi lo usa", !!riga && negati.length === 0,
    !riga ? "in src/lib/permissions.ts non c'è la pagina «agente»: l'interruttore è tornato dentro le Impostazioni"
      : negati.length ? `la pagina dell'agente è negata a: ${negati.join(", ")} — sono proprio i ruoli che scrivono codice`
      : "la pagina è aperta a tutti e cinque i ruoli",
    "la scheda va su una pagina che ogni ruolo può aprire; la RLS su agente_collegamento limita comunque ognuno alla propria riga");
}

// ─── Esecuzione ─────────────────────────────────────────────────────────────
console.log(`\n  Collaudo di consegna — progetto ${REF}\n`);

for (const [nome, f] of [
  ["database", verificaDatabase],
  ["auth", verificaAuth],
  ["funzioni", verificaFunzioni],
  ["porte", verificaPorte],
  ["repo", async () => verificaRepo()],
]) {
  try {
    await f();
  } catch (e) {
    esito(nome, "controllo interrotto", false, String(e.message).slice(0, 200), "");
  }
}

// ─── Il referto ─────────────────────────────────────────────────────────────
let sezione = "";
let falliti = 0;
for (const e of esiti) {
  if (e.sezione !== sezione) {
    sezione = e.sezione;
    console.log(`\n  ${sezione}`);
  }
  const segno = e.ok ? "  ok  " : "  NO  ";
  if (!e.ok) falliti++;
  console.log(`${segno}${e.nome}${e.dettaglio ? `  ·  ${e.dettaglio}` : ""}`);
  if (!e.ok && e.rimedio) console.log(`        ↳ ${e.rimedio}`);
  if (e.nota) console.log(`        · ${e.nota}`);
}

// Quanti controlli DOVREBBERO girare. Se una sezione va in eccezione — progetto
// in pausa, token senza permessi, organizzazione sbagliata — quella spinge un
// solo esito «controllo interrotto» e gli altri non partono mai. Senza questa
// riga il referto diceva «1 controlli su 23 NON passati», e nessuno si accorgeva
// che ventisei non erano stati nemmeno tentati.
const ATTESI = 50;
const nonEseguiti = ATTESI - esiti.length;

if (nonEseguiti > 0) {
  console.log(
    `\n  ⚠️  ${nonEseguiti} controlli NON SONO STATI ESEGUITI (${esiti.length} su ${ATTESI}).` +
      `\n      Di solito è una sezione andata in errore qui sopra: leggete «controllo interrotto».`,
  );
}

console.log(
  falliti === 0 && nonEseguiti === 0
    ? `\n  ${esiti.length} controlli, tutti passati. L'installazione è pronta.\n`
    : `\n  ${falliti} controlli su ${esiti.length} NON passati. Sopra c'è cosa fare, riga per riga.\n`,
);
process.exit(falliti === 0 && nonEseguiti === 0 ? 0 : 1);
