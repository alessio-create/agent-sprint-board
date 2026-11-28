import { useStore } from "@/lib/store";
import { useMemo } from "react";

/**
 * Il colore di un'epica, come valore CSS calcolato.
 *
 * Perché non con le classi Tailwind: qui c'era
 * `` className={`bg-${epic.color}/20`} ``, e Tailwind non può generare una
 * classe che non riesce a leggere nel sorgente. Verificato nel CSS compilato:
 * `bg-epic-auth` c'era (è scritta per esteso altrove), `bg-epic-auth/20` no. Le
 * barre della roadmap quindi non si sono mai viste — restavano contorni vuoti
 * con dentro una percentuale che galleggiava.
 *
 * I nomi dei colori delle epiche sono token del tema (`epic-auth`, `primary`,
 * …), quindi si risolvono passando dalla variabile CSS.
 */
function tinta(colore: string, opacita = 1): string {
  const variabile = `var(--${colore})`;
  return opacita === 1 ? `hsl(${variabile})` : `hsl(${variabile} / ${opacita})`;
}

export function RoadmapView() {
  const epics = useStore((s) => s.epics);
  const tickets = useStore((s) => s.tickets);

  // Quattro trimestri MOBILI, a partire da quello in corso.
  //
  // Erano fissi al 2026: il 1° gennaio 2027 il segnalino «oggi» sarebbe uscito
  // dal grafico e ogni epica del 2027 sarebbe finita fuori dallo schermo — senza
  // errori, solo una roadmap bianca. E il modale offre già «Q1 2027» fra i
  // trimestri selezionabili, quindi non era un caso remoto: era il prossimo.
  const { quarters, quarterDates, timelineStart, timelineEnd, totalDuration } = useMemo(() => {
    const oggi = new Date();
    const primoTrimestre = Math.floor(oggi.getMonth() / 3);
    const nomi: string[] = [];
    const date: Record<string, { start: Date; end: Date }> = {};

    for (let i = 0; i < 4; i++) {
      const indice = primoTrimestre + i;
      const anno = oggi.getFullYear() + Math.floor(indice / 4);
      const t = ((indice % 4) + 4) % 4;
      const nome = `Q${t + 1} ${anno}`;
      nomi.push(nome);
      date[nome] = {
        start: new Date(anno, t * 3, 1),
        // Giorno 0 del mese successivo = ultimo giorno di questo trimestre,
        // senza doversi ricordare quanti giorni ha febbraio.
        end: new Date(anno, t * 3 + 3, 0, 23, 59, 59),
      };
    }

    const inizio = date[nomi[0]].start.getTime();
    const fine = date[nomi[3]].end.getTime();
    return {
      quarters: nomi,
      quarterDates: date,
      timelineStart: inizio,
      timelineEnd: fine,
      totalDuration: fine - inizio,
    };
  }, []);

  const epicData = useMemo(() => {
    return epics.map((epic) => {
      const epicTickets = tickets.filter((t) => t.epicId === epic.id);
      const done = epicTickets.filter((t) => t.status === "done").length;
      const total = epicTickets.length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;

      const start = epic.startDate ? new Date(epic.startDate).getTime() : timelineStart;
      const end = epic.endDate ? new Date(epic.endDate).getTime() : timelineEnd;
      const leftPct = ((start - timelineStart) / totalDuration) * 100;
      const widthPct = ((end - start) / totalDuration) * 100;

      return { epic, done, total, pct, leftPct, widthPct };
    });
  }, [epics, tickets]);

  const todayPct = ((Date.now() - timelineStart) / totalDuration) * 100;

  return (
    <div className="p-4 sm:p-6">
      <h1 className="text-lg font-display font-bold mb-6">Roadmap</h1>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {/* Quarter headers */}
        <div className="flex border-b border-border">
          {quarters.map((q) => (
            <div key={q} className="flex-1 text-center py-3 text-xs font-semibold text-muted-foreground border-r border-border last:border-r-0">
              {q}
            </div>
          ))}
        </div>

        {/* Timeline body */}
        <div className="relative min-h-[200px] p-6">
          {/* Quarter grid lines */}
          {[25, 50, 75].map((pct) => (
            <div key={pct} className="absolute top-0 bottom-0 border-l border-border/50" style={{ left: `${pct}%` }} />
          ))}

          {/* Today marker */}
          {todayPct >= 0 && todayPct <= 100 && (
            <div className="absolute top-0 bottom-0 z-10" style={{ left: `${todayPct}%` }}>
              <div className="w-px h-full bg-primary/60" />
              <div className="absolute -top-0 -translate-x-1/2 bg-primary text-primary-foreground text-[9px] font-semibold px-1.5 py-0.5 rounded-b">
                Oggi
              </div>
            </div>
          )}

          {/* Epic bars */}
          <div className="space-y-6 relative z-20">
            {epicData.map(({ epic, done, total, pct, leftPct, widthPct }) => (
              <div key={epic.id} className="relative">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: tinta(epic.color) }} />
                  <span className="text-sm font-semibold">{epic.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {done}/{total} ticket · {pct}%
                  </span>
                  {epic.targetQuarter && (
                    <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">
                      Target: {epic.targetQuarter}
                    </span>
                  )}
                </div>
                <div className="relative h-8">
                  <div
                    className="absolute h-full rounded-lg border"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: tinta(epic.color, 0.2),
                      borderColor: tinta(epic.color, 0.3),
                    }}
                  >
                    <div
                      className="h-full rounded-lg transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: tinta(epic.color, 0.4) }}
                    />
                    <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-medium text-foreground">
                      {pct}%
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
