-- Starter Sprint Board — lo schema completo.
--
-- Perché questo file esiste: il template di partenza non aveva NESSUNA
-- migrazione. Lo schema viveva solo dentro il progetto Supabase del fornitore,
-- e da un repo così non si può tirare su un secondo database. Qui dentro c'è
-- tutto quello che serve per far nascere l'applicazione su un progetto vuoto:
-- 8 enum, 19 tabelle, gli indici, le funzioni, i trigger, la RLS con tutte le
-- sue policy, il deposito degli allegati.
--
-- Si applica con `npx supabase db push` su un progetto Supabase VUOTO.

-- ─────────────────────────────────────────────────────────────────────────────
-- Enum
-- ─────────────────────────────────────────────────────────────────────────────

create type public.app_role as enum ('admin', 'product_owner', 'developer', 'qa_tester', 'viewer');
create type public.notification_type as enum ('assigned', 'sprint_ending', 'sprint_completed');
create type public.ticket_label as enum ('bug', 'feature', 'tech-debt', 'urgent', 'design', 'infra');
create type public.ticket_priority as enum ('P0', 'P1', 'P2');
create type public.ticket_status as enum ('backlog', 'todo', 'in_progress', 'in_review', 'done');
create type public.ticket_type as enum ('bug', 'feature', 'task');
create type public.uat_test_case_status as enum ('pending', 'passed', 'failed', 'blocked');
create type public.uat_test_plan_status as enum ('draft', 'in_progress', 'completed', 'signed_off');

-- ─────────────────────────────────────────────────────────────────────────────
-- Tabelle
--
-- Ogni tabella di lavoro porta `workspace_id`: l'impianto è multi-workspace
-- fin qui sotto. Il prodotto però ne usa UNO solo per installazione (un team =
-- una copia). Se un giorno servisse davvero servire
-- più team dalla stessa base, il filtro va messo QUI nelle policy, non nel
-- codice dell'applicazione.
-- ─────────────────────────────────────────────────────────────────────────────

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  email text,
  display_name text,
  avatar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Una persona del team. `user_id` resta nullo finché l'invitato non entra:
-- si può preparare la squadra prima che qualcuno si registri.
create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid,
  name text not null,
  avatar text not null,
  email text,
  job_title text,
  available_days integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, email)
);

-- I ruoli stanno in una tabella a parte, non su team_members: è quello che
-- permette alle policy di chiedere "questo utente è admin?" senza ricorsione.
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid,
  team_member_id uuid references public.team_members(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  check (user_id is not null or team_member_id is not null)
);

create table public.epics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  color text not null default 'primary',
  target_quarter text,
  start_date date,
  end_date date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sprints (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default false,
  goal text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_key text not null,
  title text not null,
  description text not null default '',
  acceptance_criteria text,
  status public.ticket_status not null default 'backlog',
  type public.ticket_type not null default 'task',
  priority public.ticket_priority not null default 'P1',
  story_points integer not null default 3,
  assignee_id uuid references public.team_members(id) on delete set null,
  epic_id uuid references public.epics(id) on delete set null,
  sprint_id uuid references public.sprints(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (workspace_id, ticket_key)
);

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  author_id uuid references public.team_members(id) on delete set null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid references public.tickets(id) on delete cascade,
  action text not null,
  actor_id uuid references public.team_members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.ticket_labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  label public.ticket_label not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, label)
);

create table public.ticket_relations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  related_ticket_id uuid not null references public.tickets(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (ticket_id, related_ticket_id),
  check (ticket_id <> related_ticket_id)
);

create table public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  uploaded_by uuid references public.team_members(id) on delete set null,
  file_name text not null,
  file_path text not null,
  file_size bigint not null default 0,
  content_type text,
  created_at timestamptz not null default now()
);

create table public.sprint_capacity (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sprint_id uuid not null references public.sprints(id) on delete cascade,
  team_member_id uuid not null references public.team_members(id) on delete cascade,
  available_days integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sprint_id, team_member_id)
);

create table public.sprint_retros (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sprint_id uuid not null references public.sprints(id) on delete cascade,
  went_well text not null default '',
  didnt_go_well text not null default '',
  action_items text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.uat_test_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text not null default '',
  sprint_id uuid references public.sprints(id) on delete set null,
  epic_id uuid references public.epics(id) on delete set null,
  status public.uat_test_plan_status not null default 'draft',
  signed_off_by uuid references public.team_members(id) on delete set null,
  signed_off_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.uat_test_cases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  plan_id uuid not null references public.uat_test_plans(id) on delete cascade,
  title text not null,
  description text not null default '',
  expected_result text not null default '',
  status public.uat_test_case_status not null default 'pending',
  tester_id uuid references public.team_members(id) on delete set null,
  notes text not null default '',
  executed_at timestamptz,
  linked_ticket_id uuid references public.tickets(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  recipient_member_id uuid references public.team_members(id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  description text not null default '',
  read boolean not null default false,
  ticket_id uuid references public.tickets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  sprint_duration_weeks integer not null default 2,
  story_point_scale text not null default 'fibonacci',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Indici
-- ─────────────────────────────────────────────────────────────────────────────

create index idx_activity_ticket on public.activity_entries (ticket_id);
create index idx_comments_ticket on public.comments (ticket_id);
create index idx_epics_workspace on public.epics (workspace_id);
create index idx_notifications_recipient on public.notifications (recipient_member_id, read);
create index idx_sprints_active on public.sprints (workspace_id, is_active);
create index idx_sprints_workspace on public.sprints (workspace_id);
create index idx_subtasks_ticket on public.subtasks (ticket_id);
create index idx_team_members_user on public.team_members (user_id);
create index idx_team_members_workspace on public.team_members (workspace_id);
create index idx_ticket_attachments_ticket on public.ticket_attachments (ticket_id);
create index idx_ticket_labels_ticket on public.ticket_labels (ticket_id);
create index idx_ticket_relations_ticket on public.ticket_relations (ticket_id);
create index idx_tickets_assignee on public.tickets (assignee_id);
create index idx_tickets_epic on public.tickets (epic_id);
create index idx_tickets_sprint on public.tickets (sprint_id);
create index idx_tickets_workspace_status on public.tickets (workspace_id, status);
create index idx_uat_cases_plan on public.uat_test_cases (plan_id);
create index idx_uat_plans_workspace on public.uat_test_plans (workspace_id);
create index idx_user_roles_workspace_member on public.user_roles (workspace_id, team_member_id);
create index idx_user_roles_workspace_user on public.user_roles (workspace_id, user_id);
create unique index user_roles_workspace_member_role_idx on public.user_roles (workspace_id, team_member_id, role) where team_member_id is not null;
create unique index user_roles_workspace_user_role_idx on public.user_roles (workspace_id, user_id, role) where user_id is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- Funzioni
--
-- Tutte `security definer` + `set search_path`: le usano le policy, e una
-- policy che interroga una tabella protetta dalla policy stessa va in
-- ricorsione infinita. Questo è il modo di romperla.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.update_updated_at_column()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.current_email()
returns text language sql stable security definer set search_path to 'public' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- Chi sono io, come membro di questo team.
create or replace function public.current_member_id(_workspace_id uuid)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select tm.id
  from public.team_members tm
  where tm.workspace_id = _workspace_id
    and tm.is_active = true
    and tm.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.has_workspace_access(_workspace_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.team_members tm
    where tm.workspace_id = _workspace_id
      and tm.is_active = true
      and tm.user_id = auth.uid()
  );
$$;

create or replace function public.has_role(_workspace_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
    from public.user_roles ur
    left join public.team_members tm on tm.id = ur.team_member_id
    where ur.workspace_id = _workspace_id
      and ur.role = _role
      and (ur.user_id = auth.uid() or tm.user_id = auth.uid())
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
  );
$$;

-- Il workspace predefinito ha già un amministratore? Serve alla schermata di
-- avvio per sapere se offrire il primo accesso o no.
create or replace function public.default_workspace_needs_admin()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select not exists (
    select 1
    from public.user_roles ur
    join public.workspaces w on w.id = ur.workspace_id
    where w.slug = 'default' and ur.role = 'admin'
  );
$$;

-- Il primo che arriva diventa amministratore. Chi arriva dopo si scontra con
-- l'eccezione: è una porta che si apre una volta sola, e la serratura è il
-- `for update` che impedisce a due registrazioni contemporanee di passare
-- entrambe.
create or replace function public.claim_workspace_admin(_display_name text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  workspace_record public.workspaces%rowtype;
  member_id uuid;
  email_value text;
  name_value text;
  initials_value text;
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

  name_value := coalesce(nullif(trim(_display_name), ''), split_part(email_value, '@', 1), 'Amministratore');
  initials_value := upper(left(regexp_replace(name_value, '[^A-Za-z0-9]', '', 'g'), 2));
  if initials_value = '' then initials_value := 'AM'; end if;

  insert into public.profiles (user_id, email, display_name, avatar)
  values (auth.uid(), email_value, name_value, initials_value)
  on conflict (user_id) do update set email = excluded.email, updated_at = now();

  insert into public.team_members (workspace_id, user_id, name, avatar, email, job_title, available_days)
  values (workspace_record.id, auth.uid(), name_value, initials_value, email_value, 'Amministratore', 10)
  on conflict (workspace_id, email) do update
    set user_id = excluded.user_id, is_active = true, updated_at = now()
  returning id into member_id;

  insert into public.user_roles (workspace_id, user_id, team_member_id, role)
  values (workspace_record.id, auth.uid(), member_id, 'admin')
  on conflict do nothing;

  update public.workspaces set created_by = coalesce(created_by, auth.uid()), updated_at = now()
  where id = workspace_record.id;

  return workspace_record.id;
end;
$$;

-- Chi è stato invitato (una riga in team_members col suo indirizzo e user_id
-- nullo) si aggancia al proprio account la prima volta che entra.
create or replace function public.claim_invited_memberships()
returns uuid[] language plpgsql security definer set search_path to 'public' as $$
declare
  email_value text;
  claimed_ids uuid[] := array[]::uuid[];
begin
  if auth.uid() is null then
    raise exception 'Serve essere autenticati';
  end if;

  email_value := public.current_email();
  if email_value = '' then
    raise exception 'Serve un indirizzo email verificato';
  end if;

  with updated_members as (
    update public.team_members tm
    set user_id = auth.uid(), updated_at = now()
    where tm.user_id is null
      and tm.is_active = true
      and lower(tm.email) = email_value
    returning tm.id
  )
  select coalesce(array_agg(id), array[]::uuid[]) into claimed_ids from updated_members;

  update public.user_roles ur
  set user_id = auth.uid()
  where ur.user_id is null and ur.team_member_id = any(claimed_ids);

  return claimed_ids;
end;
$$;

-- I ruoli non si controllano solo con le policy: uno sviluppatore può passare
-- la RLS sulla riga e comunque non deve poter cambiare la priorità o riassegnare
-- il ticket. Questo trigger è il secondo cancello, quello sui CAMPI.
create or replace function public.validate_ticket_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  member_id uuid;
begin
  if public.has_any_role(old.workspace_id, array['admin','product_owner']::public.app_role[]) then
    return new;
  end if;

  member_id := public.current_member_id(old.workspace_id);

  if public.has_role(old.workspace_id, 'developer') then
    if old.assignee_id is distinct from member_id then
      raise exception 'Uno sviluppatore puo aggiornare solo i ticket assegnati a lui';
    end if;
    if new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.acceptance_criteria is distinct from old.acceptance_criteria
      or new.priority is distinct from old.priority
      or new.type is distinct from old.type
      or new.epic_id is distinct from old.epic_id
      or new.sprint_id is distinct from old.sprint_id
      or new.assignee_id is distinct from old.assignee_id then
      raise exception 'Uno sviluppatore non puo cambiare i campi di prodotto o di pianificazione';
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

create or replace function public.validate_uat_plan_update_permissions()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'signed_off' and old.status is distinct from 'signed_off' then
    if not public.has_any_role(old.workspace_id, array['admin','product_owner']::public.app_role[]) then
      raise exception 'Solo amministratori e product owner possono approvare un piano UAT';
    end if;
  end if;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Trigger
-- ─────────────────────────────────────────────────────────────────────────────

create trigger update_workspaces_updated_at before update on public.workspaces for each row execute function public.update_updated_at_column();
create trigger update_profiles_updated_at before update on public.profiles for each row execute function public.update_updated_at_column();
create trigger update_team_members_updated_at before update on public.team_members for each row execute function public.update_updated_at_column();
create trigger update_epics_updated_at before update on public.epics for each row execute function public.update_updated_at_column();
create trigger update_sprints_updated_at before update on public.sprints for each row execute function public.update_updated_at_column();
create trigger update_tickets_updated_at before update on public.tickets for each row execute function public.update_updated_at_column();
create trigger update_subtasks_updated_at before update on public.subtasks for each row execute function public.update_updated_at_column();
create trigger update_comments_updated_at before update on public.comments for each row execute function public.update_updated_at_column();
create trigger update_sprint_capacity_updated_at before update on public.sprint_capacity for each row execute function public.update_updated_at_column();
create trigger update_sprint_retros_updated_at before update on public.sprint_retros for each row execute function public.update_updated_at_column();
create trigger update_uat_test_plans_updated_at before update on public.uat_test_plans for each row execute function public.update_updated_at_column();
create trigger update_uat_test_cases_updated_at before update on public.uat_test_cases for each row execute function public.update_updated_at_column();
create trigger update_notifications_updated_at before update on public.notifications for each row execute function public.update_updated_at_column();
create trigger update_workspace_settings_updated_at before update on public.workspace_settings for each row execute function public.update_updated_at_column();

create trigger validate_ticket_update_permissions before update on public.tickets for each row execute function public.validate_ticket_update_permissions();
create trigger validate_uat_plan_update_permissions before update on public.uat_test_plans for each row execute function public.validate_uat_plan_update_permissions();

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS
--
-- Accesa su tutte e 19. Senza policy, una tabella con RLS accesa risponde
-- VUOTO invece di dare errore: è il modo peggiore di sbagliare, perché sembra
-- che i dati non ci siano.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.workspaces enable row level security;
alter table public.profiles enable row level security;
alter table public.team_members enable row level security;
alter table public.user_roles enable row level security;
alter table public.epics enable row level security;
alter table public.sprints enable row level security;
alter table public.tickets enable row level security;
alter table public.subtasks enable row level security;
alter table public.comments enable row level security;
alter table public.activity_entries enable row level security;
alter table public.ticket_labels enable row level security;
alter table public.ticket_relations enable row level security;
alter table public.ticket_attachments enable row level security;
alter table public.sprint_capacity enable row level security;
alter table public.sprint_retros enable row level security;
alter table public.uat_test_plans enable row level security;
alter table public.uat_test_cases enable row level security;
alter table public.notifications enable row level security;
alter table public.workspace_settings enable row level security;

-- workspaces
create policy "Members can view their workspaces" on public.workspaces for select to authenticated using (public.has_workspace_access(id));
create policy "Authenticated users can create workspaces" on public.workspaces for insert to authenticated with check (created_by = auth.uid() or created_by is null);
create policy "Admins can update workspaces" on public.workspaces for update to authenticated using (public.has_any_role(id, array['admin']::public.app_role[])) with check (public.has_any_role(id, array['admin']::public.app_role[]));

-- profiles
create policy "Users can view profiles of workspace members" on public.profiles for select to authenticated using (
  user_id = auth.uid() or exists (
    select 1 from public.team_members tm_self
    join public.team_members tm_other on tm_other.workspace_id = tm_self.workspace_id
    where tm_self.user_id = auth.uid() and tm_self.is_active = true
      and tm_other.user_id = profiles.user_id and tm_other.is_active = true
  )
);
create policy "Users can create their own profile" on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy "Users can update their own profile" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- team_members
create policy "Members can view team members" on public.team_members for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins can add team members" on public.team_members for insert to authenticated with check (public.has_any_role(workspace_id, array['admin']::public.app_role[]));
create policy "Admins can update team members" on public.team_members for update to authenticated using (public.has_any_role(workspace_id, array['admin']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin']::public.app_role[]));
create policy "Admins can remove team members" on public.team_members for delete to authenticated using (public.has_any_role(workspace_id, array['admin']::public.app_role[]));

-- user_roles
create policy "Users can view own roles and admins can view workspace roles" on public.user_roles for select to authenticated using (
  public.has_any_role(workspace_id, array['admin']::public.app_role[])
  or user_id = auth.uid()
  or team_member_id = public.current_member_id(workspace_id)
);
create policy "Admins can assign roles" on public.user_roles for insert to authenticated with check (public.has_any_role(workspace_id, array['admin']::public.app_role[]));
create policy "Admins can update roles" on public.user_roles for update to authenticated using (public.has_any_role(workspace_id, array['admin']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin']::public.app_role[]));
create policy "Admins can remove roles" on public.user_roles for delete to authenticated using (public.has_any_role(workspace_id, array['admin']::public.app_role[]));

-- epics
create policy "Members can view epics" on public.epics for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and product owners can create epics" on public.epics for insert to authenticated with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));
create policy "Admins and product owners can update epics" on public.epics for update to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));
create policy "Admins and product owners can delete epics" on public.epics for delete to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- sprints
create policy "Members can view sprints" on public.sprints for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and product owners can create sprints" on public.sprints for insert to authenticated with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));
create policy "Admins and product owners can update sprints" on public.sprints for update to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));
create policy "Admins and product owners can delete sprints" on public.sprints for delete to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- tickets
create policy "Members can view tickets" on public.tickets for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Working roles can create tickets" on public.tickets for insert to authenticated with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));
create policy "Working roles can update tickets" on public.tickets for update to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));
create policy "Admins and product owners can delete tickets" on public.tickets for delete to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- subtasks
create policy "Members can view subtasks" on public.subtasks for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Working roles can manage subtasks" on public.subtasks for all to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

-- comments
create policy "Members can view comments" on public.comments for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Working roles can create comments" on public.comments for insert to authenticated with check (
  public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])
  and (author_id is null or author_id = public.current_member_id(workspace_id))
);
create policy "Authors and leads can update comments" on public.comments for update to authenticated using (
  public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]) or author_id = public.current_member_id(workspace_id)
) with check (
  public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]) or author_id = public.current_member_id(workspace_id)
);
create policy "Authors and leads can delete comments" on public.comments for delete to authenticated using (
  public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]) or author_id = public.current_member_id(workspace_id)
);

-- activity_entries
create policy "Members can view activity" on public.activity_entries for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Members can create activity" on public.activity_entries for insert to authenticated with check (
  public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])
  and (actor_id is null or actor_id = public.current_member_id(workspace_id))
);

-- ticket_labels
create policy "Members can view ticket labels" on public.ticket_labels for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Working roles can manage labels" on public.ticket_labels for all to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner','developer','qa_tester']::public.app_role[]));

-- ticket_relations
create policy "Workspace members can view ticket relations" on public.ticket_relations for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Workspace members can add ticket relations" on public.ticket_relations for insert to authenticated with check (public.has_workspace_access(workspace_id));
create policy "Workspace members can delete ticket relations" on public.ticket_relations for delete to authenticated using (public.has_workspace_access(workspace_id));

-- ticket_attachments
create policy "Workspace members can view attachments" on public.ticket_attachments for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Workspace members can add attachments" on public.ticket_attachments for insert to authenticated with check (public.has_workspace_access(workspace_id));
create policy "Workspace members can delete attachments" on public.ticket_attachments for delete to authenticated using (public.has_workspace_access(workspace_id));

-- sprint_capacity
create policy "Members can view sprint capacity" on public.sprint_capacity for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and product owners can manage sprint capacity" on public.sprint_capacity for all to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- sprint_retros
create policy "Members can view retros" on public.sprint_retros for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and product owners can manage retros" on public.sprint_retros for all to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- uat_test_plans
create policy "Members can view UAT plans" on public.uat_test_plans for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and QA can create UAT plans" on public.uat_test_plans for insert to authenticated with check (public.has_any_role(workspace_id, array['admin','qa_tester']::public.app_role[]));
create policy "Admins QA and product owners can update UAT plans" on public.uat_test_plans for update to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner','qa_tester']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner','qa_tester']::public.app_role[]));
create policy "Admins product owners and QA can delete UAT plans" on public.uat_test_plans for delete to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner','qa_tester']::public.app_role[]));

-- uat_test_cases
create policy "Members can view UAT cases" on public.uat_test_cases for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins and QA can create UAT cases" on public.uat_test_cases for insert to authenticated with check (public.has_any_role(workspace_id, array['admin','qa_tester']::public.app_role[]));
create policy "Admins and QA can update UAT cases" on public.uat_test_cases for update to authenticated using (public.has_any_role(workspace_id, array['admin','qa_tester']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','qa_tester']::public.app_role[]));
create policy "Admins and QA can delete UAT cases" on public.uat_test_cases for delete to authenticated using (public.has_any_role(workspace_id, array['admin','qa_tester']::public.app_role[]));

-- notifications — personali: si vedono e si segnano lette solo le proprie.
create policy "Recipients can view their own notifications" on public.notifications for select to authenticated using (
  public.has_workspace_access(workspace_id) and recipient_member_id = public.current_member_id(workspace_id)
);
create policy "Recipients can update their own notifications" on public.notifications for update to authenticated using (
  public.has_workspace_access(workspace_id) and recipient_member_id = public.current_member_id(workspace_id)
) with check (
  public.has_workspace_access(workspace_id) and recipient_member_id = public.current_member_id(workspace_id)
);

-- workspace_settings
create policy "Members can view workspace settings" on public.workspace_settings for select to authenticated using (public.has_workspace_access(workspace_id));
create policy "Admins can create workspace settings" on public.workspace_settings for insert to authenticated with check (public.has_any_role(workspace_id, array['admin']::public.app_role[]));
create policy "Admins and product owners can update workspace settings" on public.workspace_settings for update to authenticated using (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[])) with check (public.has_any_role(workspace_id, array['admin','product_owner']::public.app_role[]));

-- ─────────────────────────────────────────────────────────────────────────────
-- Il deposito degli allegati
--
-- Privato. Il percorso di ogni file comincia con l'id del workspace, ed è su
-- quello che la policy decide: `storage.foldername(name))[1]`.
-- ─────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('ticket-attachments', 'ticket-attachments', false)
on conflict (id) do nothing;

create policy "Members view ticket attachment files" on storage.objects for select to authenticated using (
  bucket_id = 'ticket-attachments' and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);
create policy "Members upload ticket attachment files" on storage.objects for insert to authenticated with check (
  bucket_id = 'ticket-attachments' and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);
create policy "Members delete ticket attachment files" on storage.objects for delete to authenticated using (
  bucket_id = 'ticket-attachments' and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);
