# API Contract

All endpoints return JSON. Research and educational responses include the shared disclaimer.

Peptide data endpoints may read from local JSON or Supabase depending on `PEPTBASE_DATA_SOURCE`.

Protected endpoints support this optional header:

```text
x-peptbase-api-key: your_key
```

Wallet sessions can also be sent with:

```text
Authorization: Bearer <session_token>
x-peptbase-wallet-session: <session_token>
```

Authentication is required only when `PEPTBASE_REQUIRE_API_KEY=true`. In protected mode, either a valid API key or a valid wallet session is accepted.

## GET /api/health

Description: Health check for the PeptBase Agent API.

Method: `GET`

Path: `/api/health`

Response body:

```json
{
  "status": "ok",
  "service": "peptbase-agent",
  "version": "0.1.0",
  "data_source": {
    "configured_source": "auto",
    "active_source": "local",
    "supabase_configured": false
  }
}
```

Error behavior: No expected validation errors.

Example curl:

```bash
curl http://localhost:3000/api/health
```

## GET /api/peptide/[slug]

Description: Retrieve a structured PeptBase peptide profile by slug.

Method: `GET`

Path: `/api/peptide/{slug}`

Optional headers:

```text
x-peptbase-api-key: your_key
Authorization: Bearer <session_token>
```

Response body:

```json
{
  "peptide": {
    "id": "string",
    "name": "string",
    "slug": "string",
    "category": "string",
    "summary": "string",
    "mechanism_of_action": "string",
    "research_context": "string",
    "use_cases": ["string"],
    "safety_notes": "string",
    "dosing_notes": "string",
    "evidence_level": "string",
    "citations": []
  },
  "access_level": "public",
  "disclaimer": "string"
}
```

Error behavior: Returns `401` if API key protection is enabled and the key is missing or invalid. Returns `404` with JSON if the peptide slug is not found.

```json
{
  "error": "Peptide not found",
  "disclaimer": "string"
}
```

Example curl:

```bash
curl http://localhost:3000/api/peptide/bpc-157
```

## POST /api/agent

Description: Ask PeptBase Analyst a peptide research question. Supports deterministic local mode and optional Copilot-compatible LLM-assisted output over local PeptBase context.

Method: `POST`

Path: `/api/agent`

Optional headers:

```text
x-peptbase-api-key: your_key
Authorization: Bearer <session_token>
```

Request body:

```json
{
  "question": "What is the mechanism of BPC-157?",
  "mode": "research",
  "provider": "local"
}
```

Input rules:

- `question` is required and must be a string of at least 3 characters.
- `mode` is optional: `quick`, `research`, or `deep`. Default: `research`.
- `provider` is optional: `local` or `copilot`. Default: `copilot` when `COPILOT_API_KEY` exists, otherwise `local`.

Response body:

```json
{
  "agent": "PeptBase Analyst",
  "mode": "research",
  "access_level": "public",
  "query": "string",
  "detected_intent": "string",
  "matched_peptides": ["string"],
  "answer": {
    "summary": "string",
    "mechanism_of_action": "string",
    "research_context": "string",
    "use_cases": ["string"],
    "safety_notes": "string",
    "dosing_notes": "string",
    "evidence_level": "string",
    "citations": []
  },
  "limitations": ["string"],
  "disclaimer": "string"
}
```

Fallback response may include:

```json
{
  "mode": "fallback-local",
  "provider_error": "safe error message"
}
```

Error behavior: Returns `401` if API key protection is enabled and the key is missing or invalid. Returns `400` with JSON and disclaimer for invalid JSON, invalid `question`, invalid `mode`, or invalid `provider`.

Example curl:

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the mechanism of BPC-157?","mode":"research","provider":"local"}'
```

## POST /api/compare

Description: Compare 2 to 4 peptides using local PeptBase context and structured research output. Supports deterministic local mode and optional Copilot-compatible LLM-assisted output.

Method: `POST`

Path: `/api/compare`

Optional headers:

```text
x-peptbase-api-key: your_key
Authorization: Bearer <session_token>
```

Request body:

```json
{
  "peptides": ["bpc-157", "tb-500"],
  "mode": "research",
  "provider": "local"
}
```

Input rules:

- `peptides` is required and must contain 2 to 4 strings.
- At least 2 requested peptides must match local PeptBase records.
- `mode` is optional: `quick`, `research`, or `deep`. Default: `research`.
- `provider` is optional: `local` or `copilot`. Default: `copilot` when `COPILOT_API_KEY` exists, otherwise `local`.

Response body:

```json
{
  "agent": "PeptBase Analyst",
  "mode": "research",
  "access_level": "public",
  "provider": "local",
  "query_type": "peptide_comparison",
  "requested_peptides": ["bpc-157", "tb-500"],
  "matched_peptides": ["BPC-157", "TB-500"],
  "comparison_summary": "string",
  "comparison_table": [
    {
      "peptide": "string",
      "category": "string",
      "primary_research_context": "string",
      "mechanism_of_action": "string",
      "use_cases": ["string"],
      "evidence_level": "string",
      "safety_notes": "string",
      "dosing_context": "string"
    }
  ],
  "best_fit_context": [
    {
      "context": "string",
      "peptide": "string",
      "rationale": "string"
    }
  ],
  "shared_limitations": ["string"],
  "citations": [],
  "disclaimer": "string"
}
```

Fallback response may include:

```json
{
  "mode": "fallback-local",
  "provider_error": "safe error message"
}
```

Error behavior: Returns `401` if API key protection is enabled and the key is missing or invalid. Returns `400` with JSON and disclaimer for invalid input. If fewer than 2 peptides match local data, the response includes `available_peptides`.

Example curl:

```bash
curl -X POST http://localhost:3000/api/compare \
  -H "Content-Type: application/json" \
  -d '{"peptides":["bpc-157","tb-500"],"mode":"research","provider":"local"}'
```

## POST /api/protocol

Description: Build a research-context peptide stack summary for a supported goal. This is not a treatment plan and does not provide personalized dosing.

Method: `POST`

Path: `/api/protocol`

Optional headers:

```text
x-peptbase-api-key: your_key
Authorization: Bearer <session_token>
```

Request body:

```json
{
  "goal": "recovery",
  "risk_level": "conservative",
  "mode": "research",
  "provider": "local"
}
```

Input rules:

- `goal` is required: `recovery`, `longevity`, `sleep`, `fat_loss`, `inflammation`, `cognitive_support`, or `skin`.
- `risk_level` is required: `conservative`, `balanced`, or `experimental`.
- `mode` is optional: `quick`, `research`, or `deep`. Default: `research`.
- `provider` is optional: `local` or `copilot`. Default: `copilot` when `COPILOT_API_KEY` exists, otherwise `local`.

Response body:

```json
{
  "agent": "PeptBase Analyst",
  "mode": "research",
  "access_level": "public",
  "provider": "local",
  "query_type": "protocol_builder",
  "goal": "recovery",
  "risk_level": "conservative",
  "stack": [
    {
      "peptide": "string",
      "role_in_stack": "string",
      "rationale": "string",
      "research_context": "string",
      "evidence_level": "string",
      "safety_notes": "string",
      "dosing_context": "string",
      "citations": []
    }
  ],
  "stack_rationale": "string",
  "risk_notes": ["string"],
  "excluded_options": [
    {
      "peptide": "string",
      "reason": "string"
    }
  ],
  "limitations": ["string"],
  "disclaimer": "string"
}
```

Fallback response may include:

```json
{
  "mode": "fallback-local",
  "provider_error": "safe error message"
}
```

Error behavior: Returns `401` if API key protection is enabled and the key is missing or invalid. Returns `400` with JSON, disclaimer, `allowed_goals`, and `allowed_risk_levels` for invalid input.

Example curl:

```bash
curl -X POST http://localhost:3000/api/protocol \
  -H "Content-Type: application/json" \
  -d '{"goal":"recovery","risk_level":"conservative","mode":"research","provider":"local"}'
```

## POST /api/auth/challenge

Description: Create a Solana wallet sign-in challenge with a nonce. The client should sign the returned `message` exactly.

Method: `POST`

Path: `/api/auth/challenge`

Request body:

```json
{
  "wallet_address": "11111111111111111111111111111111"
}
```

Response body:

```json
{
  "wallet_address": "11111111111111111111111111111111",
  "nonce": "string",
  "message": "Sign in to PeptBase\n\nWallet: 11111111111111111111111111111111\nNonce: string\nIssued At: ISO string\nExpires At: ISO string",
  "expires_at": "ISO string",
  "disclaimer": "string"
}
```

Invalid request response:

```json
{
  "error": "Invalid request",
  "message": "A valid Solana wallet_address is required.",
  "disclaimer": "string"
}
```

Example curl:

```bash
curl -X POST http://localhost:3000/api/auth/challenge \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"11111111111111111111111111111111"}'
```

## POST /api/auth/verify-wallet

Description: Verify a Solana wallet signature against a previously issued challenge message. On success, returns a wallet session token that can be used as `Authorization: Bearer <session_token>`.

Method: `POST`

Path: `/api/auth/verify-wallet`

Request body:

```json
{
  "wallet_address": "11111111111111111111111111111111",
  "message": "message returned by /api/auth/challenge",
  "signature": "base58 wallet signature"
}
```

Response body:

```json
{
  "wallet_address": "11111111111111111111111111111111",
  "verified": true,
  "access_level": "research",
  "session_token": "string",
  "expires_at": "ISO string",
  "disclaimer": "string"
}
```

Invalid request response:

```json
{
  "error": "Invalid request",
  "message": "wallet_address, message, and signature are required.",
  "disclaimer": "string"
}
```

Failed verification response:

```json
{
  "error": "Wallet verification failed",
  "verified": false,
  "message": "Invalid or expired wallet challenge/signature.",
  "disclaimer": "string"
}
```

Example curl:

```bash
curl -X POST http://localhost:3000/api/auth/verify-wallet \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"11111111111111111111111111111111","message":"RETURNED_MESSAGE","signature":"BASE58_SIGNATURE"}'
```
