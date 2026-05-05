# PeptBase Agent

PeptBase Agent is the API-first foundation for a research-grade peptide knowledge base. This milestone focuses on typed local peptide data, cautious educational language, reusable safety disclaimers, and working Next.js API routes.

## Current Milestone

- Next.js 15 with TypeScript and App Router route handlers
- Local JSON data with optional Supabase Postgres data source
- Type-safe peptide, citation, protocol, risk, and evidence models
- Structured PeptBase Analyst endpoint using deterministic local data
- Optional Copilot-compatible LLM provider adapter for `/api/agent`
- LLM-assisted comparison and protocol endpoints with deterministic local fallback
- OpenClaw-compatible external HTTP tool manifests and integration docs
- Optional API key protection and Solana wallet challenge/session access
- Supabase Postgres migration and seed scripts with local JSON fallback
- No RAG pipeline yet

## Folder Structure

```text
peptbase-agent/
  docs/
    api-contract.md
    openclaw-integration.md
    security-notes.md
    supabase-migration.md
    testing.md
  examples/
    openclaw/
      peptbase-agent-tool-call.json
      peptbase-agent-compare-call.json
      peptbase-agent-protocol-call.json
  scripts/
    test-api.mjs
    seed-supabase-peptides.mjs
    check-supabase-data.mjs
    test-protected-api.mjs
    test-wallet-auth-manual.md
  supabase/
    migrations/
      001_init_peptbase.sql
  app/
    api/
      auth/
        challenge/route.ts
        verify-wallet/route.ts
      health/route.ts
      agent/route.ts
      peptide/[slug]/route.ts
      compare/route.ts
      protocol/route.ts
  lib/
    agent.ts
    auth.ts
    compare.ts
    data.ts
    data-source.ts
    db-data.ts
    json.ts
    llm.ts
    prompts.ts
    protocol.ts
    safety.ts
    supabase.ts
    utils.ts
    wallet-auth.ts
  data/
    peptides.json
  types/
    peptide.ts
  openclaw.plugin.json
  openclaw.tool.json
  README.md
  .env.example
```

## Setup

```bash
npm install
npm run dev
```

The local API will be available at `http://localhost:3000`.

Type-check and build:

```bash
npm run typecheck
npm run build
```

## Testing

Run open-mode endpoint and manifest tests against a running local server:

```bash
npm run test:api
```

Run protected API-key tests against a server started with `PEPTBASE_REQUIRE_API_KEY=true` and `PEPTBASE_API_KEY=test_secret_key`:

```bash
npm run test:protected
```

See `docs/testing.md` for the full setup and coverage notes.

## API Examples

Health:

```bash
curl http://localhost:3000/api/health
```

Get a peptide by slug:

```bash
curl http://localhost:3000/api/peptide/bpc-157
```

Ask PeptBase Analyst:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"What peptides are relevant to recovery research?\",\"mode\":\"research\"}"
```

Mechanism query:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"What is the mechanism of BPC-157?\",\"mode\":\"research\"}"
```

Safety query:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"What are the safety notes for TB-500?\",\"mode\":\"research\"}"
```

Dosing context query:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"What dosing context exists for Ipamorelin?\",\"mode\":\"deep\"}"
```

No-match query:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d "{\"question\":\"Tell me about an unknown peptide\",\"mode\":\"quick\"}"
```

## Step 3: Copilot-Compatible LLM Provider

This project uses a generic OpenAI-compatible provider adapter. It does not assume GitHub Copilot exposes a public chat completion REST API.

Set these environment variables to enable provider-backed `/api/agent` responses:

```bash
COPILOT_API_KEY=
COPILOT_API_BASE_URL=https://api.openai.com/v1
COPILOT_MODEL=gpt-4o-mini
```

If `COPILOT_API_KEY` is missing, `/api/agent` falls back to local deterministic mode. The LLM only receives matched local PeptBase peptide context, and returned citations are filtered against the local dataset.

Copilot-compatible provider:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the mechanism of BPC-157?","mode":"research","provider":"copilot"}'
```

Local fallback:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the mechanism of BPC-157?","mode":"research","provider":"local"}'
```

Deep mode:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"Give me a deep research summary of Semax","mode":"deep","provider":"copilot"}'
```

## Step 4: LLM-Assisted Compare And Protocol Endpoints

`/api/compare` and `/api/protocol` support the same provider pattern as `/api/agent`. Set `provider` to `local` for deterministic local output, or `copilot` for OpenAI-compatible structured generation over local PeptBase context only. If the provider is unavailable or returns invalid JSON, the endpoint falls back to deterministic local mode.

Compare local:

```bash
curl -X POST http://localhost:3000/api/compare \
  -H "Content-Type: application/json" \
  -d '{"peptides":["bpc-157","tb-500"],"mode":"research","provider":"local"}'
```

Compare copilot:

```bash
curl -X POST http://localhost:3000/api/compare \
  -H "Content-Type: application/json" \
  -d '{"peptides":["bpc-157","tb-500"],"mode":"deep","provider":"copilot"}'
```

Protocol local:

```bash
curl -X POST http://localhost:3000/api/protocol \
  -H "Content-Type: application/json" \
  -d '{"goal":"recovery","risk_level":"conservative","mode":"research","provider":"local"}'
```

Protocol copilot:

```bash
curl -X POST http://localhost:3000/api/protocol \
  -H "Content-Type: application/json" \
  -d '{"goal":"cognitive_support","risk_level":"balanced","mode":"deep","provider":"copilot"}'
```

Invalid protocol:

```bash
curl -X POST http://localhost:3000/api/protocol \
  -H "Content-Type: application/json" \
  -d '{"goal":"muscle_gain","risk_level":"balanced"}'
```

## Step 5: OpenClaw External Tool Integration

The project now includes OpenClaw-compatible manifests for external HTTP tool registration.

- `openclaw.plugin.json` is the richer plugin-style manifest.
- `openclaw.tool.json` is a simpler HTTP tool manifest.
- `docs/openclaw-integration.md` explains how to connect it.
- `examples/openclaw` contains sample tool calls.

Local test commands:

```bash
curl http://localhost:3000/api/health
```

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the mechanism of BPC-157?","mode":"research","provider":"local"}'
```

```bash
curl -X POST http://localhost:3000/api/compare \
  -H "Content-Type: application/json" \
  -d '{"peptides":["bpc-157","tb-500"],"mode":"research","provider":"local"}'
```

```bash
curl -X POST http://localhost:3000/api/protocol \
  -H "Content-Type: application/json" \
  -d '{"goal":"recovery","risk_level":"conservative","mode":"research","provider":"local"}'
```

## Step 6: API Key Protection And Wallet-Gated Access Preparation

API key protection is optional and disabled by default.

Local open mode:

```bash
PEPTBASE_REQUIRE_API_KEY=false
```

Protected mode:

```bash
PEPTBASE_REQUIRE_API_KEY=true
PEPTBASE_API_KEY=your_local_secret
```

Public health:

```bash
curl http://localhost:3000/api/health
```

Agent without API key when protection is disabled:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"What is BPC-157?","provider":"local"}'
```

Agent with API key when protection is enabled:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -H "x-peptbase-api-key: your_local_secret" \
  -d '{"question":"What is BPC-157?","provider":"local"}'
```

Wallet signature verification is covered in Step 7.

## Step 7: Solana Wallet Signature Verification

Wallet access uses a challenge nonce flow with in-memory challenge and session storage for development. Production should use durable storage such as Redis or Postgres.

Request challenge:

```bash
curl -X POST http://localhost:3000/api/auth/challenge \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"YOUR_SOLANA_WALLET_ADDRESS"}'
```

Sign the returned message in the wallet.

Verify signature:

```bash
curl -X POST http://localhost:3000/api/auth/verify-wallet \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"YOUR_SOLANA_WALLET_ADDRESS","message":"RETURNED_MESSAGE","signature":"BASE58_SIGNATURE"}'
```

Use session token:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN" \
  -d '{"question":"What is BPC-157?","provider":"local"}'
```

## Step 8: Supabase Postgres Migration

Supabase support is optional. The local JSON dataset remains in `data/peptides.json`, and `PEPTBASE_DATA_SOURCE=auto` falls back to local data when Supabase is not configured.

Dependency:

```bash
npm install @supabase/supabase-js
```

Environment example:

```bash
PEPTBASE_DATA_SOURCE=auto
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

Migration file:

```text
supabase/migrations/001_init_peptbase.sql
```

Run the migration SQL in the Supabase SQL editor, then seed and check the data:

```bash
npm run db:seed
npm run db:check
npm run dev
```

Data source modes:

```bash
PEPTBASE_DATA_SOURCE=auto
PEPTBASE_DATA_SOURCE=local
PEPTBASE_DATA_SOURCE=supabase
```

Test active data source status:

```bash
curl http://localhost:3000/api/health
```

The service role key is server-only and must not be exposed to browser code.

## Roadmap

- OpenAI-powered RAG over peptide profiles and citations
- pgvector embeddings for semantic retrieval
- Production Solana wallet-gated access through signed wallet messages
- Production OpenClaw deployment hardening

## Safety Disclaimer

This is for research and educational purposes only, not medical advice. PeptBase does not diagnose, treat, cure, or prevent any disease.
