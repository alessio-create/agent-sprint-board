-- Il cancello sui campi non vale per il ruolo di servizio.
--
-- La migrazione precedente ha esteso `validate_ticket_update_permissions` alla
-- creazione. Giusto — ma il trigger decide guardando `auth.uid()`, e per il
-- ruolo di servizio `auth.uid()` è NULL: nessun ruolo, nessun membro. Risultato:
-- il trigger rifiutava anche gli inserimenti fatti col service role, che
-- scavalca la RLS per costruzione ed è quindi già fidato.
--
-- Trovato lanciando `prova-permessi` la prima volta: la preparazione della prova
-- non riusciva nemmeno a creare un ticket. Vale la pena notare che il difetto è
-- stato trovato dallo strumento scritto per trovare difetti, dieci minuti dopo
-- averlo scritto.
--
-- Regola: se non c'è un utente autenticato, non c'è un ruolo da far rispettare.
-- Chi arriva senza JWT (service role, migrazioni, lavori interni) ha già tutti i
-- permessi per altre vie: fingere di controllarlo qui aggiungerebbe solo un modo
-- di rompersi.

create or replace function public.validate_ticket_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  member_id uuid;
  si_prende_un_ticket_libero boolean;
  ws uuid;
begin
  -- Nessun utente: siamo il ruolo di servizio o una migrazione. Si passa.
  if auth.uid() is null then
    return new;
  end if;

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
      if new.assignee_id is not null and new.assignee_id is distinct from member_id then
        raise exception 'Non potete creare un ticket gia assegnato a un altro';
      end if;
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

-- Stessa ragione, stesso rimedio: anche la protezione dell'ultimo
-- amministratore deve lasciar passare il ruolo di servizio, altrimenti non si
-- può più smontare un'installazione di prova né riparare a mano.
create or replace function public.protezione_ultimo_amministratore()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    return old;
  end if;

  if old.role = 'admin' and not exists (
    select 1 from public.user_roles
    where workspace_id = old.workspace_id and role = 'admin' and id <> old.id
  ) then
    raise exception 'Non si puo togliere l''ultimo amministratore: nominatene un altro prima';
  end if;
  return old;
end;
$$;
