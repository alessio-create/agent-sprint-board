import { PRODOTTO } from "@/prodotto";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, ArrowLeft } from "lucide-react";
import { Marchio } from "@/components/Marchio";

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await resetPassword(email);
      setSent(true);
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
          <h1 className="text-4xl font-display font-bold tracking-tight">Si rientra in un click.</h1>
          <p className="text-base text-primary-foreground/80 max-w-md">
            Vi mandiamo un link sicuro per scegliere una password nuova e rientrare.
          </p>
        </div>
        <p className="text-xs text-primary-foreground/60">© {new Date().getFullYear()} {PRODOTTO.nome}</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              {sent ? "Guardate la posta" : "Reimpostate la password"}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {sent ? "Vi abbiamo mandato il link" : "Scrivete la vostra email e vi mandiamo il link"}
            </p>
          </div>


        {!sent ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-xs text-muted-foreground">Email</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input id="email" type="email" placeholder="nome@azienda.it" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9 h-11 bg-card border-border" required />
              </div>
            </div>
            <Button type="submit" className="w-full h-11" disabled={loading}>
              {loading ? "Mando…" : "Manda il link"}
            </Button>
          </form>
        ) : (
          <div className="text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-success/15 flex items-center justify-center mx-auto">
              <Mail className="h-6 w-6 text-success" />
            </div>
            <p className="text-sm text-muted-foreground">
              Abbiamo mandato il link a <strong className="text-foreground">{email}</strong>
            </p>
          </div>
        )}

        <Link to="/login" className="flex items-center justify-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Torna all'accesso
        </Link>
        </div>
      </div>
    </div>

  );
}
