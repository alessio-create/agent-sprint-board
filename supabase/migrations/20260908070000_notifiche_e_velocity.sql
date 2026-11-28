-- Le notifiche si possono finalmente scrivere, e la velocity smette di mentire.
--
-- Chiude la parte di database dei reperti 19 e 20.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Le notifiche mancavano della policy per scriverle
--
-- La tabella aveva una policy di lettura e una di aggiornamento, e nessuna di
-- INSERIMENTO. Quindi era impossibile crearne una — cosa che nessuno aveva
-- notato, perché l'applicazione non ci provava nemmeno: la campanella leggeva
-- solo lo stato locale, e «segna tutte come lette» non segnava niente.
--
-- Una notifica la si scrive PER UN ALTRO (assegno un ticket a te, quindi la
-- notifica è tua). Per questo il controllo è sul workspace di chi scrive, non
-- sul destinatario: chi ha un ruolo operativo può avvisare i colleghi dello
-- stesso team, e nessun altro.
create policy "Working roles can create notifications" on public.notifications
  for insert to authenticated
  with check (
    public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])
    and recipient_member_id in (
      select tm.id from public.team_members tm
      where tm.workspace_id = notifications.workspace_id and tm.is_active
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. I punti impegnati, fotografati all'avvio dello sprint
--
-- Il grafico della velocity confrontava «impegnati» e «completati», ma calcolava
-- gli impegnati dai ticket ANCORA legati allo sprint. Siccome chiudere uno
-- sprint stacca i ticket non finiti, in ogni sprint chiuso restavano solo quelli
-- fatti: le due barre uscivano SEMPRE identiche. Si leggeva come «questo team
-- centra l'impegno ogni volta», che è la bugia più lusinghiera che un grafico
-- possa raccontare.
--
-- Adesso i punti impegnati si fotografano quando lo sprint parte, e restano.
-- `null` significa «sprint mai avviato con questa versione»: il grafico lo
-- distingue da zero invece di disegnare una barra a terra.
alter table public.sprints
  add column if not exists committed_points integer;

comment on column public.sprints.committed_points is
  'Story point presenti nello sprint al momento dell''avvio. Fotografia: non si aggiorna dopo. NULL = sprint avviato prima che questa colonna esistesse.';

-- Per gli sprint gia' chiusi non si puo' ricostruire il dato: i ticket non
-- finiti sono stati staccati e non si sa piu' quali fossero. Restano a NULL, e
-- il grafico non disegna la barra «impegnati» per quelli — invece di inventarla.
