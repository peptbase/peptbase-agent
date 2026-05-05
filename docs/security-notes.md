# Security Notes

PeptBase Agent is research-only. It does not provide medical advice, personalized dosing, treatment plans, diagnosis, cure claims, or prevention claims.

## Medical Safety

- All medical and peptide-related output is for research and educational purposes only.
- The API does not provide personalized dosing instructions.
- The API does not provide treatment, diagnosis, cure, or prevention claims.
- Protocol output is a research-context summary, not a personalized protocol.
- Responses include the shared disclaimer when returning research content.

## LLM Safety

- The Copilot-compatible LLM provider receives only matched PeptBase context from the active data source.
- LLM responses are parsed as JSON and validated before being returned.
- Citations are filtered against the local PeptBase dataset.
- Unknown citations, invented peptide items, and unsupported stack items are removed by guardrails.
- If the LLM provider fails or returns invalid JSON, the endpoint falls back to deterministic local output.

## Secrets

- API keys must not be committed.
- `COPILOT_API_KEY` should be configured only in environment variables or deployment secrets.
- `PEPTBASE_API_KEY` is used for optional protected deployments when enabled.
- `.env` and local environment files are ignored by Git.

## API Key Protection

API key protection is optional and disabled by default. Set:

```text
PEPTBASE_REQUIRE_API_KEY=true
PEPTBASE_API_KEY=your_secret
```

When enabled, protected endpoints require this request header:

```text
x-peptbase-api-key: your_secret
```

Use this for protected deployments or private OpenClaw integrations. Do not commit `PEPTBASE_API_KEY`, and do not expose it in client-side code.

The public health endpoint remains available without an API key:

```text
GET /api/health
```

## Wallet-Gated Access

Wallet auth uses a challenge nonce flow:

1. `POST /api/auth/challenge` creates a sign-in message with a nonce.
2. The client signs the exact message with a Solana wallet.
3. `POST /api/auth/verify-wallet` verifies the base58 signature against the wallet public key.
4. A successful verification returns a wallet session token with `research` access.

Challenge behavior:

- Challenges expire after 10 minutes by default.
- A used challenge is deleted after successful verification.
- Expired challenges are invalid and cleaned up opportunistically.

Session behavior:

- Wallet sessions expire after 24 hours by default.
- Expired sessions are invalid and cleaned up opportunistically.
- Session tokens can be sent as `Authorization: Bearer <session_token>` or `x-peptbase-wallet-session`.

Current storage is in-memory and suitable for local development only. Production should use Redis, Postgres, or another durable shared store for challenges and sessions.

Production should also add:

- Rate limiting
- CSRF-aware frontend handling if applicable
- Domain binding
- Chain/network intent
- Replay protection across deployments
- HTTPS-only cookies or signed session JWT if needed
- Monitoring and audit logs

## Supabase Data Source

- `SUPABASE_SERVICE_ROLE_KEY` is server-only.
- Do not expose `SUPABASE_SERVICE_ROLE_KEY` to browser code, client bundles, logs, or manifests.
- Row Level Security is enabled for `peptides` and `citations`.
- Public read policies allow selecting peptide and citation records.
- No public insert, update, or delete policies are added.
- The seed script requires the service role key for server-side writes.
- Future production access tiers can map wallet access to premium peptide fields.

## OpenClaw Integration Boundaries

- OpenClaw should limit network access to the configured PeptBase Agent base URL only.
- OpenClaw should treat PeptBase Agent as a read-only research tool.
- The tool should not execute commands.
- The tool should not write files.
- The tool should not access private user data.
- Wallet session auth is available for user-facing gated access; API key auth is recommended for server-to-server OpenClaw integrations.
