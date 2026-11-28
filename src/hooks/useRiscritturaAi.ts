import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// La riscrittura AI dei ticket c'è, in questa installazione?
//
// Serve perché il bottone «Riscrivi con l'AI» non deve comparire quando la
// funzione non è configurata: un bottone che al primo clic dice «non
// configurato» è esattamente il tipo di bottone finto che questo prodotto non
// deve avere. Alla consegna la chiave NON si imposta — si accende dopo,
// insieme al cliente.
//
// La domanda si fa una volta per sessione: la risposta è la stessa finché
// qualcuno non cambia i segreti, e non vale una richiesta per ogni modale che
// si apre.
let risposta: Promise<boolean> | null = null;

function chiedi(): Promise<boolean> {
  if (!risposta) {
    // Corpo vuoto: la funzione lo riconosce come «esisti?» e non consuma
    // niente. Senza chiave risponde 501, e supabase-js lo consegna come error.
    risposta = supabase.functions
      .invoke("enhance-ticket", { body: {} })
      .then(({ data, error }) => {
        if (error) return false;
        return data?.configurato === true;
      })
      // Se la rete cade si dice di no: meglio un bottone in meno di un bottone
      // che non funziona.
      .catch(() => false);
  }
  return risposta;
}

export function useRiscritturaAi(): boolean {
  const [disponibile, setDisponibile] = useState(false);
  useEffect(() => {
    let vivo = true;
    chiedi().then((v) => {
      if (vivo) setDisponibile(v);
    });
    return () => {
      vivo = false;
    };
  }, []);
  return disponibile;
}
