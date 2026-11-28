import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User as SupabaseUser } from "@supabase/supabase-js";

interface User {
  id: string;
  email: string;
  name?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

function mapUser(u: SupabaseUser): User {
  return {
    id: u.id,
    email: u.email ?? "",
    name: u.user_metadata?.full_name || u.user_metadata?.name || u.email?.split("@")[0],
  };
}

/**
 * Il messaggio che legge una persona, non quello che ha detto la rete.
 *
 * PERCHÉ ESISTE. Le pagine di accesso mostravano `err.message` così com'era.
 * Quando il database non risponde — progetto Supabase in PAUSA (i piani
 * gratuiti si fermano da soli dopo qualche giorno senza traffico), riferimento
 * sbagliato nel `.env`, connessione caduta — il browser alza un
 * «Failed to fetch»: due parole in inglese, dentro un prodotto tutto in
 * italiano, che non dicono né cos'è successo né a chi rivolgersi. Il team
 * conclude «il board è rotto» e scrive a voi.
 *
 * Non è un caso di laboratorio: è il primo che incontra un cliente che non
 * apre il board per una settimana.
 */
export function messaggioDiAccesso(err: unknown): string {
  const grezzo = err instanceof Error ? err.message : String(err ?? "");
  const m = grezzo.toLowerCase();

  // Il livello rete: la richiesta non è mai arrivata a Supabase.
  if (/failed to fetch|networkerror|load failed|err_name_not_resolved|fetch failed/.test(m)) {
    return "Il database non risponde. Se il board è fermo da qualche giorno il progetto Supabase potrebbe essersi messo in pausa da solo: si riattiva dal pannello Supabase. Altrimenti controllate la connessione.";
  }
  if (/invalid login credentials/.test(m)) return "Email o password non corretti.";
  if (/email not confirmed/.test(m)) return "L'indirizzo non è ancora confermato: aprite il link che vi è arrivato via email.";
  if (/user already registered/.test(m)) return "Esiste già un account con questo indirizzo: entrate invece di registrarvi.";
  if (/rate limit|too many requests/.test(m)) return "Troppi tentativi di fila. Aspettate un minuto e riprovate.";
  if (/signups not allowed|signup is disabled/.test(m)) return "Le registrazioni sono chiuse su questo board: chiedete un invito a chi lo amministra.";
  if (/provider is not enabled|unsupported provider/.test(m)) return "Quel modo di entrare non è attivo su questo board.";

  return grezzo || "Non è stato possibile entrare.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const syncSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!mounted) return;
      setUser(session?.user ? mapUser(session.user) : null);
      setLoading(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        setUser(mapUser(session.user));
      } else {
        setUser(null);
      }
    });

    syncSession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signUp = async (email: string, password: string, name?: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, resetPassword }}>
      {children}
    </AuthContext.Provider>
  );
}
