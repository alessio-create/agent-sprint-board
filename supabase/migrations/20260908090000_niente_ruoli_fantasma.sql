-- Un ruolo senza persona murava il board per sempre.
--
-- COSA SUCCEDEVA. `user_roles.user_id`, `profiles.user_id` e
-- `team_members.user_id` puntavano ad `auth.users` senza nessun vincolo: era una
-- promessa scritta nel nome della colonna e in nessun altro posto. Cancellare un
-- utente — dal pannello Supabase, quando un collega se ne va — lasciava la sua
-- riga di ruolo lì, orfana.
--
-- E le due strade per diventare amministratore decidono guardando le righe di
-- `user_roles`: il trigger `valuta_titolare` si ferma se esiste QUALSIASI ruolo,
-- la via di recupero `claim_workspace_admin` se esiste un ruolo `admin`. La riga
-- fantasma era un `admin`, quindi le bloccava tutte e due:
--
--   · il trigger non promuoveva più nessuno, mai;
--   · la via di recupero rispondeva «Questo workspace ha già un amministratore»
--     mentre non ne aveva nemmeno uno.
--
-- Un board senza amministratore, che dichiara di averne uno. Nessun errore da
-- nessuna parte: le Impostazioni semplicemente non si aprono, per chiunque.
--
-- Trovato l'8/09/2026 percorrendo la procedura di consegna: `prova-permessi`
-- crea e cancella un amministratore di prova, e ne aveva lasciato uno. Cioè lo
-- produceva il nostro stesso collaudo. In mano a un cliente lo avrebbe prodotto
-- la prima persona che lascia lo studio.
--
-- LA CORREZIONE è il vincolo, non un controllo in più nelle due funzioni: il
-- vincolo vale per ogni strada che cancella un utente, comprese quelle che non
-- passano da noi (il pannello Supabase, un `delete` a mano, l'API di gestione).

-- ── 1. Le righe fantasma già esistenti ──────────────────────────────────────
-- Prima i vincoli: senza questo, `alter table ... add constraint` fallisce e la
-- migrazione non passa proprio.

delete from public.user_roles r
 where r.user_id is not null
   and not exists (select 1 from auth.users u where u.id = r.user_id);

delete from public.profiles p
 where not exists (select 1 from auth.users u where u.id = p.user_id);

update public.team_members m
   set user_id = null
 where m.user_id is not null
   and not exists (select 1 from auth.users u where u.id = m.user_id);

-- ── 2. I vincoli ────────────────────────────────────────────────────────────

-- Il ruolo di un account cancellato non ha più senso, e finché resta fa danno.
alter table public.user_roles
  drop constraint if exists user_roles_user_id_fkey;
alter table public.user_roles
  add constraint user_roles_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;

-- Il profilo porta l'email della persona: cancellato l'account, se ne va anche
-- quella. È la stessa riga per cui un cliente vi chiederà conto.
alter table public.profiles
  drop constraint if exists profiles_user_id_fkey;
alter table public.profiles
  add constraint profiles_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;

-- ⚠️ Qui NON si cancella: `set null`.
--
-- La riga di `team_members` è ciò a cui sono appesi commenti, assegnazioni e
-- diario. Cancellarla porterebbe via il lavoro di chi se ne va, e trasformerebbe
-- «Marco ha chiuso il ticket» in un vuoto. Torna invece com'era prima che
-- entrasse: un membro invitato senza account, che `claim_invited_memberships`
-- riaggancia per email se un giorno rientra.
alter table public.team_members
  drop constraint if exists team_members_user_id_fkey;
alter table public.team_members
  add constraint team_members_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

-- ── 3. Quello che NON si tocca ──────────────────────────────────────────────
-- `claim_workspace_admin` resta com'è. Il suo controllo era già preciso — cerca
-- un ruolo `admin`, non un ruolo qualsiasi — e il messaggio «questo workspace ha
-- già un amministratore» era vero della riga che leggeva. A mentire era il
-- database, che teneva in vita la riga di un account cancellato. Si aggiusta lì,
-- una volta, per tutte le strade che cancellano un utente.
