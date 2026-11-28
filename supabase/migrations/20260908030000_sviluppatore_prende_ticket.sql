-- Uno sviluppatore può prendersi un ticket libero.
--
-- Il trigger dei permessi, così come arrivava dal template, diceva due cose
-- allo sviluppatore: puoi aggiornare solo i ticket assegnati a te, e non puoi
-- toccare `assignee_id`. Messe insieme, significano che un ticket senza
-- assegnatario non se lo può prendere nessuno tranne un amministratore o un
-- product owner. Su un board vero — e ancora di più con un agente di codice
-- che chiede «su cosa lavoro adesso» — è il gesto più frequente che esista, e
-- falliva con «Developers can only update assigned tickets».
--
-- Qui si apre una fessura sola, e stretta: un ticket **libero** può essere
-- preso da uno sviluppatore, ma solo per assegnarlo **a sé stesso**. Restano
-- vietati: sottrarre un ticket a un collega, assegnarlo a un altro, e tutto il
-- resto dei campi di prodotto e pianificazione.

create or replace function public.validate_ticket_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  member_id uuid;
  si_prende_un_ticket_libero boolean;
begin
  if public.has_any_role(old.workspace_id, array['admin','product_owner']::public.app_role[]) then
    return new;
  end if;

  member_id := public.current_member_id(old.workspace_id);

  if public.has_role(old.workspace_id, 'developer') then
    -- La fessura: era libero, e me lo sto prendendo io.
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
      or new.sprint_id is distinct from old.sprint_id then
      raise exception 'Uno sviluppatore non puo cambiare i campi di prodotto o di pianificazione';
    end if;

    -- L'assegnatario si può cambiare solo nel caso di sopra: prendere un
    -- ticket libero. Mai passarlo a qualcun altro, mai togliersi di mezzo.
    if new.assignee_id is distinct from old.assignee_id and not si_prende_un_ticket_libero then
      raise exception 'Uno sviluppatore non puo riassegnare un ticket';
    end if;

    return new;
  end if;

  if public.has_role(old.workspace_id, 'qa_tester') then
    if new.priority is distinct from old.priority
      or new.epic_id is distinct from old.epic_id
      or new.sprint_id is distinct from old.sprint_id
      or new.assignee_id is distinct from old.assignee_id
      or new.story_points is distinct from old.story_points then
      raise exception 'Il QA non puo cambiare i campi di pianificazione';
    end if;
    return new;
  end if;

  raise exception 'Permessi insufficienti su questo ticket';
end;
$$;
