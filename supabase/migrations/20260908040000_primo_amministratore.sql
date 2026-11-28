-- Il primo che si registra diventa amministratore. Da solo.
--
-- IL VICOLO CIECO CHE QUESTA MIGRAZIONE CHIUDE. Chi si registra parte come
-- 'viewer'. Un 'viewer' non ha accesso alle Impostazioni (vedi
-- `pageAccessMap` in src/lib/permissions.ts). Ma le Impostazioni erano l'unico
-- posto da cui si poteva chiamare `claim_workspace_admin()` e diventare
-- amministratore. Quindi: il primo utente di un'installazione nuova non poteva
-- diventare amministratore, non poteva invitare nessuno, e non c'era nessun
-- percorso dentro l'applicazione per uscirne. Un'installazione appena
-- consegnata era già bloccata, e il difetto non si vedeva finché non lo si
-- provava con un account vero e nuovo.
--
-- Perché un trigger e non una riga di codice nell'applicazione: perché deve
-- succedere nell'istante della registrazione, quando ancora non c'è nessuna
-- schermata da cui cliccare. E perché una migrazione che nominasse
-- l'amministratore girerebbe quando di utenti non ce n'è ancora nessuno.
--
-- La condizione è «non esiste NESSUN ruolo in questo workspace», non «non
-- esiste un admin»: così la porta si apre una volta sola. Il secondo che si
-- registra trova già dei ruoli e resta fuori, come deve essere.

create or replace function public.gestisci_nuovo_utente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  workspace_record public.workspaces%rowtype;
  membro_id uuid;
  email_value text;
  nome_value text;
  sigla_value text;
begin
  email_value := lower(coalesce(new.email, ''));
  nome_value := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(email_value, '@', 1), ''),
    'Amministratore'
  );
  sigla_value := upper(left(regexp_replace(nome_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if sigla_value = '' then sigla_value := 'AM'; end if;

  -- Il profilo si crea per tutti, non solo per il primo.
  insert into public.profiles (user_id, email, display_name, avatar)
  values (new.id, nullif(email_value, ''), nome_value, sigla_value)
  on conflict (user_id) do nothing;

  select * into workspace_record from public.workspaces where slug = 'default' limit 1;
  if workspace_record.id is null then
    return new;
  end if;

  -- La porta che si apre una volta sola.
  if exists (select 1 from public.user_roles where workspace_id = workspace_record.id) then
    return new;
  end if;

  insert into public.team_members (workspace_id, user_id, name, avatar, email, job_title, available_days)
  values (workspace_record.id, new.id, nome_value, sigla_value, nullif(email_value, ''), 'Amministratore', 10)
  on conflict (workspace_id, email) do update
    set user_id = excluded.user_id, is_active = true, updated_at = now()
  returning id into membro_id;

  insert into public.user_roles (workspace_id, user_id, team_member_id, role)
  values (workspace_record.id, new.id, membro_id, 'admin')
  on conflict do nothing;

  update public.workspaces
     set created_by = coalesce(created_by, new.id), updated_at = now()
   where id = workspace_record.id;

  return new;
end;
$$;

drop trigger if exists al_nuovo_utente on auth.users;
create trigger al_nuovo_utente
  after insert on auth.users
  for each row execute function public.gestisci_nuovo_utente();

-- Recupero per un database dove qualcuno si è già registrato prima che questa
-- migrazione esistesse: il più vecchio degli account diventa amministratore.
-- Gira una volta e poi non trova più niente da fare.
do $$
declare
  workspace_record public.workspaces%rowtype;
  utente record;
  membro_id uuid;
  nome_value text;
  sigla_value text;
begin
  select * into workspace_record from public.workspaces where slug = 'default' limit 1;
  if workspace_record.id is null then return; end if;
  if exists (select 1 from public.user_roles where workspace_id = workspace_record.id) then return; end if;

  select u.id, lower(coalesce(u.email, '')) as email into utente
  from auth.users u order by u.created_at limit 1;
  if utente.id is null then return; end if;

  nome_value := coalesce(nullif(split_part(utente.email, '@', 1), ''), 'Amministratore');
  sigla_value := upper(left(regexp_replace(nome_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if sigla_value = '' then sigla_value := 'AM'; end if;

  insert into public.profiles (user_id, email, display_name, avatar)
  values (utente.id, nullif(utente.email, ''), nome_value, sigla_value)
  on conflict (user_id) do nothing;

  insert into public.team_members (workspace_id, user_id, name, avatar, email, job_title, available_days)
  values (workspace_record.id, utente.id, nome_value, sigla_value, nullif(utente.email, ''), 'Amministratore', 10)
  on conflict (workspace_id, email) do update
    set user_id = excluded.user_id, is_active = true, updated_at = now()
  returning id into membro_id;

  insert into public.user_roles (workspace_id, user_id, team_member_id, role)
  values (workspace_record.id, utente.id, membro_id, 'admin')
  on conflict do nothing;
end $$;
