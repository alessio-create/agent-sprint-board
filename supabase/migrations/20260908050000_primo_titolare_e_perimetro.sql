-- Il primo amministratore è il titolare, non il primo che passa.
-- E il perimetro dei ruoli torna a essere quello che la documentazione promette.
--
-- Questa migrazione chiude i reperti 1, 7, 8, 9, 10, 11, 12 e 14 del referto
-- dell'8/09/2026. Sono cose diverse ma una sola idea: **ogni permesso deve
-- essere largo quanto è scritto, non di più**.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Chi è il titolare
--
-- Il buco che si chiude qui: il trigger nominava amministratore il primo utente
-- inserito in `auth.users` — cosa che Supabase fa PRIMA della conferma email —
-- e la registrazione è aperta. Fra il momento in cui il board va online e il
-- momento in cui si registra il titolare, chiunque trovasse l'indirizzo poteva
-- prenderselo. Oppure, senza nemmeno un indirizzo vero, MURARLO: registrandosi
-- come `x@example.invalid` il ruolo finiva a un account in cui non entra
-- nessuno, il titolare vero restava 'viewer', e un 'viewer' non può aprire le
-- Impostazioni. Nessun percorso dentro l'applicazione per uscirne.
--
-- Da qui in poi la porta ha un nome scritto sopra. L'indirizzo del titolare si
-- imposta all'installazione (vedi README, Quick start); finché è nullo NESSUNO
-- diventa amministratore, ed è il difetto giusto: meglio un'installazione che
-- aspetta che una presa da un estraneo.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.workspace_settings
  add column if not exists email_titolare text;

comment on column public.workspace_settings.email_titolare is
  'L''indirizzo che diventerà amministratore alla prima conferma email. Si imposta alla consegna. Se è nullo, nessuno viene promosso.';

-- Il cuore: valuta se questa persona è il titolare atteso, e in caso la promuove.
-- Chiamata sia alla registrazione (se l'account nasce già confermato, com'è per
-- gli utenti creati via API o con l'autoconferma accesa) sia al momento della
-- conferma. Idempotente: la porta si apre una volta sola.
create or replace function public.valuta_titolare(_user_id uuid, _email text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  workspace_record public.workspaces%rowtype;
  atteso text;
  membro_id uuid;
  nome_value text;
  sigla_value text;
  email_value text;
begin
  email_value := lower(coalesce(_email, ''));
  if email_value = '' then return; end if;

  select * into workspace_record from public.workspaces where slug = 'default' limit 1;
  if workspace_record.id is null then return; end if;

  -- Il lock che mancava. Senza, due registrazioni simultanee vedono entrambe
  -- zero ruoli e ne inseriscono due: due amministratori, e nessun errore.
  perform 1 from public.workspaces where id = workspace_record.id for update;

  -- La porta si apre una volta sola: si guarda se esiste QUALSIASI ruolo, non
  -- solo un amministratore.
  if exists (select 1 from public.user_roles where workspace_id = workspace_record.id) then
    return;
  end if;

  select lower(nullif(trim(ws.email_titolare), '')) into atteso
  from public.workspace_settings ws
  where ws.workspace_id = workspace_record.id;

  -- Nessun titolare dichiarato, o non è questa persona: non si promuove nessuno.
  if atteso is null or atteso <> email_value then
    return;
  end if;

  nome_value := coalesce(nullif(split_part(email_value, '@', 1), ''), 'Amministratore');
  sigla_value := upper(left(regexp_replace(nome_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if sigla_value = '' then sigla_value := 'AM'; end if;

  insert into public.profiles (user_id, email, display_name, avatar)
  values (_user_id, email_value, nome_value, sigla_value)
  on conflict (user_id) do nothing;

  insert into public.team_members (workspace_id, user_id, name, avatar, email, job_title, available_days)
  values (workspace_record.id, _user_id, nome_value, sigla_value, email_value, 'Amministratore', 10)
  on conflict (workspace_id, email) do update
    set user_id = excluded.user_id, is_active = true, updated_at = now()
  returning id into membro_id;

  insert into public.user_roles (workspace_id, user_id, team_member_id, role)
  values (workspace_record.id, _user_id, membro_id, 'admin')
  on conflict do nothing;

  update public.workspaces
     set created_by = coalesce(created_by, _user_id), updated_at = now()
   where id = workspace_record.id;
end;
$$;

-- Alla registrazione: si crea il profilo per tutti, e si valuta la promozione
-- SOLO se l'account nasce già confermato.
create or replace function public.gestisci_nuovo_utente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  email_value text;
  nome_value text;
  sigla_value text;
begin
  email_value := lower(coalesce(new.email, ''));
  nome_value := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(email_value, '@', 1), ''),
    'Utente'
  );
  sigla_value := upper(left(regexp_replace(nome_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if sigla_value = '' then sigla_value := 'UT'; end if;

  insert into public.profiles (user_id, email, display_name, avatar)
  values (new.id, nullif(email_value, ''), nome_value, sigla_value)
  on conflict (user_id) do nothing;

  if new.email_confirmed_at is not null then
    perform public.valuta_titolare(new.id, new.email);
  end if;

  return new;
end;
$$;

-- Alla conferma: è qui che passa il caso normale, quello con la conferma email
-- accesa (l'unica configurazione ammessa per un cliente vero).
create or replace function public.al_conferma_email()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform public.valuta_titolare(new.id, new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists al_nuovo_utente on auth.users;
create trigger al_nuovo_utente
  after insert on auth.users
  for each row execute function public.gestisci_nuovo_utente();

drop trigger if exists alla_conferma_email on auth.users;
create trigger alla_conferma_email
  after update of email_confirmed_at on auth.users
  for each row execute function public.al_conferma_email();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. La poltrona vuota non se la prende chiunque
--
-- `claim_workspace_admin` era eseguibile da QUALSIASI account autenticato:
-- controllava solo che tu fossi loggato. Bastava che l'unico amministratore si
-- togliesse perché il ruolo fosse di chiunque si fosse registrato.
--
-- Adesso serve essere già un membro attivo — oppure essere il titolare
-- dichiarato, che è la via di recupero se il trigger non è bastato.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.claim_workspace_admin(_display_name text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  workspace_record public.workspaces%rowtype;
  membro_id uuid;
  email_value text;
  atteso text;
  nome_value text;
  sigla_value text;
begin
  if auth.uid() is null then
    raise exception 'Serve essere autenticati';
  end if;

  select * into workspace_record from public.workspaces where slug = 'default' limit 1;
  if workspace_record.id is null then
    raise exception 'Il workspace predefinito non esiste';
  end if;

  perform 1 from public.workspaces where id = workspace_record.id for update;

  if exists (
    select 1 from public.user_roles ur
    where ur.workspace_id = workspace_record.id and ur.role = 'admin'
  ) then
    raise exception 'Questo workspace ha gia un amministratore';
  end if;

  email_value := public.current_email();
  if email_value = '' then
    raise exception 'Serve un indirizzo email verificato';
  end if;

  select lower(nullif(trim(ws.email_titolare), '')) into atteso
  from public.workspace_settings ws
  where ws.workspace_id = workspace_record.id;

  -- O sei già dentro, o sei il titolare dichiarato. Non basta avere un account.
  if not public.has_workspace_access(workspace_record.id)
     and (atteso is null or atteso <> email_value) then
    raise exception 'Solo un membro del team, o il titolare dichiarato, puo prendere questo ruolo';
  end if;

  nome_value := coalesce(nullif(trim(_display_name), ''), split_part(email_value, '@', 1), 'Amministratore');
  sigla_value := upper(left(regexp_replace(nome_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if sigla_value = '' then sigla_value := 'AM'; end if;

  insert into public.profiles (user_id, email, display_name, avatar)
  values (auth.uid(), email_value, nome_value, sigla_value)
  on conflict (user_id) do update set email = excluded.email, updated_at = now();

  insert into public.team_members (workspace_id, user_id, name, avatar, email, job_title, available_days)
  values (workspace_record.id, auth.uid(), nome_value, sigla_value, email_value, 'Amministratore', 10)
  on conflict (workspace_id, email) do update
    set user_id = excluded.user_id, is_active = true, updated_at = now()
  returning id into membro_id;

  insert into public.user_roles (workspace_id, user_id, team_member_id, role)
  values (workspace_record.id, auth.uid(), membro_id, 'admin')
  on conflict do nothing;

  update public.workspaces set created_by = coalesce(created_by, auth.uid()), updated_at = now()
  where id = workspace_record.id;

  return workspace_record.id;
end;
$$;

-- E la poltrona non si svuota per distrazione: l'ultimo amministratore non si
-- può togliere. Senza questo, il modo più facile di aprire il buco di sopra era
-- un amministratore che si cancella da solo dalle Impostazioni.
create or replace function public.protezione_ultimo_amministratore()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if old.role = 'admin' and not exists (
    select 1 from public.user_roles
    where workspace_id = old.workspace_id and role = 'admin' and id <> old.id
  ) then
    raise exception 'Non si puo togliere l''ultimo amministratore: nominatene un altro prima';
  end if;
  return old;
end;
$$;

drop trigger if exists ultimo_amministratore on public.user_roles;
create trigger ultimo_amministratore
  before delete on public.user_roles
  for each row execute function public.protezione_ultimo_amministratore();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Disattivare una persona le toglie anche la scrittura
--
-- `has_workspace_access` e `current_member_id` controllavano `is_active`; le due
-- funzioni dei RUOLI no. Quindi disattivare toglieva la lettura e lasciava la
-- scrittura: ogni policy di scrittura su ticket, commenti, sottoattività ed
-- etichette passa da qui.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.has_role(_workspace_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
    from public.user_roles ur
    left join public.team_members tm on tm.id = ur.team_member_id
    where ur.workspace_id = _workspace_id
      and ur.role = _role
      and (ur.user_id = auth.uid() or tm.user_id = auth.uid())
      and exists (
        select 1 from public.team_members m
        where m.workspace_id = _workspace_id
          and m.user_id = auth.uid()
          and m.is_active
      )
  );
$$;

create or replace function public.has_any_role(_workspace_id uuid, _roles public.app_role[])
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
    from public.user_roles ur
    left join public.team_members tm on tm.id = ur.team_member_id
    where ur.workspace_id = _workspace_id
      and ur.role = any(_roles)
      and (ur.user_id = auth.uid() or tm.user_id = auth.uid())
      and exists (
        select 1 from public.team_members m
        where m.workspace_id = _workspace_id
          and m.user_id = auth.uid()
          and m.is_active
      )
  );
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Il cancello sui campi vale anche in CREAZIONE
--
-- Il trigger esisteva solo su `update`. Uno sviluppatore non poteva riassegnare
-- un ticket esistente, ma poteva CREARNE uno P0 nello sprint in corso assegnato
-- a un collega — cioè ottenere esattamente il risultato che il trigger esiste
-- per impedire.
--
-- Nello stesso colpo: `story_points` entra fra i campi vietati allo sviluppatore
-- (nel ramo QA c'era già). Sono il numero da cui escono velocity e burndown: chi
-- li cambia sposta i grafici di tutti.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.validate_ticket_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  member_id uuid;
  si_prende_un_ticket_libero boolean;
  ws uuid;
begin
  ws := coalesce(old.workspace_id, new.workspace_id);

  if public.has_any_role(ws, array['admin','product_owner']::public.app_role[]) then
    return new;
  end if;

  member_id := public.current_member_id(ws);

  -- ── CREAZIONE ────────────────────────────────────────────────────────────
  if tg_op = 'INSERT' then
    if member_id is null then
      raise exception 'Solo un membro attivo del team puo creare un ticket';
    end if;

    if public.has_any_role(ws, array['developer','qa_tester']::public.app_role[]) then
      -- Un ticket nuovo si apre per sé o per nessuno, mai per un collega.
      if new.assignee_id is not null and new.assignee_id is distinct from member_id then
        raise exception 'Non potete creare un ticket gia assegnato a un altro';
      end if;
      -- E non si mette da soli lavoro nello sprint in corso: quello lo decide
      -- chi pianifica.
      if new.sprint_id is not null then
        raise exception 'Non potete mettere un ticket nuovo direttamente in uno sprint: apritelo nel backlog';
      end if;
      return new;
    end if;

    raise exception 'Permessi insufficienti per creare un ticket';
  end if;

  -- ── MODIFICA ─────────────────────────────────────────────────────────────
  if public.has_role(ws, 'developer') then
    si_prende_un_ticket_libero :=
      old.assignee_id is null
      and new.assignee_id is not distinct from member_id
      and member_id is not null;

    if not si_prende_un_ticket_libero and old.assignee_id is distinct from member_id then
      raise exception 'Uno sviluppatore puo aggiornare solo i ticket assegnati a lui, o prendersi un ticket libero';
    end if;

    if new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.acceptance_criteria is distinct from old.acceptance_criteria
      or new.priority is distinct from old.priority
      or new.type is distinct from old.type
      or new.epic_id is distinct from old.epic_id
      or new.sprint_id is distinct from old.sprint_id
      or new.story_points is distinct from old.story_points then
      raise exception 'Uno sviluppatore non puo cambiare i campi di prodotto o di pianificazione';
    end if;

    if new.assignee_id is distinct from old.assignee_id and not si_prende_un_ticket_libero then
      raise exception 'Uno sviluppatore non puo riassegnare un ticket';
    end if;

    return new;
  end if;

  -- Il QA segnala nei commenti, non riscrivendo il ticket. Prima poteva
  -- cambiare titolo, descrizione e criteri di accettazione di QUALSIASI ticket
  -- del board — ed è anche il modo con cui si infila testo nel contesto di un
  -- agente di codice.
  if public.has_role(ws, 'qa_tester') then
    if new.priority is distinct from old.priority
      or new.epic_id is distinct from old.epic_id
      or new.sprint_id is distinct from old.sprint_id
      or new.assignee_id is distinct from old.assignee_id
      or new.story_points is distinct from old.story_points
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.acceptance_criteria is distinct from old.acceptance_criteria then
      raise exception 'Il QA puo cambiare lo stato del ticket, non il suo contenuto';
    end if;
    return new;
  end if;

  raise exception 'Permessi insufficienti su questo ticket';
end;
$$;

drop trigger if exists validate_ticket_update_permissions on public.tickets;
create trigger validate_ticket_update_permissions
  before insert or update on public.tickets
  for each row execute function public.validate_ticket_update_permissions();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Il «viewer» guarda e basta, anche sugli allegati
--
-- Cinque policy usavano `has_workspace_access` — «è un membro» — dove volevano
-- dire «ha un ruolo operativo». Chi ha accesso in sola lettura poteva aggiungere
-- e CANCELLARE allegati e collegamenti fra ticket, e sul deposito poteva
-- caricare e cancellare qualunque file, anche di altri.
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "Workspace members can add ticket relations" on public.ticket_relations;
drop policy if exists "Workspace members can delete ticket relations" on public.ticket_relations;
drop policy if exists "Workspace members can add attachments" on public.ticket_attachments;
drop policy if exists "Workspace members can delete attachments" on public.ticket_attachments;

create policy "Working roles can add ticket relations" on public.ticket_relations
  for insert to authenticated
  with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

create policy "Working roles can delete ticket relations" on public.ticket_relations
  for delete to authenticated
  using (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

create policy "Working roles can add attachments" on public.ticket_attachments
  for insert to authenticated
  with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

create policy "Working roles can delete attachments" on public.ticket_attachments
  for delete to authenticated
  using (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

-- Il deposito: la lettura resta a tutti i membri (un viewer deve poter aprire
-- un allegato), scrittura e cancellazione ai ruoli operativi.
drop policy if exists "Members upload ticket attachment files" on storage.objects;
drop policy if exists "Members delete ticket attachment files" on storage.objects;

create policy "Working roles upload ticket attachment files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ticket-attachments'
    and public.has_any_role(((storage.foldername(name))[1])::uuid,
        array['admin','product_owner','developer','qa_tester']::public.app_role[])
  );

create policy "Working roles delete ticket attachment files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ticket-attachments'
    and public.has_any_role(((storage.foldername(name))[1])::uuid,
        array['admin','product_owner','developer','qa_tester']::public.app_role[])
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Nessuno crea workspace a runtime
--
-- L'applicazione non inserisce mai in `workspaces`: la riga viene dalla
-- migrazione. La policy però permetteva a QUALSIASI account registrato di
-- scriverci — l'unica tabella su cui un non-membro poteva farlo, e quindi
-- l'unico modo di riempire il database di un cliente a sue spese.
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "Authenticated users can create workspaces" on public.workspaces;
