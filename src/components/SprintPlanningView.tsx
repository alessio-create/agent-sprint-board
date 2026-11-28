import { useState, useEffect, useCallback, useMemo } from "react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { useStore } from "@/lib/store";
import { TicketCard } from "./TicketCard";
import { Ticket } from "@/lib/types";
import { TicketDetailPanel } from "./TicketDetailPanel";
import { CreateTicketModal } from "./CreateTicketModal";
import { CreateSprintModal } from "./CreateSprintModal";
import { SkeletonCard } from "./TicketBadges";
import { ArrowRight, Users, Plus, Inbox, Play, TrendingUp, Info, CalendarRange, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePermissions } from "@/hooks/use-permissions";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function SprintPlanningView() {
  const tickets = useStore((s) => s.tickets);
  const activeSprint = useStore((s) => s.activeSprint);
  const sprints = useStore((s) => s.sprints);
  const members = useStore((s) => s.members);
  const assignToSprint = useStore((s) => s.assignToSprint);
  const startSprint = useStore((s) => s.startSprint);
  const deleteSprint = useStore((s) => s.deleteSprint);
  const permissions = usePermissions();
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateSprint, setShowCreateSprint] = useState(false);
  const [selectedSprintId, setSelectedSprintId] = useState<string | null>(null);
  // Il flag vero dello store, non un timer scollegato dai dati.
  const loading = useStore((s) => s.loading);
  // I giorni disponibili vengono DALLE PERSONE, non da uno stato iniziale.
  //
  // Prima era `useState(...)` calcolato una volta sola da `members`, che al
  // primo render è vuoto: chi atterrava qui direttamente, o ricaricava, vedeva
  // 10 per tutti — buttando via i giorni che un amministratore aveva impostato.
  // Arrivandoci dal board invece i numeri erano quelli veri. Stessa schermata,
  // due capacity diverse a seconda di come ci si arrivava.
  const memberDays = useMemo(
    () => Object.fromEntries(members.map((m) => [m.id, m.availableDays ?? 10])),
    [members],
  );



  // Determine which sprint to show on right side
  const viewingSprint = selectedSprintId
    ? sprints.find((s) => s.id === selectedSprintId) || activeSprint
    : activeSprint;

  const backlogTickets = tickets.filter((t) => !t.sprintId);
  const sprintTickets = viewingSprint ? tickets.filter((t) => t.sprintId === viewingSprint.id) : [];
  const futureSprints = sprints.filter((s) => !s.isActive);

  const committedPoints = sprintTickets.reduce((s, t) => s + t.storyPoints, 0);
  const giorniTotali = Object.values(memberDays).reduce((s, d) => s + d, 0);

  // Gli sprint DAVVERO chiusi: finiti, non solo «non attivi».
  //
  // `!s.isActive` includeva anche gli sprint futuri, creati e mai avviati: ognuno
  // contribuiva zero punti e tirava giù la media. E `slice(-3)` prendeva i tre
  // PIÙ VECCHI, perché gli sprint arrivano ordinati dal più recente — mentre
  // l'etichetta diceva «ultimi 3».
  const oggi = Date.now();
  const sprintChiusi = sprints
    .filter((s) => !s.isActive && new Date(s.endDate).getTime() < oggi)
    .slice(0, 3);

  const avgVelocity = sprintChiusi.length > 0
    ? Math.round(sprintChiusi.reduce((sum, sprint) => {
        const sprintDone = tickets.filter((t) => t.sprintId === sprint.id && t.status === "done");
        return sum + sprintDone.reduce((s, t) => s + t.storyPoints, 0);
      }, 0) / sprintChiusi.length)
    : 0;

  // Quanti punti per persona-giorno? Si MISURA sugli sprint chiusi.
  //
  // Qui c'era `d * 1.5`: una costante inventata nel codice, da cui uscivano la
  // barra che diventa rossa al 90% e l'avviso «Troppo carico». Il team veniva
  // informato di essere all'87% della capacity da un numero che nessuno aveva
  // misurato.
  //
  // Se non ci sono ancora sprint chiusi non si stima: si mostrano i punti senza
  // percentuale, e si dice perché.
  // Velocity media diviso i giorni-persona di oggi. E' un'approssimazione — la
  // squadra puo' essere cambiata da allora — ma e' MISURATA su quello che il
  // team ha davvero consegnato, non decisa a tavolino.
  const puntiPerGiorno = sprintChiusi.length > 0 && giorniTotali > 0
    ? avgVelocity / giorniTotali
    : null;

  const totalCapacity = puntiPerGiorno !== null ? giorniTotali * puntiPerGiorno : 0;
  const capacityPct = totalCapacity > 0 ? Math.min(100, (committedPoints / totalCapacity) * 100) : 0;

  // I giorni disponibili si salvano su `team_members`, che è dove
  // l'applicazione li legge già (le Impostazioni li mostrano da lì). La tabella
  // `sprint_capacity` esiste per una capacity PER SPRINT, che il prodotto oggi
  // non offre: finché non la offre, scriverci sarebbe costruire una funzione
  // che nessuna schermata sa leggere.
  const salvaGiorni = async (memberId: string, giorni: number) => {
    if (!Number.isFinite(giorni) || giorni < 0 || giorni > 14) return;
    const prima = members;
    useStore.setState({
      members: members.map((m) => (m.id === memberId ? { ...m, availableDays: giorni } : m)),
    });
    const { error } = await supabase
      .from("team_members")
      .update({ available_days: giorni })
      .eq("id", memberId);
    if (error) {
      useStore.setState({ members: prima });
      toast.error("Non è stato possibile salvare i giorni disponibili");
    }
  };

  const addToSprint = (ticketId: string) => {
    if (viewingSprint && permissions.can("move_ticket_to_sprint")) assignToSprint(ticketId, viewingSprint.id);
  };

  const removeFromSprint = (ticketId: string) => {
    if (permissions.can("move_ticket_to_sprint")) assignToSprint(ticketId, null);
  };

  const onDragEnd = useCallback((result: DropResult) => {
    if (!result.destination) return;
    if (!permissions.can("move_ticket_to_sprint")) return;
    const ticketId = result.draggableId;
    const dest = result.destination.droppableId;
    if (result.source.droppableId === dest) return;
    if (dest === "sprint" && viewingSprint) {
      assignToSprint(ticketId, viewingSprint.id);
    } else if (dest === "backlog") {
      assignToSprint(ticketId, null);
    }
  }, [viewingSprint, assignToSprint, permissions]);

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="flex flex-col lg:flex-row h-full overflow-y-auto lg:overflow-hidden">
        {/* Left: Backlog */}
        <Droppable droppableId="backlog">
          {(provided, snapshot) => (
            <div ref={provided.innerRef} {...provided.droppableProps}
              className={`w-full lg:w-1/2 border-b lg:border-b-0 lg:border-r border-border p-4 sm:p-6 lg:overflow-y-auto scrollbar-thin transition-colors ${snapshot.isDraggingOver ? "bg-primary/5" : ""}`}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Backlog ({backlogTickets.length})</h2>
                {permissions.can("create_ticket") && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setShowCreate(true)}>
                    <Plus className="h-3.5 w-3.5" /> Aggiungi
                  </Button>
                )}
              </div>
              <div className="space-y-2">
                {loading ? [1, 2, 3].map((i) => <SkeletonCard key={i} />) : (
                  <>
                    {backlogTickets.map((t, index) => (
                      <Draggable key={t.id} draggableId={t.id} index={index}>
                        {(dragProvided, dragSnapshot) => (
                          <div ref={dragProvided.innerRef} {...dragProvided.draggableProps} {...dragProvided.dragHandleProps}
                            className={`relative group ${dragSnapshot.isDragging ? "opacity-90 rotate-[1deg] scale-105 z-50 shadow-xl" : ""}`}
                            style={dragProvided.draggableProps.style}>
                            <TicketCard ticket={t} onClick={setSelectedTicket} />
                            {permissions.can("move_ticket_to_sprint") && <button onClick={(e) => { e.stopPropagation(); addToSprint(t.id); }}
                              className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-primary text-primary-foreground rounded p-1" title={`Add to ${viewingSprint?.name || "sprint"}`}>
                              <ArrowRight className="h-3 w-3" />
                            </button>}
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {backlogTickets.length === 0 && !snapshot.isDraggingOver && (
                      <div className="flex flex-col items-center py-12 text-center">
                        <Inbox className="h-8 w-8 text-muted-foreground/40 mb-2" />
                        <p className="text-xs text-muted-foreground">Il backlog è vuoto</p>
                      </div>
                    )}
                  </>
                )}
                {provided.placeholder}
              </div>
            </div>
          )}
        </Droppable>

        {/* Right: Sprint */}
        <Droppable droppableId="sprint">
          {(provided, snapshot) => (
            <div ref={provided.innerRef} {...provided.droppableProps}
              className={`w-full lg:w-1/2 p-4 sm:p-6 lg:overflow-y-auto scrollbar-thin transition-colors ${snapshot.isDraggingOver ? "bg-primary/5" : ""}`}>
              {/* Sprint selector + create */}
              <div className="flex items-center gap-2 mb-4">
                <Select value={viewingSprint?.id || ""} onValueChange={(id) => setSelectedSprintId(id)}>
                  <SelectTrigger className="h-8 text-xs bg-card border-border flex-1">
                    <SelectValue placeholder="Scegli lo sprint" />
                  </SelectTrigger>
                  <SelectContent>
                    {sprints.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} {s.isActive ? "(in corso)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {permissions.can("create_sprint") && (
                  <Button size="sm" variant="outline" className="h-8 text-xs gap-1 shrink-0" onClick={() => setShowCreateSprint(true)}>
                    <Plus className="h-3.5 w-3.5" /> New sprint
                  </Button>
                )}
              </div>

              {!viewingSprint ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <Inbox className="h-12 w-12 text-muted-foreground/40 mb-4" />
                  <h2 className="text-lg font-medium mb-1">Ancora nessuno sprint</h2>
                  <p className="text-sm text-muted-foreground mb-4">Create uno sprint per cominciare a pianificare.</p>
                  {permissions.can("create_sprint") && <Button className="gap-1.5" onClick={() => setShowCreateSprint(true)}>
                    <Plus className="h-4 w-4" /> Crea lo sprint
                  </Button>}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-sm font-semibold">{viewingSprint.name}</h2>
                      <p className="text-[10px] text-muted-foreground">
                        {new Date(viewingSprint.startDate).toLocaleDateString("it-IT")} — {new Date(viewingSprint.endDate).toLocaleDateString("it-IT")}
                        {viewingSprint.goal && ` · ${viewingSprint.goal}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {!viewingSprint.isActive && permissions.can("start_sprint") && (
                        <>
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => startSprint(viewingSprint.id)}>
                            <Play className="h-3 w-3" /> Start
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => { deleteSprint(viewingSprint.id); setSelectedSprintId(null); }}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                      {viewingSprint.isActive && (
                        <span className="text-[10px] bg-success/15 text-success px-2 py-0.5 rounded font-medium">In corso</span>
                      )}
                    </div>
                  </div>

                  {/* Capacity */}
                  <div className="bg-card border border-border rounded-lg p-4 mb-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Capacity del team</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 mb-3">
                      {members.map((m) => (
                        <div key={m.id} className="text-center">
                          <span className="text-[10px] text-muted-foreground block mb-1 truncate">{m.name.split(" ")[0]}</span>
                          {/* Il campo scrive sul database, e mostra quello che
                              c'è dentro. Prima era uno stato locale che non
                              salvava: si digitava, sembrava fatto, e al ricarico
                              era sparito. */}
                          <Input
                            type="number"
                            value={memberDays[m.id] ?? 10}
                            onChange={(e) => salvaGiorni(m.id, Number(e.target.value))}
                            className="h-9 sm:h-7 text-center text-xs bg-muted border-border"
                            min={0}
                            max={14}
                            disabled={!permissions.can("edit_capacity")}
                          />
                        </div>
                      ))}
                    </div>
                    {puntiPerGiorno !== null ? (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span className="font-mono">{committedPoints} / {Math.round(totalCapacity)} pt</span>
                          <span className="font-mono">{Math.round(capacityPct)}%</span>
                        </div>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all duration-300 ${capacityPct > 90 ? "bg-destructive" : capacityPct > 70 ? "bg-warning" : "bg-primary"}`}
                            style={{ width: `${capacityPct}%` }} />
                        </div>
                        <p className="text-[10px] text-muted-foreground pt-0.5">
                          {giorniTotali} giorni-persona · {puntiPerGiorno.toFixed(1)} pt al giorno,
                          misurati sugli ultimi {sprintChiusi.length} sprint chiusi
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                          {committedPoints} pt impegnati · {giorniTotali} giorni-persona
                        </div>
                        {/* Nessuna percentuale finché non c'è niente su cui
                            misurarla. Prima si usava una costante di 1,5 punti
                            per giorno scritta nel codice, e da lì uscivano la
                            barra rossa e l'avviso «troppo carico». */}
                        <p className="text-[10px] text-muted-foreground">
                          La capacity si misura sugli sprint chiusi: dopo il primo comparirà anche in
                          percentuale.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Velocity media */}
                  {sprintChiusi.length >= 2 && avgVelocity > 0 ? (
                    <div className="bg-card border border-border rounded-lg p-4 mb-4 flex items-center gap-3">
                      <TrendingUp className="h-4 w-4 text-success shrink-0" />
                      <div>
                        <span className="text-xs text-muted-foreground">
                          Velocity media (ultimi {sprintChiusi.length} sprint chiusi)
                        </span>
                        <p className="text-sm font-semibold">{avgVelocity} pt per sprint</p>
                      </div>
                      {committedPoints > avgVelocity * 1.2 && (
                        <span className="text-[10px] text-warning bg-warning/10 px-2 py-0.5 rounded ml-auto">Troppo carico</span>
                      )}
                    </div>
                  ) : (
                    <div className="bg-card border border-border rounded-lg p-4 mb-4 flex items-center gap-3">
                      <Info className="h-4 w-4 text-muted-foreground shrink-0" />
                      <p className="text-xs text-muted-foreground">Servono almeno due sprint chiusi per calcolare la velocity media.</p>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground mb-2">{sprintTickets.length} ticket{sprintTickets.length !== 1 ? "s" : ""}</div>
                  <div className="space-y-2">
                    {loading ? [1, 2].map((i) => <SkeletonCard key={i} />) : (
                      <>
                        {sprintTickets.map((t, index) => (
                          <Draggable key={t.id} draggableId={t.id} index={index}>
                            {(dragProvided, dragSnapshot) => (
                              <div ref={dragProvided.innerRef} {...dragProvided.draggableProps} {...dragProvided.dragHandleProps}
                                className={`relative ${dragSnapshot.isDragging ? "opacity-90 rotate-[1deg] scale-105 z-50 shadow-xl" : ""}`}
                                style={dragProvided.draggableProps.style}>
                                <TicketCard ticket={t} onClick={setSelectedTicket} />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {sprintTickets.length === 0 && !snapshot.isDraggingOver && (
                          <div className="border-2 border-dashed border-border/50 rounded-lg py-12 flex flex-col items-center text-center">
                            <p className="text-xs text-muted-foreground/50">Trascinate i ticket dal backlog, o usate la freccia</p>
                          </div>
                        )}
                      </>
                    )}
                    {provided.placeholder}
                  </div>
                </>
              )}
            </div>
          )}
        </Droppable>
      </div>

      {selectedTicket && <TicketDetailPanel ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />}
      <CreateTicketModal open={showCreate} onClose={() => setShowCreate(false)} />
      <CreateSprintModal open={showCreateSprint} onClose={() => setShowCreateSprint(false)} />
    </DragDropContext>
  );
}
