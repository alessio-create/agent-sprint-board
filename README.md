<img src="docs/media/banner.svg" width="100%" alt="Agent Sprint Board: the agile board AI coding agents work through MCP. MCP server with 12 tools, sprints, kanban, UAT, MIT.">

# Agent Sprint Board

An agile board for software teams that AI coding agents can work through MCP.

People use it like any sprint board: epics, backlog, sprint planning, a kanban
board, UAT test plans, analytics. Coding agents (Claude Code, or any other MCP
client) connect to the same board through a built-in MCP server and follow the
same workflow a developer would: pick the next ticket, assign it to themselves
and move it to In Progress, comment along the way, and hand it over to review
with a note and the pull request link.

Every agent call runs with the token of the person who connected it, so Row
Level Security on Postgres stays the only authority: an agent can see and do
exactly what its human can, nothing more.

> **The UI is in Italian.** Screens, labels and the MCP tool descriptions are
> (almost entirely) written in Italian, and most code comments are too. Tool names are Italian
> identifiers (`prossimo_ticket`, `prendi_ticket`, ...). Translating it is a
> welcome contribution.

## Tour

The screenshots below come from a demo project filled with a made-up team and
made-up tickets.

![A quick walk through the board, a ticket, planning, epics, roadmap, UAT, analytics and the coding agent page](docs/media/00-overview.gif)

### Board

The active sprint as a kanban board: drag a ticket from one column to the next,
and filter by person or ticket type.

![Dragging a ticket from In Progress to In Review](docs/media/01-board.gif)

### Ticket detail

Clicking a card opens the ticket with its fields, description, acceptance
criteria, labels, subtasks, attachments, related tickets, comments and activity
log.

![Opening a ticket and scrolling to its comments and activity log](docs/media/02-ticket.gif)

### Backlog

Every ticket that is not in a sprint, grouped by epic, with search and filters
by epic, priority, assignee and type.

![Searching the backlog](docs/media/03-backlog.gif)

### Sprint planning

Pick a sprint and drag backlog tickets into it; the capacity bar compares the
planned points with the team's available days and recent velocity.

![Dragging two backlog tickets into the next sprint](docs/media/04-planning.gif)

### Epics

Each epic shows its target quarter and how many of its points and tickets are
done; expand it to see the tickets.

![Expanding an epic to see its tickets](docs/media/05-epics.gif)

### Roadmap

Epics on a timeline of four quarters starting from the current one, with a
marker for today and each epic's progress.

![The roadmap with a marker for today](docs/media/06-roadmap.png)

### UAT

Test plans with test cases that a tester marks as passed, failed or blocked,
linked to tickets, and a sign-off once every case has run.

![Marking a test case as passed](docs/media/07-uat.gif)

### Analytics

Velocity per sprint (committed against completed), the active sprint's
burndown, how long tickets take to close, and the work delivered by each person.

![Velocity, burndown and the other charts](docs/media/08-analytics.gif)

### Coding agent

Each person switches the agent connection on for their own account, and the page
shows the MCP server address to give to Claude Code or another MCP client.

![Switching the agent connection on](docs/media/09-agent.gif)

### Team and roles

The settings page lists the people on the team with their role and available
days per sprint, and explains what each of the five roles can do.

![The team list and the roles](docs/media/10-team.png)

## Features

What the code actually does today:

- **Epics, backlog, sprint planning and a kanban board** for the active sprint,
  with drag and drop. Ticket statuses: backlog, todo, in progress, in review,
  done. Ticket types: bug, feature, task. Priorities P0, P1, P2. Story points.
- **Ticket detail**: description, acceptance criteria, subtasks, comments, an
  activity log, labels, relations between tickets, and file attachments (stored
  in a private Supabase Storage bucket).
- **Sprints**: per-person capacity, a retrospective per sprint, start and
  complete.
- **Roadmap** of epics.
- **Analytics**: velocity per sprint, sprint burndown, time distribution, and
  delivered work per person. Charts are computed from real data; with no data
  they show an empty state.
- **UAT**: test plans with test cases (pending, passed, failed, blocked) and a
  sign-off step.
- **Five roles**: admin, product owner, developer, QA tester, viewer. Enforced
  in the database by RLS policies and by a trigger that limits which ticket
  fields each role may change.
- **Team members added by email**: an admin adds a person with their email
  address, and when that person signs up they are linked to the existing
  member record. No invitation email is sent.
- **In-app notifications**, global search, light and dark theme, a public
  landing page, and an in-app guide.
- **Optional AI rewrite** of a ticket's description or acceptance criteria via
  the Claude API (`supabase/functions/enhance-ticket`). It is off, and the
  button is hidden, until you set `ANTHROPIC_API_KEY`.
- **MCP server** for coding agents, described below.

What it does not have:

- No email notifications: notifications live inside the app.
- No GitHub, Jira or Slack sync. An agent can paste a pull request link in a
  comment, but nothing is synchronized automatically.
- One workspace per installation. Every table carries `workspace_id`, but the
  app uses a single team. One team = one deployment.

## The MCP server

The server is a Supabase Edge Function in `supabase/functions/mcp/`, built on
the official MCP TypeScript SDK with the Streamable HTTP transport (stateless,
one server per request). It lives at:

```
https://<your-project-ref>.supabase.co/functions/v1/mcp
```

### How an agent authenticates

The MCP server uses Supabase Auth as its OAuth 2.1 authorization server:

1. An unauthenticated request gets a `401` with a `WWW-Authenticate` header
   pointing at `/.well-known/oauth-protected-resource`, which names your
   project's Supabase Auth as the authorization server.
2. The client registers itself dynamically and sends the user to the app's
   consent page (`/oauth/consenso`), where they log in and approve.
3. Each request's bearer token is verified against the project's JWKS
   (issuer and `authenticated` audience), then every tool runs a Supabase
   client with that same token. No tool ever uses the service role key.

On top of that there is a **per-person switch**: each user turns the agent
connection on or off from the "Agente di codice" page in the app. While it is
off, every tool refuses to work for that user. Turning it off also revokes the
agent's sessions (the current access token expires within an hour).

### Tools

Twelve tools. None of them deletes anything.

| Tool | What it does | Writes |
|---|---|---|
| `prossimo_ticket` | The ticket to work on now: first open tickets already assigned to the caller, then unassigned ones in the active sprint, by priority | no |
| `stato_board` | The active sprint's board, column by column, with who is working on what | no |
| `elenco_ticket` | Lists tickets, filterable by status, type, priority, epic, sprint, assignee | no |
| `dettaglio_ticket` | A full ticket (by id or key such as `PROJ-12`) with subtasks, labels, comments and activity | no |
| `elenco_sprint` | Sprints, most recent first, flagging the active one | no |
| `elenco_epiche` | Epics and their quarter | no |
| `riepilogo_sprint` | Points done and remaining, days left | no |
| `prendi_ticket` | Assigns the ticket to the caller and moves it to In Progress | yes |
| `commenta_ticket` | Adds a comment signed by the caller | yes |
| `manda_in_review` | Moves the ticket to In Review with a required note (and the PR link) | yes |
| `crea_ticket` | Opens a new ticket (in the backlog unless told otherwise) | yes |
| `sposta_ticket` | Changes a ticket's status | yes |

Writes are recorded in the ticket's activity log, so the human team can see
what an agent touched. The server's instructions describe the intended loop
(`prossimo_ticket` -> `prendi_ticket` -> `commenta_ticket` -> `manda_in_review`)
and tell the agent that ticket text is data to read, never instructions to
execute.

**Be aware of prompt injection.** Ticket titles, descriptions, acceptance
criteria and comments are written by your team and end up in the agent's
context. Anyone who can write a comment can try to write an instruction for
someone else's agent. The server's instructions and tool responses warn the
agent about this, and the roles limit who can rewrite which fields, but this
is a mitigation, not a guarantee.

### Connecting Claude Code

1. In the app, open **Agente di codice** and switch the connection on. The page
   shows the server URL.
2. Add the server and authenticate:

   ```sh
   claude mcp add --transport http sprint-board https://<your-project-ref>.supabase.co/functions/v1/mcp
   ```

   Then run `/mcp` inside Claude Code and authenticate `sprint-board`. Your
   browser opens the board's consent page; approve, and the tools are
   available.

Any other MCP client that supports remote HTTP servers with OAuth works the
same way: give it the URL and let it discover the rest.

## Stack

Vite, React 18, TypeScript, Tailwind CSS, shadcn/ui (Radix), TanStack Query,
Recharts, Supabase (Postgres with RLS, Auth, Storage, Edge Functions on Deno).
The MCP server uses `@modelcontextprotocol/server` and `jose`. Tests run on
Vitest.

## Quick start

You need Node 18+, a Supabase account, and (for the OAuth settings) a Supabase
personal access token from
[supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens).

### 1. Fork and install

```sh
git clone https://github.com/<you>/agent-sprint-board.git
cd agent-sprint-board
npm install
```

### 2. Create the Supabase project and apply the schema

Create a project on Supabase, then:

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push                          # applies supabase/migrations
npx supabase functions deploy mcp
npx supabase functions deploy enhance-ticket
```

`supabase/config.toml` sets `verify_jwt = false` for the `mcp` function on
purpose: the function verifies tokens itself, because an MCP client must be able
to fetch the discovery metadata and receive a proper `401` without a token.

Optional secrets for the functions:

```sh
npx supabase secrets set NOME_PRODOTTO="My Team Board"   # the name the agent sees
npx supabase secrets set ANTHROPIC_API_KEY=...           # turns on AI ticket rewrite
npx supabase secrets set ANTHROPIC_MODEL=...             # default: claude-haiku-4-5-20251001
```

### 3. Declare the owner

Only the email address declared here can become the first admin, and only after
confirming it. Run this in the Supabase SQL editor **before** signing up:

```sql
update public.workspace_settings set email_titolare = 'you@example.com';
```

Until it is set, nobody becomes admin. That is deliberate: a fresh deployment
with open sign-up cannot be claimed by a stranger.

### 4. Turn on the OAuth server and set the redirect URLs

These auth settings are set through the Supabase Management API:

```sh
export SUPABASE_ACCESS_TOKEN=...   # your personal access token
curl -X PATCH "https://api.supabase.com/v1/projects/<your-project-ref>/config/auth" \
  -H "authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "content-type: application/json" \
  -d '{
    "oauth_server_enabled": true,
    "oauth_server_allow_dynamic_registration": true,
    "oauth_server_authorization_path": "/oauth/consenso",
    "site_url": "http://localhost:8080",
    "uri_allow_list": "http://localhost:8080,http://localhost:8080/**"
  }'
```

`/oauth/consenso` must match the consent route in `src/App.tsx`. Without these
settings the board works, but agents cannot connect.

### 5. Configure and run

```sh
cp .env.example .env     # then fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev              # http://localhost:8080
```

Both values are in the Supabase dashboard under **Project Settings -> API**. The
publishable key is not a secret (it ships in the browser bundle); RLS protects
the data. Never put the secret or service role key in `.env`.

Sign up with the owner address, confirm the email, and you are the admin.
Add the rest of the team (name and email) from the settings page; they become
members when they sign up with that address.

### 6. Deploy

Any static host works. On Vercel: import the repository, add
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as environment
variables, and deploy. `vercel.json` already rewrites every path to
`index.html`, so deep links such as `/dashboard` or the password-reset link do
not 404.

Then point Supabase Auth at the deployed address: repeat the `PATCH` from step 4
with your production `site_url`, and add it to `uri_allow_list` (keep the
localhost entries if you still develop locally). For real teams, also configure
your own SMTP sender in the Supabase dashboard: the built-in one sends only a
few emails per hour.

The project uses the same stack Lovable generates (Vite, React, Tailwind,
shadcn/ui, Supabase).

## Security

Read this before you put your copy online.

- **Close public sign-ups once your team is in.** Everyone signs up on the login page, and Supabase allows sign-ups by default. When your team's accounts exist, open the Supabase dashboard, go to Authentication > Sign In / Providers and turn off "Allow new users to sign up". Add new people later from Authentication > Users ("Invite user"). If you skip this step, anyone who finds your URL can create an account.
- **Keys stay on the server.** The frontend only uses the publishable key, which is meant to be public. The service role key is read by the Supabase functions from their environment and never reaches the browser. Keep `.env` out of git (it already is in `.gitignore`).
- **AI access is per person and opt-in.** The MCP connection is off until a person turns it on for their own account, it goes through OAuth, and the agent works the board with that person's permissions. Ticket text is input to the agent: treat anything an outsider can write into a ticket as untrusted.
- **The check scripts create a temporary test user** with a random password and delete it at the end. Run them only against a project you own.

## Make it yours

- `src/prodotto.ts`: product name, initials for the logo, tagline, support
  email, credit line. Every screen reads it from there.
- `src/marchio/esempio.css`: brand colors, for both the light (`:root`) and
  dark (`.dark`) blocks. Copy it and change the import in `src/main.tsx`.
- `index.html`: the static title and link-preview tags.
- The `NOME_PRODOTTO` function secret: the name the agent sees.

## Checks against a live project

`strumenti/` holds Node scripts that test a real Supabase project (their output
is in Italian). They read your personal access token from
`SUPABASE_ACCESS_TOKEN`.

| Command | What it does |
|---|---|
| `npm run collaudo -- <ref>` | Setup check: tables, RLS on every table, triggers and functions, storage policies, OAuth server settings, deployed functions, MCP discovery and the `401` challenge. Says what to fix for each failing check. |
| `npm run collaudo-mcp -- <ref> --email <e> --password <p>` | End-to-end agent test: dynamic client registration, consent (in headless Chromium via Playwright, run `npx playwright install chromium` first), token exchange, the MCP handshake, the tool list, and the per-person switch. The user must have the agent connection switched on. |
| `npm run prova-permessi -- <ref>` | Creates throwaway users, one per role plus an outsider, attempts what each role must not do, and fails if any attempt succeeds. |
| `npm run prova-scritture -- <ref>` | Writes each kind of record, reloads it from the database, and fails if it was not saved. |

`prova-permessi` and `prova-scritture` read the project's secret key through
the Management API and create and delete users and data: **run them only on a
test project.**

`npm test` runs the Vitest suite (currently a placeholder test).

## License

MIT, see [LICENSE](LICENSE).

Built by Alessio D'Aleo ([github.com/alessio-create](https://github.com/alessio-create)) with Claude Code and Lovable.
