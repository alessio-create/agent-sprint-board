import { WORKSPACE_SLUG } from "@/lib/workspace";
import { useEffect, useMemo, useState } from "react";
import { MemberAvatar } from "./TicketBadges";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Pencil, Trash2, UserPlus, ShieldCheck } from "lucide-react";
import { PLATFORM_ROLE_LABELS, PLATFORM_ROLES, PlatformRole, TeamMember } from "@/lib/types";
import { actionPermissionRows, pageAccessMap, pageLabels, roleDescriptions } from "@/lib/permissions";
import { usePermissions } from "@/hooks/use-permissions";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Workspace = { id: string };
type TeamMemberRow = {
  id: string;
  name: string;
  avatar: string;
  email: string | null;
  job_title: string | null;
  available_days: number;
};
type UserRoleRow = { team_member_id: string | null; role: PlatformRole };
type EditableMember = TeamMember & { workspaceId?: string };

const rolePriority: Record<PlatformRole, number> = {
  admin: 5,
  product_owner: 4,
  developer: 3,
  qa_tester: 2,
  viewer: 1,
};

function initialsFor(name: string) {
  return name.trim().split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2) || "TM";
}

function highestRole(roles: PlatformRole[]): PlatformRole {
  return [...roles].sort((a, b) => rolePriority[b] - rolePriority[a])[0] || "viewer";
}

export function SettingsView() {
  const permissions = usePermissions();
  const canManageMembers = permissions.can("manage_members");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editingMember, setEditingMember] = useState<EditableMember | null>(null);
  // Il ruolo com'era quando si e aperta la scheda: serve a NON toccare
  // `user_roles` se nessuno l'ha cambiato. Vedi handleEditSave.
  const [ruoloOriginale, setRuoloOriginale] = useState<string | null>(null);
  const [needsAdmin, setNeedsAdmin] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState("");
  const [newPlatformRole, setNewPlatformRole] = useState<PlatformRole>("developer");
  const [newDays, setNewDays] = useState(10);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});

  // Le impostazioni dello sprint.
  //
  // Erano due tendine con `defaultValue` e nessun gestore: si potevano
  // cambiare, non succedeva niente, e al ricarico tornavano al valore di
  // prima. Un interruttore che non salva è peggio di un interruttore che non
  // c'è, perché fa credere di aver deciso qualcosa. La tabella
  // `workspace_settings` esisteva già, vuota di senso.
  const [durataSprint, setDurataSprint] = useState("2");
  const [scalaPunti, setScalaPunti] = useState("fibonacci");
  const [salvandoImpostazioni, setSalvandoImpostazioni] = useState(false);

  const loadMembers = useMemo(() => async () => {
    setMembersLoading(true);
    try {
      const { data: workspace, error: workspaceError } = await supabase
        .from("workspaces")
        .select("id")
        .eq("slug", WORKSPACE_SLUG)
        .single<Workspace>();

      if (workspaceError || !workspace) throw workspaceError || new Error("Team non trovato");
      setWorkspaceId(workspace.id);

      const { data: memberRows, error: membersError } = await supabase
        .from("team_members")
        .select("id,name,avatar,email,job_title,available_days")
        .eq("workspace_id", workspace.id)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .returns<TeamMemberRow[]>();

      if (membersError) throw membersError;

      const memberIds = (memberRows || []).map((member) => member.id);
      const { data: roleRows, error: rolesError } = memberIds.length
        ? await supabase
            .from("user_roles")
            .select("team_member_id,role")
            .eq("workspace_id", workspace.id)
            .in("team_member_id", memberIds)
            .returns<UserRoleRow[]>()
        : { data: [], error: null };

      if (rolesError) throw rolesError;

      const rolesByMember = (roleRows || []).reduce<Record<string, PlatformRole[]>>((acc, row) => {
        if (!row.team_member_id) return acc;
        acc[row.team_member_id] = [...(acc[row.team_member_id] || []), row.role];
        return acc;
      }, {});

      setMembers((memberRows || []).map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email || undefined,
        avatar: member.avatar,
        role: member.job_title || undefined,
        platformRole: highestRole(rolesByMember[member.id] || []),
        availableDays: member.available_days,
      })));
    } catch (error) {
      console.error("Non riesco a caricare il team", error);
      toast.error("Non riesco a caricare il team");
      setMembers([]);
    } finally {
      setMembersLoading(false);
    }
  }, []);

  const checkAdminNeeded = useMemo(() => async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC non ancora nei tipi generati
      const { data, error } = await (supabase as any).rpc("default_workspace_needs_admin");
      if (error) throw error;
      setNeedsAdmin(Boolean(data));
    } catch (error) {
      console.error("Non riesco a verificare chi è amministratore", error);
      setNeedsAdmin(false);
    }
  }, []);

  useEffect(() => {
    loadMembers();
    checkAdminNeeded();
  }, [loadMembers, checkAdminNeeded]);

  // Le impostazioni si leggono quando si conosce il workspace, non prima.
  useEffect(() => {
    if (!workspaceId) return;
    let annullato = false;
    (async () => {
      const { data, error } = await supabase
        .from("workspace_settings")
        .select("sprint_duration_weeks,story_point_scale")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (annullato || error || !data) return;
      const riga = data as { sprint_duration_weeks: number; story_point_scale: string };
      setDurataSprint(String(riga.sprint_duration_weeks));
      setScalaPunti(riga.story_point_scale);
    })();
    return () => {
      annullato = true;
    };
  }, [workspaceId]);

  const salvaImpostazioni = async (campi: { sprint_duration_weeks?: number; story_point_scale?: string }) => {
    if (!workspaceId) return;
    setSalvandoImpostazioni(true);
    try {
      const { error } = await supabase
        .from("workspace_settings")
        .update(campi)
        .eq("workspace_id", workspaceId);
      if (error) throw error;
      toast.success("Impostazioni salvate");
    } catch (errore) {
      // Si rilegge invece di lasciare a schermo un valore che non è stato
      // scritto: altrimenti la schermata mentirebbe fino al prossimo ricarico.
      toast.error(errore instanceof Error ? errore.message : "Non è stato possibile salvare");
      const { data } = await supabase
        .from("workspace_settings")
        .select("sprint_duration_weeks,story_point_scale")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (data) {
        const riga = data as { sprint_duration_weeks: number; story_point_scale: string };
        setDurataSprint(String(riga.sprint_duration_weeks));
        setScalaPunti(riga.story_point_scale);
      }
    } finally {
      setSalvandoImpostazioni(false);
    }
  };

  const handleClaimAdmin = async () => {
    setClaiming(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC non ancora nei tipi generati
      const { error } = await (supabase as any).rpc("claim_workspace_admin", { _display_name: null });
      if (error) throw error;
      toast.success("Adesso siete amministratore");
      window.location.reload();
    } catch (error) {
      console.error("Non riesco a nominarvi amministratore", error);
      toast.error(error instanceof Error ? error.message : "Non riesco a nominarvi amministratore");
      setClaiming(false);
      checkAdminNeeded();
    }
  };


  const validateAdd = (): boolean => {
    const errs: Record<string, string> = {};
    if (!newName.trim()) errs.name = "Il nome è obbligatorio";
    else if (newName.trim().length < 2) errs.name = "Il nome deve avere almeno 2 caratteri";
    if (newEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) errs.email = "Scrivete un indirizzo email valido";
    if (newDays < 1 || newDays > 14 || !Number.isInteger(newDays)) errs.days = "Da 1 a 14";
    setAddErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleAddMember = async () => {
    if (!validateAdd() || !canManageMembers || !workspaceId) return;
    const name = newName.trim();
    const email = newEmail.trim().toLowerCase();
    const avatar = initialsFor(name);

    try {
      const { data: member, error: memberError } = await supabase
        .from("team_members")
        .insert({
          workspace_id: workspaceId,
          name,
          email: email || null,
          avatar,
          job_title: newRole.trim() || "Sviluppatore",
          available_days: newDays,
        })
        .select("id")
        .single<{ id: string }>();

      if (memberError || !member) throw memberError || new Error("La persona non è stata creata");

      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ workspace_id: workspaceId, team_member_id: member.id, role: newPlatformRole });

      if (roleError) throw roleError;

      toast.success(`${name} fa parte del team.`);
      setNewName(""); setNewEmail(""); setNewRole(""); setNewPlatformRole("developer"); setNewDays(10); setAddErrors({});
      setShowAdd(false);
      loadMembers();
    } catch (error) {
      console.error("Non riesco ad aggiungere la persona", error);
      toast.error("Non riesco ad aggiungere la persona");
    }
  };

  const handleEditSave = async () => {
    if (!editingMember || !editingMember.name.trim() || !canManageMembers || !workspaceId) return;

    try {
      const { error: memberError } = await supabase
        .from("team_members")
        .update({
          name: editingMember.name.trim(),
          email: editingMember.email?.trim().toLowerCase() || null,
          job_title: editingMember.role || null,
          available_days: editingMember.availableDays || 10,
          avatar: initialsFor(editingMember.name),
        })
        .eq("id", editingMember.id)
        .eq("workspace_id", workspaceId);

      if (memberError) throw memberError;

      // ⚠️ Si tocca `user_roles` SOLO se il ruolo e davvero cambiato.
      //
      // Queste sono tre scritture separate, non una transazione. Se il membro
      // modificato era l'UNICO amministratore, la cancellazione qui sotto
      // sbatteva contro il trigger `ultimo_amministratore` — ma l'aggiornamento
      // del nome era gia passato. Risultato: un messaggio rosso che diceva «non
      // riesco ad aggiornare la persona» mentre meta era gia aggiornata, e
      // l'elenco che continuava a mostrare il valore vecchio finche non si
      // ricaricava. Cioe lo schermo affermava il contrario di quello che era
      // finito nel database.
      //
      // Saltarle quando il ruolo non cambia chiude il caso piu comune, che e
      // anche l'unico in cui il solo amministratore restava bloccato.
      if ((editingMember.platformRole || "developer") !== ruoloOriginale) {
        const { error: deleteRoleError } = await supabase
          .from("user_roles")
          .delete()
          .eq("workspace_id", workspaceId)
          .eq("team_member_id", editingMember.id);

        if (deleteRoleError) throw deleteRoleError;

        const { error: roleError } = await supabase
          .from("user_roles")
          .insert({ workspace_id: workspaceId, team_member_id: editingMember.id, role: editingMember.platformRole || "developer" });

        if (roleError) throw roleError;
      }

      toast.success("Persona aggiornata");
      setEditingMember(null);
      loadMembers();
    } catch (error) {
      console.error("Non riesco ad aggiornare la persona", error);
      // Ricarica sempre: parte della modifica puo essere passata, e l'elenco
      // deve mostrare quello che c'e nel database, non quello che speravamo.
      loadMembers();
      toast.error(
        error instanceof Error && /ultimo amministratore/i.test(error.message)
          ? "E l'ultimo amministratore: il nome e cambiato, il ruolo no. Nominatene un altro prima."
          : "Non riesco ad aggiornare la persona. L'elenco qui sopra e stato ricaricato: guardate cosa e passato davvero.",
      );
    }
  };

  /**
   * Si DISATTIVA, non si cancella.
   *
   * Prima era una cancellazione vera, e cancellare una persona porta con sé
   * l'attribuzione di tutto quello che ha scritto: i suoi commenti restano ma
   * senza autore, e le sue righe di diario pure. Su un board che serve a
   * ricostruire chi ha fatto cosa, è la cosa peggiore da perdere.
   *
   * `is_active = false` la toglie dagli elenchi, dai filtri e dalle
   * assegnazioni — tutte le query lo filtrano già — e dal 08/09/2026 le toglie
   * anche i permessi di scrittura (`has_role` controlla `is_active`). Il suo
   * passato però resta leggibile.
   *
   * I ruoli si tolgono comunque: una persona disattivata non deve restare
   * amministratore. Se è l'ultima, il database lo impedisce.
   */
  const handleRemoveMember = async (member: TeamMember) => {
    if (!canManageMembers || !workspaceId) return;

    try {
      const { error: roleError } = await supabase
        .from("user_roles")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("team_member_id", member.id);

      if (roleError) throw roleError;

      const { error: memberError } = await supabase
        .from("team_members")
        .update({ is_active: false })
        .eq("id", member.id)
        .eq("workspace_id", workspaceId);

      if (memberError) throw memberError;

      toast.success(`${member.name} non fa più parte del team. Quello che ha scritto resta.`);
      loadMembers();
    } catch (error) {
      console.error("Non riesco a disattivare la persona", error);
      toast.error(
        error instanceof Error && /ultimo amministratore/i.test(error.message)
          ? "È l'ultimo amministratore: nominatene un altro prima."
          : "Non riesco a disattivare la persona",
      );
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl space-y-6">
      <div>
        <h1 className="text-lg font-display font-bold">Impostazioni</h1>
        <p className="text-sm text-muted-foreground mt-1">Gestite il team e guardate cosa può fare ogni ruolo.</p>
      </div>

      {needsAdmin && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
              <div>
                <h2 className="text-sm font-semibold">Nessun amministratore</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  This workspace has no admin. Assign yourself as admin to get full control — you can then invite teammates and set their roles. Only the first person can claim it.
                </p>
              </div>
            </div>
            <Button size="sm" className="h-8 shrink-0 text-xs" disabled={claiming} onClick={handleClaimAdmin}>
              {claiming ? "Assigning…" : "Nominami amministratore"}
            </Button>
          </div>
        </div>
      )}



      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between mb-4 gap-3">
          <div>
            <h2 className="text-sm font-semibold">Persone del team</h2>
            <p className="text-xs text-muted-foreground mt-1">I ruoli arrivano dal database, non da questa schermata.</p>
          </div>
          {canManageMembers && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowAdd(true)}>
              <UserPlus className="h-3.5 w-3.5" /> Aggiungi
            </Button>
          )}
        </div>
        <div className="space-y-3">
          {membersLoading ? (
            <div className="py-6 text-sm text-muted-foreground">Carico il team…</div>
          ) : members.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">Nessuna persona nel team.</div>
          ) : members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 py-2 border-b border-border last:border-0 group">
              <MemberAvatar name={m.name} avatar={m.avatar} size="md" />
              <div className="flex-1 min-w-0">
                <span className="font-medium text-sm block">{m.name}</span>
                <span className="text-[10px] text-muted-foreground block truncate">
                  {PLATFORM_ROLE_LABELS[m.platformRole || "viewer"]}{m.role ? ` · ${m.role}` : ""}{m.email ? ` · ${m.email}` : ""}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">{m.availableDays} days/sprint</span>
              {canManageMembers && (
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditingMember({ ...m }); setRuoloOriginale(m.platformRole || "developer"); }} aria-label={`Edit ${m.name}`}>
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => handleRemoveMember(m)} aria-label={`Remove ${m.name}`}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Cosa fa ogni ruolo</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          {PLATFORM_ROLES.map((role) => (
            <div key={role} className="rounded-lg border border-border bg-muted/20 p-3">
              <h3 className="text-xs font-semibold">{PLATFORM_ROLE_LABELS[role]}</h3>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{roleDescriptions[role]}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-5 overflow-hidden">
        <h2 className="text-sm font-semibold mb-1">Chi vede quale schermata</h2>
        <p className="text-xs text-muted-foreground mb-4">Quali schermate vede ogni ruolo, e se può modificarle o solo guardarle.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-3 text-left font-medium">Schermata</th>
                {PLATFORM_ROLES.map((role) => <th key={role} className="px-3 py-2 text-left font-medium">{PLATFORM_ROLE_LABELS[role]}</th>)}
              </tr>
            </thead>
            <tbody>
              {Object.entries(pageAccessMap).map(([page, access]) => (
                <tr key={page} className="border-b border-border/70 last:border-0">
                  <td className="py-2 pr-3 font-medium">{pageLabels[page as keyof typeof pageLabels]}</td>
                  {PLATFORM_ROLES.map((role) => (
                    <td key={role} className="px-3 py-2 text-muted-foreground">{access[role]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-5 overflow-hidden">
        <h2 className="text-sm font-semibold mb-1">Chi può fare cosa</h2>
        <p className="text-xs text-muted-foreground mb-4">Il permesso di ogni ruolo, azione per azione: modifiche, cancellazioni, sprint, collaudo UAT, commenti e gestione delle persone.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="w-64 py-2 pr-3 text-left font-medium">Azione</th>
                {PLATFORM_ROLES.map((role) => <th key={role} className="px-3 py-2 text-left font-medium">{PLATFORM_ROLE_LABELS[role]}</th>)}
              </tr>
            </thead>
            <tbody>
              {actionPermissionRows.map((row) => (
                <tr key={row.action} className="border-b border-border/70 last:border-0">
                  <td className="py-2 pr-3 font-medium">{row.action}</td>
                  {PLATFORM_ROLES.map((role) => (
                    <td key={role} className="px-3 py-2 text-muted-foreground">{row.permissions[role]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg p-5">
        <h2 className="text-sm font-semibold mb-4">Impostazioni dello sprint</h2>
        <div className="space-y-4 max-w-2xl">
          <div>
            <Label className="text-xs text-muted-foreground">Durata dello sprint</Label>
            <Select
              value={durataSprint}
              disabled={salvandoImpostazioni}
              onValueChange={(v) => {
                setDurataSprint(v);
                salvaImpostazioni({ sprint_duration_weeks: Number(v) });
              }}
            >
              <SelectTrigger className="mt-1 bg-muted border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 settimana</SelectItem>
                <SelectItem value="2">2 settimane</SelectItem>
                <SelectItem value="3">3 settimane</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Scala degli story point</Label>
            <Select
              value={scalaPunti}
              disabled={salvandoImpostazioni}
              onValueChange={(v) => {
                setScalaPunti(v);
                salvaImpostazioni({ story_point_scale: v });
              }}
            >
              <SelectTrigger className="mt-1 bg-muted border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="fibonacci">Fibonacci (1, 2, 3, 5, 8, 13)</SelectItem>
                <SelectItem value="linear">Lineare (1, 2, 3, 4, 5)</SelectItem>
                <SelectItem value="tshirt">Taglie (XS, S, M, L, XL)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-sm bg-card border-border" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Aggiungi una persona</DialogTitle></DialogHeader>
          <div className="space-y-3 mt-2">
            <div>
              <Label className="text-xs text-muted-foreground">Nome *</Label>
              <Input value={newName} onChange={(e) => { setNewName(e.target.value); if (addErrors.name) setAddErrors((p) => ({ ...p, name: "" })); }}
                placeholder="Nome e cognome" className={`mt-1 bg-muted border-border ${addErrors.name ? "border-destructive" : ""}`} autoFocus />
              {addErrors.name && <p className="text-[11px] text-destructive mt-1">{addErrors.name}</p>}
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Email</Label>
              <Input value={newEmail} onChange={(e) => { setNewEmail(e.target.value); if (addErrors.email) setAddErrors((p) => ({ ...p, email: "" })); }} placeholder="nome@azienda.it" className={`mt-1 bg-muted border-border ${addErrors.email ? "border-destructive" : ""}`} />
              {addErrors.email && <p className="text-[11px] text-destructive mt-1">{addErrors.email}</p>}
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Role</Label>
              <Input value={newRole} onChange={(e) => setNewRole(e.target.value)} placeholder="es. Responsabile frontend" className="mt-1 bg-muted border-border" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Ruolo</Label>
              <Select value={newPlatformRole} onValueChange={(value) => setNewPlatformRole(value as PlatformRole)}>
                <SelectTrigger className="mt-1 bg-muted border-border"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PLATFORM_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>{PLATFORM_ROLE_LABELS[role]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Available days/sprint *</Label>
              <Input type="number" value={newDays} onChange={(e) => setNewDays(Number(e.target.value))}
                className={`mt-1 bg-muted border-border ${addErrors.days ? "border-destructive" : ""}`} min={1} max={14} />
              {addErrors.days && <p className="text-[11px] text-destructive mt-1">{addErrors.days}</p>}
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button variant="ghost" onClick={() => setShowAdd(false)}>Annulla</Button>
            <Button onClick={handleAddMember}>Aggiungi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingMember} onOpenChange={() => setEditingMember(null)}>
        <DialogContent className="max-w-sm bg-card border-border" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Modifica la persona</DialogTitle></DialogHeader>
          {editingMember && (
            <div className="space-y-3 mt-2">
              <div>
                <Label className="text-xs text-muted-foreground">Nome</Label>
                <Input value={editingMember.name} onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })} className="mt-1 bg-muted border-border" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Email</Label>
                <Input value={editingMember.email || ""} onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })} className="mt-1 bg-muted border-border" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Role</Label>
                <Input value={editingMember.role || ""} onChange={(e) => setEditingMember({ ...editingMember, role: e.target.value })} className="mt-1 bg-muted border-border" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Ruolo</Label>
                <Select value={editingMember.platformRole || "developer"} onValueChange={(value) => setEditingMember({ ...editingMember, platformRole: value as PlatformRole })}>
                  <SelectTrigger className="mt-1 bg-muted border-border"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PLATFORM_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>{PLATFORM_ROLE_LABELS[role]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Available days/sprint</Label>
                <Input type="number" value={editingMember.availableDays || 10} onChange={(e) => setEditingMember({ ...editingMember, availableDays: Number(e.target.value) })} className="mt-1 bg-muted border-border" min={1} max={14} />
              </div>
            </div>
          )}
          <DialogFooter className="mt-4">
            <Button variant="ghost" onClick={() => setEditingMember(null)}>Annulla</Button>
            <Button onClick={handleEditSave}>Salva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
