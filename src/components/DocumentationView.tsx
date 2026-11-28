import { Badge } from "@/components/ui/badge";
import { BookOpen, ChartNoAxesCombined, ClipboardCheck, Columns3, Flag, Layers, ListChecks, Search, Settings, Sparkles, Users } from "lucide-react";

const featureSections = [
  {
    title: "Board",
    icon: Columns3,
    description: "Il board a colonne: si segue il lavoro dal backlog fino a fatto.",
    items: ["Le colonne: backlog, da fare, in corso, in revisione, fatto", "Card con priorità, tipo, punti, assegnatario ed epica", "Il pannello del ticket: commenti, sottoattività e criteri di accettazione", "Ricerca rapida per aprire un ticket"],
  },
  {
    title: "Backlog",
    icon: ListChecks,
    description: "Dove si prepara il lavoro futuro, prima che entri in uno sprint.",
    items: ["Creare e ordinare i ticket", "Descrizione, criteri di accettazione, story point, priorità ed etichette", "Assegnare le persone e collegare il lavoro alle epiche", "Portare il lavoro pronto in pianificazione"],
  },
  {
    title: "Pianificazione",
    icon: Flag,
    description: "Dove si decide cosa entra nello sprint, con quanta capacity e con quale obiettivo.",
    items: ["Creare, avviare, chiudere ed eliminare gli sprint, secondo il ruolo", "Obiettivo dello sprint, date e capacity del team", "Far entrare e uscire i ticket dallo sprint", "Annotare la retrospettiva a sprint chiuso"],
  },
  {
    title: "Epiche",
    icon: Layers,
    description: "I filoni di lavoro che tengono insieme i ticket che parlano della stessa cosa.",
    items: ["Creare e curare le epiche", "Trimestre di riferimento, date e colore", "Collegare i ticket ai filoni di prodotto", "L'epica si vede su board, backlog e roadmap"],
  },
  {
    title: "Roadmap",
    icon: BookOpen,
    description: "La direzione del prodotto, trimestre per trimestre.",
    items: ["Vedere le epiche sui trimestri", "Confrontare i tempi previsti dei filoni", "Guardare la direzione senza entrare nel dettaglio dei ticket", "Reggere una conversazione di pianificazione"],
  },
  {
    title: "Analisi",
    icon: ChartNoAxesCombined,
    description: "Quanto il team consegna davvero, e come scorre il lavoro.",
    items: ["La velocity, sprint dopo sprint", "Burndown e avanzamento dello sprint", "Tempi di attraversamento e lavoro consegnato", "Letture adatte a chi guarda da fuori"],
  },
  {
    title: "Collaudo UAT",
    icon: ClipboardCheck,
    description: "Il collaudo di quello che è stato consegnato, prima di darlo per buono.",
    items: ["Creare i piani di collaudo UAT", "Casi di test con risultato atteso e ticket collegati", "Seguire i casi: da fare, passati, falliti, bloccati", "Approvazione del product owner ed esecuzione del QA"],
  },
  {
    title: "Impostazioni e gestione del team",
    icon: Settings,
    description: "Chi fa parte del team, quanta capacity ha, e cosa può fare.",
    items: ["Vedere chi è attivo nel team", "Aggiungere, modificare e disattivare le persone del team", "Assegnare i ruoli dalla tabella dei permessi", "Durata dello sprint e scala degli story point"],
  },
];

const roleRows = [
  ["Admin", "Comanda su tutto: impostazioni, team, ruoli, ticket, sprint, epiche, roadmap, analisi e UAT."],
  ["Product owner", "Decide il backlog e la direzione: cosa entra nello sprint, le priorità, i criteri di accettazione e l'approvazione UAT."],
  ["Sviluppatore", "Lavora i ticket assegnati, li sposta di colonna, commenta e apre ticket tecnici."],
  ["QA", "Governa il collaudo: piani UAT, esiti dei test, segnalazione dei bug."],
  ["Viewer", "Guarda e basta: avanzamento, roadmap, board, backlog, analisi e UAT."],
];

export function DocumentationView() {
  return (
    <section className="min-h-full bg-background px-6 py-8 lg:px-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <header className="flex flex-col gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <Badge variant="secondary" className="mb-2">Guida</Badge>
              <h1 className="text-3xl font-display font-bold tracking-tight text-foreground">Guida</h1>
            </div>
          </div>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Questa pagina racconta cosa fa il prodotto: pianificazione, consegna, misure, collaudo e amministrazione.
          </p>
          <div className="max-w-3xl rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-card-foreground">Il primo accesso</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              La prima persona che si registra diventa amministratore, da sola: apre le Impostazioni e da lì
              aggiunge il resto del team. Deve quindi registrarsi il titolare, non chi installa. Dal secondo
              account in poi si entra su invito, col ruolo già assegnato.
            </p>
          </div>
          <div className="max-w-3xl rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-card-foreground">Come si aggiunge una persona</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Un amministratore aggiunge la persona dalle Impostazioni, col suo indirizzo email e il suo ruolo. Quella persona poi si registra con lo stesso indirizzo, e l'account si aggancia da solo alla scheda già pronta, coi permessi giusti.
            </p>
          </div>
        </header>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-5">
            <Users className="mb-3 h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold text-card-foreground">Accesso per ruolo</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Questa guida la leggono tutti; cosa si può modificare dipende dal ruolo.</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <Search className="mb-3 h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold text-card-foreground">Navigazione dalla ricerca</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">La ricerca porta dritti su un ticket, senza perdere il filo.</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5">
            <Sparkles className="mb-3 h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold text-card-foreground">Dati veri, non di esempio</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Il prodotto è pronto per il lavoro vero: nessun dato di esempio da ripulire.</p>
          </div>
        </div>

        <section className="grid gap-4 md:grid-cols-2">
          {featureSections.map((section) => (
            <article key={section.title} className="rounded-lg border border-border bg-card p-5">
              <div className="mb-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                  <section.icon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-card-foreground">{section.title}</h2>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{section.description}</p>
                </div>
              </div>
              <ul className="space-y-2 text-sm text-card-foreground">
                {section.items.map((item) => (
                  <li key={item} className="flex gap-2 leading-6">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-lg font-semibold text-card-foreground">I ruoli</h2>
          <div className="mt-4 divide-y divide-border">
            {roleRows.map(([role, description]) => (
              <div key={role} className="grid gap-2 py-3 md:grid-cols-[180px_1fr]">
                <p className="text-sm font-medium text-card-foreground">{role}</p>
                <p className="text-sm leading-6 text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}