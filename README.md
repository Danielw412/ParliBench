# ParliBench

Compare AI models on parliamentary debate prep. Anyone can read the leaderboard. A judge signs in, reads two anonymous answers to the same motion and chooses the one they would use. Rating individual skills is optional. Scores measure preference for prep material, not tournament wins.

The public site opens on human judgments. Use the task tabs to compare Government, Opposition or Rebuttal. The filters also offer AI judgments, combined results, skills, topic categories and previous configurations. Models with no matching votes stay unranked.

## Run locally

Use Node 22.12+ and npm. On a machine with dacq, prefix installs, checks and benchmark runs with `dacq run --`. Leave the development server outside the queue.

```sh
npm ci
npm run setup
npm run db:migrate
npm run dev
```

Open [ParliBench](http://127.0.0.1:5173). Vite forwards the API to the Worker on port 8787. Choose one starting point.

- **Try the UI** with `npm run db:seed` in a second terminal. Sign in as `demo_debater` with PIN `246810`. This creates four fictional models, four motions and example votes. Keep demo data local. The seed refuses to vote on base models.
- **Start a benchmark** by registering an account, then running `npm run admin:grant -- YOUR_USERNAME` in a second terminal. Reload the site, open **Admin → Motions** and add a motion, or use a Parli Stack file as shown below. Existing installations can use their current admin account.

## Run models

The Worker manages claims, prompt snapshots, blind matchups and votes. A local command runs the models using the installed Codex and Claude Code CLIs. Sign in to the relevant CLIs on the runner machine first. Running the benchmark uses those accounts' quotas and may incur charges.

```sh
npm run bench                             # offline preview when signed out
export PARLIBENCH_USER=YOUR_USERNAME
read -rs -p 'Admin PIN: ' PARLIBENCH_PIN
export PARLIBENCH_PIN
npm run bench                             # preview using the current catalog
npm run bench -- --run --limit 2          # first pair on a new two-model benchmark
npm run bench -- --run                    # fill remaining eligible slots, up to 100
unset PARLIBENCH_PIN
```

For a remote Worker, set `PARLIBENCH_API` to its trusted HTTPS URL ending in `/api`. The default is `http://127.0.0.1:8787/api`. A session bearer token in `PARLIBENCH_TOKEN` can replace the username and PIN. The CLI signs out sessions it creates. Keep all credentials out of Git and `VITE_*` variables.

- **One entry per model.** The [defaults](shared/models.ts) are the GPT-6.3 Astra and Claude Opus 5.5 writers from Parli Stack. The first run registers both if no base models exist. After that, the runner uses active base models. Add a versioned ID in **Admin → Models** or repeat `--model` to select specific releases. Use `--sync` instead of `--run` to register without generating. Neither flag is needed for previews.
- **One protocol.** GPT runs through Codex and Claude through Claude Code at high effort. Each claim gets a fresh temporary directory, the rendered prompt over stdin and a new session with tool restrictions. The runner saves the final message, time and settings through the same validation as manual entry. Provider harnesses still differ in their system instructions and how they interpret effort. There is no fallback to another tested model.
- **One pass.** The runner rotates through models in a common motion and task order. Open and active answers count as coverage. Run the same command again after adding a motion or model. A scheduler such as cron can invoke it on an authenticated machine. The Worker never starts local processes. Rebuttal waits for a saved template, a frozen Government case and each model's structured Opposition case.
- **Recovery.** A failed generation releases its claim and stops the batch. An interrupted process can leave an open claim. Review **Admin → Run history** before releasing it. If saving an answer fails, check for a committed response first. The runner saves a private copy under `.bench-pending/` for manual recovery through **Next Run**. These files contain raw answers and prompts.

## Optional Parli Stack integration

Use files you choose. The dashboard can stay offline. For example, from this checkout with the sibling repository present, preview the motion in a practice fixture.

```sh
npm run bench -- --parli ../parli-stack/parli-dashboard/test/fixtures/board-opp/fixture.json
npm run bench -- --writers /path/to/prep-settings.json --parli /path/to/round.json --sync
```

- `--writers` reads only model IDs from the Government and Opposition writer lists. It deduplicates them across sides, reports unsupported providers and stops if none are compatible. It does not copy effort, research tools, framing choices or agents. Use the flag again on each scheduled run to follow changes without retiring previous releases.
- Each `--parli` reads a single round, run or fixture JSON object with a top-level `motion`. Motions default to Serious. Add `--informal` for informal motions. Existing motions are matched ignoring case and whitespace. A run covers **all active motions** for the selected models. Only add motions suitable for sharing with judges and providers.
- Keep collaborative dashboard outputs separate. To measure the benefit of research, multiple writers or human curation, use a separate assisted-prep benchmark on the same frozen motions. Mixing those answers into the base-model leaderboard would make the source of a score difference unclear.

## Upgrading

Apply [migration 0007](migrations/0007_base_models.sql) before deploying the updated Worker. Existing records retain their IDs, prompts and votes. The migration registers GPT-6.3 Astra and Claude Opus 5.5 on existing populated catalogs. Fresh databases start empty. **Registering the first base model switches new runs, Arena and default rankings to base models.** Earlier ballots remain in history and under **Filters → Previous configurations**. Deactivation preserves votes. Use a new ID when the underlying release changes.

The optional Gemini extractor now requires both `GEMINI_API_KEY` and `GEMINI_EXTRACTOR_MODELS`. With no model list, extraction uses the deterministic parser and supports manual correction. No model credentials are needed to browse, judge or test.

See [deployment](#cloudflare-d1-and-worker-deployment), [admin tools](#admin-workflow), [scoring](#ranking-methodology) and the [API](#api-overview) below.

## Commands and structure

```sh
npm run typecheck       # frontend, shared types, Worker, scripts, tests
npm test               # statistical unit tests + Worker/D1 integration tests
npm run build          # dist/ for Workers Static Assets
npm run build:worker   # Wrangler production bundle dry run; does not deploy
npm run check          # all of the above
npm run types          # regenerate Worker environment types after config changes
```

| Path | Purpose |
| --- | --- |
| `src/` | React application, accessible native controls, self-hosted fonts |
| `worker/` | HTTP API, auth, matchmaking, imports, statistics, ranking engine |
| `shared/` | Metric, task, vote, and API response types |
| `migrations/` | Versioned D1 SQL schema and default ranking weights |
| `scripts/` | Local secrets, demo corpus, admin bootstrap, benchmark runner and harnesses |
| `tests/` | Vitest statistical tests and real Miniflare/SQLite API tests |
| `.github/workflows/` | Validation and a one-time redirect for legacy bookmarks |

On restricted Windows environments, Vite, Wrangler, Vitest, and tsx need permission to spawn their bundled local subprocesses. No external AI access is needed.

## Cloudflare D1 and Worker deployment

[ParliBench](https://benchmarks.dwng.dev/debate) uses one Cloudflare Worker, `parlibench-api`, with Workers Static Assets and the existing `parlibench` D1 database. Vite builds for `/debate/`. React Router and the browser API client use that same base. The Worker serves client routes, static files and `/debate/api/*`. It also accepts `/api/*` for earlier API clients and the local Vite proxy. Keep this hostname limited to trusted apps because they share a browser origin.

**Push to GitHub to deploy.** Cloudflare Workers Builds is connected to `Danielw412/ParliBench`. The triggers live in the Worker's Settings → Builds. Both run `npm run build` from the repository root.

| Branch | Cloudflare command | Result |
| --- | --- | --- |
| `main` | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` | Apply pending migrations and publish the site and API together |
| Other branches | `npx wrangler versions upload` | Upload an inactive version without migrating D1 or changing production traffic |

GitHub Actions runs validation separately. Wait for checks before merging. For a normal release, verify the main build in Cloudflare and check the live health endpoint. Do not deploy again from your terminal.

For manual recovery, use an authenticated Wrangler account with Worker script, D1 and custom domain permissions. Set `CLOUDFLARE_ACCOUNT_ID` when you have access to several accounts. Confirm the zone and D1 ID in [wrangler.jsonc](wrangler.jsonc) before deploying from a clean checkout of main.

```sh
npm ci
npm run check
npx wrangler d1 migrations apply parlibench --remote
npx wrangler deploy
curl --fail https://parlibench-api.danielruoqiao.workers.dev/debate/api/health
```

The check builds the frontend into `dist` and validates the Worker bundle. Wrangler uploads both together and provisions the custom domain and TLS. Verify that health reports production and refresh [Arena](https://benchmarks.dwng.dev/debate/arena) directly. Never run the demo seed against production.

For a separate installation, create a D1 database, change the binding, domain and allowed origin, and set a random Worker secret of at least 32 characters with `npx wrangler secret put PIN_PEPPER`. Keep the existing secret on upgrades. Changing it invalidates PIN verification. Store other secrets on the Worker as well.

**Redirect old ParliBench bookmarks** is a one-time manual workflow for the former GitHub Pages address. It publishes only a redirect after checking Cloudflare health. Users must sign in again on the new origin.

For production runs, set `PARLIBENCH_API=https://parlibench-api.danielruoqiao.workers.dev/debate/api` and follow [Run models](#run-models). This endpoint serves the same Worker and D1 database. The public domain may issue a browser challenge to command-line clients. Keep Codex and Claude Code sessions on the runner.

## User flow, privacy, and security

- Registration accepts a case-insensitive unique username (3–24 letters, digits, underscores), an exact 4- or 6-digit PIN, and a debater type. Registration enters the Arena immediately. There are no guests, email addresses, OAuth, or recovery.
- PINs use PBKDF2-SHA256 with 100,000 iterations, a random per-account salt, and a server-only pepper. Short PINs have low entropy, so account and IP attempt limits are essential. D1 stores fixed-window counters, including a 10-attempt account limit per 15 minutes. Registration is capped per IP. The deployment should retain Cloudflare’s normal edge protections.
- Sessions are 256-bit random bearer tokens, stored as SHA-256 hashes in D1, valid for 30 days, and revoked on logout. The frontend stores its token in localStorage for persistent login on the current origin. As with any bearer token, script access can expose it; the app renders responses without HTML, remote media, or executable Markdown and contains no third-party analytics scripts.
- CORS uses an exact allowlist, handles preflight, and never uses a wildcard. All API responses use `no-store`; tokens and secrets never appear in URLs. Mutations are parameterized and validated with Zod. Request bodies are streamed into a bounded 2 MB buffer.
- Administrator access is a property of a user account (`users.is_admin`), not a shared password. Every `/api/admin` request re-reads the account behind the session bearer token, so a revoked role applies immediately to sessions that are already open. There is no admin header, admin secret, or admin-only credential to leak, and the frontend never holds one.
- Public profiles expose identity, debater type, aggregate counts, and personal rankings. Individual voting history is private to its owner. Public system pages never expose run text, raw outputs, prompts, or responses by ID.
- The Arena assigns complete responses to authenticated users. System metadata, response IDs, raw output, and tool provenance are withheld from its payload. It does not truncate responses. “Reveal system names after voting” defaults off and is saved server-side. This prevents direct identity disclosure, not statistical inference by an adversarial user who recognizes response style or correlates live ranking changes.

## Administrator accounts

Administrator access is a role on a user account. Sign in normally, then open [Admin](https://benchmarks.dwng.dev/debate/admin) (locally `/admin`); the link appears in the main navigation for administrators. Non-administrators get an explicit refusal, and the server rejects every `/api/admin` request from an account without the role, so hiding the link is presentation only.

- **Initial administrator.** Migration [`0003_account_admins.sql`](migrations/0003_account_admins.sql) adds `users.is_admin` and promotes the existing `dannywang` account, but only when the database has no administrator yet. It is a no-op on a database where that account does not exist or an administrator already does, so re-running migrations never changes an established deployment.
- **Granting and revoking.** An administrator opens **Accounts** in `/admin` to view every account and switch its role. Revoking applies immediately to sessions the other person already holds.
- **Last administrator.** The backend refuses any change that would leave zero administrators, including an administrator revoking their own access. Promote a replacement first.
- **Recovery.** If a deployment somehow has no administrator, grant one straight in D1 with `npm run admin:grant -- <username> --remote` (omit `--remote` for the local database). This needs Cloudflare credentials, so it is not a path an application user can take.

## Admin workflow

`/admin` is a console with grouped sections. Every section is a URL (`/admin?section=responses&system=demo-atlas`), so filters, open records, and reloads keep their place. Every endpoint is protected by account-based administrator authorization.

| Group | Section | What an administrator can do |
| --- | --- | --- |
| Benchmark | **Overview** | Totals, 7-day activity, a needs-attention list (failed or missing extraction, runs in progress, abandoned assignments, missing Rebuttal prompt or pool), responses by task, a system × motion coverage matrix, and recent responses, votes, and admin changes |
| | **Next Run** | Automatic runner instructions and manual claim, record and release controls |
| | **Run history** | Every started run by status, system, and task; release in-progress runs; delete finished or released run records |
| Content | **Responses** | Search and filter every response (system, topic, task, active, extraction, frozen, sort); bulk activate, deactivate, retry extraction, or delete. A response opens with its counts and tools: display text, audited record correction, structured case, source inputs, raw output and prompt, full history, activate/deactivate, delete |
| | **Models** | Register a model, inspect coverage, scores and duration, rename it, activate or deactivate it, or preview deletion |
| | **Motions** | Per-topic statistics, create, edit motion/category/metadata, activate/deactivate, delete |
| | **Prompts** | Versioned templates with usage counts; load any old version into the editor to restore it as a new version |
| | **Rebuttal Pool** | Freeze one or many Government cases, correct structure, and explicitly remove an unused frozen source |
| Judgments | **Human votes** | Filter by system, topic, task, judge type, or judge; inspect the exact texts, orientation, and metric votes; delete a judgment; clear abandoned assignments |
| | **AI judges & votes** | Edit or delete judges, browse and inspect AI judgments with explanations and snapshots, delete individual judgments |
| | **Ranking weights** | Source shares and per-task metric weights with live totals |
| Data | **Manual entry**, **JSON import** | Single records or atomic batches through the same validation |
| | **Export & backup** | Download a re-importable case corpus, or a full backup of every benchmark table without PIN hashes, salts, or sessions |
| People | **Accounts** | Search accounts with vote and session counts; grant or revoke admin, change judge type, rename, reset a PIN, sign out every session, view a judge's votes, delete an account |
| | **Audit log** | Every administrator change with actor, time, summary, and details; searchable and filterable |

### Corrections, deletion, and the audit log

- **Deletion previews.** Every destructive action shows what the server will remove before it runs: responses, dependent Rebuttals or legacy pipeline stages, matchups, Arena assignments, human and AI votes, run records, frozen sources, judges, and sessions. Large deletions require typing `delete`. Deletions cascade in one atomic D1 batch, children first, and keep foreign keys intact. Rankings recalculate without the removed votes.
- **Deactivate instead of delete** when a response, system, or topic should leave new runs and matchups but keep its votes.
- **Record corrections.** A response's raw output, prompt, generation time, interface, reasoning, configuration, duration, context, sample, and system can be corrected. Each correction first stores the exact prior state in `response_revisions` with the administrator and reason; the provenance trigger still rejects any update that skips this step. Topic, task, source cases, prompt revision, and Rebuttal input snapshots never change: delete and re-import instead. Reassigning a system is refused when it would pair a system against itself, break a Rebuttal's own-Opposition relationship, or reuse a reserved sample. Correcting raw output can re-run extraction, which first marks the old structured case stale.
- **Blocked deletions.** You cannot delete your own account or the last administrator. Accounts that authored prompt revisions or froze Rebuttal sources are permanent authors; revoke their access and reset their PIN instead. A frozen source cannot be removed while any Rebuttal response or in-progress run uses it.
- **Audit log.** Every administrator mutation, including imports, run starts and recordings, exports, and weight changes, writes an `admin_audit` row with the actor's username snapshot. A deleted response keeps its full record in the audit entry. Human votes remain the judge's own data: administrators can inspect or delete them, never edit them.

### Next Run scheduling

For manual work, expand **Start or finish a run manually**. Choose **All systems** for global coverage balancing, or an active system to restrict recommendations. The selection persists in session storage. **Another option** respects that filter and excludes the current option when alternatives exist. An inactive or otherwise unavailable selected system produces an explicit empty state.

Government Case and Opposition Case are independent active-system × active-topic tasks. Each receives only the motion. Recommendations show system configuration, task, motion, sample, and the fully rendered prompt. Copy it, start the run, execute it externally, paste the raw response, and save. The backend snapshots the latest rendered prompt and revision when **Start this run** is clicked. Use the started run's Copy prompt action if a template changed after the recommendation appeared.

Open claims count as coverage and survive reload. Uncovered combinations come first; then the least-covered combinations are balanced by system, topic, pair, and side. Samples stay unique across concurrent tabs and direct imports. Claim resolution and response insertion are one atomic transaction. A failed import keeps the claim open. Claims snapshot system/topic metadata as well as the exact prompt, so in-progress work remains inspectable after a catalog change.

### Versioned prompts

[`prompts/government.txt`](prompts/government.txt) and [`prompts/opposition.txt`](prompts/opposition.txt) are the only default prompt sources. The Worker bundles them as text and seeds version 1 into D1 on first prompt/scheduler access. Runtime edits insert immutable `prompt_revisions` rows. Required `{MOTION}` placeholders are replaced in one pass; missing and unknown placeholders are rejected. Prompt revision edits cannot mutate started claims or historical response prompts.

No Rebuttal prompt is seeded. Its wording is deferred. The provisional template contract accepts `{MOTION}`, `{GOVERNMENT_CASE}`, and `{OPPOSITION_CASE}`; that contract can be changed when the final prompt is supplied. Saving a valid Rebuttal template enables otherwise executable Rebuttal recommendations.

### Structured results and optional Gemini

Raw output stays exact and canonical, including whitespace. After the response import commits, deterministic parsing recognizes the supplied case headings and validates [`shared/cases.ts`](shared/cases.ts). Derived JSON and revision history live separately in `structured_cases` and `structured_case_revisions`. Failure never rolls back or deletes the benchmark response. Next Run, Responses, and Rebuttal Pool expose extraction status, retry, and manual JSON correction.

When the parser cannot identify the required fields, the optional extractor tries the comma-separated IDs in `GEMINI_EXTRACTOR_MODELS` in order, with a six-second deadline per attempt. Set this Worker variable to a model available to your account. There is no built-in list to go stale. Generated JSON must pass strict validation and a mechanical verbatim check. Extraction never edits the original response.

Gemini receives a compact schema derived from the shared case schema: field types, required fields, object shape, and the schema version. Large string/array bounds and numeric constraints are enforced locally after generation, alongside the verbatim check, instead of being sent to Gemini's constrained decoder. This avoids coupling API schema acceptance to application validation limits.

Upstream HTTP failures retain Gemini's status and message (bounded and with API keys redacted) in the extraction error and the `gemini_extraction_http_error` Worker log event. Search Worker logs by that event or `response_id`; the log includes the attempted model and HTTP status. Older `HTTP 400` records cannot reveal the original provider message because it was discarded; retry extraction after deploying to capture details. Token usage alone does not confirm that a request returned usable, validated output.

To enable Gemini in production, create a key in [Google AI Studio](https://aistudio.google.com/apikey), then run:

```sh
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put GEMINI_EXTRACTOR_MODELS
```

Provide the key and model list at the respective prompts. For local use, add both variables to the ignored `.dev.vars` file and restart `npm run dev`. Never use `VITE_*` for this key. With no key, parsing and manual correction still work. The Worker deployment workflow preserves separately configured secrets.

Arena uses the structured representation as readable headings, paragraphs, and subtle separation when it can be safely blinded. Missing/invalid structure falls back to validated display text. Explicit display edits take precedence. Each assignment snapshots exactly the rendered text and shared context shown to its judge; subsequent edits never rewrite the assignment.

### Frozen Rebuttal Pool

Admins select exact Government response IDs from the pool list. Freezing stores the response ID, topic, administrator, time, and a compact case snapshot. Neither the source nor its frozen content changes when rankings, extraction, or display text change. An inactive response or missing structured case is clearly marked unavailable; another source is never substituted. Removing a frozen source is an explicit administrator action, refused while any Rebuttal response or in-progress run uses it; `rebuttal_pool_removals` keeps the removed snapshot, and the database trigger rejects any deletion without that record.

A future Rebuttal run requires an active topic and tested system, a Rebuttal prompt revision, an available frozen Government source on that topic, and that tested system's own structured Opposition response on the topic. Government can come from another system. The scheduler chooses the earliest available Opposition sample deterministically. Every tested system is eligible to answer the same frozen sources.

[`coreCaseForRebuttal`](shared/cases.ts) centrally derives only contention `title`, `claim`, `warrants`, and `impact`. Comparative analysis, likely responses, defenses, round priorities, and system identity are excluded. Claims and responses retain immutable source IDs and exact compact input snapshots. Rebuttal Arena and AI comparisons require the same topic and frozen Government response and different tested systems; each system may use its own Opposition case.

### Imports, provenance, and history

Manual Entry handles independent cases, AI judges and votes. Use Models and Motions for catalog entries. JSON imports accept up to 500 records / 2 MB atomically; split large vote batches where appropriate. Main keys are `systems`, `topics`, `responses`, `ai_judges`, and `ai_votes`. See [`worker/validation.ts`](worker/validation.ts) and [`demo/benchmark.json`](demo/benchmark.json).

Every run retains system, topic, task, exact prompt/raw output, time, interface, reasoning, configuration, duration, sample, and context. Database triggers protect provenance: an administrator correction must record the state it replaces, and structural relationships never change. Display and structure revisions are separate. New Rebuttals additionally require Government/Opposition source IDs and compact input snapshots; prefer Next Run to assemble these safely.

Prediction, Standardized Rebuttal, Full Opposition, and old pipeline Rebuttals remain stored but are excluded from new scheduling, active rankings, and Arena filters. Historical relationship arrays remain accepted for archival imports; they are not offered in normal Manual Entry. Legacy assignments and vote snapshots remain accessible in judgment history.

Migration `0005_three_capabilities.sql` rebuilds the constrained response/claim tables while retaining historical rows and checks actual foreign-key integrity before committing. Legacy open claims without prompt snapshots are retained as released history; restart those runs with an explicit prompt version.

Migration `0006_admin_console.sql` is additive: it adds `responses.provenance_revision`, `response_revisions`, `rebuttal_pool_removals`, and `admin_audit`, replaces the provenance and frozen-pool triggers with their audited forms, and adds indexes for console statistics. Existing rows start at revision 1 unchanged.

### AI judgments

An AI judge has its own unique ID and references a system configuration. Each imported AI vote specifies `judge_id`, `response_a`, `response_b`, `overall`, optional metric votes, `version`, ISO UTC `judged_at`, optional `explanation`, and **`snapshot_a` / `snapshot_b`**, the exact texts judged offline. The import normalizes pair order and vote direction. Historical versions remain; rankings use only the latest timestamp (then ID as deterministic tie-break) per judge and response pair. Multiple distinct AI judges can be selected individually or pooled.

Votes use `2` = A much better, `1` = A better, `0` = tie, `-1` = B better, `-2` = B much better. Metric skips are null or omitted; overall never allows skip. AI explanations and snapshots are admin data, not publicly browsable.

## Matchmaking and reconstructability

Matchups are unique canonical pairs of different-system responses with the same topic/task and, for Rebuttal, frozen Government source. A/B swaps do not make a new pair. Every assignment has a secure random ID, orientation, full text snapshots, shared-case snapshot, user, and timestamp. A unique `(user_id, matchup_id)` constraint atomically prevents duplicates across tabs, including abandoned comparisons. Reloading or requesting another matchup consumes a new pair; only voting history reopens a judged pair.

Candidate priority combines globally under-judged system pairs, under-judged individual response pairs, the user’s per-system exposure, a penalty for any of the last three topics, and random exploration. All filters are applied before selection. Inactive topics/systems/runs are excluded. A/B randomization uses Web Crypto. There is no speculative next-match prefetch that could consume unseen assignments.

Human votes store the canonical orientation. Edits update one current vote, replace its metric rows, and append an audit revision within one D1 batch. Original display snapshots and all vote revisions remain. Rankings are recalculated on reads, so edits are reflected immediately without a background cache refresh.

## Ranking methodology

The replaceable `RankingEngine` interface lives in `worker/ranking.ts`. V1 uses regularized **Bradley–Terry**, not averaged numeric ratings:

`P(A beats B) = sigmoid(skill_A − skill_B)`.

Five-level preferences are fractional pairwise outcomes: `[0, 0.25, 0.5, 0.75, 1]` for `[B much better, B better, tie, A better, A much better]`. The likelihood is optimized with Newton updates and a weak zero-centered Gaussian prior (standard deviation 2). This yields finite estimates for undefeated systems and sparse comparison graphs. No 1–10 scoring is used.

- **Overall Preference:** only the required overall comparison.
- **Individual metric:** only non-skipped votes for that metric.
- **Weighted Benchmark:** separate pairwise observations for available metrics, weighted by the backend’s task-specific weights. Weights renormalize over judged metrics on that ballot. All metrics together contribute at most one ballot’s likelihood mass; a five-metric ballot is not five independent comparisons.
- **Personal profiles:** query only the selected user’s human votes. Global AI/human votes never leak into the personal calculation. These are not user-defined weights.
- **Combined:** normalize the human and AI likelihood masses to configured shares (default 50/50). Downweight the larger source instead of multiplying the smaller source into false precision. If a source is absent, the result uses the available nonzero-weight source and reports the missing source. Human subgroup filters affect only human observations; AI judge selection affects only AI observations.

Default task weights:

| Metric | Government Case | Opposition Case | Rebuttal |
| --- | ---: | ---: | ---: |
| Argument Strength | 45% | 45% | 30% |
| Evidence / Examples | 20% | 20% | 15% |
| Creativity | 20% | 20% | 10% |
| Strategic Prioritization | 15% | 15% | 15% |
| Rebuttal Quality | — | — | 30% |

Threat Identification is excluded from active scoring and filters.

Reported values:

- Score: `100 × sigmoid(skill)`, predicted preference against a zero-skill reference. Not an absolute quality grade.
- Elo-style rating: `1500 + (400 / ln(10)) × skill`.
- Win share: weighted fractional outcomes, including ties and preference strength.
- Comparisons: unique contributing ballots, not number of metrics. Zero-observation systems remain visible and unranked.
- 95% intervals: inverse of the full penalized Hessian, centered to account for covariance between opponents, transformed to score/rating space. These are approximate regularized model intervals, not guarantees of population-level accuracy.
- Low confidence: fewer than 20 ballots, effective likelihood mass below 10, wide uncertainty, or a disconnected comparison graph. Disconnected components cannot be reliably ordered against each other even if the prior supplies a numerical score.

Head-to-head uses direct pairs only, requires at least 5 ballots and effective mass of 3 for each breakdown, and reports fractional win shares with weighted Wilson interval approximations. Inadequate slices explicitly say “Insufficient data.”

## API overview

Use `/debate/api` on production and `/api` in local development. Protected routes use the same `Authorization: Bearer <session>` credential, and `/api/admin/*` additionally requires the session's account to be an administrator.

| Method / route | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register`, `POST /auth/login` | Public, rate limited | Account + session |
| `GET /auth/me`, `POST /auth/logout`, `PATCH /settings` | User | Session and reveal preference |
| `POST /arena/next?category=&task=` | User | Reserve one unseen blind pair |
| `POST /judgments/:id`, `PUT /judgments/:id` | Owner | Submit / edit vote |
| `GET /judgments?offset=`, `GET /judgments/:id` | Owner | Paged history / original snapshots |
| `GET /leaderboard` | Public | Filtered rankings |
| `GET /profiles/:username[/leaderboard]` | Public | Counts / isolated personal rankings |
| `GET /systems`, `GET /systems/:id` | Public | Metadata and performance only |
| `GET /compare/:a/:b`, `GET /ai-judges`, `GET /stats`, `GET /health` | Public | Comparisons and catalog summaries |
| `GET /admin/catalog`, `POST /admin/import` | Admin | Private catalog, accounts and roles / atomic imports |
| `GET /admin/next-run?system=&exclude=&uncovered=1` | Admin | Recommended run and open claims. Optional uncovered=1 skips repeats |
| `GET /admin/prompts`, `POST /admin/prompts` | Admin | List history / create prompt revision |
| `GET /admin/rebuttal-pool`, `POST /admin/rebuttal-pool` | Admin | Inspect sources / freeze exact `response_ids` |
| `GET /admin/responses/:id/structure`, `PUT /admin/responses/:id/structure` | Admin | Inspect / correct derived JSON |
| `POST /admin/responses/:id/structure/retry` | Admin | Retry deterministic and optional model extraction |
| `POST /admin/runs` | Admin | Claim a recommended run. Send `uncovered: true` to reject stale repeats |
| `POST /admin/runs/:id/response` | Admin | Import the response for an in-progress run |
| `POST /admin/runs/:id/release` | Admin | Return an in-progress run to the queue |
| `GET /admin/responses/:id`, `PATCH /admin/responses/:id` | Admin | Run inspection / display text and active status |
| `PUT /admin/responses/:id`, `DELETE /admin/responses/:id?reason=` | Admin | Audited record correction / cascading delete |
| `GET /admin/responses?system=&topic=&task=&active=&extraction=&frozen=&q=&sort=&offset=&limit=` | Admin | Filtered, paged response list |
| `GET /admin/responses/:id/detail`, `POST /admin/responses/bulk` | Admin | Counts and full history / bulk activate, deactivate, retry extraction, delete |
| `GET /admin/overview`, `GET /admin/options`, `GET /admin/audit?entity=&q=` | Admin | Dashboard / filter choices / audit log |
| `GET /admin/system-stats[/:id]`, `GET /admin/topic-stats` | Admin | Per-model and per-topic statistics and rankings |
| `PUT /admin/systems/:id`, `PUT /admin/topics/:id` | Admin | Metadata and active status |
| `DELETE /admin/systems/:id`, `DELETE /admin/topics/:id` | Admin | Cascading delete |
| `GET /admin/impact/:kind/:id` | Admin | Deletion preview for `response`, `system`, `topic`, `judge`, or `user` |
| `GET /admin/judges`, `PUT /admin/judges/:id`, `DELETE /admin/judges/:id` | Admin | AI judges |
| `GET /admin/ai-votes[/:id]`, `DELETE /admin/ai-votes/:id` | Admin | Browse, inspect, delete AI judgments |
| `GET /admin/human-votes[/:id]`, `DELETE /admin/human-votes/:id` | Admin | Browse, inspect, delete human judgments |
| `POST /admin/assignments/cleanup` | Admin | Clear unvoted assignments older than N hours |
| `GET /admin/runs?status=&system=&task=`, `DELETE /admin/runs/:id` | Admin | Run history / delete a finished run record |
| `DELETE /admin/rebuttal-pool/:responseId?reason=` | Admin | Remove an unused frozen source |
| `PUT /admin/weights` | Admin | Complete metric and source weight configuration |
| `GET /admin/accounts?q=&role=` | Admin | Accounts with activity counts |
| `PATCH /admin/users/:id`, `DELETE /admin/users/:id` | Admin | Role, judge type, username / delete an account and its votes |
| `POST /admin/users/:id/pin`, `DELETE /admin/users/:id/sessions` | Admin | Reset a PIN / sign out every other session |
| `GET /admin/export?scope=corpus\|backup` | Admin | Re-importable corpus or credential-free full backup |

Leaderboard filters include `scope=current|archive`, `source=human|ai|combined`; `subgroup=all|Parliamentary Debater|Non-Parliamentary Debater`; `category=all|Serious|Informal`; `task=all|government|opposition|rebuttal`; `metric=overall|weighted|argument|evidence|creativity|strategy|rebuttal`; optional `judge=<id>`. Invalid enums return 400.

## Verification and MVP boundaries

Tests cover auth, imports, immutable provenance, prompt rendering/version snapshots, system filters, deterministic extraction and model fallback, manual revisions, frozen source fairness, Rebuttal relationships, concurrent claims/saves, historical-task exclusion, populated migration integrity, ranking statistics, and the admin console: role enforcement on every console route, statistics, audited corrections and trigger enforcement, cascading deletes with foreign-key checks, frozen-source removal, account management, exports, and the audit log. Integration tests forbid real model network requests; extractor tests inject mocked Gemini responses.

This is a small-corpus MVP. Ranking fitting and import reference validation currently load the selected observations/catalog into memory; the full Hessian inversion is cubic in the number of systems. Before scaling to a large public benchmark, add incremental sufficient-statistic aggregation, bounded admin catalog pagination, and scheduled pruning of expired rate-limit rows. Matchup construction is quadratic per topic/task. Application-level blinding does not prevent inference attacks against tiny datasets; public live results and self-selected judge populations have methodological limits. Confidence intervals do not account for correlated judges, repeated topic content, or systematic dataset selection bias.

The app cannot verify the empirical truth of imported arguments or prove fresh-thread creation for manual imports. Those remain corpus curation responsibilities. Future tags, domain, difficulty, and motion type fit in topic `metadata_json` initially, with normalized tables when filtering requirements become concrete.
