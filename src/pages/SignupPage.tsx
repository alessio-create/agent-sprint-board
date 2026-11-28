import { PRODOTTO } from "@/prodotto";
import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, messaggioDiAccesso } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, Lock, User, LayoutDashboard, TrendingUp, Sparkles } from "lucide-react";
import heroBg from "@/assets/hero-bg.jpg";
import { toast } from "sonner";
import { Marchio } from "@/components/Marchio";

export default function SignupPage() {
  const { signUp, user, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rawNext = params.get("next");
  const next = rawNext && /^\/(?!\/)/.test(rawNext) ? rawNext : "/dashboard";

  useEffect(() => {
    if (!loading && user) {
      navigate(next, { replace: true });
    }
  }, [user, loading, navigate, next]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Il nome è obbligatorio";
    else if (name.trim().length < 2) errs.name = "Il nome deve avere almeno 2 caratteri";
    if (!email.trim()) errs.email = "L'email è obbligatoria";
    else if (!/\S+@\S+\.\S+/.test(email)) errs.email = "Controllate l'indirizzo email";
    if (!password) errs.password = "La password è obbligatoria";
    else if (password.length < 8) errs.password = "La password deve avere almeno 8 caratteri";
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    setError("");
    try {
      await signUp(email, password, name);
      toast.success("Vi abbiamo mandato un'email per confermare l'account: apritela prima di entrare.");
      navigate(rawNext ? `/login?next=${encodeURIComponent(next)}` : "/login");
    } catch (err) {
      setError(messaggioDiAccesso(err));
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <div className="hidden lg:flex relative flex-col justify-between p-12 text-white overflow-hidden">
        {/* Cinematic background */}
        <div
          className="absolute inset-0 bg-cover bg-center animate-[heroZoom_24s_ease-in-out_infinite_alternate]"
          style={{ backgroundImage: `url(${heroBg})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/70 to-black" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_40%,transparent_20%,black_95%)]" />
        <div
          className="absolute inset-0 opacity-[0.06] mix-blend-overlay pointer-events-none"
          style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.5'/></svg>\")" }}
        />

        {/* Top: brand */}
        <div className="relative z-10 flex items-center gap-2.5 opacity-0 animate-[fadeDown_0.7s_ease-out_forwards]">
          <Marchio />
          <span className="font-display text-lg font-bold tracking-tight">{PRODOTTO.nome}</span>
        </div>

        {/* Middle: headline + feature pills */}
        <div className="relative z-10 space-y-8 max-w-md">
          <div className="space-y-4 opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.1s_forwards]">
            <h1 className="text-5xl font-display font-bold tracking-[-0.03em] leading-[1.02]">
              Start shipping<br />faster.
            </h1>
            <p className="text-base text-white/65 font-light leading-relaxed max-w-sm">
              Entrate nel board del vostro team: pianificare, seguire e consegnare, in un posto solo.
            </p>
          </div>

          <div className="space-y-2.5 opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.35s_forwards]">
            {[
              { icon: LayoutDashboard, label: "Board a colonne, backlog ed epiche" },
              { icon: TrendingUp, label: "Burndown e velocity, misurati sul lavoro vero" },
              { icon: Sparkles, label: "Il vostro agente di codice lavora qui dentro" },
            ].map((f) => (
              <div key={f.label} className="flex items-center gap-3 text-sm text-white/75">
                <div className="h-7 w-7 rounded-md bg-white/10 border border-white/10 flex items-center justify-center backdrop-blur-sm">
                  <f.icon className="h-3.5 w-3.5" />
                </div>
                {f.label}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom: meta */}
        <div className="relative z-10 flex items-center justify-between text-xs text-white/50 opacity-0 animate-[heroRise_1s_cubic-bezier(0.16,1,0.3,1)_0.55s_forwards]">
          <p>© {new Date().getFullYear()} {PRODOTTO.nome}</p>
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
            Tutto funziona
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Create il vostro account</h2>
            <p className="text-sm text-muted-foreground mt-1">Ci vuole un minuto</p>
          </div>



        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <p className="text-sm text-destructive text-center bg-destructive/10 rounded-lg py-2">{error}</p>}

          <div className="space-y-2">
            <Label htmlFor="name" className="text-xs text-muted-foreground">Nome e cognome</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="name" placeholder="Mario Rossi" value={name}
                onChange={(e) => { setName(e.target.value); if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: "" })); }}
                className={`pl-9 h-11 bg-card border-border ${fieldErrors.name ? "border-destructive" : ""}`}
                aria-invalid={!!fieldErrors.name} />
            </div>
            {fieldErrors.name && <p className="text-[11px] text-destructive">{fieldErrors.name}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email" className="text-xs text-muted-foreground">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="email" type="email" placeholder="nome@azienda.it" value={email}
                onChange={(e) => { setEmail(e.target.value); if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" })); }}
                className={`pl-9 h-11 bg-card border-border ${fieldErrors.email ? "border-destructive" : ""}`}
                aria-invalid={!!fieldErrors.email} />
            </div>
            {fieldErrors.email && <p className="text-[11px] text-destructive">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-xs text-muted-foreground">Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="password" type="password" placeholder="8+ characters" value={password}
                onChange={(e) => { setPassword(e.target.value); if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: "" })); }}
                className={`pl-9 h-11 bg-card border-border ${fieldErrors.password ? "border-destructive" : ""}`}
                aria-invalid={!!fieldErrors.password} />
            </div>
            {fieldErrors.password && <p className="text-[11px] text-destructive">{fieldErrors.password}</p>}
          </div>

          <Button type="submit" className="w-full h-11" disabled={submitting}>
            {submitting ? "Creo l'account…" : "Crea l'account"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Avete già un account?{" "}
          <Link to={rawNext ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="text-primary hover:underline font-medium">Entrate</Link>
        </p>
        </div>
      </div>
    </div>

  );
}
