-- Il product owner riscriveva i piani UAT, mentre la schermata gli diceva di no.
--
-- COSA DICEVA IL PRODOTTO. Nelle Impostazioni, alla riga «Creare e gestire i
-- piani UAT», il product owner ha scritto «Vede e approva». E `can()` lo esclude
-- esplicitamente da `edit_uat_plan`.
--
-- COSA FACEVA IL DATABASE. La policy di UPDATE su `uat_test_plans` ammette
-- admin, product_owner e qa_tester, e il trigger restringeva UNA cosa sola: il
-- passaggio di `status` a `signed_off`. Quindi un product owner poteva
-- rinominare un piano, riscriverne la descrizione, riportarlo da `completed` a
-- `draft` o spostarlo su un altro sprint. Il QA che l'aveva scritto se lo
-- ritrovava diverso, senza nessun errore da nessuna parte, e la schermata dei
-- permessi continuava a dire che poteva soltanto guardarlo.
--
-- Fra i due, quello giusto è lo schermo: «approvare» e «riscrivere» sono due
-- cose diverse, ed è il senso stesso di un'approvazione che una firma non
-- possa toccare quello che firma.
--
-- Trovato l'8/09/2026 da una lettura indipendente del repo. Nessuna prova lo
-- copriva: `prova-permessi` non tocca i piani UAT.

create or replace function public.validate_uat_plan_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  -- L'approvazione: la firmano admin e product owner, e nessun altro.
  if new.status = 'signed_off' and old.status is distinct from 'signed_off' then
    if not public.has_any_role(old.workspace_id, array['admin','product_owner']::public.app_role[]) then
      raise exception 'Solo amministratori e product owner possono approvare un piano UAT';
    end if;
  end if;

  -- Il contenuto: lo scrive chi il collaudo lo fa. Un product owner che non sia
  -- anche amministratore può cambiare lo stato — è la sua firma — ma non il
  -- testo su cui la mette.
  if (new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.sprint_id is distinct from old.sprint_id
      or new.epic_id is distinct from old.epic_id)
     and not public.has_any_role(old.workspace_id, array['admin','qa_tester']::public.app_role[]) then
    raise exception 'Un product owner approva un piano UAT, non lo riscrive: chiedete al QA';
  end if;

  -- E la firma non si scrive a mano senza approvare: `signed_off_by` e
  -- `signed_off_at` si muovono solo insieme al passaggio di stato. Senza questo,
  -- si poteva mettere il nome di un collega sotto un piano mai approvato.
  if (new.signed_off_by is distinct from old.signed_off_by
      or new.signed_off_at is distinct from old.signed_off_at)
     and new.status is not distinct from old.status then
    raise exception 'La firma di un piano UAT si mette approvandolo, non modificandola da sola';
  end if;

  return new;
end;
$$;
