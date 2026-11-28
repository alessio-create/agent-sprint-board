import { useState, useEffect } from "react";
import { useStore } from "@/lib/store";
import { SkeletonChart } from "./TicketBadges";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, AreaChart, Area } from "recharts";
import { BarChart3, Inbox } from "lucide-react";

export function AnalyticsView() {
  const tickets = useStore((s) => s.tickets);
  const sprints = useStore((s) => s.sprints);
  const members = useStore((s) => s.members);
  const activeSprint = useStore((s) => s.activeSprint);
  // Il caricamento vero, non un timer.
  //
  // Qui c'era `setTimeout(… , 500)`, scollegato dall'arrivo dei dati: su una
  // connessione piu' lenta di mezzo secondo lo scheletro spariva mentre i dati
  // erano ancora vuoti, e la pagina annunciava «Ancora nessun dato — Chiudete il
  // primo sprint» a un team con due anni di storia.
  const loading = useStore((s) => s.loading);

  // «Impegnati» viene dalla fotografia presa all'avvio dello sprint, non dai
  // ticket ancora attaccati.
  //
  // Il calcolo di prima era destinato a mentire: chiudere uno sprint stacca i
  // ticket non finiti, quindi in ogni sprint chiuso restavano solo quelli fatti
  // e le due barre uscivano SEMPRE identiche. Il grafico raccontava «questo team
  // centra l'impegno ogni volta», che è la bugia più lusinghiera che possa
  // raccontare un grafico.
  //
  // `null` per gli sprint avviati prima che la fotografia esistesse: recharts
  // salta la barra invece di disegnarla a terra, e uno zero finto sarebbe
  // peggio di un buco dichiarato.
  const velocityData = sprints.map((sprint) => {
    const sprintTickets = tickets.filter((t) => t.sprintId === sprint.id);
    const completed = sprintTickets.filter((t) => t.status === "done").reduce((sum, t) => sum + t.storyPoints, 0);
    return {
      name: sprint.name,
      committed: sprint.committedPoints ?? null,
      completed,
    };
  });

  const senzaFotografia = velocityData.some((v) => v.committed === null);

  // Il burndown, misurato.
  //
  // La linea "reale" qui era INVENTATA: `totalPoints - idealDecrement * i *
  // fattore`, con il fattore 0.7 nei primi tre giorni, 1.0 fino al sesto e 1.3
  // dopo. Disegnava sempre la stessa curva — partenza lenta, recupero, finale
  // in anticipo — su uno sprint di dieci giorni fissi, qualunque cosa il team
  // avesse davvero fatto. Un grafico che non guarda i dati non è un grafico
  // impreciso: è un disegno, e chi lo legge prende decisioni su un disegno.
  //
  // Adesso: giorni veri dello sprint, e per ogni giorno i punti che restano
  // togliendo quelli dei ticket chiusi entro quel giorno (`completedAt`). La
  // linea reale si ferma a oggi — il futuro non è ancora successo, e tirarla
  // fino in fondo significherebbe di nuovo inventare.
  const burndownData = (() => {
    if (!activeSprint) return [];
    const sprintTickets = tickets.filter((t) => t.sprintId === activeSprint.id);
    const totalPoints = sprintTickets.reduce((sum, t) => sum + t.storyPoints, 0);
    if (totalPoints === 0) return [];

    const inizio = new Date(activeSprint.startDate);
    const fine = new Date(activeSprint.endDate);
    inizio.setHours(0, 0, 0, 0);
    fine.setHours(23, 59, 59, 999);

    const giorni = Math.max(1, Math.round((fine.getTime() - inizio.getTime()) / 86400000));
    const decrementoIdeale = totalPoints / giorni;
    const adesso = Date.now();

    return Array.from({ length: giorni + 1 }, (_, i) => {
      const fineGiornata = new Date(inizio.getTime() + i * 86400000);
      fineGiornata.setHours(23, 59, 59, 999);

      const puntiChiusi = sprintTickets
        .filter((t) => t.completedAt && new Date(t.completedAt).getTime() <= fineGiornata.getTime())
        .reduce((somma, t) => somma + t.storyPoints, 0);

      return {
        day: fineGiornata.toLocaleDateString("it-IT", { day: "numeric", month: "short" }),
        ideal: Math.round(Math.max(0, totalPoints - decrementoIdeale * i)),
        // `null` e non 0: recharts interrompe la linea invece di farla
        // precipitare a zero per i giorni che devono ancora arrivare.
        actual: fineGiornata.getTime() - 86400000 <= adesso ? totalPoints - puntiChiusi : null,
      };
    });
  })();

  const cycleTimeData = (() => {
    const completedTickets = tickets.filter((t) => t.completedAt);
    if (completedTickets.length === 0) return [];
    const buckets: Record<string, number> = { "1-2 days": 0, "3-4 days": 0, "5-7 days": 0, "8+ days": 0 };
    completedTickets.forEach((t) => {
      const created = new Date(t.createdAt).getTime();
      const completed = new Date(t.completedAt!).getTime();
      const days = Math.max(1, Math.ceil((completed - created) / 86400000));
      if (days <= 2) buckets["1-2 days"]++;
      else if (days <= 4) buckets["3-4 days"]++;
      else if (days <= 7) buckets["5-7 days"]++;
      else buckets["8+ days"]++;
    });
    return Object.entries(buckets).map(([range, count]) => ({ range, count }));
  })();

  const throughputData = members.map((m) => {
    const memberTickets = tickets.filter((t) => t.assigneeId === m.id && t.status === "done");
    return { name: m.name.split(" ")[0], tickets: memberTickets.length, points: memberTickets.reduce((s, t) => s + t.storyPoints, 0) };
  });

  const chartStyle = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
  const tooltipStyle = { backgroundColor: "hsl(var(--card))", color: "hsl(var(--card-foreground))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 };

  const hasNoData = velocityData.length === 0 && burndownData.length === 0 && cycleTimeData.length === 0;

  if (loading) {
    return (
      <div className="p-4 sm:p-6 space-y-8 max-w-5xl">
        <h1 className="text-lg font-display font-bold">Velocity e analisi</h1>
        <SkeletonChart />
        <SkeletonChart />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6"><SkeletonChart /><SkeletonChart /></div>
      </div>
    );
  }

  function EmptyChart({ message }: { message: string }) {
    return (
      <div className="h-[240px] flex flex-col items-center justify-center text-center">
        <BarChart3 className="h-8 w-8 text-muted-foreground/30 mb-2" />
        <p className="text-xs text-muted-foreground">{message}</p>
      </div>
    );
  }

  if (hasNoData) {
    return (
      <div className="p-4 sm:p-6 max-w-5xl">
        <h1 className="text-lg font-display font-bold mb-8">Velocity e analisi</h1>
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Inbox className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <h2 className="text-base font-medium mb-1">Ancora nessun dato da mostrare</h2>
          <p className="text-sm text-muted-foreground">Chiudete il primo sprint per vedere velocity, burndown e tempi.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-8 max-w-5xl">
      <h1 className="text-lg font-display font-bold">Velocity e analisi</h1>

      {/* Velocity */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h2 className="text-sm font-semibold mb-4">Velocity per sprint</h2>
        {velocityData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={velocityData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="name" tick={chartStyle} axisLine={false} />
              <YAxis tick={chartStyle} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="committed" fill="hsl(var(--muted-foreground))" radius={[4, 4, 0, 0]} name="Impegnati" />
              <Bar dataKey="completed" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Completati" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyChart message="Nessuno sprint da mostrare" />
        )}
        {senzaFotografia && (
          <p className="text-[11px] text-muted-foreground mt-3 leading-relaxed">
            Per alcuni sprint manca la barra «Impegnati»: i punti si fotografano all'avvio, e questi
            erano già partiti prima. Non si possono ricostruire — i ticket non finiti sono stati
            staccati alla chiusura — e inventarli sarebbe peggio del buco.
          </p>
        )}
      </div>

      {/* Burndown */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h2 className="text-sm font-semibold mb-4">Burndown dello sprint</h2>
        {burndownData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={burndownData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" tick={chartStyle} axisLine={false} />
              <YAxis tick={chartStyle} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="ideal" stroke="hsl(var(--muted-foreground))" fill="hsl(var(--muted))" strokeDasharray="5 5" name="Ideale" />
              <Area type="monotone" dataKey="actual" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.3} name="Reale" />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <EmptyChart message={activeSprint ? "Nessun ticket nello sprint in corso" : "Nessuno sprint in corso"} />
        )}
      </div>

      {/* Two column: Cycle Time + Throughput */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-lg p-5">
          <h2 className="text-sm font-semibold mb-4">Distribuzione dei tempi</h2>
          {cycleTimeData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={cycleTimeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="range" tick={chartStyle} axisLine={false} />
                <YAxis tick={chartStyle} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" fill="hsl(var(--warning))" radius={[4, 4, 0, 0]} name="Ticket" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="Nessun ticket ancora chiuso" />
          )}
        </div>

        <div className="bg-card border border-border rounded-lg p-5">
          <h2 className="text-sm font-semibold mb-4">Lavoro consegnato, per persona</h2>
          {throughputData.some((d) => d.tickets > 0) ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={throughputData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={chartStyle} axisLine={false} />
                <YAxis tick={chartStyle} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="tickets" fill="hsl(var(--info))" radius={[4, 4, 0, 0]} name="Ticket" />
                <Bar dataKey="points" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} name="Punti" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="Nessun ticket chiuso dalle persone del team" />
          )}
        </div>
      </div>
    </div>
  );
}
