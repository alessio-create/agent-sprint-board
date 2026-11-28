import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Lock, ArrowLeft } from "lucide-react";
import { PRODOTTO } from "@/prodotto";
import { Marchio } from "@/components/Marchio";

// Questa pagina mancava.
//
// L'email di reimpostazione della password rimanda a /reset-password da
// sempre, ma la rotta non esisteva: chi cliccava quel link finiva sulla pagina
// «non trovato» e non aveva nessun modo di rientrare. Un difetto invisibile da
// dentro, perché per vederlo bisogna dimenticarsi la password sul serio.
export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [conferma, setConferma] = useState("");
  const [loading, setLoading] = useState(false);
  const [pronto, setPronto] = useState(false);

  // Supabase legge da solo il link dell'email e apre una sessione di recupero.
  // Finché non è arrivata non ha senso mostrare il modulo: senza sessione,
  // updateUser fallirebbe e sembrerebbe colpa della password.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setPronto(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, sessione) => {
      if (sessione) setPronto(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== conferma) {
      toast.error("Le due password non coincidono");
      return;
    }
    if (password.length < 8) {
      toast.error("La password deve avere almeno 8 caratteri");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password aggiornata");
      navigate("/dashboard");
    } catch (errore) {
      toast.error(errore instanceof Error ? errore.message : "Non è stato possibile aggiornare la password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <div className="hidden lg:flex flex-col justify-between p-12 bg-primary text-primary-foreground">
        <div className="flex items-center gap-2.5">
          <Marchio className="bg-primary-foreground text-primary" />
          <span className="font-display text-xl font-bold tracking-tight">{PRODOTTO.nome}</span>
        </div>
        <div className="space-y-3">
          <h1 className="text-4xl font-display font-bold tracking-tight">Scegliete una password nuova.</h1>
          <p className="text-base text-primary-foreground/80 max-w-md">
            Da qui rientrate subito, senza aspettare un'altra email.
          </p>
        </div>
        <p className="text-xs text-primary-foreground/60">
          © {new Date().getFullYear()} {PRODOTTO.nome}
        </p>
      </div>

      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Nuova password</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {pronto
                ? "Scrivetela due volte, per sicurezza."
                : "Aprite questa pagina dal link che vi è arrivato via email."}
            </p>
          </div>

          {pronto && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password" className="text-xs text-muted-foreground">
                  Nuova password
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9 h-11 bg-card border-border"
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="conferma" className="text-xs text-muted-foreground">
                  Ripetetela
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="conferma"
                    type="password"
                    value={conferma}
                    onChange={(e) => setConferma(e.target.value)}
                    className="pl-9 h-11 bg-card border-border"
                    required
                  />
                </div>
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading}>
                {loading ? "Salvataggio…" : "Salva la password"}
              </Button>
            </form>
          )}

          <Link to="/login" className="flex items-center justify-center gap-2 text-sm text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Torna all'accesso
          </Link>
        </div>
      </div>
    </div>
  );
}
