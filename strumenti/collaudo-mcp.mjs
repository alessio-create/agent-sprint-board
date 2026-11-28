#!/usr/bin/env node
// Il collaudo del collegamento dell'agente, fino in fondo.
//
// PERCHÉ ESISTE. `verifica-consegna.mjs` controlla che la scoperta risponda
// 200 e che il server OAuth sia acceso. Sono condizioni necessarie, non
// sufficienti: fra «la scoperta risponde» e «Claude Code riesce a lavorare» ci
// sono la registrazione del client, il consenso, lo scambio del codice, la
// verifica del token e il protocollo MCP. Ognuno di quei passaggi può
// rompersi da solo, e senza questo programma l'unico modo di scoprirlo era
// collegare un client a mano.
//
// Questo fa esattamente quello che fa un agente, dall'inizio alla fine, e dice
// se ha funzionato. Serve a due cose: firmare una consegna, e avere una rete
// quando si tocca il trasporto MCP.
//
// USO:
//   node strumenti/collaudo-mcp.mjs <ref> --app http://localhost:8080 \
//     --email owner@example.com --password "…"
//
// L'indirizzo dell'app deve essere quello dove gira davvero il board: il
// server di autorizzazione ci rimanda per la pagina di consenso.
//
// L'utente indicato deve avere il collegamento ACCESO (Impostazioni → Agente
// di codice). Se non lo è, il programma lo dice invece di lasciarvi indovinare.

import crypto from "node:crypto";
import fsSync from "node:fs";
import { chromium } from "@playwright/test";

const REF = process.argv[2];
const arg = (n) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const EMAIL = arg("email");
const PASSWORD = arg("password");

if (!REF || !EMAIL || !PASSWORD) {
  console.error("\nUso: node strumenti/collaudo-mcp.mjs <ref> [--app <url>] --email <email> --password <password>\n");
  process.exit(2);
}

// ─── Dove gira il board, e perché non lo scegliete voi ──────────────────────
//
// La pagina di consenso NON la apre chi avvia il collegamento: la apre il
// server di autorizzazione di Supabase, che costruisce l'indirizzo su
// `site_url`. Quindi il collaudo va fatto sull'origine che sta in `site_url`,
// e `--app` puntato altrove è una prova che non può passare.
//
// Finché non esisteva un passo di pubblicazione questo non si vedeva: era tutto
// `localhost:8080`, e `--app` combaciava per caso. Alla prima consegna vera —
// site_url sul dominio pubblicato, `--app` su localhost come dice la SOP — il
// collaudo falliva su «il server rimanda alla pagina di consenso» senza dire
// che il difetto era nel comando, non nel prodotto. Costava mezz'ora a capirlo.
const SITE_URL = await leggiSiteUrl();
const APP = (arg("app") ?? SITE_URL ?? "http://localhost:8080").replace(/\/+$/, "");

if (SITE_URL && origine(APP) !== origine(SITE_URL)) {
  console.error(`\n  --app punta a ${origine(APP)}, ma site_url del progetto è ${origine(SITE_URL)}.`);
  console.error("  La pagina di consenso la serve site_url, non --app: questa prova non può passare.");
  console.error(`  Lanciatelo senza --app (usa ${origine(SITE_URL)}), oppure spostate site_url.\n`);
  process.exit(2);
}

function origine(u) {
  try { return new URL(u).origin; } catch { return u; }
}

async function leggiSiteUrl() {
  // Se il token di gestione non c'è si va avanti lo stesso: questo programma
  // sa funzionare senza, e un controllo in più non deve diventare un blocco.
  try {
    const token = process.env.SUPABASE_ACCESS_TOKEN;
    if (!token) return null;
    const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    return (await r.json()).site_url || null;
  } catch {
    return null;
  }
}

const AUTH = `https://${REF}.supabase.co/auth/v1`;
const MCP = `https://${REF}.supabase.co/functions/v1/mcp`;
const RITORNO = `${APP}/oauth/ritorno-di-collaudo`;

const passi = [];
function passo(nome, ok, dettaglio) {
  passi.push({ nome, ok, dettaglio });
  console.log(`  ${ok ? " ok " : " NO "} ${nome}${dettaglio ? `  ·  ${dettaglio}` : ""}`);
}

console.log(`\n  Collaudo del collegamento dell'agente — ${REF}\n`);

// ─── 1. La scoperta, senza token ────────────────────────────────────────────
try {
  const r = await fetch(`${MCP}/.well-known/oauth-protected-resource`);
  passo("scoperta della risorsa protetta", r.status === 200, `HTTP ${r.status}`);
} catch (e) {
  passo("scoperta della risorsa protetta", false, String(e.message).slice(0, 80));
}

// La 401 deve indicare DOVE si chiede il permesso, altrimenti un client riceve
// un no e non sa da che parte cominciare.
try {
  const r = await fetch(MCP, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const sfida = r.headers.get("www-authenticate") ?? "";
  passo("senza token risponde 401", r.status === 401, `HTTP ${r.status}`);
  passo("la 401 dice dove chiedere il permesso", sfida.includes("resource_metadata"), sfida.slice(0, 90) || "(intestazione assente)");
} catch (e) {
  passo("senza token risponde 401", false, String(e.message).slice(0, 80));
}

// ─── 2. Registrazione dinamica ──────────────────────────────────────────────
let clientId = null;
try {
  const r = await fetch(`${AUTH}/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Collaudo del collegamento",
      redirect_uris: [RITORNO],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  const j = await r.json();
  clientId = j.client_id ?? null;
  passo("registrazione dinamica del client", !!clientId, clientId ? clientId.slice(0, 8) + "…" : JSON.stringify(j).slice(0, 90));
} catch (e) {
  passo("registrazione dinamica del client", false, String(e.message).slice(0, 80));
}

// ─── 3. Consenso, in un browser vero ────────────────────────────────────────
let codice = null;
const verifier = crypto.randomBytes(48).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const stato = crypto.randomBytes(12).toString("hex");

if (clientId) {
  const url = new URL(`${AUTH}/oauth/authorize`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", RITORNO);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", stato);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  let browser;
  try {
    // Il `catch` che mancava: senza, un browser non installato usciva con uno
    // stack grezzo invece che con una riga di referto. `npx playwright install
    // chromium` è nei prerequisiti proprio per questo.
    browser = await chromium.launch();
  } catch (e) {
    passo("avvio del browser", false, `${String(e.message).slice(0, 90)} — provate: npx playwright install chromium`);
  }

  if (browser) try {
    const pagina = await (await browser.newContext({ locale: "it-IT" })).newPage();
    pagina.on("framenavigated", (f) => {
      if (f === pagina.mainFrame() && f.url().startsWith(RITORNO)) {
        const u = new URL(f.url());
        if (u.searchParams.get("state") === stato) codice = u.searchParams.get("code");
      }
    });

    await pagina.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await pagina.fill('input[type="email"]', EMAIL);
    await pagina.fill('input[type="password"]', PASSWORD);
    await pagina.click('button[type="submit"]');

    // ⚠️ Si aspetta la CONDIZIONE, non un tempo, e si verifica che ci sia
    // davvero una sessione.
    //
    // Prima: `waitForTimeout(4000)` e poi «l'indirizzo non contiene /login».
    // Due difetti in una riga. Il tempo fisso è troppo poco per un server di
    // sviluppo appena avviato, che deve ancora compilare — un'installazione
    // giusta falliva a intermittenza. E l'asserzione passava su QUALSIASI
    // cambio di indirizzo: la vetrina, un errore, la schermata «accesso non
    // consentito». Il guasto vero saltava fuori due passi dopo, come «nessun
    // codice», e puntava l'operatore verso OAuth invece che verso la password.
    let entrato = false;
    try {
      await pagina.waitForURL((u) => !/\/login/.test(String(u)), { timeout: 25000 });
      entrato = await pagina.evaluate(() =>
        Object.keys(window.localStorage).some((k) => k.startsWith("sb-") && k.includes("auth-token")),
      );
    } catch { /* resta false */ }
    passo("accesso al board", entrato, entrato ? pagina.url().replace(APP, "") : `nessuna sessione — ${pagina.url().replace(APP, "")}`);

    await pagina.goto(url.toString(), { waitUntil: "networkidle" }).catch(() => {});
    await pagina.waitForTimeout(2500);
    const suConsenso = /\/oauth\/consenso/.test(pagina.url());
    passo("il server rimanda alla pagina di consenso", suConsenso, pagina.url().replace(APP, "").slice(0, 60));

    // La schermata deve dire DOVE va il token, non solo come si chiama chi lo
    // chiede: il nome se lo sceglie il client registrandosi, l'host di ritorno
    // no. Senza questa riga, «Claude Code» in cima alla pagina è solo una
    // stringa che un estraneo ha potuto scegliere.
    if (suConsenso) {
      const testoPagina = await pagina.textContent("body").catch(() => "");
      const ospiteRitorno = new URL(RITORNO).host;
      passo(
        "il consenso mostra dove va il token",
        (testoPagina ?? "").includes(ospiteRitorno),
        (testoPagina ?? "").includes(ospiteRitorno) ? ospiteRitorno : `«${ospiteRitorno}» non compare nella pagina`,
      );
    }

    const approva = pagina.getByRole("button", { name: /Autorizz|Approva|Consent/i });
    if (await approva.count()) {
      await approva.first().click();
      await pagina.waitForTimeout(3500);
    }
    passo("consenso dato, codice ricevuto", !!codice, codice ? codice.slice(0, 10) + "…" : "nessun codice");
  } finally {
    await browser.close();
  }
}

// ─── 4. Il token ────────────────────────────────────────────────────────────
let token = null;
if (codice) {
  const r = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: codice,
      redirect_uri: RITORNO,
      client_id: clientId,
      code_verifier: verifier,
    }),
  });
  const j = await r.json();
  token = j.access_token ?? null;
  passo("scambio del codice per un token", !!token, token ? `scade fra ${j.expires_in}s` : JSON.stringify(j).slice(0, 90));
}

// ─── 5. Il protocollo ───────────────────────────────────────────────────────
async function rpc(metodo, params) {
  const r = await fetch(MCP, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: Math.floor(Date.now() % 100000), method: metodo, params }),
  });
  const testo = await r.text();
  // Il trasporto può rispondere in SSE: si prende la riga `data:`.
  const riga = testo.split("\n").find((l) => l.startsWith("data:"));
  try {
    return { stato: r.status, corpo: JSON.parse(riga ? riga.slice(5).trim() : testo) };
  } catch {
    return { stato: r.status, corpo: null, grezzo: testo.slice(0, 200) };
  }
}

const ATTESI = [
  "elenco_ticket", "dettaglio_ticket", "elenco_sprint", "elenco_epiche",
  "riepilogo_sprint", "stato_board", "prossimo_ticket", "prendi_ticket",
  "manda_in_review", "commenta_ticket", "crea_ticket", "sposta_ticket",
];

let strumenti = [];
if (token) {
  const init = await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "collaudo", version: "1" },
  });
  passo("initialize", init.stato === 200 && !!init.corpo?.result, init.corpo?.result?.serverInfo?.title ?? init.grezzo ?? "");

  const lista = await rpc("tools/list", {});
  strumenti = lista.corpo?.result?.tools ?? [];
  const nomi = new Set(strumenti.map((t) => t.name));
  const mancanti = ATTESI.filter((n) => !nomi.has(n));
  passo("tools/list", mancanti.length === 0, mancanti.length ? `mancano: ${mancanti.join(", ")}` : `tutti e ${strumenti.length}`);

  // Ogni strumento deve dichiarare uno schema degli argomenti: senza, un
  // client non sa come chiamarlo e lo mostra come inutilizzabile.
  // `strumenti.length > 0` non è pedanteria: senza, questo controllo passerebbe
  // anche con l'elenco vuoto — è successo, mascherando un guasto.
  const senzaSchema = strumenti.filter((t) => !t.inputSchema || t.inputSchema.type !== "object");
  passo(
    "ogni strumento dichiara i suoi argomenti",
    strumenti.length > 0 && senzaSchema.length === 0,
    senzaSchema.length ? `senza schema: ${senzaSchema.map((t) => t.name).join(", ")}` : `tutti e ${strumenti.length}`,
  );

  // E lo schema dev'essere GIUSTO, non solo presente: si guarda un campo di cui
  // si conosce la forma. Uno schema convertito male pubblica argomenti che il
  // client poi non riesce a compilare.
  const sposta = strumenti.find((t) => t.name === "sposta_ticket");
  const statoCampo = sposta?.inputSchema?.properties?.stato;
  const attesi = ["backlog", "todo", "in_progress", "in_review", "done"];
  passo(
    "gli argomenti sono descritti per bene",
    JSON.stringify(statoCampo?.enum) === JSON.stringify(attesi),
    statoCampo ? `sposta_ticket.stato = ${JSON.stringify(statoCampo.enum ?? statoCampo)}` : "campo «stato» assente",
  );

  // Una chiamata vera. `stato_board` va bene anche a board vuoto: non serve
  // che ci sia uno sprint per rispondere.
  const board = await rpc("tools/call", { name: "stato_board", arguments: {} });
  const testo = board.corpo?.result?.content?.[0]?.text ?? "";
  let dati = null;
  try {
    dati = JSON.parse(testo);
  } catch { /* non è JSON */ }

  // Il caso che confonde di più: tutto funziona, ma l'agente non è acceso per
  // questa persona. Il messaggio arriva come errore dello strumento, non come
  // guasto del trasporto — e senza questa riga sembrerebbe un baco.
  if (/collegamento dell'agente non è attivo/.test(testo)) {
    passo(
      "il collegamento è acceso per questo utente",
      false,
      "spento: accendetelo da Impostazioni → Agente di codice, poi rilanciate",
    );
  } else {
    passo("il collegamento è acceso per questo utente", true, "sì");
    passo(
      "tools/call · stato_board",
      Array.isArray(dati?.colonne) && dati.colonne.length === 5,
      dati ? `${dati.colonne?.length} colonne${dati.senza_sprint ? " (nessuno sprint in corso)" : ""}` : testo.slice(0, 90),
    );
  }

  // L'interruttore per persona: spegnendolo, gli strumenti devono rifiutarsi.
  //
  // Si tocca la riga direttamente invece di passare dalla schermata, perché lo
  // spegnimento vero chiude anche le ALTRE sessioni — compresa quella con cui
  // stiamo collaudando. Qui interessa provare l'effetto sugli strumenti; la
  // revoca delle sessioni è verificata a parte.
  const REST = `https://${REF}.supabase.co/rest/v1`;
  const chiavePubblica = (() => {
    try {
      return fsSync.readFileSync("./.env", "utf8").match(/VITE_SUPABASE_PUBLISHABLE_KEY\s*=\s*(.+)/)?.[1]?.trim();
    } catch {
      return null;
    }
  })();

  if (chiavePubblica) {
    const interruttore = (attivo) =>
      fetch(`${REST}/agente_collegamento?attivo=eq.${!attivo}`, {
        method: "PATCH",
        headers: {
          apikey: chiavePubblica,
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: JSON.stringify({ attivo }),
      });

    const spento = await interruttore(false);
    if (spento.ok) {
      const dopo = await rpc("tools/call", { name: "stato_board", arguments: {} });
      const testoDopo = dopo.corpo?.result?.content?.[0]?.text ?? "";
      passo(
        "col collegamento spento gli strumenti si rifiutano",
        dopo.corpo?.result?.isError === true && /non è attivo/.test(testoDopo),
        testoDopo.slice(0, 70) || "nessun rifiuto",
      );
      await interruttore(true); // si rimette come era
    } else {
      passo("col collegamento spento gli strumenti si rifiutano", false,
        `non sono riuscito a spegnere l'interruttore (HTTP ${spento.status})`);
    }
  } else {
    passo("col collegamento spento gli strumenti si rifiutano", false,
      "non trovo VITE_SUPABASE_PUBLISHABLE_KEY in ./.env: lanciate dalla radice del repo");
  }

  // Uno strumento inventato non deve far esplodere il server — ma nemmeno
  // rispondere che è andato tutto bene. Guardare solo il codice HTTP non basta:
  // il protocollo segnala l'errore DENTRO la risposta.
  const finto = await rpc("tools/call", { name: "strumento_che_non_esiste", arguments: {} });
  const rifiutato = !!finto.corpo?.error || finto.corpo?.result?.isError === true;
  passo(
    "uno strumento inesistente viene rifiutato, non assecondato",
    rifiutato,
    finto.corpo?.error?.message ?? (rifiutato ? "segnalato come errore" : "NON segnalato come errore"),
  );
}

// ─── Il referto ─────────────────────────────────────────────────────────────
const falliti = passi.filter((p) => !p.ok).length;
if (strumenti.length) console.log(`\n  strumenti pubblicati: ${strumenti.map((t) => t.name).join(", ")}`);
console.log(
  falliti === 0
    ? `\n  ${passi.length} passaggi, tutti superati. Un agente di codice può collegarsi.\n`
    : `\n  ${falliti} passaggi su ${passi.length} NON superati.\n`,
);
process.exit(falliti === 0 ? 0 : 1);
