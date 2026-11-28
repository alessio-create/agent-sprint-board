import { PRODOTTO } from "@/prodotto";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Marchio } from "@/components/Marchio";

const NotFound = () => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <div className="inline-flex items-center gap-2.5 mb-8">
          <Marchio />
          <span className="font-display text-xl font-bold tracking-tight">{PRODOTTO.nome}</span>
        </div>
        <h1 className="mb-2 text-5xl font-display font-bold">404</h1>
        <p className="mb-6 text-lg text-muted-foreground">Pagina non trovata</p>
        <Link to="/">
          <Button variant="outline">Torna alla home</Button>
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
