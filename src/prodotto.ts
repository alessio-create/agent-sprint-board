// prodotto.ts — l'identità del prodotto, in un posto solo.
//
// QUESTO È IL FILE DA RIEMPIRE PER UN CLIENTE NUOVO. Il nome che si legge in
// alto a sinistra, nelle pagine di accesso, nella vetrina, nel titolo della
// scheda del browser e nella schermata di consenso dell'agente esce tutto da
// qui.
//
// Regola dello starter: nessun componente deve avere il nome di un prodotto
// scritto dentro. Se ti tocca cercarlo altrove, è un buco dello starter —
// segnalalo invece di ricopiarlo.

export const PRODOTTO = {
  /** Il nome che si legge nella barra laterale e nelle pagine di accesso. */
  nome: "Starter Sprint Board",
  /** La sigla per il quadratino del logo e per l'icona della linguetta. */
  sigla: "S",
  /** Una riga: cos'è, detto al cliente. Titolo del browser e vetrina. */
  promessa: "Il board del team",
  /** Dove scrive chi ha bisogno di aiuto. */
  emailSupporto: "support@example.com",
  /** Chi l'ha costruito. Compare in fondo alle pagine pubbliche. */
  costruitoDa: "Alessio D'Aleo",
} as const;
