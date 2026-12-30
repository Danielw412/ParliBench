# ParliBench

Benchmark of AI models on PHSSL parliamentary debate prep: a React and Vite site and a Cloudflare Worker with D1, served at `https://benchmarks.dwng.dev/debate`. `README.md` covers the features, runner, deployment, scoring and API. Update it when behavior changes.

## Deployment

- **Pushing to `main` deploys to production.** Cloudflare applies pending D1 migrations to the live database, then publishes the site and API. Do not also deploy from a terminal.
- Other branches upload an inactive version and change nothing live. Work on a branch and wait for the checks before merging.
- Change the schema with a new file in `migrations/`; never edit one that has been applied. The old Worker runs briefly against the new schema, so keep migrations additive.
- `npm run db:migrate` and `npm run db:seed` are local only. Never put demo data in production.
- Never change the `PIN_PEPPER` secret: every PIN would stop working. API keys stay on the server, never in `VITE_*`.

## Check

`npm run check` runs types, tests and both builds. It must pass before handoff.

## Rules the data depends on

- **History is a record.** Raw output, prompts and provenance change only through the audited correction path (`response_revisions`). Database triggers enforce this; do not work around them. Topic, task, source cases, prompt revision and Rebuttal inputs never change.
- **Runs keep the prompt they started with.** Prompt edits create a new revision.
- **Judging is blind.** Never send system, model or provider identity to the Arena before a vote. Assignments keep a snapshot of the text the judge saw.
- **Three active tasks:** `government`, `opposition` and `rebuttal`. Older tasks stay stored but must not appear in scheduling, rankings or Arena filters.
- **Case prompts receive only the motion.** An Opposition case never sees the Government case.
- **Rebuttals** answer a frozen Government case, using the same model's own Opposition case. Compare only rebuttals to the same frozen case. If a frozen source is unavailable, show that; never swap in another. Pass on only what `coreCaseForRebuttal` keeps.
- **Do not write a Rebuttal prompt** unless the user asks. They will supply it.
- **Extraction is derived data.** It never rewrites debate content, and a failure never rejects the response.
- **Open run claims count as coverage**, and two tabs must never reserve the same sample.
- **Admin:** check `users.is_admin` on the server for every `/api/admin` route, write an `admin_audit` entry for every change, and preview every deletion. Admins may delete human votes but never edit them.

## Interface

Keep the existing visual style and add no UI framework. New admin tools are sections in `src/admin/`, not new pages.
