# Dreal

**A private, self-hosted dream journal with real statistics, lucid-dreaming notes, and
opt-in sharing.**

Dreal is built for one thing: writing down the night before it fades — and then being able to
look back and notice patterns. It runs as a single small Node service with an SQLite database
on your own machine, serves its own web app, and never talks to anything else.

![Dreal overview](docs/overview-dark.jpg)

---

## Highlights

- **Rich dream entries** — title, Markdown body with a formatting toolbar and live preview,
  date and time (filled in for you, still editable), up to five dream types including **Lucid**
  and **False lucid**, up to twelve tags, and a favourite star. Line breaks are kept exactly as
  you type them.
- **Five 1–5 scales** — mood, sleep quality, dream clarity, realism and recall, plus optional
  hours slept.
- **A dedicated lucid layer** — lucidity and dream control scales, and a reality-check picker of
  the checks people actually use (with a free-text option). Reality-check kinds are counted in the
  insights panel so you can see which ones actually work for you.
- **Insights that go somewhere** — trend lines with switchable metrics, weekday rhythm, a
  365-day heatmap, streaks, dream-type and rating distributions, top tags, reality checks,
  a full Pearson correlation matrix with plain-language highlights, and an explorable scatter plot.
- **Sharing on your terms** — every dream is private by default. Share one dream with all
  members, or only the people you pick. Comments can be switched off per dream; readers can
  leave a single feeling and join the conversation when you allow it.
- **Quiet for one, ready for many** — on a personal single-user instance the sharing surfaces stay
  out of the way; invite someone and they come straight back.
- **Multi-user with a real admin story** — one administrator account, single-use expiring
  invitation links, member management, forced sign-out on disable, password resets.
- **Secure by construction** — scrypt password hashing, opaque server-side sessions, CSRF
  tokens on every state-changing request, same-origin enforcement, login throttling and a
  strict Content-Security-Policy.
- **Yours to keep** — export your whole journal as JSON or as readable Markdown at any time.
- **An interface made for the small hours** — a calm, flat look with a neutral dark theme by
  default, a light theme, and six accent colours, remembered on your account.

![Insights](docs/insights.jpg)

---

## Quick start (Docker Compose)

You need Docker with the Compose plugin.

```bash
git clone https://github.com/emfa-cz/dreal.git
cd dreal

# Optional: copy the example env file and adjust it
cp .env.example .env

docker compose up -d --build
```

Open <http://localhost:3000>.

The first visit shows a one-time setup screen. Create the administrator account — it owns the
server. After that, Dreal is invite-only: sign in, open **Settings → Invitations**, and create a
single-use link for each person you want to add.

The SQLite database lives in the named volume `dreal-data`, so `docker compose down` keeps your
journal and `docker compose up -d` picks it back up.

### Updating

```bash
git pull
docker compose up -d --build
```

The database is untouched; schema migrations run automatically on start.

---

## Configuration

Compose reads these from your shell or a `.env` file next to `compose.yaml`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DREAL_PORT` | `3000` | Host port Dreal is published on. |
| `COOKIE_SECURE` | `false` | Set to `true` when serving over HTTPS so the session cookie gets the `Secure` flag and HSTS is enabled. |
| `TRUST_PROXY` | `false` | Set to `true` behind a trusted reverse proxy so client IPs and protocol come from `X-Forwarded-*` headers. |
| `APP_ORIGIN` | *(empty)* | Optional absolute origin, e.g. `https://dreal.example.com`, pinned as the only allowed request origin. |
| `TZ` | `UTC` | Timezone for container logs and date defaults. |

The container itself also understands `PORT`, `HOST`, `DB_PATH` and `CLIENT_DIR`; the image sets
sensible defaults for all of them.

### Behind a reverse proxy

Terminate TLS in Caddy, Nginx or Traefik and forward to the container. Then:

```env
DREAL_PORT=3000
COOKIE_SECURE=true
TRUST_PROXY=true
APP_ORIGIN=https://dreal.example.com
```

`APP_ORIGIN` is optional but recommended: when set, state-changing requests must come from
exactly that origin.

---

## Backups

Everything lives in the `dreal-data` volume. The SQLite database runs in WAL mode, so pause the
container before copying the volume to get a consistent snapshot:

```bash
docker compose stop
docker run --rm \
  -v dreal-data:/data \
  -v "$PWD:/backup" \
  alpine tar czf "/backup/dreal-$(date +%F).tar.gz" -C /data .
docker compose start
```

Individual users can also export their own dreams at any time from **Settings → Data**, as JSON
or Markdown. Exports contain only dreams that user owns.

---

## Local development

Requires **Node 24 or newer** (Dreal uses the built-in `node:sqlite` driver).

```bash
npm install
npm run dev
```

- Web app with hot reload: <http://localhost:5173> (proxies `/api` to the API)
- API server: <http://localhost:3000>

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Compile the API to `dist/server` and the client to `dist/client`. |
| `npm start` | Run the production build from `dist/`. |
| `npm test` | Run the Vitest suite against throwaway in-memory and temporary databases. |
| `npm run typecheck` | Type-check server and client separately. |

To run the real production shape locally:

```bash
npm run build
DB_PATH=./data/dreal.db npm start   # http://localhost:3000
```

---

## Project layout

```
server/            Fastify API
  app.ts           App wiring: helmet, cookies, static client, SPA fallback
  db.ts            node:sqlite wrapper + schema migrations (PRAGMA user_version)
  routes/          auth, dreams/sharing/comments, admin, insights, export
  services/        business logic (auth, dreams, insights, social, admin)
  lib/             validation schemas, dates, password policy, constants
src/               React 19 + Vite client
  pages/           Overview, Journal, Dream editor/detail, Shared, Insights, Settings
  components/      Shell, cards, dialogs, Markdown renderer, hand-built SVG charts
  contexts/        Auth and toast providers
  lib/             API client, DTO types, formatting and metadata helpers
tests/             Vitest suites (auth, dreams & sharing, admin & insights, static)
```

The client is intentionally dependency-light: charts are hand-built SVG, styling is a small
design-token layer on top of Tailwind, and the only content dependency is
`react-markdown` + `remark-gfm`.

The visual language is deliberately flat and quiet: neutral surfaces, hairline borders and a
single accent colour instead of gradients, glow or glass. One small token layer drives both the
dark and light themes and all six accents, and the whole interface — the written dream included —
stays in the same clean Manrope.

![Appearance settings](docs/appearance.jpg)

![Dreal in the light theme](docs/overview-light.jpg)

---

## How it works

### Dreams and the lucid layer

Each dream stores a Markdown body plus structured ratings. Choosing the **Lucid** dream type
unlocks lucidity and dream control (both 1–5) and a reality check chosen from a short list of
common checks — count your fingers, pinch your nose, re-read some text and so on — or described
in your own words. The chosen kinds are tallied in the insights panel. The closely related
**False lucid** type marks the nights you only thought you were lucid. Tags are normalised on the
server — trimmed, lower-cased, de-duplicated, capped at twelve per dream.

### Sharing and permissions

Visibility is one of:

- `private` — only the owner can open, react to or comment on it.
- `members` — every active member can read it and take part.
- `users` — only the owner and the selected people can read it.

Only the owner can edit, delete or change the audience of a dream, and the server enforces
that on every request — the client never decides visibility. Comments are on by default and can
be switched off per dream. Readers may leave one feeling per dream and delete their own
comments; owners can remove any comment on their dream. Default sharing for new dreams is
configured in **Settings → Sharing**.

### Accounts and invitations

The first account created on a fresh instance is the administrator. Everyone else joins through
a single-use, expiring invitation link — a member can be invited as a member or as an
administrator. Administrators can create accounts directly, change roles, disable accounts
(which signs them out everywhere and blocks sign-in), reset passwords and delete members.
Dreal always keeps at least one active administrator, and nobody can change their own role,
disable or delete themselves.

Passwords must be 10–128 characters, mix at least three character classes (or simply be 16+
characters), not be a common or repetitive string, and not contain the username.

### Security model

- Passwords are hashed with **scrypt** and a per-user salt; a dummy hash keeps login timing flat
  for unknown usernames.
- Sessions are opaque random tokens stored server-side, delivered in an `HttpOnly`, `SameSite=Lax`
  cookie (30-day lifetime). Signing out, changing your password, being disabled or being deleted
  revokes sessions immediately.
- Every `POST`, `PUT`, `PATCH` and `DELETE` needs a matching `x-csrf-token` header, and the
  browser origin is checked against the request host (or `APP_ORIGIN` when set).
- Login attempts are throttled per account and per IP (429 with `Retry-After`).
- All API responses are `no-store`; the app ships a strict CSP, `frame-ancestors 'none'`,
  `object-src 'none'`, and HSTS plus the `Secure` cookie flag when TLS is enabled.

### Insights

The insights endpoint aggregates per range (30 days, 90 days, 6 months, 12 months, all time):
trend buckets, rating averages and distributions, per-type shares, weekday counts with lucid
breakdown, top tags with average mood, reality-check frequency, streak data, a 365-day calendar,
and a full Pearson correlation matrix computed only over dreams that have both values. The
scatter plot lets you chart any two metrics against each other.

![Dream detail](docs/dream-detail.jpg)

---

## API overview

All responses are JSON. Errors use a single envelope:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "fieldErrors": { "title": "…" } } }
```

| Method & path | Purpose |
| --- | --- |
| `GET /api/health`, `GET /api/meta` | Health probe and instance metadata (version, whether the first account exists, whether more than one member is present). |
| `POST /api/auth/setup` | Create the first administrator (only on a fresh instance). |
| `POST /api/auth/login`, `POST /api/auth/logout` | Start and end a session. |
| `GET /api/auth/me` | Current user, preferences and a fresh CSRF token. |
| `POST /api/auth/register` | Join using an invitation token. |
| `POST /api/auth/password` | Change password (rotates the session and revokes the others). |
| `GET/DELETE /api/auth/sessions[/:id]` | List active sessions, sign out one or all others. |
| `DELETE /api/auth/account` | Delete your own account and dreams (password-confirmed). |
| `GET/POST /api/dreams`, `GET/PATCH/DELETE /api/dreams/:id` | Dream CRUD with filtering, sorting and paging. |
| `PUT /api/dreams/:id/shares`, `PATCH /api/dreams/:id/favorite` | Change audience or favourite state. |
| `PUT /api/dreams/:id/reaction`, `GET/POST/DELETE /api/dreams/:id/comments[/:commentId]` | Reactions and comments on shared dreams. |
| `GET /api/shared` | Dreams other members have shared with you. |
| `GET /api/insights?range=` | Aggregated statistics for the requested range. |
| `GET /api/export?format=json\|markdown` | Download your own journal. |
| `GET /api/tags`, `GET /api/users/directory`, `PATCH /api/me/preferences`, `PATCH /api/me/profile` | Tags, member directory, appearance and sharing defaults, profile. |
| `GET/POST/PATCH/DELETE /api/admin/users[/:id]`, `POST /api/admin/users/:id/reset-password` | Member administration. |
| `GET/POST/DELETE /api/admin/invites[/:id]` | Invitation links. |

---

## License

MIT — see [LICENSE](LICENSE).
