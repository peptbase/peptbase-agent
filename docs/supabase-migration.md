# Supabase Migration

Step 8 adds optional Supabase Postgres support for PeptBase structured peptide data. The local JSON file remains in place so local development and tests continue to work without a database.

## Why JSON Fallback Remains

`data/peptides.json` is still the deterministic fallback dataset. This keeps local development fast, avoids requiring Supabase credentials for contributors, and protects the API from downtime when `PEPTBASE_DATA_SOURCE=auto`.

## Tables

`public.peptides` stores the structured peptide profile:

- `slug`
- `name`
- `category`
- `summary`
- `mechanism_of_action`
- `research_context`
- `use_cases`
- `safety_notes`
- `dosing_notes`
- `evidence_level`

`public.citations` stores citations linked to `public.peptides.id`:

- `title`
- `authors`
- `journal`
- `year`
- `url`
- `doi`
- `note`

## Create A Supabase Project

1. Create a Supabase project.
2. Open the SQL editor.
3. Run `supabase/migrations/001_init_peptbase.sql`.
4. Copy the project URL and service role key into your server-side environment.

Required environment variables:

```bash
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
PEPTBASE_DATA_SOURCE=auto
```

`SUPABASE_ANON_KEY` is optional for this milestone. API routes and seed scripts use the server-only service role key.

## Seed Data

Seed Supabase from `data/peptides.json`:

```bash
npm run db:seed
```

The seed script upserts peptides by `slug`, deletes existing citations for each peptide, then inserts citations from the JSON dataset.

## Check Data

Verify seeded counts and the BPC-157 record:

```bash
npm run db:check
```

## Data Source Modes

Use local JSON only:

```bash
PEPTBASE_DATA_SOURCE=local
```

Use Supabase only:

```bash
PEPTBASE_DATA_SOURCE=supabase
```

Use Supabase when configured and otherwise fall back to local JSON:

```bash
PEPTBASE_DATA_SOURCE=auto
```

`auto` is the default when `PEPTBASE_DATA_SOURCE` is missing.

## Production Note

`SUPABASE_SERVICE_ROLE_KEY` must only be used server-side. Do not expose it to browser code, client bundles, public logs, or OpenClaw manifests.
