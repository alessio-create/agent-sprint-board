-- Il workspace predefinito.
--
-- Perché serve: `claim_workspace_admin()` cerca la riga con slug 'default' e,
-- se non la trova, si ferma. Nel progetto di partenza la tabella `workspaces`
-- era VUOTA: l'applicazione non poteva partire da nessuna parte, il primo
-- utente si registrava e restava 'viewer' senza dati e senza un modo per
-- diventare amministratore. Non era un difetto visibile, perché la RLS su una
-- tabella vuota risponde vuoto esattamente come una a cui non hai accesso.
--
-- Il nome resta generico: lo cambia il titolare dalle impostazioni. Lo slug
-- 'default' invece è un contratto col codice (`WORKSPACE_SLUG`) e non va
-- toccato.

insert into public.workspaces (name, slug)
values ('Il mio team', 'default')
on conflict (slug) do nothing;

insert into public.workspace_settings (workspace_id, sprint_duration_weeks, story_point_scale)
select w.id, 2, 'fibonacci'
from public.workspaces w
where w.slug = 'default'
on conflict (workspace_id) do nothing;
