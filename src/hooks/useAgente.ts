import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

/**
 * Il collegamento dell'agente, per la persona collegata.
 *
 * Una riga per utente: la RLS fa in modo che ognuno veda e governi solo la
 * propria, quindi qui non si filtra per `user_id` — filtrarlo di nuovo nel
 * client darebbe l'illusione che sia il client a proteggere il dato.
 */
export interface Collegamento {
  user_id: string;
  attivo: boolean;
  attivato_at: string;
  ultimo_uso_at: string | null;
}

export function useCollegamentoAgente() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["agente-collegamento"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agente_collegamento")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      return (data as Collegamento | null) ?? null;
    },
  });
}

/** Accende il collegamento (o lo riaccende se era stato spento). */
export function useAttivaAgente() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Nessuna sessione");
      const { data, error } = await supabase
        .from("agente_collegamento")
        .upsert(
          { user_id: user.id, attivo: true, attivato_at: new Date().toISOString() },
          { onConflict: "user_id" },
        )
        .select()
        .single();
      if (error) throw error;
      return data as Collegamento;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agente-collegamento"] }),
  });
}

/**
 * Spegne il collegamento, e lo REVOCA davvero.
 *
 * Perché non basta spegnere l'interruttore. Il token che l'agente ha in mano è
 * un token Supabase pieno — è esattamente per questo che la RLS funziona coi
 * suoi permessi. L'interruttore però viene controllato solo DENTRO gli strumenti
 * MCP: un agente che smettesse di passare da lì e chiamasse direttamente le API
 * del database continuerebbe a leggere e scrivere tutto il board, a tempo
 * indeterminato. Per un po' questa scheda ha detto «gli agenti già collegati
 * smettono di lavorare», e non era vero.
 *
 * Supabase non espone la revoca delle singole autorizzazioni OAuth (verificato
 * l'8/09/2026: `/oauth/authorizations`, `/oauth/consents` → 404). Espone però
 * la disconnessione delle ALTRE sessioni, ed è quella che serve: la sessione
 * dell'agente è un'altra sessione. `scope: "others"` la chiude e lascia viva
 * quella di chi sta cliccando — verificato: l'altra non rinnova più, questa sì.
 *
 * Resta un limite, ed è scritto nell'interfaccia invece che nascosto: un access
 * token già emesso vive fino alla scadenza (un'ora). Dopo, senza refresh token,
 * l'agente è fuori.
 *
 * La riga non si cancella: si conserva quando era stato acceso e quando è stato
 * usato l'ultima volta, che è l'informazione che serve se un giorno bisogna
 * capire cosa è successo.
 */
export function useDisattivaAgente() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Nessuna sessione");

      // Prima l'interruttore, poi la revoca. In quest'ordine: se la revoca
      // fallisce, il collegamento è comunque spento e gli strumenti MCP
      // rifiutano. Al contrario resterebbe acceso un agente già revocato.
      const { error } = await supabase
        .from("agente_collegamento")
        .update({ attivo: false })
        .eq("user_id", user.id);
      if (error) throw error;

      const { error: erroreRevoca } = await supabase.auth.signOut({ scope: "others" });
      if (erroreRevoca) throw erroreRevoca;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agente-collegamento"] }),
  });
}
