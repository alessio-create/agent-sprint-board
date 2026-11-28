import { useState } from "react";
import { Bot, Check, ChevronDown, Copy, Eye, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useAttivaAgente, useCollegamentoAgente, useDisattivaAgente } from "@/hooks/useAgente";
import { cn } from "@/lib/utils";
import { PRODOTTO } from "@/prodotto";

/**
 * Il collegamento dell'agente, acceso da chi lo usa.
 *
 * Questa scheda è la risposta alla domanda che un cliente fa per prima: «se
 * domani cambio idea, come lo spengo?». Un interruttore per persona, non per
 * installazione: un membro del team può collegare il suo agente senza che
 * nessun altro lo faccia, e può revocare senza chiedere a nessuno.
 *
 * L'indirizzo resta nascosto finché il collegamento non è acceso. Non per
 * segretezza — non è un segreto, e senza autorizzazione non serve a niente: è
 * che mostrarlo prima farebbe credere di aver già fatto qualcosa.
 */

/** L'indirizzo del server, ricavato da dove l'applicazione parla davvero. */
function indirizzoMcp(): string | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!url) return null;
  return `${url.replace(/\/+$/, "")}/functions/v1/mcp`;
}

const STRUMENTI: { nome: string; cosaFa: string; scrive: boolean }[] = [
  { nome: "prossimo_ticket", cosaFa: "«Su cosa lavoro adesso»: sceglie nel lavoro dello sprint", scrive: false },
  { nome: "stato_board", cosaFa: "Il board a colonne, con chi ci sta lavorando", scrive: false },
  { nome: "elenco_ticket", cosaFa: "Cerca fra i ticket per stato, tipo, priorità, epica", scrive: false },
  { nome: "dettaglio_ticket", cosaFa: "Apre un ticket per intero, con commenti e diario", scrive: false },
  { nome: "elenco_sprint", cosaFa: "Gli sprint, e qual è quello in corso", scrive: false },
  { nome: "elenco_epiche", cosaFa: "Le epiche e il loro trimestre", scrive: false },
  { nome: "riepilogo_sprint", cosaFa: "Punti fatti e rimanenti, giorni alla fine", scrive: false },
  { nome: "prendi_ticket", cosaFa: "Se lo assegna e lo porta in corso", scrive: true },
  { nome: "manda_in_review", cosaFa: "Lo consegna, con una nota obbligatoria", scrive: true },
  { nome: "commenta_ticket", cosaFa: "Scrive un commento firmato", scrive: true },
  { nome: "crea_ticket", cosaFa: "Apre un ticket nuovo", scrive: true },
  { nome: "sposta_ticket", cosaFa: "Cambia la colonna di un ticket", scrive: true },
];

export function SchedaAgente() {
  const [aperta, setAperta] = useState(false);
  const [copiato, setCopiato] = useState(false);
  const [dettagli, setDettagli] = useState(false);
  const indirizzo = indirizzoMcp();

  const { data: collegamento, isLoading: carico } = useCollegamentoAgente();
  const attiva = useAttivaAgente();
  const disattiva = useDisattivaAgente();
  const acceso = collegamento?.attivo === true;

  const copia = async () => {
    if (!indirizzo) return;
    try {
      await navigator.clipboard.writeText(indirizzo);
      setCopiato(true);
      window.setTimeout(() => setCopiato(false), 2000);
    } catch {
      toast.error("Non sono riuscito a copiare: selezionate l'indirizzo a mano.");
    }
  };

  const accendi = async () => {
    try {
      await attiva.mutateAsync();
      setAperta(true);
      toast.success("Collegamento acceso");
    } catch (errore) {
      toast.error(errore instanceof Error ? errore.message : "Non è stato possibile accendere il collegamento");
    }
  };

  const spegni = async () => {
    try {
      await disattiva.mutateAsync();
      // Quello che succede davvero, detto per intero. La versione precedente di
      // questa riga — «gli agenti già collegati smettono di lavorare» — era
      // falsa: spegneva l'interruttore e non revocava niente.
      toast.success("Collegamento spento e revocato. L'agente non può più rinnovare l'accesso; quello in corso scade entro un'ora.");
    } catch (errore) {
      toast.error(errore instanceof Error ? errore.message : "Non è stato possibile spegnere il collegamento");
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg p-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Bot className="h-4.5 w-4.5 text-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              Agente di codice
              {acceso && (
                <Badge variant="secondary" className="text-[10px] font-normal">
                  acceso
                </Badge>
              )}
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl leading-relaxed">
              Collegate Claude Code, o un altro client MCP, e l'agente lavora questo board coi{" "}
              <strong className="font-medium text-foreground">vostri</strong> permessi: prende un ticket
              dello sprint, lo porta in corso, commenta, lo manda in revisione.
            </p>
          </div>
        </div>

        {carico ? null : acceso ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setAperta((v) => !v)}>
              {aperta ? "Nascondi" : "Mostra l'indirizzo"}
            </Button>
            {/* Spegnere ha un effetto collaterale vero — chiude le altre
                sessioni — e chiederlo prima è meglio che spiegarlo dopo. */}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" disabled={disattiva.isPending}>
                  Spegni
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Spegnere il collegamento?</AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2 text-sm">
                      <p>
                        L'agente perde la possibilità di rinnovare l'accesso. Quello già in corso
                        smette di funzionare <strong>entro un'ora</strong>.
                      </p>
                      <p>
                        Per revocarlo davvero vengono chiuse anche le vostre <strong>altre
                        sessioni</strong> — telefono, altri browser. Qui restate collegato.
                      </p>
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Annulla</AlertDialogCancel>
                  <AlertDialogAction onClick={spegni}>Spegni e revoca</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : (
          <Button size="sm" onClick={accendi} disabled={attiva.isPending}>
            {attiva.isPending ? "Accendo…" : "Accendi il collegamento"}
          </Button>
        )}
      </div>

      {acceso && aperta && (
        <div className="mt-5 space-y-4">
          {indirizzo ? (
            <div>
              <p className="text-xs text-muted-foreground mb-1.5">
                Incollate questo indirizzo nel vostro client MCP. Vi chiederà di accedere e di
                autorizzare {PRODOTTO.nome}: è la stessa autorizzazione che concedete a voi stessi.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs font-mono bg-muted rounded-md px-3 py-2 overflow-x-auto whitespace-nowrap">
                  {indirizzo}
                </code>
                <Button variant="outline" size="sm" onClick={copia}>
                  {copiato ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-destructive">
              Manca VITE_SUPABASE_URL: senza, l'indirizzo del server non si può ricavare.
            </p>
          )}

          <button
            type="button"
            onClick={() => setDettagli((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", dettagli && "rotate-180")} />
            Cosa può fare, esattamente
          </button>

          {dettagli && (
            <div className="border border-border rounded-md divide-y divide-border">
              {STRUMENTI.map((s) => (
                <div key={s.nome} className="flex items-start gap-3 px-3 py-2">
                  {s.scrive ? (
                    <Pencil className="h-3.5 w-3.5 text-warning mt-0.5 shrink-0" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <code className="text-xs font-mono">{s.nome}</code>
                    <p className="text-[11px] text-muted-foreground leading-snug">{s.cosaFa}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground leading-relaxed border-l-2 border-border pl-3">
            Nessuno strumento cancella niente, e nessuno scavalca i vostri permessi: se non potete
            riassegnare un ticket voi, non può farlo nemmeno il vostro agente.
            {collegamento?.ultimo_uso_at && (
              <>
                {" "}
                Ultimo utilizzo:{" "}
                {new Date(collegamento.ultimo_uso_at).toLocaleString("it-IT", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                .
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
