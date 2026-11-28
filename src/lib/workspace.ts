// Il workspace su cui gira questa installazione.
//
// Un'installazione = un team. Il database sarebbe pronto per tenerne più di
// uno (ogni tabella ha `workspace_id`, e le policy filtrano già per quello),
// ma l'applicazione ne usa uno solo, con slug 'default'.
//
// Prima questa costante era scritta a mano in TRE posti diversi:
// `use-workspace-data.ts`, `SettingsView.tsx` e il server MCP. Tre stringhe
// uguali che nessuno teneva allineate, ognuna con la sua query. Cambiarne una
// sola non avrebbe dato nessun errore: sarebbe semplicemente sparita metà
// dell'applicazione, perché con la RLS accesa un workspace che non esiste e uno
// a cui non hai accesso rispondono la stessa cosa — niente.
//
// Il quarto posto è `supabase/functions/mcp/supabase.ts`, e non può importare
// questo file: gira in Deno, fuori dal bundle del browser. È scritto lì col
// suo commento. Se un giorno cambiate lo slug, sono due file, non uno.

export const WORKSPACE_SLUG = "default";
