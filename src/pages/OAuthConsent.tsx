import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { PRODOTTO } from "@/prodotto";
import { Marchio } from "@/components/Marchio";

// La schermata dove una persona autorizza un agente.
//
// È l'unico pezzo di OAuth che scriviamo noi: registrazione dei client,
// autorizzazione e rilascio del token li fa il server integrato di Supabase.
// Il percorso di questa pagina deve combaciare esattamente con
// `oauth_server_authorization_path` nelle impostazioni del progetto
// (/oauth/consenso). Se le due stringhe divergono, il collegamento fallisce
// senza dire perché: il collaudo controlla apposta che coincidano.

type AuthClient = { name?: string };
type AuthDetails = {
  client?: AuthClient;
  /** DOVE finirà il token: l'indirizzo di ritorno che il client ha registrato. */
  redirect_uri?: string;
  /** Dove mandare il browser DOPO la decisione. Sono due cose diverse. */
  redirect_url?: string;
  redirect_to?: string;
  scope?: string;
};
type OAuthApi = {
  getAuthorizationDetails: (id: string) => Promise<{ data: AuthDetails | null; error: { message: string } | null }>;
  approveAuthorization: (id: string) => Promise<{ data: AuthDetails | null; error: { message: string } | null }>;
  denyAuthorization: (id: string) => Promise<{ data: AuthDetails | null; error: { message: string } | null }>;
};

const oauth = () => (supabase.auth as unknown as { oauth: OAuthApi }).oauth;

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [dettagli, setDettagli] = useState<AuthDetails | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);

  useEffect(() => {
    let attivo = true;
    (async () => {
      if (!authorizationId) {
        setErrore("Manca authorization_id: questa pagina va aperta dal client che chiede il permesso.");
        return;
      }
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        // Si torna qui dopo l'accesso: senza `next`, chi arriva da un client
        // MCP finirebbe sul board e dovrebbe ricominciare da capo.
        const prossimo = window.location.pathname + window.location.search;
        window.location.href = "/login?next=" + encodeURIComponent(prossimo);
        return;
      }
      const { data, error: err } = await oauth().getAuthorizationDetails(authorizationId);
      if (!attivo) return;
      if (err) {
        setErrore(err.message);
        return;
      }
      const subito = data?.redirect_url ?? data?.redirect_to;
      if (subito && !data?.client) {
        window.location.href = subito;
        return;
      }
      setDettagli(data);
    })();
    return () => {
      attivo = false;
    };
  }, [authorizationId]);

  async function decidi(approva: boolean) {
    setOccupato(true);
    const { data, error: err } = approva
      ? await oauth().approveAuthorization(authorizationId)
      : await oauth().denyAuthorization(authorizationId);
    if (err) {
      setOccupato(false);
      setErrore(err.message);
      return;
    }
    const destinazione = data?.redirect_url ?? data?.redirect_to;
    if (!destinazione) {
      setOccupato(false);
      setErrore("Il server di autorizzazione non ha indicato dove tornare.");
      return;
    }
    window.location.href = destinazione;
  }

  const nomeClient = dettagli?.client?.name ?? "Un'applicazione";

  // DOVE va il token, non solo come si chiama chi lo chiede.
  //
  // Il nome è quello che il client si è auto-dichiarato registrandosi, e la
  // registrazione dei client è aperta: chiunque può registrarne uno chiamato
  // «Claude Code» con un indirizzo di ritorno suo. Chi legge solo il nome vede
  // una cosa familiare e autorizza. L'indirizzo di ritorno invece non si può
  // falsificare: è quello a cui il token verrà davvero consegnato.
  //
  // Una riga, ed è tutta la differenza fra una schermata di consenso e un
  // bottone di conferma.
  // ⚠️ È `redirect_uri`, non `redirect_url`. Sono due campi diversi e vicini:
  // `redirect_uri` è l'indirizzo registrato dal client, cioè dove il token verrà
  // consegnato — quello che serve mostrare. `redirect_url` / `redirect_to`
  // arrivano solo DOPO la decisione e dicono dove rimandare il browser. Il tipo
  // ereditato dal template dichiarava solo i secondi, quindi questo riquadro non
  // si vedeva mai: l'ha trovato il collaudo, non la lettura del codice.
  const destinazione = (() => {
    const grezzo = dettagli?.redirect_uri;
    if (!grezzo) return null;
    try {
      return new URL(grezzo).host;
    } catch {
      return grezzo.slice(0, 60);
    }
  })();

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 shadow-sm">
        <div className="flex items-center gap-2 mb-6">
          <Marchio />
          <span className="font-display text-sm font-bold">{PRODOTTO.nome}</span>
        </div>

        {errore ? (
          <>
            <h1 className="text-lg font-display font-bold mb-2">Non riesco a caricare questa richiesta</h1>
            <p className="text-sm text-muted-foreground">{errore}</p>
            <p className="text-xs text-muted-foreground mt-4">
              Se il problema resta, scrivete a{" "}
              <a className="text-primary hover:underline" href={`mailto:${PRODOTTO.emailSupporto}`}>
                {PRODOTTO.emailSupporto}
              </a>
              .
            </p>
          </>
        ) : !dettagli ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Un momento…
          </div>
        ) : (
          <>
            <h1 className="text-lg font-display font-bold mb-2">Collegare {nomeClient} al vostro account?</h1>
            <p className="text-sm text-muted-foreground mb-4">
              Potrà leggere e aggiornare epiche, sprint e ticket <strong className="text-foreground">come voi</strong>:
              con i vostri permessi, né più né meno.
            </p>

            {destinazione && (
              <div className="rounded-md border border-border bg-muted/50 px-3 py-2.5 mb-4">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">L'accesso viene consegnato a</p>
                <p className="text-sm font-mono text-foreground mt-0.5 break-all">{destinazione}</p>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Il nome qui sopra lo sceglie chi chiede il collegamento. Questo indirizzo no.
                  Se non lo riconoscete, rifiutate.
                </p>
              </div>
            )}

            <p className="text-xs text-muted-foreground mb-6">
              Potete revocare quando volete da Impostazioni → Agente di codice.
            </p>
            <div className="flex gap-2">
              <Button disabled={occupato} onClick={() => decidi(true)} className="flex-1">
                {occupato && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Autorizza
              </Button>
              <Button variant="ghost" disabled={occupato} onClick={() => decidi(false)} className="flex-1">
                Rifiuta
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
