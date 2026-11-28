import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { AnimateOnScroll } from "@/components/AnimateOnScroll";
import { Kanban, Target, ArrowRight, Terminal } from "lucide-react";
import heroBg from "@/assets/hero-bg.jpg";
import { PRODOTTO } from "@/prodotto";

// La vetrina.
//
// Cosa è stato tolto da qui, e perché non va rimesso:
//
// — Una barra con «40% faster sprint planning», «3× more accurate estimates»,
//   «12k+ sprints shipped». Nessuno di quei numeri era misurato da niente.
// — Tre testimonianze firmate da persone e aziende che non esistono (erano già
//   codice morto: dichiarate in cima al file e mai mostrate).
// — Una scheda «AI sprint suggestions»: il prodotto non suggerisce quali
//   ticket mettere nello sprint. Non è una funzione da pubblicizzare finché
//   non c'è.
// — Un indirizzo finto nella barra del browser del mockup.
//
// La regola: niente che mente. Se una cosa non c'è
// si dice — non si costruisce una finzione per far tornare la promessa.
//
// Quello che invece è stato AGGIUNTO è la sezione sull'agente: è l'unica cosa
// che questo prodotto ha e un board qualsiasi no, e non era detta da nessuna
// parte.

const funzioni = [
  { titolo: "Board a colonne", desc: "Ticket che si trascinano fra backlog, in corso, in revisione e fatto." },
  { titolo: "Pianificazione dello sprint", desc: "Sprint con la capacity del team e il backlog affiancato." },
  { titolo: "Backlog per epiche", desc: "Il lavoro raggruppato per filone, filtrabile per priorità e tipo." },
  { titolo: "Velocity e burndown", desc: "Quanto il team consegna davvero, sprint dopo sprint. Misurato, non stimato." },
  { titolo: "UAT e collaudo", desc: "Piani di test con casi, esito e approvazione finale." },
  { titolo: "Ruoli e permessi", desc: "Cinque ruoli: chi pianifica, chi sviluppa, chi collauda, chi guarda." },
];

const passi = [
  { num: "01", titolo: "Dare forma al lavoro", desc: "Epiche, ticket, priorità. Il backlog è il magazzino." },
  { num: "02", titolo: "Pianificare lo sprint", desc: "Si tira dentro quello che ci sta, con la capacity davanti." },
  { num: "03", titolo: "Consegnare e guardarsi indietro", desc: "Il board si muove, il burndown segue, la retro chiude." },
];

const giroAgente = [
  { comando: "prossimo_ticket", desc: "«Su cosa lavoro adesso.» Guarda lo sprint in corso e sceglie per priorità." },
  { comando: "prendi_ticket", desc: "Se lo assegna e lo porta in corso, prima di scrivere una riga di codice." },
  { comando: "commenta_ticket", desc: "Scrive cosa ha capito, o dove si è bloccato." },
  { comando: "manda_in_review", desc: "Lo consegna con una nota e il link della pull request." },
];

export default function LandingPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) navigate("/dashboard", { replace: true });
  }, [user, loading, navigate]);

  // La vetrina resta chiara anche se il prodotto è in tema scuro, senza
  // salvare la preferenza: chi arriva da fuori non ha ancora scelto niente.
  useEffect(() => {
    const root = document.documentElement;
    const eraScuro = root.classList.contains("dark");
    const schemaPrecedente = root.style.colorScheme;
    root.classList.remove("dark");
    root.classList.add("light");
    root.style.colorScheme = "light";
    return () => {
      root.classList.remove("light");
      if (eraScuro) root.classList.add("dark");
      root.style.colorScheme = schemaPrecedente;
    };
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative min-h-[100vh] flex flex-col text-white">
        <div
          className="absolute inset-0 bg-cover bg-center animate-[heroZoom_24s_ease-in-out_infinite_alternate]"
          style={{ backgroundImage: `url(${heroBg})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/65 to-black" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,black_90%)]" />
        <div
          className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.5'/></svg>\")",
          }}
        />

        <nav className="relative z-10">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2.5 animate-[fadeDown_0.7s_ease-out]">
              <Kanban className="h-7 w-7 text-white" strokeWidth={2.25} />
              <span className="text-lg font-semibold tracking-tight">{PRODOTTO.nome}</span>
            </div>
            {/* Un bottone solo. Prima ce n'erano due, «Log in» e «Get started»,
                che portavano in due posti diversi per fare la stessa cosa. */}
            <Link to="/login" className="animate-[fadeDown_0.7s_ease-out]">
              <Button size="sm" className="bg-white text-black hover:bg-white/90 rounded-full font-medium px-5">
                Entra
              </Button>
            </Link>
          </div>
        </nav>

        <div className="relative z-10 flex-1 flex items-center justify-center px-6 pt-8 pb-24">
          <div className="max-w-4xl mx-auto w-full text-center">
            <h1 className="text-6xl md:text-8xl lg:text-[112px] font-semibold tracking-[-0.04em] leading-[0.95] mb-7 opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.1s_forwards]">
              Pianificate lo sprint.
              <br />
              Consegnate il lavoro.
            </h1>
            <p className="text-lg md:text-2xl text-white/70 max-w-2xl mx-auto mb-10 leading-relaxed font-light opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.3s_forwards]">
              {PRODOTTO.promessa}. Con dentro anche chi scrive il codice, agenti compresi.
            </p>
            <div className="flex items-center justify-center gap-3 opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.5s_forwards]">
              <Link to="/login">
                <Button
                  size="lg"
                  className="bg-white text-black hover:bg-white/90 rounded-full h-12 px-7 text-base font-medium hover:-translate-y-0.5 transition-all"
                >
                  Entra nel board
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Il board ─────────────────────────────────────────────────── */}
      <section className="relative py-20 px-6 bg-background">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1000px] h-[400px] bg-primary/[0.04] rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-6xl mx-auto relative">
          <AnimateOnScroll>
            <div className="bg-card rounded-2xl border border-border shadow-2xl overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-muted/40">
                <div className="flex gap-1.5">
                  <div className="w-3 h-3 rounded-full bg-destructive" />
                  <div className="w-3 h-3 rounded-full bg-warning" />
                  <div className="w-3 h-3 rounded-full bg-success" />
                </div>
                <div className="flex-1 mx-4">
                  <div className="bg-background rounded-md py-1.5 px-3 text-[11px] text-muted-foreground font-mono text-center max-w-md mx-auto">
                    il board del vostro team
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between px-6 py-3 border-b border-border">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-foreground">Sprint 14</span>
                  <span className="text-[10px] text-muted-foreground">30 mar – 10 apr</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <Target className="h-3 w-3 text-primary" />
                    <span className="text-[10px] text-foreground font-medium">22</span>
                    <span className="text-[10px] text-muted-foreground">/ 34 pt</span>
                  </div>
                  <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-full w-[65%] bg-primary rounded-full" />
                  </div>
                </div>
              </div>

              {/* Un esempio di board, non i dati di qualcuno: serve a far
                  vedere la forma del prodotto prima di entrare. */}
              <div className="p-5 overflow-x-auto bg-gradient-to-b from-card to-muted/20">
                <div className="flex gap-4 min-w-[800px]">
                  {[
                    {
                      label: "DA FARE",
                      items: [
                        { id: "AUTH-106", title: "Permessi per ruolo", p: "P0", pts: "8pt", avatar: "SK", bar: "hsl(var(--priority-p0))" },
                        { id: "API-104", title: "Limite di frequenza", p: "P1", pts: "3pt", avatar: "TB", bar: "hsl(var(--priority-p1))" },
                      ],
                    },
                    {
                      label: "IN CORSO",
                      items: [
                        { id: "AUTH-105", title: "Reimpostazione password", p: "P0", pts: "5pt", avatar: "AC", bar: "hsl(var(--priority-p0))", sub: "2/4" },
                        { id: "DASH-105", title: "Interruttore tema scuro", p: "P2", pts: "3pt", avatar: "MG", bar: "hsl(var(--priority-p2))" },
                      ],
                    },
                    {
                      label: "IN REVISIONE",
                      items: [
                        { id: "DASH-104", title: "Grafici di analisi", p: "P1", pts: "5pt", avatar: "JW", bar: "hsl(var(--priority-p1))", sub: "3/4" },
                      ],
                    },
                    {
                      label: "FATTO",
                      items: [
                        { id: "AUTH-107", title: "Rinnovo del token", p: "P0", pts: "3pt", avatar: "AC", bar: "hsl(var(--priority-p0))" },
                      ],
                    },
                  ].map((col) => (
                    <div key={col.label} className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {col.label}
                        </span>
                        <span className="text-[9px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">
                          {col.items.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {col.items.map((it) => (
                          <div
                            key={it.id}
                            className="relative bg-background border border-border rounded-lg p-3 pl-4 hover:border-primary/40 hover:shadow-md transition-all"
                          >
                            <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-lg" style={{ backgroundColor: it.bar }} />
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[10px] font-mono text-muted-foreground">{it.id}</span>
                              <span
                                className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                                style={{ backgroundColor: `color-mix(in srgb, ${it.bar} 15%, transparent)`, color: it.bar }}
                              >
                                {it.p}
                              </span>
                            </div>
                            <p className="text-xs text-foreground font-medium mb-2">{it.title}</p>
                            {it.sub && (
                              <div className="mb-2 h-1 bg-muted rounded-full overflow-hidden">
                                <div className="h-full bg-primary rounded-full" style={{ width: it.sub === "2/4" ? "50%" : "75%" }} />
                              </div>
                            )}
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                {it.pts}
                              </span>
                              <div className="w-5 h-5 rounded-full bg-primary/20 text-primary text-[8px] font-semibold flex items-center justify-center">
                                {it.avatar}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </AnimateOnScroll>
        </div>
      </section>

      {/* ── L'agente. È la ragione per cui questo board è diverso. ────── */}
      <section className="py-24 px-6 bg-foreground text-background relative overflow-hidden">
        <div className="max-w-5xl mx-auto relative">
          <AnimateOnScroll>
            <div className="text-center mb-14">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-background/60">
                <Terminal className="h-3.5 w-3.5" />
                Agenti di codice
              </span>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight mt-3 mb-4">
                Chi scrive il codice lavora qui dentro.
              </h2>
              <p className="text-background/70 max-w-2xl mx-auto text-lg font-light">
                Il board si collega a Claude Code, e a qualunque altro client MCP. L'agente non riceve un
                elenco di compiti: prende un ticket dallo sprint come farebbe una persona, e lascia
                scritto quello che ha fatto.
              </p>
            </div>
          </AnimateOnScroll>

          <div className="grid sm:grid-cols-2 gap-4">
            {giroAgente.map((passo, i) => (
              <AnimateOnScroll key={passo.comando} delay={i * 100}>
                <div className="border border-background/15 rounded-2xl p-6 h-full bg-background/[0.04]">
                  <code className="text-sm font-mono text-background/90">{passo.comando}</code>
                  <p className="text-sm text-background/60 leading-relaxed mt-2">{passo.desc}</p>
                </div>
              </AnimateOnScroll>
            ))}
          </div>

          <AnimateOnScroll delay={200}>
            <p className="text-center text-sm text-background/50 max-w-2xl mx-auto mt-10 leading-relaxed">
              Ogni agente lavora coi permessi della persona che lo ha collegato, mai di più. Il
              collegamento si accende — e si spegne — dalle impostazioni, uno per uno.
            </p>
          </AnimateOnScroll>
        </div>
      </section>

      {/* ── Come funziona ────────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-muted/40 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, hsl(var(--foreground)) 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="max-w-5xl mx-auto relative">
          <AnimateOnScroll>
            <div className="text-center mb-16">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Come funziona</span>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight mt-3 mb-4">Tre mosse, dall'idea al consegnato.</h2>
            </div>
          </AnimateOnScroll>
          <div className="grid md:grid-cols-3 gap-6">
            {passi.map((passo, i) => (
              <AnimateOnScroll key={passo.num} delay={i * 120}>
                <div className="group relative bg-background border border-border rounded-2xl p-7 hover:border-primary/40 hover:-translate-y-1 transition-all duration-300 hover:shadow-xl hover:shadow-primary/5 h-full">
                  <div className="mb-6">
                    <span className="text-3xl font-bold text-muted-foreground/30 tabular-nums">{passo.num}</span>
                  </div>
                  <h3 className="text-lg font-semibold mb-2">{passo.titolo}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{passo.desc}</p>
                </div>
              </AnimateOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* ── Cosa fa ──────────────────────────────────────────────────── */}
      <section className="py-24 px-6 relative overflow-hidden">
        <div className="absolute top-1/3 left-0 w-96 h-96 bg-primary/[0.04] rounded-full blur-3xl -z-10" />
        <div className="max-w-6xl mx-auto">
          <AnimateOnScroll>
            <div className="text-center mb-16">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Cosa fa</span>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight mt-3 mb-4">
                Tutto quello che serve. Niente di più.
              </h2>
            </div>
          </AnimateOnScroll>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {funzioni.map((f, i) => (
              <AnimateOnScroll key={f.titolo} delay={i * 80}>
                <div className="group relative border border-border rounded-2xl p-6 hover:border-primary/40 transition-all duration-300 hover:-translate-y-1 bg-card hover:shadow-xl hover:shadow-primary/5 h-full">
                  <h3 className="font-semibold mb-2 text-base">{f.titolo}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                </div>
              </AnimateOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* ── Chi l'ha fatto ───────────────────────────────────────────── */}
      <section className="py-20 px-6 border-t border-border">
        <div className="max-w-2xl mx-auto text-center">
          <AnimateOnScroll>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Realizzato da
            </span>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight mt-3 mb-3">{PRODOTTO.costruitoDa}</h2>
            <p className="text-muted-foreground leading-relaxed">
              Un progetto open source. Questo board è vostro: gira sul vostro database, coi vostri
              dati.
            </p>
          </AnimateOnScroll>
        </div>
      </section>

      {/* ── Ultimo invito ────────────────────────────────────────────── */}
      <section className="relative py-32 px-6 overflow-hidden text-white">
        <div className="absolute inset-0 bg-black" />
        <div className="absolute inset-0 bg-cover bg-center opacity-25" style={{ backgroundImage: `url(${heroBg})` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/85 to-black" />
        <div className="max-w-3xl mx-auto text-center relative">
          <AnimateOnScroll>
            <h2 className="text-4xl md:text-6xl lg:text-7xl font-semibold tracking-[-0.03em] mb-5 leading-[1.02]">
              Il lavoro del team,
              <br className="hidden md:block" /> in un posto solo.
            </h2>
            <p className="text-white/65 mb-10 max-w-lg mx-auto text-lg font-light">
              Entrate, e portate dentro chi lavora con voi.
            </p>
            <Link to="/login">
              <Button
                size="lg"
                className="bg-white text-black hover:bg-white/90 rounded-full h-12 px-8 text-base font-medium hover:-translate-y-0.5 transition-all"
              >
                Entra nel board
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </AnimateOnScroll>
        </div>
      </section>

      {/* ── Piede ────────────────────────────────────────────────────── */}
      <footer className="border-t border-border py-10 px-6 bg-background">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Kanban className="h-6 w-6 text-primary" />
            <span className="text-sm font-semibold">{PRODOTTO.nome}</span>
          </div>
          <div className="flex items-center gap-6 text-sm text-muted-foreground">
            <Link to="/login" className="hover:text-foreground">
              Entra
            </Link>
            <a href={`mailto:${PRODOTTO.emailSupporto}`} className="hover:text-foreground">
              Assistenza
            </a>
          </div>
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} {PRODOTTO.nome}
          </p>
        </div>
      </footer>
    </div>
  );
}
