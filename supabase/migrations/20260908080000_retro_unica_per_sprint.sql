-- Una retrospettiva per sprint.
--
-- Serviva un vincolo su cui appoggiare il salvataggio: senza, riaprire la retro
-- e salvarla di nuovo avrebbe creato una seconda riga, e l'applicazione ne
-- avrebbe letta una a caso. Il modello è chiaro — uno sprint, una retro — e non
-- c'era motivo di lasciarlo implicito.
--
-- Le eventuali righe doppie già presenti si riducono tenendo la più recente:
-- oggi non ce ne sono (la retro non è mai stata scritta da nessuna parte, che è
-- il reperto 14), ma la migrazione deve reggere anche su un database dove
-- qualcuno avesse già cominciato a usarla.

delete from public.sprint_retros a
using public.sprint_retros b
where a.sprint_id = b.sprint_id
  and a.created_at < b.created_at;

alter table public.sprint_retros
  add constraint sprint_retros_sprint_id_key unique (sprint_id);
