import { SchedaAgente } from "@/components/settings/SchedaAgente";

// La casa dell'interruttore dell'agente.
//
// Sta qui, e non dentro le Impostazioni, per un motivo solo: le Impostazioni
// sono chiuse a developer, QA e viewer, cioè esattamente alle persone che un
// agente di codice lo usano. Per un giorno il prodotto ha chiesto a chi scrive
// codice di accendere il collegamento in una pagina che gli rispondeva
// «accesso limitato».
//
// Il collegamento è di ognuno: la policy `agente_proprio` fa vedere e toccare
// soltanto la propria riga, quindi aprire questa pagina a tutti non allarga
// niente.
export default function PaginaAgente() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-display font-bold">Agente di codice</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Il collegamento è personale: quello che accendete qui vale per il vostro
          account e per nessun altro, e potete spegnerlo quando volete.
        </p>
      </div>
      <SchedaAgente />
    </div>
  );
}
